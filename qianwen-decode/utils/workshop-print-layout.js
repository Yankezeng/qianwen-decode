// UV-space print limits shared by gestures and the GPU. Coordinates increase
// left-to-right and bottom-to-top on the face currently being edited.
const AREAS = {
  phone: {
    title: '壳背贴纸', faces: [{ key: 'back', label: '壳背' }],
    surfaces: { 'phone-back': 'back' }, dimensions: [1.16, 2.32],
    bounds: [0.055, 0.065, 0.945, 0.945],
    // Camera island plus a small clearance, in rear-panel UV coordinates.
    exclude: [0.015, 0.650, 0.560, 0.985],
    single: { center: [0.5, 0.36], coverage: [0.70, 0.35], scale: 0.92 },
    tile4: { center: [0.5, 0.35], coverage: [0.86, 0.55], scale: 1 },
    hint: '仅限壳背可印区域，避开摄像头和壳体边缘',
  },
  tshirt: {
    title: '衣身贴纸', faces: [{ key: 'front', label: '正面' }, { key: 'back', label: '后背' }],
    surfaces: { 'tshirt-front': 'front', 'tshirt-back': 'back' }, dimensions: [1.4, 2.4],
    bounds: [0.11, 0.08, 0.89, 0.84],
    exclude: null,
    single: { center: [0.5, 0.61], coverage: [0.58, 0.34], scale: 0.92 },
    tile4: { center: [0.5, 0.46], coverage: [0.76, 0.73], scale: 1 },
    hint: '仅限胸腹与后背，袖子、领口和衣摆留白',
  },
  pillow: {
    title: '抱枕贴纸', faces: [{ key: 'front', label: '正面' }, { key: 'back', label: '背面' }],
    surfaces: { 'pillow-front': 'front', 'pillow-back': 'back' }, dimensions: [2, 2],
    bounds: [0.055, 0.055, 0.945, 0.945],
    single: { center: [0.5, 0.5], coverage: [0.82, 0.82], scale: 0.92 },
    tile4: { center: [0.5, 0.5], coverage: [0.86, 0.86], scale: 1 },
    hint: '仅限正反面布面，避开四周包边与侧面',
  },
  fan: {
    title: '扇面贴纸', faces: [{ key: 'front', label: '正面' }, { key: 'back', label: '背面' }],
    surfaces: { 'fan-front': 'front', 'fan-back': 'back' }, dimensions: [4.36, 2.18],
    bounds: [0.025, 0.10, 0.975, 0.975],
    shape: { kind: 'fan', radius: 0.975, inner: 0.385, halfAngle: Math.PI * 0.414 },
    single: { center: [0.5, 0.65], coverage: [0.22, 0.44], scale: 0.92 },
    tile4: { center: [0.5, 0.625], coverage: [0.50, 0.36], scale: 1 },
    hint: '沿弧形扇纸调整，避开顶部细边、底部镂空和扇骨',
  },
  coaster: {
    title: '杯垫贴纸', faces: [{ key: 'front', label: '顶面' }],
    surfaces: { 'coaster-top': 'front' }, dimensions: [1.96, 1.96],
    bounds: [0.035, 0.035, 0.965, 0.965],
    shape: { kind: 'circle', radius: 0.465 },
    single: { center: [0.5, 0.5], coverage: [0.64, 0.64], scale: 0.92 },
    tile4: { center: [0.5, 0.5], coverage: [0.64, 0.64], scale: 1 },
    hint: '仅限圆形顶面，贴纸四角也需留在圆边以内',
  },
  cup: {
    title: '杯身贴纸', faces: [{ key: 'front', label: '杯身' }],
    surfaces: { 'cup-body': 'front' }, dimensions: [Math.PI * 2 * 0.72, 1.86],
    bounds: [0.285, 0.075, 0.710, 0.925],
    single: { center: [0.5, 0.5], coverage: [0.25, 0.60], scale: 0.92 },
    tile4: { center: [0.5, 0.5], coverage: [0.39, 0.80], scale: 1 },
    hint: '沿杯身外壁移动，避开杯口、杯底、杯把及连接处',
  },
  bag: {
    title: '袋身贴纸', faces: [{ key: 'front', label: '正面' }, { key: 'back', label: '背面' }],
    surfaces: { 'bag-front': 'front', 'bag-back': 'back' }, dimensions: [2, 1.5],
    bounds: [0.055, 0.06, 0.945, 0.85],
    single: { center: [0.5, 0.455], coverage: [0.54, 0.72], scale: 0.92 },
    tile4: { center: [0.5, 0.455], coverage: [0.85, 0.75], scale: 1 },
    hint: '仅限正反面袋身，袋口缝线、加固片、侧面和提带留白',
  },
  scarf: {
    title: '丝巾贴纸', faces: [{ key: 'front', label: '正面' }, { key: 'back', label: '背面' }],
    surfaces: { 'scarf-front': 'front', 'scarf-back': 'back' }, dimensions: [2.15, 2.15],
    bounds: [0.04, 0.04, 0.96, 0.96],
    single: { center: [0.5, 0.5], coverage: [0.84, 0.84], scale: 0.92 },
    tile4: { center: [0.5, 0.5], coverage: [0.88, 0.88], scale: 1 },
    hint: '避开四周卷边；编辑时暂停飘动，完成后恢复',
  },
};

