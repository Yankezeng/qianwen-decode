// Run: node scripts/test-workshop-print.cjs. No SDK/network/backend writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const layout = require('../qianwen-decode/utils/workshop-print-layout');
const { createModel } = require('../qianwen-decode/utils/workshop-models');
const products = ['phone', 'tshirt', 'pillow', 'fan', 'coaster', 'cup', 'bag', 'scarf'];
for (const product of products) for (const mode of ['single', 'tile4']) {
  let current = layout.defaultPlacement(product, mode);
  assert.equal(layout.placementError(product, mode, current), '');
  for (let i = 0; i < 400; i++) {
    const candidate = { x: current.x + Math.sin(i * 1.9) * 0.7, y: current.y + Math.cos(i * 2.1) * 0.7, scale: 0.1 + (i % 19) / 8 };
    const result = layout.constrainPlacement(product, mode, candidate, current);
    assert.equal(layout.placementError(product, mode, result.placement), '', product + '/' + mode + ': entire sticker stays valid');
    current = result.placement;
  }
}
const cameraHit = layout.constrainPlacement('phone', 'single', { x: 0.3, y: 0.83, scale: 0.3 }, { x: 0.8, y: 0.83, scale: 0.3 });
assert.equal(cameraHit.reason, 'camera');
assert.ok(cameraHit.placement.x >= 0.665 - 0.000001);
const sweep = layout.constrainPlacement('phone', 'single', { x: 0.25, y: 0.3, scale: 0.3 }, { x: 0.8, y: 0.85, scale: 0.3 });
assert.equal(layout.placementError('phone', 'single', { x: 0.25, y: 0.3, scale: 0.3 }), '');
assert.equal(sweep.limited, true, 'A long drag cannot tunnel through the camera zone');
const fastSweep = layout.constrainPlacement('phone', 'single', { x: -2000, y: -1999.95, scale: 0.3 }, { x: 0.8, y: 0.85, scale: 0.3 });
assert.equal(fastSweep.reason, 'camera', 'Continuous collision detects the camera before the far outer boundary');
assert.equal(layout.placementError('phone', 'single', fastSweep.placement), '');
for (const mesh of createModel('tshirt').meshes) {
  assert.equal(mesh.material.print, mesh.name === 'tshirt-front' || mesh.name === 'tshirt-back', mesh.name + ': only torso panels accept ink');
}
for (const mesh of createModel('phone').meshes) assert.equal(mesh.material.print, mesh.name === 'phone-back', mesh.name + ': only rear case accepts ink');

