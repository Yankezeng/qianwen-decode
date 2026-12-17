// Browser-side YOLO11 segmentation using ONNX Runtime Web (WASM, single thread).
// Same preprocessing and mask decoding as qianwen-decode/utils/pattern-yolo.js,
// so the static GitHub Pages build needs no backend.
(function () {
  'use strict';

  var INPUT_SIZE = 320;
  var PROTO_SIZE = 80;
  var MASK_CHANNELS = 32;
  var CANDIDATES = 2100;
  var DEFAULT_SCORE = 0.45;
  var MODEL_FILE = 'pattern-yolo11n-363cd5f63d52.onnx';

  function siteBase() {
    return new URL('./', document.baseURI).href;
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-qw-ort]');
      if (existing) {
        if (window.ort) { resolve(); return; }
        existing.addEventListener('load', function () { resolve(); }, { once: true });
        existing.addEventListener('error', function () { reject(new Error('ONNX Runtime 加载失败')); }, { once: true });
        return;
      }
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.setAttribute('data-qw-ort', '1');
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('ONNX Runtime 加载失败')); };
      document.head.appendChild(script);
    });
  }

  var ortPromise = null;
  function ensureOrt() {
    if (!ortPromise) {
      ortPromise = (window.ort ? Promise.resolve() : loadScript(siteBase() + 'static/ort/ort.wasm.min.js'))
        .then(function () {
          if (!window.ort) throw new Error('ONNX Runtime 未就绪');
          var ort = window.ort;
          ort.env.wasm.wasmPaths = siteBase() + 'static/ort/';
          ort.env.wasm.numThreads = 1;
          ort.env.logLevel = 'error';
          return ort;
        })
        .catch(function (error) {
          ortPromise = null;
          throw error;
        });
    }
    return ortPromise;
  }

  var sessionPromise = null;
  function ensureSession(ort, onProgress) {
    if (!sessionPromise) {
      if (onProgress) onProgress('正在加载纹样模型（首次约 11MB）…');
      sessionPromise = ort.InferenceSession.create(siteBase() + 'static/model/' + MODEL_FILE, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all'
      }).catch(function (error) {
        sessionPromise = null;
        throw error;
      });
    }
    return sessionPromise;
  }

  function clampByte(value, max) {
    return value < 0 ? 0 : value > max ? max : value;
  }

  // Mirrors prepareInput(rgba, width, height) in the original mini program.
  function prepareInput(rgba, width, height) {
    var ratio = INPUT_SIZE / Math.max(width, height);
    var fittedWidth = Math.max(1, Math.round(width * ratio));
    var fittedHeight = Math.max(1, Math.round(height * ratio));
    var left = Math.floor((INPUT_SIZE - fittedWidth) / 2);
    var top = Math.floor((INPUT_SIZE - fittedHeight) / 2);
    var area = INPUT_SIZE * INPUT_SIZE;
    var tensor = new Float32Array(3 * area).fill(114 / 255);
    for (var y = 0; y < fittedHeight; y++) {
      var sy = Math.min(height - 1, Math.floor((y + 0.5) * height / fittedHeight));
      for (var x = 0; x < fittedWidth; x++) {
        var sx = Math.min(width - 1, Math.floor((x + 0.5) * width / fittedWidth));
        var pixel = (sy * width + sx) * 4;
        var target = (top + y) * INPUT_SIZE + left + x;
        var alpha = rgba[pixel + 3] / 255;
        for (var c = 0; c < 3; c++) {
          tensor[target + c * area] = (rgba[pixel + c] * alpha + 114 * (1 - alpha)) / 255;
        }
      }
    }
    return {
      tensor: tensor, width: width, height: height,
      fittedWidth: fittedWidth, fittedHeight: fittedHeight, left: left, top: top
    };
  }

  // Mirrors decodeMask(outputs, input) in the original mini program.
  function decodeMask(output0, output1, input, minScore) {
    var detections = output0 && output0.data ? output0.data : output0;
    var prototypes = output1 && output1.data ? output1.data : output1;
    if (!detections || detections.length !== (5 + MASK_CHANNELS) * CANDIDATES) {
      throw new Error('YOLO 检测输出尺寸异常');
    }
    if (!prototypes || prototypes.length !== MASK_CHANNELS * PROTO_SIZE * PROTO_SIZE) {
      throw new Error('YOLO 原型输出尺寸异常');
    }
    var threshold = typeof minScore === 'number' ? minScore : DEFAULT_SCORE;
    var candidate = -1;
    var confidence = threshold;
    for (var i = 0; i < CANDIDATES; i++) {
      var score = detections[4 * CANDIDATES + i];
      if (score > confidence) {
        confidence = score;
        candidate = i;
      }
    }
    var maxScore = 0;
    for (var s = 0; s < CANDIDATES; s++) {
      if (detections[4 * CANDIDATES + s] > maxScore) maxScore = detections[4 * CANDIDATES + s];
    }
    if (candidate < 0) return { mask: null, score: maxScore };

    var halfWidth = detections[2 * CANDIDATES + candidate] / 2;
    var halfHeight = detections[3 * CANDIDATES + candidate] / 2;
    var boxX = detections[candidate];
    var boxY = detections[CANDIDATES + candidate];
    var protoArea = PROTO_SIZE * PROTO_SIZE;
    var logits = new Float32Array(protoArea);
    for (var channel = 0; channel < MASK_CHANNELS; channel++) {
      var weight = detections[(5 + channel) * CANDIDATES + candidate];
      var offset = channel * protoArea;
      for (var p = 0; p < protoArea; p++) logits[p] += weight * prototypes[offset + p];
    }

    var width = input.width;
    var height = input.height;
    var mask = new Uint8Array(width * height);
    var selected = 0;
    var stride = INPUT_SIZE / PROTO_SIZE;
    for (var py = 0; py < height; py++) {
      var modelY = input.top + (py + 0.5) * input.fittedHeight / height;
      if (Math.abs(modelY - boxY) > halfHeight) continue;
      var protoY = clampByte(modelY / stride - 0.5, PROTO_SIZE - 1);
      var y0 = Math.floor(protoY);
      var y1 = clampByte(y0 + 1, PROTO_SIZE - 1);
      var fy = protoY - y0;
      for (var px = 0; px < width; px++) {
        var modelX = input.left + (px + 0.5) * input.fittedWidth / width;
        if (Math.abs(modelX - boxX) > halfWidth) continue;
        var protoX = clampByte(modelX / stride - 0.5, PROTO_SIZE - 1);
        var x0 = Math.floor(protoX);
        var x1 = clampByte(x0 + 1, PROTO_SIZE - 1);
        var fx = protoX - x0;
        var topVal = logits[y0 * PROTO_SIZE + x0] * (1 - fx) + logits[y0 * PROTO_SIZE + x1] * fx;
        var bottomVal = logits[y1 * PROTO_SIZE + x0] * (1 - fx) + logits[y1 * PROTO_SIZE + x1] * fx;
        if (topVal * (1 - fy) + bottomVal * fy <= 0) continue;
        mask[py * width + px] = 1;
        selected++;
      }
    }
    return { mask: selected >= 5 ? mask : null, score: confidence };
  }

  async function segment(rgba, width, height, onProgress) {
    var started = performance.now();
    if (onProgress) onProgress('正在准备本地 AI 引擎（首次约 26MB）…');
    var ort = await ensureOrt();
    if (onProgress) onProgress('正在加载纹样模型…');
    var session = await ensureSession(ort, onProgress);
    if (onProgress) onProgress('AI 正在识别纹样…');
    var input = prepareInput(rgba, width, height);
    var tensor = new ort.Tensor('float32', input.tensor, [1, 3, INPUT_SIZE, INPUT_SIZE]);
    var feeds = {};
    feeds[session.inputNames[0] || 'images'] = tensor;
    var outputs = await session.run(feeds);
    var output0 = outputs.output0 || outputs[session.outputNames[0]];
    var output1 = outputs.output1 || outputs[session.outputNames[1]];
    var decoded = decodeMask(output0, output1, input, DEFAULT_SCORE);
    return {
      found: !!decoded.mask,
      score: Math.round(decoded.score * 10000) / 10000,
      mask: decoded.mask,
      width: width,
      height: height,
      elapsedMs: Math.round(performance.now() - started)
    };
  }

  window.QWYoloWeb = {
    segment: segment,
    prepareInput: prepareInput,
    decodeMask: decodeMask,
    INPUT_SIZE: INPUT_SIZE
  };
})();