function getPrintArea(product) { return AREAS[product] || null; }
function getPrintLayout(product, mode) {
  const area = getPrintArea(product);
  return area ? area[mode === 'tile4' ? 'tile4' : 'single'] : null;
}
function defaultPlacement(product, mode) {
  const layout = getPrintLayout(product, mode);
  return { x: layout.center[0], y: layout.center[1], scale: layout.scale };
}
function placementRect(product, mode, placement) {
  const coverage = getPrintLayout(product, mode).coverage;
  const w = coverage[0] * placement.scale / 2, h = coverage[1] * placement.scale / 2;
  return [placement.x - w, placement.y - h, placement.x + w, placement.y + h];
}
function placementError(product, mode, placement) {
  if (![placement.x, placement.y, placement.scale].every(Number.isFinite) || placement.scale < 0.30 - 1e-8 || placement.scale > 1.60 + 1e-8) return 'size';
  const area = getPrintArea(product), rect = placementRect(product, mode, placement), b = area.bounds, epsilon = 1e-7;
  if (rect[0] < b[0] - epsilon || rect[1] < b[1] - epsilon || rect[2] > b[2] + epsilon || rect[3] > b[3] + epsilon) return 'edge';
  const e = area.exclude;
  if (e && rect[0] < e[2] - epsilon && rect[2] > e[0] + epsilon && rect[1] < e[3] - epsilon && rect[3] > e[1] + epsilon) return 'camera';
  if (area.shape) {
    const q = shapeRect(area.shape, rect), s = area.shape;
    for (const x of [q[0], q[2]]) for (const y of [q[1], q[3]]) {
      if (x * x + y * y > s.radius * s.radius + epsilon) return 'edge';
      if (s.kind === 'fan' && y < Math.abs(x) / Math.tan(s.halfAngle) - epsilon) return 'edge';
    }
    if (s.kind === 'fan' && closestRadiusSquared(q) < s.inner * s.inner - epsilon) return 'cutout';
  }
  return '';
}
function shapeRect(shape, rect) {
  return shape.kind === 'fan' ? [(rect[0] - 0.5) * 2, rect[1], (rect[2] - 0.5) * 2, rect[3]]
    : [rect[0] - 0.5, rect[1] - 0.5, rect[2] - 0.5, rect[3] - 0.5];
}
function closestRadiusSquared(rect) {
  const x = rect[0] > 0 ? rect[0] : rect[2] < 0 ? rect[2] : 0;
  const y = rect[1] > 0 ? rect[1] : rect[3] < 0 ? rect[3] : 0;
  return x * x + y * y;
}
function constrainPlacement(product, mode, candidate, previous) {
  const start = previous && !placementError(product, mode, previous) ? previous : defaultPlacement(product, mode);
  const target = {
    x: Number.isFinite(candidate.x) ? candidate.x : start.x,
    y: Number.isFinite(candidate.y) ? candidate.y : start.y,
    scale: Math.max(0.30, Math.min(1.60, Number.isFinite(candidate.scale) ? candidate.scale : start.scale)),
  };
  function at(t) { return { x: start.x + (target.x - start.x) * t, y: start.y + (target.y - start.y) * t, scale: start.scale + (target.scale - start.scale) * t }; }
  // Solve the continuous sweep, not just the endpoint. Linear movement and
  // scaling make all four rectangle edges linear in t, so even a very large
  // gesture cannot jump through the camera between sampled positions.
  const area = getPrintArea(product), from = placementRect(product, mode, start), to = placementRect(product, mode, target);
  let limit = 1, reason = candidate.scale !== target.scale ? 'size' : '';
  for (let i = 0; i < 4; i++) {
    const sign = i < 2 ? 1 : -1;
    const a = (from[i] - area.bounds[i]) * sign, b = (to[i] - area.bounds[i]) * sign;
    if (b < 0 && b < a) {
      const crossing = Math.max(0, a / (a - b));
      if (crossing < limit) { limit = crossing; reason = 'edge'; }
    }
  }
  if (area.exclude) {
    const e = area.exclude;
    const distances = rect => [e[2] - rect[0], rect[2] - e[0], e[3] - rect[1], rect[3] - e[1]];
    const first = distances(from), last = distances(to);
    let enter = 0, exit = 1;
    for (let i = 0; i < 4; i++) {
      const delta = last[i] - first[i];
      if (Math.abs(delta) < 1e-12) { if (first[i] <= 0) exit = -1; }
      else if (delta > 0) enter = Math.max(enter, -first[i] / delta);
      else exit = Math.min(exit, -first[i] / delta);
    }
    if (enter < exit && enter < limit && exit > 0) { limit = Math.max(0, enter); reason = 'camera'; }
  }
  if (area.shape) {
    const shape = area.shape, a = shapeRect(shape, from), b = shapeRect(shape, to);
    function rectAt(t) { return a.map(function (value, i) { return value + (b[i] - value) * t; }); }
    // Outer circles and the fan's straight edges are convex constraints.
    // Restrict each moving corner, including scaling, to its first contact.
    for (const ix of [0, 2]) for (const iy of [1, 3]) {
      const outside = function (t) {
        const q = rectAt(t);
        return q[ix] * q[ix] + q[iy] * q[iy] > shape.radius * shape.radius;
      };
      if (outside(limit)) {
        let low = 0, high = limit;
        for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (outside(mid)) high = mid; else low = mid; }
        limit = low; reason = 'edge';
      }
      if (shape.kind === 'fan') {
        for (const sign of [-1, 1]) {
          const first = a[iy] - sign * a[ix] / Math.tan(shape.halfAngle);
          const last = b[iy] - sign * b[ix] / Math.tan(shape.halfAngle);
          if (last < 0 && last < first) { const crossing = Math.max(0, first / (first - last)); if (crossing < limit) { limit = crossing; reason = 'edge'; } }
        }
      }
    }
    if (shape.kind === 'fan') {
      // The lower cutout is non-convex: checking only a drag's destination can
      // skip over it. Between axis crossings the nearest rectangle point moves
      // linearly, so its squared radius is a quadratic with an exact minimum.
      const cuts = [0, limit];
      for (let i = 0; i < 4; i++) { const t = -a[i] / (b[i] - a[i]); if (t > 0 && t < limit) cuts.push(t); }
      cuts.sort(function (x, y) { return x - y; });
      for (let i = 0; i < cuts.length - 1; i++) {
        const low = cuts[i], high = Math.min(limit, cuts[i + 1]);
        if (low >= high) continue;
        const middle = rectAt((low + high) / 2);
        const ix = middle[0] > 0 ? 0 : middle[2] < 0 ? 2 : -1;
        const iy = middle[1] > 0 ? 1 : middle[3] < 0 ? 3 : -1;
        const x = ix < 0 ? 0 : a[ix], dx = ix < 0 ? 0 : b[ix] - a[ix];
        const y = iy < 0 ? 0 : a[iy], dy = iy < 0 ? 0 : b[iy] - a[iy];
        const speed = dx * dx + dy * dy;
        const minimum = speed > 1e-14 ? Math.max(low, Math.min(high, -(x * dx + y * dy) / speed)) : low;
        if (closestRadiusSquared(rectAt(minimum)) < shape.inner * shape.inner - 1e-12) {
          let left = low, right = minimum;
          for (let j = 0; j < 40; j++) { const mid = (left + right) / 2; if (closestRadiusSquared(rectAt(mid)) < shape.inner * shape.inner) right = mid; else left = mid; }
          limit = left; reason = 'cutout'; break;
        }
      }
    }
  }
  return { placement: at(limit), limited: limit < 1 || candidate.scale !== target.scale, reason: reason };
}

module.exports = { getPrintArea: getPrintArea, getPrintLayout: getPrintLayout, defaultPlacement: defaultPlacement, placementRect: placementRect, placementError: placementError, constrainPlacement: constrainPlacement };
