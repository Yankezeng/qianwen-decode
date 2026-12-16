// Run: node scripts/test-workshop-accessories.cjs. No downloads or cloud writes.
const assert = require('node:assert/strict');
const { createModel } = require('../qianwen-decode/utils/workshop-models');
const { ScarfMotion } = require('../qianwen-decode/utils/workshop-cloth-motion');
function find(model, name) { const mesh = model.meshes.find(p => p.name === name); assert.ok(mesh, name); return mesh; }
function positions(mesh) {
  const result = [];
  for (let i = 0; i < mesh.vertices.length; i += 8) result.push(Array.from(mesh.vertices.slice(i, i + 3)));
  return result;
}
function bounds(mesh) {
  const points = positions(mesh);
  const min = [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis])));
  const max = [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis])));
  return { min, max, size: max.map((n, i) => n - min[i]) };
}

const cup = createModel('cup'), body = find(cup, 'cup-body'), handle = find(cup, 'cup-handle');
const bb = bounds(body), factor = bb.size[1] / 1.86;
const cx = (bb.min[0] + bb.max[0]) / 2, cz = (bb.min[2] + bb.max[2]) / 2, offsetY = bb.min[1] + 0.92 * factor;
const local = p => [(p[0] - cx) / factor, (p[1] - offsetY) / factor, (p[2] - cz) / factor];
const radius = y => 0.49 + 0.26 * (1 - Math.pow(1 - Math.max(0, Math.min(1, (y + 0.92) / 1.86)), 2.8));
const handleSamples = positions(handle);
for (let i = 0; i < handle.vertices.length; i += 24) handleSamples.push([0, 1, 2].map(axis => (handle.vertices[i + axis] + handle.vertices[i + axis + 8] + handle.vertices[i + axis + 16]) / 3));
let upperJoint = false, lowerJoint = false;
for (const point of handleSamples) {
  const [x, y, z] = local(point), radial = Math.hypot(x, z);
  assert.ok(radial - (radius(y) - 0.06) > 0.012, 'Every handle sample stays outside the inner cup wall');
  if (radial < radius(y) && y > 0.52 && y < 0.73) upperJoint = true;
  if (radial < radius(y) && y < -0.55 && y > -0.73) lowerJoint = true;
}
assert.ok(upperJoint && lowerJoint, 'Both handle roots intersect the outer wall, without a floating joint');
const bodyPoints = positions(body).map(local);
const bottomR = Math.max(...bodyPoints.filter(p => p[1] < -0.90).map(p => Math.hypot(p[0], p[2])));
const topR = Math.max(...bodyPoints.filter(p => p[1] > 0.92).map(p => Math.hypot(p[0], p[2])));
assert.ok(topR / bottomR > 1.45 && topR / bottomR < 1.65, 'Cup tapers to a smaller rounded base');
const interior = bounds(find(cup, 'cup-interior'));
assert.ok(interior.min[1] > bb.min[1] + 0.12 * factor, 'Cup has a recessed interior floor, rather than a through-hole');
assert.ok(bounds(find(cup, 'cup-rounded-lip')).max[1] > bb.max[1]);
assert.equal(handle.material.print, false, 'Handle retains clean white glaze');

