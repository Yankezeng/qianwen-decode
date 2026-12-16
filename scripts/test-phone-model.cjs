// Phone regression checks: visible hardware, real port cavities and decal fit.
// Run: node scripts/test-phone-model.cjs
const assert = require('node:assert/strict');
const { createModel } = require('../qianwen-decode/utils/workshop-models');
const model = createModel('phone');
function mesh(name) {
  const result = model.meshes.find(p => p.name === name);
  assert.ok(result, 'Missing phone detail: ' + name);
  return result;
}
function bounds(part) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < part.vertices.length; i += 8) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], part.vertices[i + axis]);
      max[axis] = Math.max(max[axis], part.vertices[i + axis]);
    }
  }
  return { min, max, size: max.map((v, i) => v - min[i]) };
}

const keys = ['phone-power-key', 'phone-volume-up-key', 'phone-volume-down-key'].map(name => bounds(mesh(name)));
assert.equal(model.meshes.filter(p => /-key$/.test(p.name || '')).length, 3);
assert.ok(keys[0].size[1] > keys[1].size[1] * 1.5, 'Power key is visibly longer');
assert.ok(Math.abs(keys[1].size[1] - keys[2].size[1]) < 0.00001);
assert.ok(keys[0].min[0] > 0 && keys[1].max[0] < 0 && keys[2].max[0] < 0, 'Power/volume keys on opposite sides');
assert.ok(keys[1].min[1] > keys[2].max[1], 'Volume keys remain separate');

const back = bounds(mesh('phone-back')), screen = bounds(mesh('phone-screen'));
const camera = bounds(mesh('phone-front-camera'));
assert.ok(mesh('phone-screen').material.color.every(c => c < 0.05), 'Screen is black/off');
assert.equal(mesh('phone-screen').material.print, false);
assert.ok(screen.max[2] < back.min[2] && camera.max[2] < screen.min[2]);
assert.ok(Math.abs(camera.min[0] + camera.max[0]) < 0.00001, 'Selfie camera is horizontally centered');
assert.ok(camera.min[1] > screen.min[1] + screen.size[1] * 0.9, 'Selfie camera sits near the top');

const island = bounds(mesh('phone-rear-camera-island'));
const p = model.product;
for (const scale of [0.65, 0.92, 1.25]) {
  const width = back.size[0] * p.coverage[0] * scale;
  const height = back.size[1] * p.coverage[1] * scale;
  const centerX = back.min[0] + p.center[0] * back.size[0];
  const centerY = back.min[1] + p.center[1] * back.size[1];
  assert.ok(Math.abs(width - height) < 0.001, 'Single decal keeps square proportions');
  assert.ok(centerX - width / 2 > back.min[0] && centerX + width / 2 < back.max[0], 'Sticker side edges fit');
  assert.ok(centerY - height / 2 > back.min[1] + back.size[1] * 0.1, 'Sticker clears rounded bottom corners');
  assert.ok(centerY + height / 2 < island.min[1] - 0.08, 'Entire top border clears camera island');
}

// Ray-plane triangle coverage detects accidental solid polygons over openings.
function covers(part, x, y, z, planeAxis, epsilon = 0.00001) {
  const axes = [0, 1, 2].filter(axis => axis !== planeAxis);
  const target = [x, y, z];
  const v = part.vertices;
  function cross(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  for (let i = 0; i < v.length; i += 24) {
    const triangle = [0, 8, 16].map(offset => Array.from(v.slice(i + offset, i + offset + 3)));
    if (!triangle.every(p => Math.abs(p[planeAxis] - target[planeAxis]) < epsilon)) continue;
    const points = triangle.map(p => axes.map(axis => p[axis]));
    if (Math.abs(cross(...points)) < 0.000000001) continue;
    const t = axes.map(axis => target[axis]);
    const c = [cross(points[0], points[1], t), cross(points[1], points[2], t), cross(points[2], points[0], t)];
    if (c.every(value => value >= -0.0000000001) || c.every(value => value <= 0.0000000001)) return true;
  }
  return false;
}
const frame = mesh('phone-frame');
const normalized = bounds(frame);
const factor = normalized.size[1] / 2.36;
// Geometry is normalized around all detail meshes; infer z offset from rear face.
const offsetZ = back.min[2] - 0.09 * factor;
const bottom = -1.18 * factor;
const portZ = -0.005 * factor + offsetZ;
const walls = bounds(mesh('phone-port-walls'));
assert.ok(walls.min[1] < bottom + 0.00001 && walls.max[1] > bottom + 0.025, 'Ports have physical inset walls');
for (const x of [0, -0.21, -0.253, -0.296, -0.339, -0.382, 0.21, 0.253, 0.296, 0.339, 0.382]) {
  assert.equal(covers(frame, x * factor, bottom, portZ, 1), false, 'No solid face across opening at x=' + x);
}
assert.equal(covers(frame, 0.15 * factor, bottom, portZ, 1), true, 'Solid frame remains between apertures');
mesh('phone-usb-c-tongue');
mesh('phone-usb-contacts');
mesh('phone-antenna-bands');
mesh('phone-sim-tray');
console.log('PASS: three keys, black screen, centered selfie camera, recessed ports and uncropped square decal at 65–125%.');