let page, options = {}, uploaded = 0, exported = false;
const renders = [], notices = [];
const file = path.resolve(__dirname, '../qianwen-decode/pages/workshop/workshop.js');
vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
  require(name) {
    if (name === '../../utils/cloud') return { cloud: {} };
    if (name === '../../utils/stores.js') return { orders: {} };
    if (name === '../../utils/pattern-renderer.js') return { renderPattern(ctx, size, input) { renders.push(input); } };
    return require(path.resolve(path.dirname(file), name));
  },
  Page(definition) { page = definition; },
  wx: {
    showToast(input) { notices.push(input.title); }, showLoading() {}, hideLoading() {}, previewImage() {},
    canvasToTempFilePath(input) { assert.equal(options.printGuide, false, 'Editing guides do not appear in export'); exported = true; input.success({ tempFilePath: 'local-preview.png' }); },
  },
  console, Date,
});
page.setData = (input, callback) => { Object.assign(page.data, input); if (callback) callback(); };
page.onLoad();
page._srcCanvas = { getContext() { return {}; } };
page._mockupCanvas = { width: 780, height: 728 };
page._viewer = {
  setOptions(input) { Object.assign(options, input); }, setTexture() { uploaded++; },
  setProduct() {}, setPrintFace() {}, setStickerEditing(editing) { options.printGuide = editing; },
  stickerDelta(dx, dy) { return [dx / 300, -dy / 600]; },
};
page.renderMockup();
assert.equal(renders.at(-1).showFrame, false, 'Phone artwork has no decorative frame');
page.onProductTap({ currentTarget: { dataset: { key: 'tshirt' } } });
page.renderMockup();
assert.equal(renders.at(-1).showFrame, false, 'T-shirt artwork has no decorative frame');
page.onToggleStickerEditing();
page.onModelTouchStart({ touches: [{ clientX: 0, clientY: 0 }] });
page.onModelTouchMove({ touches: [{ clientX: 30, clientY: 18 }] });
const front = { ...page.getStickerPlacements().front };
assert.ok(front.x > 0.59 && front.y < 0.59, 'Finger drag changes sticker location, not model rotation');
page.onPrintFaceTap({ currentTarget: { dataset: { face: 'back' } } });
assert.equal(page.getStickerPlacements().back.x, 0.5, 'Back starts with its own transform');
page.onScaleChanging({ detail: { value: 60 } });
assert.equal(page.getStickerPlacements().back.scale, 0.6);
assert.deepEqual({ ...page.getStickerPlacements().front }, front, 'Back adjustments preserve the front');
page.onPrintModeTap({ currentTarget: { dataset: { mode: 'tile4' } } });
assert.equal(page.data.printScale, 100);
assert.equal(renders.at(-1).mode, 'single', 'Full print repeats original artwork inside a bounded region');
page.onScaleChange({ detail: { value: 160 } });
assert.ok(page.data.stickerMessage && notices.length, 'Crossing a boundary shows both an inline message and a toast');
assert.equal(layout.placementError('tshirt', 'tile4', page.getStickerPlacements().back), '');
page.onResetSticker();
assert.equal(page.data.stickerMessage, '');
assert.equal(page.data.printScale, 100);
page.onExportMockup();
assert.equal(exported, true);
assert.equal(options.printGuide, true, 'Guide returns after exporting');
page.onProductTap({ currentTarget: { dataset: { key: 'pillow' } } });
assert.equal(page.data.stickerEnabled, true, 'Pillow now supports sticker editing');
assert.equal(page.data.stickerEditing, false);
assert.equal(renders.at(-1).showFrame, false, 'Pillow remains frameless after switching');
for (const product of products) {
  page.data.previewPattern = Object.assign({}, page.data.previewPattern, { id: 'frame-check-' + product });
  page.onProductTap({ currentTarget: { dataset: { key: product } } });
  assert.equal(renders.at(-1).showFrame, false, product + ': no decorative artwork frame');
  assert.equal(page.data.stickerEnabled, true);
  assert.equal(page.data.stickerTitle, layout.getPrintArea(product).title);
  assert.equal(page.data.printFace, layout.getPrintArea(product).faces[0].key);
  for (const face of layout.getPrintArea(product).faces) {
    page.onPrintFaceTap({ currentTarget: { dataset: { face: face.key } } });
    page.onResetSticker();
    const start = { ...page.getStickerPlacements()[face.key] };
    page.onToggleStickerEditing();
    assert.equal(page.data.stickerEditing, true);
    page.onModelTouchStart({ touches: [{ clientX: 0, clientY: 0 }] });
    page.onModelTouchMove({ touches: [{ clientX: 10000, clientY: 0 }] });
    const moved = page.getStickerPlacements()[face.key];
    assert.equal(layout.placementError(product, page.data.printMode, moved), '', product + '/' + face.key + ': move stays inside');
    assert.ok(page.data.stickerMessage, product + ': boundary reminder is visible');
    page.onResetSticker();
    assert.deepEqual({ ...page.getStickerPlacements()[face.key] }, start);
    page.onModelTouchStart({ touches: [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }] });
    page.onModelTouchMove({ touches: [{ clientX: 0, clientY: 0 }, { clientX: 80, clientY: 0 }] });
    assert.ok(page.getStickerPlacements()[face.key].scale < start.scale, product + ': pinch changes sticker size');
    page.onToggleStickerEditing();
    assert.equal(page.data.stickerEditing, false);
  }
}
assert.ok(uploaded >= 2);
console.log('PASS: 6,400 boundary transforms; all 8 products support separate faces, drag/pinch, reset, limit warnings, frameless artwork and clean exports.');
