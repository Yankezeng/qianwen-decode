const model = require('./pattern-model-manifest');
const INPUT_SIZE = 320;
const PROTO_SIZE = 80;
const MASK_CHANNELS = 32;
const CANDIDATES = 2100;
const MODEL_NAME = `pattern-yolo11n-${model.checksum.slice(0, 12)}.onnx`;

function prepareInput(rgba, width, height) {
  const ratio = INPUT_SIZE / Math.max(width, height);
  const fittedWidth = Math.max(1, Math.round(width * ratio));
  const fittedHeight = Math.max(1, Math.round(height * ratio));
  const left = Math.floor((INPUT_SIZE - fittedWidth) / 2);
  const top = Math.floor((INPUT_SIZE - fittedHeight) / 2);
  const area = INPUT_SIZE * INPUT_SIZE;
  const tensor = new Float32Array(3 * area).fill(114 / 255);
  for (let y = 0; y < fittedHeight; y++) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) * height / fittedHeight));
    for (let x = 0; x < fittedWidth; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * width / fittedWidth));
      const pixel = (sy * width + sx) * 4;
      const target = (top + y) * INPUT_SIZE + left + x;
      const alpha = rgba[pixel + 3] / 255;
      for (let c = 0; c < 3; c++) tensor[target + c * area] = (rgba[pixel + c] * alpha + 114 * (1 - alpha)) / 255;
    }
  }
  return { tensor, width, height, fittedWidth, fittedHeight, left, top };
}

function tensorData(output, expectedLength) {
  const values = output && (output.data instanceof Float32Array ? output.data : new Float32Array(output.data));
  if (!values || values.length !== expectedLength) throw new Error('Unexpected YOLO11 output');
  return values;
}

function decodeMask(outputs, input) {
  const detections = tensorData(outputs.output0, (5 + MASK_CHANNELS) * CANDIDATES);
  const protoArea = PROTO_SIZE * PROTO_SIZE;
  const prototypes = tensorData(outputs.output1, MASK_CHANNELS * protoArea);
  let candidate = -1;
  let confidence = 0.45;
  for (let i = 0; i < CANDIDATES; i++) {
    const score = detections[4 * CANDIDATES + i];
    if (score > confidence) {
      confidence = score;
      candidate = i;
    }
  }
  if (candidate < 0) return null;
  const halfWidth = detections[2 * CANDIDATES + candidate] / 2;
  const halfHeight = detections[3 * CANDIDATES + candidate] / 2;
  const boxX = detections[candidate];
  const boxY = detections[CANDIDATES + candidate];
  const logits = new Float32Array(protoArea);
  for (let c = 0; c < MASK_CHANNELS; c++) {
    const weight = detections[(5 + c) * CANDIDATES + candidate];
    for (let i = 0; i < protoArea; i++) logits[i] += weight * prototypes[c * protoArea + i];
  }
  const { width, height, fittedWidth, fittedHeight, left, top } = input;
  const mask = new Uint8Array(width * height);
  let selected = 0;
  const stride = INPUT_SIZE / PROTO_SIZE;
  const clamp = value => Math.max(0, Math.min(PROTO_SIZE - 1, value));
  for (let y = 0; y < height; y++) {
    const modelY = top + (y + 0.5) * fittedHeight / height;
    if (Math.abs(modelY - boxY) > halfHeight) continue;
    const py = clamp(modelY / stride - 0.5);
    const y0 = Math.floor(py), y1 = clamp(y0 + 1), fy = py - y0;
    for (let x = 0; x < width; x++) {
      const modelX = left + (x + 0.5) * fittedWidth / width;
      if (Math.abs(modelX - boxX) > halfWidth) continue;
      const px = clamp(modelX / stride - 0.5);
      const x0 = Math.floor(px), x1 = clamp(x0 + 1), fx = px - x0;
      const a = logits[y0 * PROTO_SIZE + x0] * (1 - fx) + logits[y0 * PROTO_SIZE + x1] * fx;
      const b = logits[y1 * PROTO_SIZE + x0] * (1 - fx) + logits[y1 * PROTO_SIZE + x1] * fx;
      if (a * (1 - fy) + b * fy <= 0) continue;
      mask[y * width + x] = 1;
      selected++;
    }
  }
  return selected >= 5 ? mask : null;
}

async function installModel(wxApi) {
  const files = wxApi.getFileSystemManager();
  const path = `${wxApi.env.USER_DATA_PATH}/${MODEL_NAME}`;
  try {
    if (files.statSync(path).size === model.size) return path;
  } catch (error) {
    // The model is copied to user storage on first use.
  }
  const temp = path + '.part';
  try {
    let offset = 0;
    for (const load of model.parts) {
      const { base64 } = await load();
      const bytes = wxApi.base64ToArrayBuffer(base64);
      if (offset === 0) files.writeFileSync(temp, bytes);
      else files.appendFileSync(temp, bytes);
      offset += bytes.byteLength;
    }
    if (offset !== model.size) throw new Error('Incomplete YOLO11 model');
    try { files.unlinkSync(path); } catch (ignored) {}
    files.renameSync(temp, path);
    return path;
  } catch (error) {
    try { files.unlinkSync(temp); } catch (ignored) {}
    throw error;
  }
}

// Page sessions can reopen while the first copy is running. Share the install.
let installing;
function modelPath(wxApi) {
  if (!installing) installing = installModel(wxApi).finally(() => { installing = null; });
  return installing;
}

function createPatternSegmenter(wxApi) {
  let session;
  let ready;
  let closed = false;
  let cancel;
  let rejectLoad;

  async function open() {
    const model = await modelPath(wxApi);
    if (closed) throw new Error('Segmenter closed');
    session = wxApi.createInferenceSession({ model, allowNPU: false, allowQuantize: false, precisionLevel: 4 });
    return new Promise((resolve, reject) => {
      rejectLoad = reject;
      session.onError(error => reject(error));
      session.onLoad(() => resolve(session));
    });
  }

  return {
    async segment(sample) {
      if (typeof wxApi.createInferenceSession !== 'function') throw new Error('Local inference unavailable');
      const input = prepareInput(sample.rgba, sample.width, sample.height);
      if (!ready) ready = open();
      const inference = ready.then(active => {
        if (closed) throw new Error('Segmenter closed');
        return active.run({ images: { type: 'float32', data: input.tensor.buffer, shape: [1, 3, INPUT_SIZE, INPUT_SIZE] } });
      });
      let timer;
      const deadline = new Promise((resolve, reject) => {
        cancel = reject;
        timer = setTimeout(() => reject(new Error('YOLO11 timed out')), 25000);
      });
      try { return decodeMask(await Promise.race([inference, deadline]), input); }
      finally { clearTimeout(timer); }
    },
    dispose() {
      closed = true;
      if (cancel) cancel(new Error('Segmenter closed'));
      if (rejectLoad) rejectLoad(new Error('Segmenter closed'));
      if (session) {
        try { session.destroy(); } catch (ignored) {}
      }
    },
  };
}

module.exports = { createPatternSegmenter, prepareInput, decodeMask };
