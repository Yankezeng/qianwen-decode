// Run: node scripts/test-fan-model.cjs. Verifies the sealed paper shell and
// checks rib occlusion and complete artwork coverage against actual triangles.
const assert = require('node:assert/strict');
const { createModel } = require('../qianwen-decode/utils/workshop-models');
const model = createModel('fan');
const find = name => { const mesh = model.meshes.find(item => item.name === name); assert.ok(mesh, name); return mesh; };
const front = find('fan-front'), back = find('fan-back'), edges = find('fan-sealed-edges');
const ribs = find('fan-internal-ribs');
const exposed = find('fan-exposed-ribs'), guards = find('fan-guard-ribs'), pivot = find('fan-pivot');
function triangles(mesh) {
  const result = [];
  for (let i = 0; i < mesh.vertices.length; i += 24) result.push([0, 8, 16].map(offset => Array.from(mesh.vertices.slice(i + offset, i + offset + 3))));
  return result;
}
const skins = triangles(front).concat(triangles(back), triangles(edges));
const edgeCounts = new Map();
const key = point => point.map(value => Math.round(value * 1000000)).join(',');
for (const triangle of skins) {
  for (let i = 0; i < 3; i++) {
    const edge = [key(triangle[i]), key(triangle[(i + 1) % 3])].sort().join('|');
    edgeCounts.set(edge, (edgeCounts.get(edge) || 0) + 1);
  }
}
for (const [edge, count] of edgeCounts) assert.equal(count, 2, 'Paper edge is watertight: ' + edge);

function zAt(triangles, x, y) {
  for (const [a, b, c] of triangles) {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) return a[2] * u + b[2] * v + c[2] * (1 - u - v);
  }
  return null;
}
const frontTriangles = triangles(front), backTriangles = triangles(back);
const positions = new Map();
for (let i = 0; i < ribs.vertices.length; i += 8) {
  const p = Array.from(ribs.vertices.slice(i, i + 3)); positions.set(key(p), p);
}
for (const [a, b, c] of triangles(ribs)) {
  const p = a.map((value, i) => (value + b[i] + c[i]) / 3);
  positions.set(key(p), p);
}
for (const [x, y, z] of positions.values()) {
  const frontZ = zAt(frontTriangles, x, y), backZ = zAt(backTriangles, x, y);
  assert.ok(frontZ !== null && backZ !== null, 'Rib ends/sides remain within the paper outline');
  assert.ok(frontZ - z > 0.003 && z - backZ > 0.003, 'Each rib stays inside both paper surfaces with clearance');
}
assert.equal(edges.material.print, false, 'Sealed rim uses paper material');
assert.equal(ribs.material.internal, true, 'Enclosed ribs are omitted from visible surface rendering');
function points(mesh) {
  const result = [];
  for (let i = 0; i < mesh.vertices.length; i += 8) result.push(Array.from(mesh.vertices.slice(i, i + 3)));
  return result;
}
const pivotPoints = points(pivot), pivotY = (Math.min(...pivotPoints.map(p => p[1])) + Math.max(...pivotPoints.map(p => p[1]))) / 2;
const radial = p => Math.hypot(p[0], p[1] - pivotY);
const paperRadii = points(front).map(radial), innerRadius = Math.min(...paperRadii), outerRadius = Math.max(...paperRadii);
assert.ok(innerRadius / outerRadius > 0.30 && innerRadius / outerRadius < 0.42, 'Paper leaves a small open sector above the pivot');
for (const mesh of [exposed, guards]) {
  assert.equal(mesh.material.print, false);
  assert.ok(!mesh.material.internal, 'Lower skeleton is actually visible');
  const radii = points(mesh).map(radial);
  assert.ok(Math.min(...radii) < outerRadius * 0.04, 'Ribs converge neatly at the pivot');
  assert.ok(Math.max(...radii) > innerRadius && Math.max(...radii) < innerRadius * 1.04, 'Lower ribs join the inner paper arc without sticking through the upper fan');
}
const trim = find('fan-top-binding'), trimRadii = points(trim).map(radial);
assert.equal(trim.material.print, false);
assert.ok(Math.max(...trimRadii) - Math.min(...trimRadii) < outerRadius * 0.012, 'Top binding remains a fine line');
for (const name of ['fan-pendant-cord', 'fan-jade-beads', 'fan-pendant-hardware', 'fan-tassel-core', 'fan-tassel-fibers', 'fan-tassel-highlights']) {
  const mesh = find(name);
  assert.equal(mesh.material.print, false, name + ': artwork stays on the paper');
  assert.ok(!mesh.material.internal);
}
const tasselPoints = points(find('fan-tassel-fibers'));
assert.ok(Math.max(...tasselPoints.map(p => p[1])) < pivotY, 'Pendant hangs below the pivot');
assert.ok(Math.min(...tasselPoints.map(p => p[1])) < pivotY - outerRadius * 0.46, 'Tassel has visible hanging length');

// Every point of the texture rectangle must land on BOTH paper skins, even
// at the largest slider value. Opaque corner pixels must never be cropped.
function uvTriangles(mesh) {
  const result = [];
  for (let i = 0; i < mesh.vertices.length; i += 24) {
    result.push([0, 8, 16].map(offset => [mesh.vertices[i + offset + 6], mesh.vertices[i + offset + 7], 1]));
  }
  return result;
}
const frontUV = uvTriangles(front), backUV = uvTriangles(back);
assert.equal(model.product.coverage[0] * 2, model.product.coverage[1], 'Square artwork retains its original aspect ratio');
for (const scale of [0.65, 0.92, 1.25]) {
  for (let y = 0; y <= 10; y++) for (let x = 0; x <= 10; x++) {
    const u = model.product.center[0] + (x / 10 - 0.5) * model.product.coverage[0] * scale;
    const v = model.product.center[1] + (y / 10 - 0.5) * model.product.coverage[1] * scale;
    assert.ok(zAt(frontUV, u, v) !== null && zAt(backUV, u, v) !== null, 'Complete print lies inside the paper at scale ' + scale);
  }
}
assert.equal(model.product.boundedPrint, true, 'Tiled artwork uses the same complete, inset print layout');
console.log('PASS: sealed paper shell, ' + positions.size + ' enclosed upper-rib samples, exposed lower skeleton, fine rim, detailed pendant and uncropped print at 65–125%.');