const bag = createModel('bag'), bagFront = bounds(find(bag, 'bag-front'));
assert.ok(bagFront.size[0] / bagFront.size[1] > 1.25, 'Canvas bag has the wide rectangular reference proportions');
const bagScale = bagFront.size[1] / 1.5, bagX = (bagFront.min[0] + bagFront.max[0]) / 2;
const bagY = bagFront.min[1] + bagScale;
const straps = positions(find(bag, 'bag-flat-handles')).map(p => [(p[0] - bagX) / bagScale, (p[1] - bagY) / bagScale, p[2] / bagScale]);
const leg = straps.filter(p => p[0] < 0 && p[1] > 0.7 && p[1] < 1.2 && p[2] > 0);
const legWidth = Math.max(...leg.map(p => p[0])) - Math.min(...leg.map(p => p[0]));
const legThickness = Math.max(...leg.map(p => p[2])) - Math.min(...leg.map(p => p[2]));
assert.ok(legWidth > legThickness * 6, 'Handle has a broad, flat woven cross-section rather than round rope');
assert.ok(straps.some(p => p[2] > 0) && straps.some(p => p[2] < 0), 'Separate front and rear handles');
assert.ok(find(bag, 'bag-stitching').vertices.length > 0);
for (const name of ['bag-mouth-hem', 'bag-inner-facing', 'bag-handle-reinforcement']) assert.equal(find(bag, name).material.print, false, name + ': construction details stay unprinted');
// No top-facing triangle bridges the center of the open mouth.
const mouthY = bagY + 0.5 * bagScale;
for (const mesh of bag.meshes) for (let i = 0; i < mesh.vertices.length; i += 24) {
  const tri = [0, 8, 16].map(offset => Array.from(mesh.vertices.slice(i + offset, i + offset + 3)));
  if (!tri.every(p => Math.abs(p[1] - mouthY) < 0.001 * bagScale)) continue;
  assert.ok(!(Math.min(...tri.map(p => p[2])) < -0.05 * bagScale && Math.max(...tri.map(p => p[2])) > 0.05 * bagScale), 'Bag mouth remains open between front and rear panels');
}

const scarf = createModel('scarf');
assert.equal(scarf.cloth.kind, 'scarf');
for (const mesh of scarf.meshes) {
  assert.ok(mesh.material.color.every(c => c >= 0.94), 'Silk body and rolled hem are white');
  assert.ok(mesh.material.cloth && mesh.material.flutter && mesh.material.satin, 'All silk surfaces share flutter and satin finish');
  assert.ok(!mesh.material.tint, 'T-shirt color does not recolor the scarf');
}
assert.equal(find(scarf, 'scarf-rolled-hem').material.print, false);
const frontSilk = find(scarf, 'scarf-front');
const frontScarf = bounds(frontSilk), backScarf = bounds(find(scarf, 'scarf-back'));
assert.ok(frontScarf.min[2] > backScarf.min[2], 'Silk has separate thin front and back surfaces');
// Keep shallow, predominantly downward folds: a crosswise wave grid makes
// the scarf read as a padded or rigid sheet instead of draped silk.
const foldDepth = frontScarf.size[2] / frontScarf.size[0];
assert.ok(foldDepth > 0.02 && foldDepth < 0.07, 'Silk retains visible folds without deep corrugations');
let acrossSlope = 0, downSlope = 0;
for (let i = 0; i < frontSilk.vertices.length; i += 8) {
  assert.ok(frontSilk.vertices[i + 5] > 0.85, 'Silk folds have gently changing slopes, without sharp creases');
  acrossSlope += frontSilk.vertices[i + 3] ** 2;
  downSlope += frontSilk.vertices[i + 4] ** 2;
}
assert.ok(acrossSlope > downSlope * 6, 'Long gravity folds dominate over transverse quilting');
const timings = [];
for (const hz of [30, 60, 120]) {
  const motion = new ScarfMotion(0, 0);
  motion.impulse(40, -25);
  for (let i = 0; i < hz * 5; i++) {
    const phase = motion.phase;
    assert.equal(motion.step(1 / hz, 0.12, 0.42), true, 'Visible silk keeps a gentle ambient breeze');
    assert.ok(motion.phase > phase && motion.phase - phase < 0.06, 'Silk phase stays continuous as the drag settles');
    assert.ok(Number.isFinite(motion.x) && Math.abs(motion.x) <= 0.5 && Math.abs(motion.y) <= 0.45);
  }
  assert.equal(motion.x, 0); assert.equal(motion.y, 0);
  timings.push(motion.phase);
}
assert.ok(timings.every(phase => Math.abs(phase - timings[0]) < 1e-6), 'Breeze speed is consistent at 30/60/120 Hz');
console.log('PASS: ' + handleSamples.length + ' handle samples clear the cup cavity; connected roots, tapered cup, open bag mouth, flat straps, seams and continuous white-silk flutter.');
