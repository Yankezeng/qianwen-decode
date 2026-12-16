// Run: node scripts/test-workshop.cjs. No SDK, network or cloud writes required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { PRODUCTS, createModel } = require('../qianwen-decode/utils/workshop-models');

assert.equal(new Set(PRODUCTS.map(p => p.key)).size, 8);
for (const product of PRODUCTS) {
  const model = createModel(product.key);
  assert.ok(model.radius > 0 && model.radius < 2.2, product.key + ': safe camera bounds');
  let minZ = Infinity, maxZ = -Infinity, triangles = 0;
  for (const mesh of model.meshes) {
    assert.equal(mesh.vertices.length % 24, 0, product.key + ': triangle layout');
    assert.ok(mesh.material && mesh.material.color.length === 3);
    for (let i = 0; i < mesh.vertices.length; i += 8) {
      const v = mesh.vertices.slice(i, i + 8);
      assert.ok(v.every(Number.isFinite), product.key + ': finite positions, normals and UVs');
      const n = Math.hypot(v[3], v[4], v[5]);
      assert.ok(Math.abs(n - 1) < 0.001, product.key + ': normalized surface normals');
      assert.ok(Math.hypot(v[0], v[1], v[2]) <= model.radius + 0.00001);
      minZ = Math.min(minZ, v[2]); maxZ = Math.max(maxZ, v[2]);
    }
    triangles += mesh.vertices.length / 24;
  }
  assert.ok(maxZ - minZ > 0.03, product.key + ': actual 3D depth');
  assert.ok(triangles < 25000, product.key + ': mobile mesh budget');
  console.log(product.key + ': ' + triangles + ' triangles, radius ' + model.radius.toFixed(3));
}

// The concave neckline must remain open after triangulation.
const shirt = createModel('tshirt');
const front = shirt.meshes[0].vertices;
for (let i = 0; i < front.length; i += 24) {
  const x = (front[i] + front[i + 8] + front[i + 16]) / 3;
  const y = (front[i + 1] + front[i + 9] + front[i + 17]) / 3;
  assert.ok(!(Math.abs(x) < 0.14 && y > 0.89), 'T-shirt neck opening stays empty');
}

let page;
let session = null;
const created = [];
const orderAPI = {
  create: async item => { created.push(item); return { data: item }; },
  list: async () => ({ data: [] }),
  remove: async () => ({ data: null }),
};
const workshopFile = path.join(root, 'qianwen-decode/pages/workshop/workshop.js');
const source = fs.readFileSync(workshopFile, 'utf8');
vm.runInNewContext(source, {
  require(name) {
    if (name === '../../utils/cloud') return { cloud: { auth: { signOut: async () => {} } } };
    if (name === '../../utils/stores.js') return { orders: orderAPI };
    return require(path.resolve(path.dirname(workshopFile), name));
  },
  Page(definition) { page = definition; },
  wx: { showToast() {} },
  getApp: () => ({ ensureSession: async () => ({ data: session }), resetSession() {}, globalData: {} }),
  console, Date,
});
page.data = JSON.parse(JSON.stringify(page.data));
page.setData = function (next, callback) { Object.assign(this.data, next); if (callback) callback(); };
page.onLoad();
page.onToggleProductMenu();
assert.equal(page.data.productMenuOpen, true);
const selected = [];
page._viewer = { setProduct: key => selected.push(key), reset() {}, rotate() {}, zoom: 1, setZoom() {}, resume() {} };
for (const product of PRODUCTS) {
  page.onProductTap({ currentTarget: { dataset: { key: product.key } } });
  assert.equal(page.data.product, product.key);
  assert.equal(page.data.productLabel, product.label);
  assert.equal(page.data.productMenuOpen, false);
}
assert.equal(selected.length, 8);
let drag;
page._viewer.rotate = (dx, dy) => { drag = [dx, dy]; };
page.onModelTouchStart({ touches: [{ clientX: 10, clientY: 20 }] });
page.onModelTouchMove({ touches: [{ clientX: 50, clientY: 45 }] });
assert.deepEqual(drag, [40, 25]);
let zoom;
page._viewer.setZoom = value => { zoom = value; };
page.onModelTouchStart({ touches: [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }] });
page.onModelTouchMove({ touches: [{ clientX: 0, clientY: 0 }, { clientX: 120, clientY: 0 }] });
assert.equal(zoom, 1.2);
page.onModelTouchEnd({ touches: [] });
assert.equal(page._gesture, null);
let appliedColor;
page._viewer.setOptions = options => { appliedColor = options.shirtColor; };
page.onShirtColorTap({ currentTarget: { dataset: { hex: '#304C70' } } });
assert.equal(page.data.shirtColor, '#304C70');
assert.equal(appliedColor, '#304C70');
page.onShirtColorInput({ detail: { value: 'c28db1' } });
page.onApplyShirtColor();
assert.equal(page.data.shirtColor, '#C28DB1');
assert.equal(page.data.shirtColorLabel, '自定义');
page.onShirtColorInput({ detail: { value: '#hello!' } });
page.onApplyShirtColor();
assert.equal(page.data.shirtColor, '#C28DB1', 'Invalid colors never reach the renderer');
assert.ok(page.data.shirtColorError);
let paused = false;
page._viewer.pause = () => { paused = true; };
page.onHide();
assert.equal(paused, true, 'Hidden pages stop drawing');

// Preserve the real order contract; the fake API only records payloads locally.
(async () => {
  page.data.authState = 'signed-out';
  await page.onSubmitOrder();
  assert.equal(created.length, 0, 'signed-out users cannot save orders');
  assert.equal(page.data.loginPromptVisible, true, 'saving requests login only after a click');
  page.onCloseLoginPrompt();
  session = {};
  page.data.authState = 'signed-in';
  for (const product of PRODUCTS.slice(0, 5)) {
    page.onProductTap({ currentTarget: { dataset: { key: product.key } } });
    await page.onSubmitOrder();
    const payload = created[created.length - 1];
    assert.equal(payload.product, product.label);
    assert.deepEqual(Object.keys(payload).sort(), ['orderNo', 'palette', 'patternId', 'patternName', 'product'].sort());
    assert.equal(payload.patternId, page.data.previewPattern.id);
  }
  const wxml = fs.readFileSync(path.join(path.dirname(workshopFile), 'workshop.wxml'), 'utf8');
  for (const match of wxml.matchAll(/(?:bind|catch)(?:tap|touchstart|touchmove|touchend|touchcancel|change|changing|input|confirm|error|webglcontextlost|webglcontextrestored)="([^"]+)"/g)) {
    assert.equal(typeof page[match[1]], 'function', match[1] + ': bound handler exists');
  }
  console.log('PASS: geometry, product switching, drag/pinch, bindings and unchanged order contract.');
})().catch(error => { console.error(error); process.exitCode = 1; });
