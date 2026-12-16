// Run: node scripts/test-tshirt.cjs. No network or backend writes.
const assert = require('node:assert/strict');
const { createModel } = require('../qianwen-decode/utils/workshop-models');
const { SHIRT_COLORS } = require('../qianwen-decode/utils/workshop-tshirt');
const { ClothMotion } = require('../qianwen-decode/utils/workshop-cloth-motion');
const model = createModel('tshirt');
const find = name => { const mesh = model.meshes.find(m => m.name === name); assert.ok(mesh, name); return mesh; };
function bounds(meshes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) for (let i = 0; i < m.vertices.length; i += 8) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], m.vertices[i + axis]); max[axis] = Math.max(max[axis], m.vertices[i + axis]);
  }
  return { min, max, size: max.map((v, i) => v - min[i]) };
}
const torso = bounds([find('tshirt-front')]), garment = bounds(model.meshes.filter(m => m.material.cloth));
assert.ok(torso.size[1] / torso.size[0] > 1.5, 'Long relaxed torso rather than short/wide body');
assert.ok(garment.size[0] / torso.size[0] > 1.45 && garment.size[0] / torso.size[0] < 1.75, 'Sleeves have reference proportions');
assert.ok(garment.size[2] / garment.size[1] < 0.06, 'Fabric is thin in proportion to its length');
const frontNeck = bounds([find('tshirt-front-collar')]), backNeck = bounds([find('tshirt-back-collar')]);
assert.ok(backNeck.min[1] - frontNeck.min[1] > 0.12, 'Rear neckline visibly higher than the front');
assert.ok(find('tshirt-inner-neck-facing').material.tone < find('tshirt-front-collar').material.tone, 'Rear neckline has contrasting inner facing');
for (const name of ['tshirt-wood-hanger', 'tshirt-hanger-hook']) assert.ok(!find(name).material.cloth && !find(name).material.tint, 'Hanger stays rigid and keeps its own color');
for (const name of ['tshirt-armhole-seams', 'tshirt-stitches', 'tshirt-cuff-hems', 'tshirt-bottom-hem', 'tshirt-side-seams']) assert.ok(find(name).material.cloth && find(name).material.tint, 'Details follow cloth motion/color');
assert.ok(model.cloth.anchor > torso.max[1] - 0.02 && model.cloth.length > torso.size[1] * 0.95);
assert.ok(SHIRT_COLORS.every(c => /^#[A-F0-9]{6}$/.test(c.hex)));

const results = [];
for (const hz of [30, 60, 120]) {
  const motion = new ClothMotion(0, 0);
  motion.impulse(50, -20);
  for (let i = 0; i < hz / 2; i++) motion.step(1 / hz, 0.15, 0.60);
  results.push([motion.x, motion.y, motion.pitch, motion.yaw]);
  let maxDelta = 0, previous = motion.x;
  for (let i = 0; i < hz * 4; i++) {
    motion.step(1 / hz, 0.15, 0.60);
    maxDelta = Math.max(maxDelta, Math.abs(motion.x - previous)); previous = motion.x;
    assert.ok(Number.isFinite(motion.x) && Math.abs(motion.x) <= 0.5);
  }
  assert.ok(maxDelta < 0.02, 'Release settles without position jumps');
  assert.equal(motion.x, 0); assert.equal(motion.y, 0);
  assert.equal(motion.step(1 / hz, 0.15, 0.60), false, 'Idle animation stops');
}
for (let i = 1; i < results.length; i++) for (let j = 0; j < results[i].length; j++) assert.ok(Math.abs(results[0][j] - results[i][j]) < 0.0001, '30/60/120 Hz behavior remains consistent');
const wrapped = new ClothMotion(0, 6.25); wrapped.step(1 / 60, 0, 0.03);
assert.ok(wrapped.yaw > 6.25 && wrapped.yaw < 6.32, 'Rotation crosses 360 degrees by the short route');
wrapped.impulse(100000, -100000); wrapped.step(4, 0, 0.03);
assert.ok(Math.abs(wrapped.x) < 0.2 && Math.abs(wrapped.y) < 0.2, 'Long frame times and extreme input remain bounded');
console.log('PASS: garment proportions, thin panels, front/back neckline, sewn details, hanger and stable damped motion at 30/60/120 Hz.');
