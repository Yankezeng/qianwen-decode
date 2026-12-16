// Run with Node. Uses real vectorization and workshop page logic without a camera or cloud account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const { analyzePixels, vectorizePattern, toSvg } = require('../qianwen-decode/utils/pattern-vector');
const { prepareInput, decodeMask } = require('../qianwen-decode/utils/pattern-yolo');
const manifest = require('../qianwen-decode/utils/pattern-model-manifest');
const { listStickers, readVector, saveSticker } = require('../qianwen-decode/utils/vector-stickers');

const root = path.resolve(__dirname, '../qianwen-decode');
const route = 'pages/pattern-capture/pattern-capture';
const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
assert.ok(appConfig.pages.includes(route));
const modelFiles = appConfig.subPackages.filter(item => item.root.startsWith('packages/pattern-model-'));
assert.equal(modelFiles.length, manifest.parts.length);
const packedWeights = Buffer.concat(modelFiles.map(({ root: folder }) => {
  const file = path.join(root, folder, 'model.js');
  assert.ok(fs.statSync(file).size < 2_000_000);
  return Buffer.from(require(file).base64, 'base64');
}));
assert.equal(packedWeights.length, manifest.size);
assert.equal(createHash('sha256').update(packedWeights).digest('hex'), manifest.checksum);
const discover = fs.readFileSync(path.join(root, 'pages/discover/discover.wxml'), 'utf8');
assert.match(discover, /银角蝶纹<\/text>[\s\S]*bindtap="onOpenPatternCapture"[\s\S]*情绪意向双轴<\/text>/);
assert.ok(fs.existsSync(path.join(root, 'assets/icons/discover-pattern-capture.png')));
const width = 64;
const height = 48;
function sampleImage(ink, paper) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ring = x >= 12 && x < 52 && y >= 9 && y < 39;
      const hole = x >= 25 && x < 39 && y >= 18 && y < 30;
      const isolatedDot = x === 6 && y === 7;
      pixels.set((ring && !hole) || isolatedDot ? ink : paper, (y * width + x) * 4);
    }
  }
  return pixels;
}

const lightInk = sampleImage([237, 231, 210, 255], [28, 53, 81, 255]);
const darkInk = sampleImage([20, 36, 58, 255], [249, 243, 225, 255]);
const transparent = sampleImage([20, 36, 58, 255], [0, 0, 0, 0]);
const area = points => {
  let signed = 0;
  for (let i = 0; i < points.length; i += 2) {
    const next = (i + 2) % points.length;
    signed += points[i] * points[next + 1] - points[next] * points[i + 1];
  }
  return signed / 2;
};

for (const [pixels, light] of [[lightInk, true], [darkInk, false], [transparent, true]]) {
  const sample = analyzePixels(pixels, width, height);
  assert.equal(sample.light, light);
  const vector = vectorizePattern(sample, sample.threshold, sample.light);
  assert.equal(vector.width, 40);
  assert.equal(vector.height, 30);
  assert.deepEqual(vector.contours.map(area), [1200, -168], 'Remove specks and preserve the interior hole');
  assert.match(toSvg(vector, '#1B365D'), /viewBox="0 0 40 30"><path fill="#1B365D" d="M.*ZM.*Z"/);
}
const blank = analyzePixels(sampleImage([128, 128, 128, 255], [128, 128, 128, 255]), width, height);
assert.equal(vectorizePattern(blank, blank.threshold, blank.light), null);

const input = prepareInput(lightInk, width, height);
assert.equal(input.top, 40);
const encoded = new Float32Array(37 * 2100);
const proto = new Float32Array(32 * 80 * 80);
proto.fill(1, 0, 80 * 80);
const outputs = { output0: { data: encoded.buffer }, output1: { data: proto.buffer } };
assert.equal(decodeMask(outputs, input), null);
[160, 160, 220, 170, 0.8, 1].forEach((value, channel) => { encoded[channel * 2100] = value; });
const region = decodeMask(outputs, input);
assert.equal(region[24 * width + 32], 1);
assert.equal(region[24 * width + 9], 0);
assert.equal(region[6 * width + 32], 0);
const isolatedSample = analyzePixels(lightInk, width, height, region);
assert.deepEqual(vectorizePattern(isolatedSample, isolatedSample.threshold, isolatedSample.light).contours.map(area), [1200, -168]);

