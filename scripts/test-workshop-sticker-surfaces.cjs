// Run: node scripts/test-workshop-sticker-surfaces.cjs. Uses actual model UVs
// and screen rays, so curved surfaces and back-face drag directions are tested.
const assert = require('node:assert/strict');
const { PRODUCTS, createModel } = require('../qianwen-decode/utils/workshop-models');
const { Workshop3D } = require('../qianwen-decode/utils/workshop-3d');
const { getPrintArea, defaultPlacement, placementRect, placementError, constrainPlacement } = require('../qianwen-decode/utils/workshop-print-layout');
let checkedCorners = 0, checkedRays = 0;
for (const product of PRODUCTS) {
  const model = createModel(product.key), area = getPrintArea(product.key);
  const viewer = Object.create(Workshop3D.prototype);
  Object.assign(viewer, { product, printArea: area, radius: model.radius, zoom: 1, pitch: 0, yaw: 0, cssWidth: 390, cssHeight: 364, canvas: { width: 780, height: 728 }, printPanels: model.meshes.filter(mesh => !!area.surfaces[mesh.name]), printSpan: area.dimensions.map(n => n * model.unitScale) });
  assert.ok(viewer.printPanels.length, product.key + ': named print panels exist');
  for (const mesh of model.meshes) if (mesh.material.print) assert.ok(area.surfaces[mesh.name], mesh.name + ': every inked panel belongs to an editable face');
  for (const face of area.faces) for (const mode of ['single', 'tile4']) {
    viewer.yaw = product.key !== 'phone' && face.key === 'back' ? Math.PI : 0;
    let current = defaultPlacement(product.key, mode);
    for (let step = 0; step < 80; step++) {
      current = constrainPlacement(product.key, mode, { x: current.x + Math.sin(step * 1.3) * 0.45, y: current.y + Math.cos(step * 1.7) * 0.45, scale: 0.30 + step % 11 * 0.13 }, current).placement;
      assert.equal(placementError(product.key, mode, current), '');
      const rect = placementRect(product.key, mode, current);
      for (const x of [rect[0], (rect[0] + rect[2]) / 2, rect[2]]) for (const y of [rect[1], (rect[1] + rect[3]) / 2, rect[3]]) {
        assert.ok(viewer.pointAtPrintUV(face.key, x, y), product.key + '/' + face.key + ': whole sticker stays on the actual surface');
        checkedCorners++;
      }
    }
    const start = defaultPlacement(product.key, mode);
    viewer.options = { tiled: mode === 'tile4', printFace: face.key, placements: { [face.key]: start } };
    for (const dx of [-0.04, 0, 0.04]) {
      const uv = [start.x + dx, start.y], point = viewer.pointAtPrintUV(face.key, ...uv);
      assert.ok(point);
      const screen = viewer.projectPrintPoint(point), recovered = viewer.pickPrintUV(face.key, ...screen);
      assert.ok(recovered && Math.hypot(recovered[0] - uv[0], recovered[1] - uv[1]) < 1e-5, product.key + ': curved-surface picking round trip');
      checkedRays++;
    }
    const left = viewer.projectPrintPoint(viewer.pointAtPrintUV(face.key, start.x - 0.01, start.y));
    const right = viewer.projectPrintPoint(viewer.pointAtPrintUV(face.key, start.x + 0.01, start.y));
    assert.ok(right[0] > left[0], product.key + '/' + face.key + ': rightward drag means rightward artwork');
    const point = viewer.pointAtPrintUV(face.key, start.x, start.y), before = viewer.projectPrintPoint(point);
    const delta = viewer.stickerDelta(4, -3);
    const after = viewer.projectPrintPoint(viewer.pointAtPrintUV(face.key, start.x + delta[0], start.y + delta[1]));
    assert.ok(Math.abs(after[0] - before[0] - 4) < 0.01 && Math.abs(after[1] - before[1] + 3) < 0.01, product.key + ': sticker tracks finger in screen space');
  }
}
const acrossCutout = constrainPlacement('fan', 'single', { x: 0.75, y: 0.3, scale: 0.3 }, { x: 0.25, y: 0.3, scale: 0.3 });
assert.equal(placementError('fan', 'single', { x: 0.75, y: 0.3, scale: 0.3 }), '');
assert.equal(acrossCutout.reason, 'cutout', 'A fast drag cannot jump through the fan cutout');
assert.ok(acrossCutout.placement.x < 0.5);
const circleLimit = constrainPlacement('coaster', 'single', { x: 0.8, y: 0.8, scale: 0.3 }, { x: 0.5, y: 0.5, scale: 0.3 });
assert.equal(circleLimit.limited, true, 'Coaster checks diagonal corners, not just its bounding square');
console.log('PASS: ' + checkedCorners + ' surface samples, ' + checkedRays + ' UV/screen ray round trips, correct back-face drag, circular corners and continuous fan-cutout collision.');