const storage = new Map();
const app = { globalData: {}, ensureSession: async () => ({ data: null }), resetSession() {} };
const operations = [];
const ctx = {
  drawImage() {}, getImageData: () => ({ data: lightInk }),
  clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { operations.push(this.fillStyle); },
};
const canvas = {
  getContext: () => ctx,
  createImage: () => ({ width, height, set src(value) { this.onload(); } }),
};
let failIndex = false;
let platform = 'devtools';
let cameraSupported = true;
const photoRequests = [];
const mediaRequests = [];
const wxMock = global.wx = {
  getStorageSync: key => storage.get(key),
  setStorageSync(key, value) {
    if (failIndex && key === 'qw_vector_stickers_v1') throw new Error('full');
    storage.set(key, value);
  },
  removeStorageSync: key => storage.delete(key),
  getDeviceInfo: () => ({ platform }),
  canIUse: api => api === 'camera' && cameraSupported,
  createCameraContext: () => ({ takePhoto: options => photoRequests.push(options) }),
  createSelectorQuery: () => ({ in() { return this; }, select() { return this; }, fields() { return this; }, exec(done) { done([{ node: canvas }]); } }),
  canvasToTempFilePath: ({ success }) => success({ tempFilePath: 'preview.png' }),
  chooseMedia(options) {
    const [source] = options.sourceType;
    mediaRequests.push({ source, camera: options.camera });
    options.success({ tempFiles: [{ tempFilePath: source + '.jpg' }] });
    options.complete();
  },
  cropImage(options) {
    assert.equal(options.src, 'photo.jpg');
    options.success({ tempFilePath: 'crop.jpg' });
    options.complete();
  },
  switchTab: ({ url }) => operations.push(url),
  showToast() {},
  showModal: ({ success }) => success({ confirm: true }),
  setClipboardData: ({ data }) => operations.push(data),
};

function loadPage(relative) {
  let page;
  const file = path.join(root, relative);
  const localRequire = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { page = value; }, wx: wxMock, getApp: () => app, setTimeout, clearTimeout,
    require(id) {
      if (id === '../../utils/cloud') return { cloud: {} };
      if (id === '../../utils/stores.js') return {};
      return localRequire(id);
    },
  });
  page.setData = function (patch, done) { Object.assign(this.data, patch); if (done) done(); };
  return page;
}

function tap(field, value) { return { currentTarget: { dataset: { [field]: value } } }; }
const settle = () => new Promise(resolve => setImmediate(resolve));

async function main() {
  const manifestPath = path.join(root, 'utils/pattern-model-manifest.js');
  const asyncRequire = createRequire(manifestPath);
  asyncRequire.async = asyncRequire;
  const generated = { exports: {} };
  vm.runInNewContext(fs.readFileSync(manifestPath, 'utf8'), { require: asyncRequire, module: generated });
  const files = new Map();
  const fsMock = {
    statSync(file) { return { size: files.get(file).length }; },
    writeFileSync(file, bytes) { files.set(file, Buffer.from(bytes)); },
    appendFileSync(file, bytes) { files.set(file, Buffer.concat([files.get(file), Buffer.from(bytes)])); },
    unlinkSync(file) { files.delete(file); },
    renameSync(from, to) { files.set(to, files.get(from)); files.delete(from); },
  };
  let destroyed = false;
  const adapters = {
    env: { USER_DATA_PATH: 'user' }, getFileSystemManager: () => fsMock,
    base64ToArrayBuffer: base64 => Uint8Array.from(Buffer.from(base64, 'base64')).buffer,
    createInferenceSession({ model }) {
      assert.ok(files.get(model).equals(packedWeights), 'Load the reconstructed ONNX bytes');
      return {
        onError() {}, onLoad: ready => queueMicrotask(ready), destroy() { destroyed = true; },
        async run({ images }) {
          assert.deepEqual(Array.from(images.shape), [1, 3, 320, 320]);
          return outputs;
        },
      };
    },
  };
  const yoloPath = path.join(root, 'utils/pattern-yolo.js');
  const yoloModule = { exports: {} };
  vm.runInNewContext(fs.readFileSync(yoloPath, 'utf8'), {
    require: () => generated.exports, module: yoloModule, Float32Array, Uint8Array, setTimeout, clearTimeout,
  });
  const segmenter = yoloModule.exports.createPatternSegmenter(adapters);
  assert.deepEqual(await segmenter.segment({ rgba: lightInk, width, height }), region);
  segmenter.dispose();
  assert.equal(destroyed, true);

  const capture = loadPage('pages/pattern-capture/pattern-capture.js');
  capture.onLoad();
  capture.onShow();
  capture.onReady();
  assert.equal(capture.data.cameraPosition, 'front');
  capture.onOpenCamera();
  assert.equal(capture.data.cameraOpen, true);
  capture.onTakePhoto();
  assert.equal(photoRequests.length, 0, 'Wait for the camera to initialize');
  capture.onCameraReady();
  capture.onTakePhoto();
  capture.onTakePhoto();
  assert.equal(photoRequests.length, 1, 'Ignore additional shutter taps while capturing');
  photoRequests[0].fail();
  assert.equal(capture.data.cameraOpen, true, 'Keep the viewfinder open to retry a failed capture');
  assert.equal(capture.data.takingPhoto, false);
  capture.onTakePhoto();
  photoRequests[1].success({ tempImagePath: 'photo.jpg' });
  await settle();
  assert.equal(capture.data.cameraOpen, false);
  assert.equal(capture.data.photo, 'photo.jpg');
  assert.equal(capture.data.recognition, 'unavailable');
  assert.equal(capture.data.preview, 'preview.png');
  capture.onCropPhoto();
  await settle();
  assert.equal(capture.data.cropped, true);
  capture.onNameInput({ detail: { value: '蜡染贴纸' } });
  capture.onSave();
  capture.onSaveAndUse();
  const [sticker] = listStickers();
  assert.equal(listStickers().length, 1, 'Save and use reuses the same asset');
  assert.equal(app.globalData.activePatternId, sticker.id);
  assert.equal(operations.at(-1), '/pages/workshop/workshop');
  assert.equal(sticker.name, '蜡染贴纸');
  assert.equal(storage.size, 2, 'Keep paths and metadata only');

  failIndex = true;
  assert.throws(() => saveSticker('失效保存', readVector(sticker.id), '#1B365D'), /full/);
  assert.equal(storage.size, 2, 'Roll back an unpublished vector');
  failIndex = false;

  const workshop = loadPage('pages/workshop/workshop.js');
  workshop.onLoad();
  workshop._srcCanvas = canvas;
  workshop._viewer = { setTexture: () => operations.push('uploaded'), setOptions() {}, resume() {} };
  workshop.onShow();
  assert.equal(workshop.data.previewPattern.id, sticker.id);
  assert.deepEqual(operations.slice(-2), ['#1B365D', 'uploaded']);
  await settle();

  const library = loadPage('pages/pattern-capture/pattern-capture.js');
  library.onLoad({ view: 'library' });
  library.onShow();
  assert.equal(library.data.stickers[0].id, sticker.id);
  library.onCopySvg(tap('id', sticker.id));
  assert.match(operations.at(-1), /^<svg /);
  library.onDeleteSticker(tap('id', sticker.id));
  assert.equal(readVector(sticker.id), null);
  assert.equal(listStickers().length, 0);
  workshop._viewer = null;
  workshop.onShow();
  assert.notEqual(workshop.data.previewPattern.id, sticker.id, 'A deleted sticker falls back to a catalog pattern');

  platform = 'ios';
  const mobile = loadPage(route + '.js');
  mobile.onLoad();
  mobile.onReady();
  assert.equal(mobile.data.cameraPosition, 'back');
  mobile.onOpenCamera();
  mobile.onCameraReady();
  mobile.onTakePhoto();
  mobile.onHide();
  assert.equal(mobile.data.cameraOpen, false);
  photoRequests[2].success({ tempImagePath: 'discarded.jpg' });
  assert.equal(mobile.data.photo, '', 'Ignore a photo returned after the page closes the camera');
  mobile.onOpenCamera();
  mobile.onCameraError();
  assert.equal(mobile.data.cameraOpen, false);
  assert.match(mobile.data.error, /相机权限/);
  cameraSupported = false;
  mobile.onOpenCamera();
  assert.equal(mobile.data.cameraOpen, false);
  assert.match(mobile.data.error, /相册选图/);
  assert.equal(mediaRequests.length, 0, 'Camera errors do not silently open the photo picker');
  mobile.onChoosePhoto();
  await settle();
  assert.deepEqual(mediaRequests, [{ source: 'album', camera: undefined }]);
  assert.equal(mobile.data.photo, 'album.jpg');
  assert.equal(mobile.data.preview, 'preview.png');

  platform = 'windows';
  const desktop = loadPage(route + '.js');
  desktop.onLoad();
  desktop.onReady();
  desktop.onOpenCamera();
  await settle();
  assert.deepEqual(mediaRequests.at(-1), { source: 'camera', camera: 'front' });
  assert.equal(desktop.data.photo, 'camera.jpg');
  assert.equal(desktop.data.preview, 'preview.png');
  console.log('PASS: light, dark and transparent outlines, SVG paths with holes, capture and crop, persistence and WebGL texture handoff.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
