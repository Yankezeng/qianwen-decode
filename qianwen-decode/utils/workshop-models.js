// Procedural product geometry. No downloaded models or runtime npm dependency.
// All meshes use position / normal / UV, and are centered before camera fitting.
const { createTshirt } = require('./workshop-tshirt');
const PRODUCTS = [
  // A square decal below the camera island, with clearance even at 125%.
  { key: 'phone', label: '手机壳', sub: '圆角壳体 · 镜头细节', material: '细磨砂保护壳', pose: [-0.16, -0.38], coverage: [0.70, 0.35], center: [0.5, 0.36] },
  { key: 'tshirt', label: 'T恤', sub: '衣架悬挂 · 柔软棉布', material: '轻柔棉布 / 木质衣架', pose: [-0.025, -0.16], coverage: [0.58, 0.34], center: [0.5, 0.61] },
  { key: 'pillow', label: '抱枕', sub: '饱满软垫 · 双面织印', material: '棉麻织物', pose: [-0.12, -0.35], coverage: [0.90, 0.90] },
  // Fan UV spans twice as much width as height: a 1:2 UV rectangle keeps
  // square artwork undistorted while fitting between both curved paper rims.
  { key: 'fan', label: '折扇', sub: '镂空扇骨 · 玉珠流苏', material: '纸质扇面 / 竹骨 / 玉珠流苏', pose: [-0.06, -0.16], coverage: [0.22, 0.44], center: [0.5, 0.65], boundedPrint: true },
  { key: 'coaster', label: '杯垫', sub: '圆形印面 · 软木底层', material: '陶瓷釉面 / 软木', pose: [-0.42, -0.24], coverage: [0.92, 0.92] },
  { key: 'cup', label: '陶瓷杯', sub: '圆润收底 · 弧形杯把', material: '温润白瓷', pose: [0.40, -0.25], coverage: [0.44, 0.75] },
  { key: 'bag', label: '帆布袋', sub: '扁平织带 · 袋口明线', material: '细织帆布 / 双排缝线', pose: [-0.08, -0.28], coverage: [0.72, 0.70] },
  { key: 'scarf', label: '丝巾', sub: '月白丝缎 · 轻柔飘动', material: '白色丝缎 / 手卷细边', pose: [-0.16, -0.26], coverage: [0.92, 0.92] },
];

const MAT = {
  shell: { color: [0.95, 0.93, 0.88], print: true, gloss: 0.30, grain: 0.04 },
  cotton: { color: [0.96, 0.94, 0.88], print: true, gloss: 0.04, grain: 0.28 },
  ceramic: { color: [0.96, 0.95, 0.91], print: true, gloss: 0.60, grain: 0.01 },
  paper: { color: [0.96, 0.93, 0.84], print: true, gloss: 0.05, grain: 0.12 },
  silk: { color: [0.95, 0.94, 0.89], print: true, gloss: 0.32, grain: 0.10 },
  ivory: { color: [0.88, 0.86, 0.80], print: false, gloss: 0.32, grain: 0.02 },
  seam: { color: [0.73, 0.69, 0.59], print: false, gloss: 0.04, grain: 0.14 },
  wood: { color: [0.65, 0.43, 0.22], print: false, gloss: 0.15, grain: 0.16 },
  cork: { color: [0.57, 0.37, 0.20], print: false, gloss: 0.02, grain: 0.40 },
  metal: { color: [0.64, 0.68, 0.71], print: false, gloss: 0.70, grain: 0.0 },
  lens: { color: [0.045, 0.075, 0.105], print: false, gloss: 0.92, grain: 0.0 },
};

function normal(a, b, c) {
  const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const length = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
  return n.map(function (v) { return v / length; });
}

function part(material) { return { material: MAT[material], vertices: [] }; }

function vertex(mesh, p, n, uv) {
  mesh.vertices.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
}

function triangle(mesh, a, b, c, uvs) {
  const n = normal(a, b, c);
  [a, b, c].forEach(function (p, i) { vertex(mesh, p, n, uvs ? uvs[i] : [0, 0]); });
}

function surface(mesh, cols, rows, fn, uvFn, reverse) {
  const points = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const u = x / cols, v = y / rows;
      const p = fn(u, v);
      const beforeU = fn(Math.max(0, u - 0.001), v);
      const afterU = fn(Math.min(1, u + 0.001), v);
      const beforeV = fn(u, Math.max(0, v - 0.001));
      const afterV = fn(u, Math.min(1, v + 0.001));
      const tangentU = afterU.map(function (n, i) { return n - beforeU[i]; });
      const tangentV = afterV.map(function (n, i) { return n - beforeV[i]; });
      let n = normal([0, 0, 0], tangentU, tangentV);
      if (reverse) n = n.map(function (value) { return -value; });
      points.push({ p: p, n: n, uv: uvFn ? uvFn(u, v, p) : [u, v] });
    }
  }
  function emit(i) { const item = points[i]; vertex(mesh, item.p, item.n, item.uv); }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = y * (cols + 1) + x, b = a + 1, c = a + cols + 1, d = c + 1;
      (reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).forEach(emit);
    }
  }
}

function roundedOutline(width, height, radius) {
  const points = [];
  const centers = [[width / 2 - radius, height / 2 - radius], [-width / 2 + radius, height / 2 - radius], [-width / 2 + radius, -height / 2 + radius], [width / 2 - radius, -height / 2 + radius]];
  centers.forEach(function (center, corner) {
    for (let i = 0; i <= 8; i++) {
      const angle = (corner * Math.PI / 2) + i / 8 * Math.PI / 2;
      points.push([center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]);
    }
  });
  return points;
}

function slab(mesh, outline, depth, materialSide, offset) {
  const side = part(materialSide || 'ivory');
  const o = offset || [0, 0, 0];
  const maxX = Math.max.apply(null, outline.map(function (p) { return Math.abs(p[0]); }));
  const maxY = Math.max.apply(null, outline.map(function (p) { return Math.abs(p[1]); }));
  function p(point, z) { return [point[0] + o[0], point[1] + o[1], z + o[2]]; }
  function uv(point) { return [point[0] / (2 * maxX) + 0.5, point[1] / (2 * maxY) + 0.5]; }
  outline.forEach(function (a, i) {
    const b = outline[(i + 1) % outline.length];
    triangle(mesh, p([0, 0], depth / 2), p(a, depth / 2), p(b, depth / 2), [[0.5, 0.5], uv(a), uv(b)]);
    triangle(side, p([0, 0], -depth / 2), p(b, -depth / 2), p(a, -depth / 2));
    triangle(side, p(a, -depth / 2), p(b, -depth / 2), p(b, depth / 2));
    triangle(side, p(a, -depth / 2), p(b, depth / 2), p(a, depth / 2));
  });
  return side;
}

function tube(mesh, path, radius, segments, closed) {
  const count = segments || 48;
  surface(mesh, count, 8, function (u, v) {
    const p = path(u);
    const a = path(closed ? (u + 0.001) % 1 : Math.min(1, u + 0.001));
    const b = path(closed ? (u + 0.999) % 1 : Math.max(0, u - 0.001));
    const dx = a[0] - b[0], dy = a[1] - b[1];
    const length = Math.sqrt(dx * dx + dy * dy) || 1;
    const angle = v * Math.PI * 2;
    return [p[0] - dy / length * radius * Math.cos(angle), p[1] + dx / length * radius * Math.cos(angle), p[2] + radius * Math.sin(angle)];
  });
}

function disk(mesh, radius, z, center, reverse) {
  const c = center || [0, 0];
  for (let i = 0; i < 80; i++) {
    const a = i / 80 * Math.PI * 2, b = (i + 1) / 80 * Math.PI * 2;
    const pa = [c[0] + radius * Math.cos(a), c[1] + radius * Math.sin(a), z];
    const pb = [c[0] + radius * Math.cos(b), c[1] + radius * Math.sin(b), z];
    const ua = [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5];
    const ub = [0.5 + Math.cos(b) * 0.5, 0.5 + Math.sin(b) * 0.5];
    triangle(mesh, [c[0], c[1], z], reverse ? pb : pa, reverse ? pa : pb, [[0.5, 0.5], reverse ? ub : ua, reverse ? ua : ub]);
  }
}

function cylinderZ(mesh, radius, startZ, endZ, center) {
  const c = center || [0, 0];
  surface(mesh, 64, 1, function (u, v) {
    const angle = u * Math.PI * 2;
    return [c[0] + radius * Math.cos(angle), c[1] + radius * Math.sin(angle), startZ + (endZ - startZ) * v];
  });
}

// Phone-only helpers keep the other seven product meshes unchanged.
function phonePart(material, name, overrides) {
  const mesh = part(material);
  mesh.name = name;
  if (overrides) mesh.material = Object.assign({}, mesh.material, overrides);
  return mesh;
}

function phoneFace(mesh, outline, map, reverse, uvSize) {
  const center = map([0, 0]);
  outline.forEach(function (a, i) {
    const b = outline[(i + 1) % outline.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.00000001) return;
    function uv(p) { return uvSize ? [p[0] / uvSize[0] + 0.5, p[1] / uvSize[1] + 0.5] : [0, 0]; }
    triangle(mesh, center, map(reverse ? b : a), map(reverse ? a : b), [[0.5, 0.5], uv(reverse ? b : a), uv(reverse ? a : b)]);
  });
}

function phoneBridge(mesh, first, second, mapFirst, mapSecond, skip) {
  first.forEach(function (a, i) {
    const j = (i + 1) % first.length, b = first[j];
    if (skip && skip(a, b)) return;
    triangle(mesh, mapFirst(a), mapSecond(second[i]), mapSecond(second[j]));
    triangle(mesh, mapFirst(a), mapSecond(second[j]), mapFirst(b));
  });
}

// Fill a rectangular panel around rounded openings, leaving real holes in the
// outer surface. Each opening has inset walls and a dark recessed interior.
function phonePerforatedPanel(frame, walls, floor, bounds, holes, map) {
  const sorted = holes.slice().sort(function (a, b) { return a.x - b.x; });
  sorted.forEach(function (hole, index) {
    const left = index ? (sorted[index - 1].x + hole.x) / 2 : bounds[0];
    const right = index < sorted.length - 1 ? (hole.x + sorted[index + 1].x) / 2 : bounds[1];
    const outline = roundedOutline(hole.width, hole.height, hole.radius);
    const corners = [[left, bounds[2]], [right, bounds[2]], [right, bounds[3]], [left, bounds[3]]];
    const angles = outline.map(function (p) { return Math.atan2(p[1], p[0]); });
    corners.forEach(function (p) { angles.push(Math.atan2(p[1] - hole.y, p[0] - hole.x)); });
    angles.sort(function (a, b) { return a - b; });
    const unique = angles.filter(function (angle, i) { return i === 0 || angle - angles[i - 1] > 0.000001; });
    const inner = [], outer = [];
    unique.forEach(function (angle) {
      const dx = Math.cos(angle), dy = Math.sin(angle);
      let distance = Infinity;
      outline.forEach(function (a, i) {
        const b = outline[(i + 1) % outline.length];
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const determinant = dx * ey - dy * ex;
        if (Math.abs(determinant) < 0.0000001) return;
        const t = (a[0] * ey - a[1] * ex) / determinant;
        const s = (a[0] * dy - a[1] * dx) / determinant;
        if (t > 0 && s >= -0.000001 && s <= 1.000001) distance = Math.min(distance, t);
      });
      const xDistance = Math.abs(dx) < 0.00000001 ? Infinity : (dx > 0 ? right - hole.x : left - hole.x) / dx;
      const yDistance = Math.abs(dy) < 0.00000001 ? Infinity : (dy > 0 ? bounds[3] - hole.y : bounds[2] - hole.y) / dy;
      const edge = Math.min(xDistance, yDistance);
      inner.push([hole.x + distance * dx, hole.y + distance * dy]);
      outer.push([hole.x + edge * dx, hole.y + edge * dy]);
    });
    inner.forEach(function (a, i) {
      const j = (i + 1) % inner.length, b = inner[j];
      triangle(frame, map(outer[i], 0), map(outer[j], 0), map(b, 0));
      triangle(frame, map(outer[i], 0), map(b, 0), map(a, 0));
      triangle(walls, map(a, 0), map(b, 0), map(b, hole.depth));
      triangle(walls, map(a, 0), map(b, hole.depth), map(a, hole.depth));
      triangle(floor, map([hole.x, hole.y], hole.depth), map(a, hole.depth), map(b, hole.depth));
    });
  });
}

function phone() {
  const back = phonePart('shell', 'phone-back');
  const frame = phonePart('ivory', 'phone-frame', { color: [0.77, 0.77, 0.73], gloss: 0.52 });
  const bevel = phonePart('shell', 'phone-bevel', { print: false });
  const outer = roundedOutline(1.20, 2.36, 0.17);
  const rear = roundedOutline(1.16, 2.32, 0.15);
  const front = roundedOutline(1.15, 2.31, 0.145);
  phoneFace(back, rear, function (p) { return [p[0], p[1], 0.09]; }, false, [1.16, 2.32]);
  phoneBridge(bevel, rear, outer, function (p) { return [p[0], p[1], 0.09]; }, function (p) { return [p[0], p[1], 0.055]; });
  // Keep the straight top/bottom panels separate so they can be perforated.
  phoneBridge(frame, outer, outer, function (p) { return [p[0], p[1], 0.055]; }, function (p) { return [p[0], p[1], -0.065]; }, function (a, b) {
    return (Math.abs(a[1] - b[1]) < 0.000001 && Math.abs(Math.abs(a[1]) - 1.18) < 0.000001)
      || (Math.abs(a[0] - 0.6) < 0.000001 && Math.abs(b[0] - 0.6) < 0.000001);
  });
  phoneBridge(bevel, outer, front, function (p) { return [p[0], p[1], -0.065]; }, function (p) { return [p[0], p[1], -0.100]; });

  const blackBezel = phonePart('lens', 'phone-front-bezel', { color: [0.015, 0.018, 0.023], gloss: 0.30 });
  phoneFace(blackBezel, front, function (p) { return [p[0], p[1], -0.100]; }, true);
  const screen = phonePart('lens', 'phone-screen', { color: [0.022, 0.028, 0.038], gloss: 0.58 });
  phoneFace(screen, roundedOutline(1.095, 2.245, 0.128), function (p) { return [p[0], p[1], -0.103]; }, true);
  const selfieRim = phonePart('metal', 'phone-front-camera-rim', { color: [0.14, 0.17, 0.20], gloss: 0.30 });
  const selfie = phonePart('lens', 'phone-front-camera', { color: [0.026, 0.058, 0.083], gloss: 0.62 });
  disk(selfieRim, 0.029, -0.105, [0, 1.005], true);
  disk(selfie, 0.021, -0.107, [0, 1.005], true);
  const selfieGlint = phonePart('metal', 'phone-front-camera-glint', { color: [0.20, 0.34, 0.44], gloss: 0.10 });
  disk(selfieGlint, 0.006, -0.108, [-0.006, 1.011], true);
  const earpiece = phonePart('lens', 'phone-earpiece', { color: [0.075, 0.083, 0.093], gloss: 0.08 });
  phoneFace(earpiece, roundedOutline(0.18, 0.012, 0.006), function (p) { return [p[0], p[1] + 1.087, -0.104]; }, true);

  const camera = phonePart('ivory', 'phone-rear-camera-island');
  const cameraSide = slab(camera, roundedOutline(0.55, 0.65, 0.12), 0.04, 'metal', [-0.25, 0.73, 0.12]);
  cameraSide.name = 'phone-rear-camera-edge';
  const rim = phonePart('metal', 'phone-rear-lens-rims'), lens = phonePart('lens', 'phone-rear-lenses');
  [[-0.37, 0.88], [-0.13, 0.67], [-0.37, 0.57]].forEach(function (center) {
    cylinderZ(rim, 0.103, 0.14, 0.18, center);
    disk(rim, 0.103, 0.18, center);
    disk(lens, 0.079, 0.182, center);
  });
  disk(bevel, 0.032, 0.143, [-0.13, 0.90]);
  const meshes = [back, frame, bevel, blackBezel, screen, selfieRim, selfie, selfieGlint, earpiece, camera, cameraSide, rim, lens];

  // One long power key and two separate shorter volume keys, on opposite edges.
  function addButton(name, direction, y, length) {
    const mount = phonePart('lens', name + '-recess', { color: [0.21, 0.23, 0.24], gloss: 0.12 });
    const button = phonePart('metal', name, { color: [0.70, 0.71, 0.69], gloss: 0.40 });
    const outline = roundedOutline(length, 0.066, 0.022);
    function plane(p, distance) { return [direction * (0.6005 + distance), y + p[0], -0.004 + p[1]]; }
    phoneFace(mount, roundedOutline(length + 0.025, 0.085, 0.028), function (p) { return plane(p, 0); }, direction < 0);
    phoneFace(button, outline, function (p) { return plane(p, 0.021); }, direction < 0);
    phoneBridge(button, outline, outline, function (p) { return plane(p, 0.021); }, function (p) { return plane(p, 0.002); });
    meshes.push(mount, button);
  }
  addButton('phone-power-key', 1, 0.30, 0.29);
  addButton('phone-volume-up-key', -1, 0.52, 0.17);
  addButton('phone-volume-down-key', -1, 0.25, 0.17);

  const portWalls = phonePart('metal', 'phone-port-walls', { color: [0.22, 0.24, 0.25], gloss: 0.24 });
  const portInside = phonePart('lens', 'phone-port-interiors', { color: [0.012, 0.015, 0.020], gloss: 0.02 });
  const bottomHoles = [{ x: 0, y: -0.005, width: 0.225, height: 0.072, radius: 0.025, depth: 0.045 }];
  // Separate acoustic/microphone holes, not black circles pasted on a solid rim.
  [-1, 1].forEach(function (side) {
    for (let i = 0; i < 5; i++) bottomHoles.push({ x: side * (0.21 + i * 0.043), y: -0.005, width: 0.027, height: 0.027, radius: 0.0135, depth: 0.030 });
  });
  function bottomMap(p, inset) { return [p[0], -1.18 + inset, p[1]]; }
  phonePerforatedPanel(frame, portWalls, portInside, [-0.43, 0.43, -0.065, 0.055], bottomHoles, bottomMap);
  phonePerforatedPanel(frame, portWalls, portInside, [-0.43, 0.43, -0.065, 0.055], [{ x: 0.27, y: -0.005, width: 0.022, height: 0.022, radius: 0.011, depth: 0.025 }], function (p, inset) { return [-p[0], 1.18 - inset, p[1]]; });
  const usbTongue = phonePart('lens', 'phone-usb-c-tongue', { color: [0.12, 0.14, 0.16], gloss: 0.08 });
  phoneFace(usbTongue, roundedOutline(0.15, 0.014, 0.006), function (p) { return bottomMap([p[0], p[1] - 0.005], 0.020); });
  const contacts = phonePart('metal', 'phone-usb-contacts', { color: [0.65, 0.52, 0.30], gloss: 0.3 });
  for (let i = 0; i < 6; i++) {
    phoneFace(contacts, roundedOutline(0.008, 0.007, 0.002), function (p) { return bottomMap([p[0] - 0.058 + i * 0.023, p[1] - 0.005], 0.0195); });
  }
  meshes.push(portWalls, portInside, usbTongue, contacts);

  // Antenna breaks and SIM tray add the remaining side-edge details.
  const antenna = phonePart('ivory', 'phone-antenna-bands', { color: [0.94, 0.93, 0.87], gloss: 0.12 });
  [-1, 1].forEach(function (direction) {
    [-0.88, 0.88].forEach(function (y) {
      phoneFace(antenna, roundedOutline(0.022, 0.117, 0.003), function (p) { return [direction * 0.6007, y + p[0], p[1] - 0.005]; }, direction < 0);
    });
  });
  const simBorder = phonePart('lens', 'phone-sim-tray-edge', { color: [0.52, 0.53, 0.51], gloss: 0.10 });
  const simTray = phonePart('metal', 'phone-sim-tray', { color: frame.material.color, gloss: 0.35 });
  phoneFace(simBorder, roundedOutline(0.30, 0.040, 0.015), function (p) { return [0.6008, p[0] - 0.63, p[1] - 0.005]; });
  phoneFace(simTray, roundedOutline(0.292, 0.032, 0.012), function (p) { return [0.6011, p[0] - 0.63, p[1] - 0.005]; });
  phonePerforatedPanel(frame, portWalls, portInside, [-1.01, 1.01, -0.065, 0.055], [{ x: -0.82, y: -0.005, width: 0.012, height: 0.012, radius: 0.006, depth: 0.012 }], function (p, inset) { return [0.6 - inset, p[0], p[1]]; });
  meshes.push(antenna, simBorder, simTray);
  return meshes;
}

// Ear clipping keeps the neckline and sleeve silhouette concave instead of filling them in.
function triangulate(polygon) {
  let area = 0;
  polygon.forEach(function (p, i) { const q = polygon[(i + 1) % polygon.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const ids = polygon.map(function (_, i) { return i; });
  if (area < 0) ids.reverse();
  const result = [];
  function cross(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function inside(p, a, b, c) { return cross(a, b, p) >= -0.000001 && cross(b, c, p) >= -0.000001 && cross(c, a, p) >= -0.000001; }
  while (ids.length > 3) {
    let clipped = false;
    for (let i = 0; i < ids.length; i++) {
      const a = ids[(i + ids.length - 1) % ids.length], b = ids[i], c = ids[(i + 1) % ids.length];
      if (cross(polygon[a], polygon[b], polygon[c]) <= 0.000001) continue;
      if (ids.some(function (id) { return id !== a && id !== b && id !== c && inside(polygon[id], polygon[a], polygon[b], polygon[c]); })) continue;
      result.push([polygon[a], polygon[b], polygon[c]]);
      ids.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('物件轮廓无法生成');
  }
  result.push(ids.map(function (id) { return polygon[id]; }));
  return result;
}

function clothPolygon(outline, depth, width, height) {
  const front = part('cotton'), back = part('cotton'), edges = part('ivory');
  function cloth(p, direction) {
    const fold = 0.022 * Math.sin(p[0] * 13 + p[1] * 2) * Math.cos(p[1] * 3);
    const bulge = 0.055 * Math.max(0, 1 - p[0] * p[0]);
    return [p[0], p[1], direction * (depth + bulge) + fold];
  }
  function split(a, b, c, level) {
    if (level) {
      const ab = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const bc = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      const ca = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
      split(a, ab, ca, level - 1); split(ab, b, bc, level - 1);
      split(ca, bc, c, level - 1); split(ab, bc, ca, level - 1);
      return;
    }
    const uv = [a, b, c].map(function (p) { return [p[0] / width + 0.5, p[1] / height + 0.5]; });
    function smoothVertex(mesh, p, direction, texcoord) {
      const position = cloth(p, direction);
      const alongX = cloth([p[0] + 0.0001, p[1]], direction);
      const alongY = cloth([p[0], p[1] + 0.0001], direction);
      const n = normal(position, alongX, alongY).map(function (value) { return value * direction; });
      vertex(mesh, position, n, texcoord);
    }
    [a, b, c].forEach(function (p, i) { smoothVertex(front, p, 1, uv[i]); });
    [c, b, a].forEach(function (p, i) { smoothVertex(back, p, -1, uv[2 - i]); });
  }
  triangulate(outline).forEach(function (t) { split(t[0], t[1], t[2], 3); });
  outline.forEach(function (a, i) {
    const b = outline[(i + 1) % outline.length];
    triangle(edges, cloth(a, -1), cloth(b, -1), cloth(b, 1));
    triangle(edges, cloth(a, -1), cloth(b, 1), cloth(a, 1));
  });
  return [front, back, edges];
}

function tshirt() {
  return createTshirt();
}

function pillow() {
  const body = part('cotton'), back = part('cotton'), piping = part('seam'), edges = part('cotton');
  body.name = 'pillow-front'; back.name = 'pillow-back'; edges.name = 'pillow-side'; piping.name = 'pillow-piping';
  edges.material = Object.assign({}, edges.material, { print: false });
  function point(u, v, sign) {
    const x = 2 * u - 1, y = 2 * v - 1;
    const bulge = 0.34 * Math.pow(Math.max(0, (1 - x * x) * (1 - y * y)), 0.45);
    const wrinkles = 0.012 * Math.sin(x * 38) * Math.pow(Math.abs(y), 10) + 0.012 * Math.sin(y * 36) * Math.pow(Math.abs(x), 10);
    return [x * Math.sqrt(1 - 0.14 * y * y), y * Math.sqrt(1 - 0.14 * x * x), sign * (0.055 + bulge) + wrinkles];
  }
  surface(body, 44, 44, function (u, v) { return point(u, v, 1); });
  surface(back, 44, 44, function (u, v) { return point(u, v, -1); }, function (u, v) { return [1 - u, v]; }, true);
  function edge(t) {
    const segment = Math.min(3, Math.floor(t * 4)), f = t * 4 - segment;
    return segment === 0 ? [f, 0] : segment === 1 ? [1, f] : segment === 2 ? [1 - f, 1] : [0, 1 - f];
  }
  surface(edges, 128, 1, function (u, v) {
    const p = edge(u); return point(p[0], p[1], 2 * v - 1);
  });
  tube(piping, function (u) { const p = edge(u); const result = point(p[0], p[1], 0); result[2] = 0; return result; }, 0.012, 128, true);
  return [body, back, edges, piping];
}

function fan() {
  const front = part('paper'), back = part('paper'), edges = part('paper');
  const ribs = part('wood'), exposed = part('wood'), guards = part('wood'), pin = part('metal');
  const binding = part('seam'), cord = part('silk'), jade = part('ivory'), hardware = part('metal');
  const tassel = part('silk'), fibers = part('silk'), highlights = part('silk');
  front.name = 'fan-front';
  back.name = 'fan-back';
  edges.name = 'fan-sealed-edges';
  ribs.name = 'fan-internal-ribs';
  exposed.name = 'fan-exposed-ribs';
  guards.name = 'fan-guard-ribs';
  pin.name = 'fan-pivot';
  binding.name = 'fan-top-binding';
  cord.name = 'fan-pendant-cord';
  jade.name = 'fan-jade-beads';
  hardware.name = 'fan-pendant-hardware';
  tassel.name = 'fan-tassel-core';
  fibers.name = 'fan-tassel-fibers';
  highlights.name = 'fan-tassel-highlights';
  front.material = back.material = Object.assign({}, MAT.paper, { color: [0.97, 0.96, 0.90] });
  edges.material = Object.assign({}, front.material, { print: false });
  exposed.material = Object.assign({}, MAT.wood, { color: [0.25, 0.29, 0.24], gloss: 0.18 });
  guards.material = Object.assign({}, exposed.material, { color: [0.15, 0.20, 0.17] });
  pin.material = Object.assign({}, MAT.metal, { color: [0.19, 0.23, 0.20], gloss: 0.38 });
  binding.material = Object.assign({}, MAT.seam, { color: [0.20, 0.26, 0.21] });
  cord.material = Object.assign({}, MAT.silk, { print: false, color: [0.22, 0.37, 0.29], gloss: 0.22 });
  jade.material = Object.assign({}, MAT.ivory, { color: [0.47, 0.67, 0.55], gloss: 0.58 });
  hardware.material = Object.assign({}, MAT.metal, { color: [0.63, 0.55, 0.35], gloss: 0.55 });
  tassel.material = Object.assign({}, cord.material, { color: [0.18, 0.32, 0.25], grain: 0.24 });
  fibers.material = Object.assign({}, cord.material, { color: [0.27, 0.44, 0.34], grain: 0.18 });
  highlights.material = Object.assign({}, cord.material, { color: [0.39, 0.54, 0.42], grain: 0.18 });
  // Fully enclosed structure cannot contribute to the visible surface. Keep
  // its geometry for enclosure checks, but omit its unnecessary GPU draw call.
  ribs.material = Object.assign({}, ribs.material, { internal: true });
  const spread = Math.PI * 0.84, radius = 2.18, pivot = -1.10;
  const innerRadius = 0.78, halfThickness = 0.018, pleats = 18, cols = pleats * 8, rows = 14;
  // The annular paper stays sealed; only the short ribs BELOW its inner arc
  // are visible. Upper rib ends remain completely sandwiched between skins.
  function fold(u, v) { return 0.034 * Math.cos(u * Math.PI * pleats * 2) * (0.15 + 0.85 * v); }
  function fanPoint(u, v, back) {
    const angle = (u - 0.5) * spread, r = innerRadius + v * (radius - innerRadius);
    return [r * Math.sin(angle), pivot + r * Math.cos(angle), fold(u, v) + (back ? -halfThickness : halfThickness)];
  }
  function uv(u, v, p) { return [p[0] / (2 * radius) + 0.5, (p[1] - pivot) / radius]; }
  surface(front, cols, rows, function (u, v) { return fanPoint(u, v, false); }, uv, true);
  surface(back, cols, rows, function (u, v) { return fanPoint(u, v, true); }, function (u, v, p) { const mapped = uv(u, v, p); return [1 - mapped[0], mapped[1]]; });
  function edgePoint(u, v, t) {
    const a = fanPoint(u, v, false), b = fanPoint(u, v, true);
    return a.map(function (value, i) { return value + (b[i] - value) * t; });
  }
  // Match the skin subdivisions exactly, forming a closed shell on all four
  // boundaries. The top/bottom views show a solid paper edge, never a slit.
  surface(edges, cols, 1, function (u, t) { return edgePoint(u, 1, t); });
  surface(edges, cols, 1, function (u, t) { return edgePoint(u, 0, t); }, null, true);
  surface(edges, 1, rows, function (t, v) { return edgePoint(0, v, t); });
  surface(edges, 1, rows, function (t, v) { return edgePoint(1, v, t); }, null, true);
  // A fine dark binding wraps the very top, including the exposed thickness.
  // It sits just above the skins to avoid flickering while the fan rotates.
  [false, true].forEach(function (isBack) {
    surface(binding, cols, 1, function (u, v) {
      const p = fanPoint(u, 1 - v * 0.017 / (radius - innerRadius), isBack);
      p[2] += isBack ? -0.0016 : 0.0016;
      return p;
    }, null, !isBack);
  });
  surface(binding, cols, 1, function (u, t) {
    const p = edgePoint(u, 1, t), a = (u - 0.5) * spread;
    p[0] += Math.sin(a) * 0.001;
    p[1] += Math.cos(a) * 0.001;
    return p;
  });
  function ribShell(mesh, point, radialSteps) {
    surface(mesh, 1, radialSteps, function (s, v) { return point(s, v, 1); }, null, true);
    surface(mesh, 1, radialSteps, function (s, v) { return point(s, v, -1); });
    surface(mesh, 1, radialSteps, function (t, v) { return point(0, v, 1 - 2 * t); });
    surface(mesh, 1, radialSteps, function (t, v) { return point(1, v, 1 - 2 * t); }, null, true);
    surface(mesh, 1, 1, function (s, t) { return point(s, 0, 1 - 2 * t); }, null, true);
    surface(mesh, 1, 1, function (s, t) { return point(s, 1, 1 - 2 * t); });
  }
  for (let i = 0; i <= pleats; i++) {
    const center = Math.max(0.014, Math.min(0.986, i / pleats));
    function ribPoint(s, v, depth) {
      const u = center + (s - 0.5) * 0.004;
      const r = innerRadius + 0.055 + v * (radius - 0.08 - innerRadius - 0.055);
      const angle = (u - 0.5) * spread;
      return [r * Math.sin(angle), pivot + r * Math.cos(angle), fold(u, (r - innerRadius) / (radius - innerRadius)) + depth];
    }
    // Thin tapered ribs follow the folded mid-surface. Their tips stop well
    // before the rim and their sides stay inside the sealed lateral edges.
    ribShell(ribs, function (s, v, depth) { return ribPoint(s, v, depth * 0.003); }, rows);
    ribShell(i === 0 || i === pleats ? guards : exposed, function (s, v, depth) {
      const r = 0.065 + v * (innerRadius + 0.018 - 0.065);
      const width = (i === 0 || i === pleats ? 0.039 : 0.026) * (0.35 + 0.65 * v);
      const a = (center - 0.5) * spread + (s - 0.5) * Math.min(0.064, width / r);
      const u = a / spread + 0.5;
      const z = r < innerRadius ? fold(u, 0) * r / innerRadius : fold(u, (r - innerRadius) / (radius - innerRadius));
      return [r * Math.sin(a), pivot + r * Math.cos(a), z + depth * 0.008];
    }, 10);
  }
  cylinderZ(pin, 0.095, -0.026, 0.026, [0, pivot]);
  disk(pin, 0.095, 0.026, [0, pivot]);
  disk(pin, 0.095, -0.026, [0, pivot], true);
  cylinderZ(hardware, 0.028, -0.030, 0.030, [0, pivot]);
  disk(hardware, 0.028, 0.030, [0, pivot]);
  disk(hardware, 0.028, -0.030, [0, pivot], true);

  // Closed, low-poly turned beads and a plump silk core. End caps keep the
  // pendant solid when inspected from below without adding large model files.
  function turned(mesh, center, height, profile, segments, steps) {
    function point(u, v) {
      const a = u * Math.PI * 2, r = profile(v);
      return [center[0] + Math.cos(a) * r, center[1] - height * v, center[2] + Math.sin(a) * r * 0.74];
    }
    surface(mesh, segments, steps, point);
    for (let i = 0; i < segments; i++) {
      const u = i / segments, next = (i + 1) / segments;
      triangle(mesh, [center[0], center[1], center[2]], point(u, 0), point(next, 0));
      triangle(mesh, [center[0], center[1] - height, center[2]], point(next, 1), point(u, 1));
    }
  }
  tube(hardware, function (u) {
    const a = u * Math.PI * 2;
    return [Math.sin(a) * 0.041, pivot - 0.105 + Math.cos(a) * 0.055, 0];
  }, 0.008, 24, true);
  [-1, 1].forEach(function (side) {
    tube(cord, function (u) {
      return [side * Math.sin(u * Math.PI) * 0.027, pivot - 0.15 - u * 0.255, side * 0.006];
    }, 0.0065, 20);
  });
  turned(jade, [0, pivot - 0.405, 0], 0.067, function (v) { return 0.025 + 0.037 * Math.sin(Math.PI * v); }, 24, 8);
  turned(cord, [0, pivot - 0.470, 0], 0.100, function () { return 0.009; }, 12, 2);
  turned(jade, [0, pivot - 0.506, 0], 0.041, function (v) { return 0.012 + 0.013 * Math.sin(Math.PI * v); }, 16, 6);
  turned(hardware, [0, pivot - 0.556, 0], 0.019, function () { return 0.024; }, 20, 1);
  turned(tassel, [0, pivot - 0.576, 0], 0.430, function (v) { return 0.018 + 0.059 * Math.sin(Math.PI * v * 0.85); }, 32, 10);
  // Individual hanging threads make the silhouette soft and uneven rather
  // than a solid cone. Alternate greens catch light as the model rotates.
  for (let i = 0; i < 36; i++) {
    const angle = i / 36 * Math.PI * 2, mesh = i % 4 === 0 ? highlights : fibers;
    function strand(u, v) {
      const r = 0.020 + 0.070 * Math.sin(u * Math.PI * 0.80);
      const curl = Math.sin(u * Math.PI * 2 + angle) * 0.004 * u;
      const x = Math.cos(angle) * r + curl;
      const y = pivot - 0.579 - u * (0.464 + 0.027 * Math.sin(i * 2.4));
      const z = Math.sin(angle) * r * 0.74;
      const a = v * Math.PI * 2;
      return [x + Math.cos(a) * 0.0032, y, z + Math.sin(a) * 0.0032];
    }
    surface(mesh, 7, 5, strand);
  }
  return [front, back, edges, ribs, exposed, guards, binding, pin, hardware, cord, jade, tassel, fibers, highlights];
}

function coaster() {
  const ceramic = part('ceramic'), rim = part('ivory'), cork = part('cork');
  ceramic.name = 'coaster-top'; rim.name = 'coaster-rim'; cork.name = 'coaster-cork-base';
  disk(ceramic, 0.98, 0.075);
  cylinderZ(rim, 0.99, -0.03, 0.075);
  tube(rim, function (u) { const a = u * Math.PI * 2; return [0.975 * Math.cos(a), 0.975 * Math.sin(a), 0.06]; }, 0.023, 80, true);
  cylinderZ(cork, 0.96, -0.09, -0.03);
  disk(cork, 0.96, -0.091, null, true);
  return [ceramic, rim, cork];
}

function cup() {
  const body = part('ceramic'), inside = part('ceramic'), lip = part('ceramic'), base = part('ceramic'), handle = part('ceramic');
  body.name = 'cup-body'; inside.name = 'cup-interior'; lip.name = 'cup-rounded-lip'; base.name = 'cup-base'; handle.name = 'cup-handle';
  body.material = Object.assign({}, MAT.ceramic, { color: [0.98, 0.97, 0.94], gloss: 0.56 });
  [lip, base, handle].forEach(function (mesh) { mesh.material = Object.assign({}, body.material, { print: false }); });
  inside.material = Object.assign({}, body.material, { print: false, color: [0.94, 0.93, 0.89], gloss: 0.38 });
  const low = -0.92, high = 0.94;
  function radius(y) {
    const t = Math.max(0, Math.min(1, (y - low) / (high - low)));
    return 0.49 + 0.26 * (1 - Math.pow(1 - t, 2.8));
  }
  surface(body, 96, 32, function (u, v) {
    const a = (u - 0.5) * Math.PI * 2, y = low + v * (high - low), r = radius(y);
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  });
  surface(inside, 96, 28, function (u, v) {
    const a = (u - 0.5) * Math.PI * 2, y = -0.77 + v * (high + 0.77), r = radius(y) - 0.06;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  }, null, true);
  // A rounded rim joins the walls; the cavity stays genuinely open above its
  // recessed floor. The small foot and tapered lower body match the reference.
  surface(lip, 96, 8, function (u, v) {
    const a = u * Math.PI * 2, cross = v * Math.PI, r = 0.72 + 0.03 * Math.cos(cross);
    return [Math.sin(a) * r, high + 0.03 * Math.sin(cross), Math.cos(a) * r];
  }, null, true);
  const floorRadius = radius(-0.77) - 0.06;
  for (let i = 0; i < 96; i++) {
    const a = i / 96 * Math.PI * 2, b = (i + 1) / 96 * Math.PI * 2;
    triangle(inside, [0, -0.77, 0], [floorRadius * Math.sin(b), -0.77, floorRadius * Math.cos(b)], [floorRadius * Math.sin(a), -0.77, floorRadius * Math.cos(a)]);
    triangle(base, [0, low, 0], [0.49 * Math.sin(a), low, 0.49 * Math.cos(a)], [0.49 * Math.sin(b), low, 0.49 * Math.cos(b)]);
  }
  surface(base, 96, 6, function (u, v) {
    const a = u * Math.PI * 2, c = v * Math.PI * 2, r = 0.435 + 0.025 * Math.cos(c);
    return [Math.sin(a) * r, low - 0.012 + 0.025 * Math.sin(c), Math.cos(a) * r];
  });
  function bezier(a, b, c, d, t) { const s = 1 - t; return a * s * s * s + 3 * b * s * s * t + 3 * c * s * t * t + d * t * t * t; }
  function handlePath(u) {
    const t = u < 0.40 ? u / 0.40 : (u - 0.40) / 0.60;
    return u < 0.40
      ? [bezier(radius(0.60) - 0.022, 1.00, 1.30, 1.31, t), bezier(0.60, 0.78, 0.81, 0.49, t), 0]
      : [bezier(1.31, 1.36, 1.05, radius(-0.64) - 0.022, t), bezier(0.49, 0.04, -0.49, -0.64, t), 0];
  }
  function handlePoint(u, v) {
    const p = handlePath(u), a = handlePath(Math.max(0, u - 0.0001)), b = handlePath(Math.min(1, u + 0.0001));
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy), angle = v * Math.PI * 2;
    const width = 0.075 - 0.012 * u, z = Math.sin(angle) * (0.063 - 0.010 * u);
    let x = p[0] - dy / length * Math.cos(angle) * width;
    const y = p[1] + dx / length * Math.cos(angle) * width;
    // The joints sink into the outer glaze, never through the 0.06-thick wall.
    x = Math.max(x, Math.sqrt(Math.max(0, Math.pow(radius(y) - 0.038, 2) - z * z)));
    return [x, y, z];
  }
  surface(handle, 80, 12, handlePoint);
  for (let i = 0; i < 12; i++) {
    triangle(handle, handlePath(0), handlePoint(0, i / 12), handlePoint(0, (i + 1) / 12));
    triangle(handle, handlePath(1), handlePoint(1, (i + 1) / 12), handlePoint(1, i / 12));
  }
  return [body, inside, lip, base, handle];
}

function bag() {
  const front = part('cotton'), back = part('cotton'), sides = part('cotton'), band = part('cotton');
  const facing = part('cotton'), straps = part('cotton'), stitches = part('seam'), reinforcement = part('cotton');
  const meshes = [front, back, sides, band, facing, straps, stitches, reinforcement];
  ['bag-front', 'bag-back', 'bag-gussets', 'bag-mouth-hem', 'bag-inner-facing', 'bag-flat-handles', 'bag-stitching', 'bag-handle-reinforcement'].forEach(function (name, i) { meshes[i].name = name; });
  meshes.forEach(function (mesh) { mesh.material = Object.assign({}, MAT.cotton, { color: [0.97, 0.96, 0.92], print: mesh === front || mesh === back, grain: 0.32 }); });
  facing.material = Object.assign({}, facing.material, { color: [0.86, 0.85, 0.81] });
  stitches.material = Object.assign({}, MAT.seam, { color: [0.75, 0.74, 0.69], grain: 0.2 });
  function bodyPoint(u, v, direction) {
    const x = (u - 0.5) * (1.96 + v * 0.04), y = -1 + v * 1.5;
    const puff = 0.045 * Math.sin(v * Math.PI) * (1 - Math.pow(2 * u - 1, 2));
    return [x, y, direction * (0.115 + puff) + 0.005 * Math.sin(x * 12 + y * 3) * Math.sin(v * Math.PI)];
  }
  function uv(u, v) { return [u, v]; }
  surface(front, 48, 32, function (u, v) { return bodyPoint(u, v, 1); }, uv);
  surface(back, 48, 32, function (u, v) { return bodyPoint(u, v, -1); }, function (u, v) { return [1 - u, v]; }, true);
  [0, 1].forEach(function (edge) {
    surface(sides, 1, 32, function (t, v) { const a = bodyPoint(edge, v, 1), b = bodyPoint(edge, v, -1); return a.map(function (value, i) { return value + (b[i] - value) * t; }); }, null, edge === 1);
  });
  surface(sides, 48, 1, function (u, t) { const a = bodyPoint(u, 0, 1), b = bodyPoint(u, 0, -1); return a.map(function (value, i) { return value + (b[i] - value) * t; }); });
  [-1, 1].forEach(function (direction) {
    surface(band, 48, 4, function (u, v) { const p = bodyPoint(u, 0.90 + v * 0.10, direction); p[2] += direction * 0.002; return p; }, null, direction < 0);
    surface(facing, 48, 4, function (u, v) { const p = bodyPoint(u, 0.84 + v * 0.16, direction); p[2] -= direction * 0.012; return p; }, null, direction > 0);
    // Wrap the folded top edge locally; leave the mouth between front/back open.
    surface(band, 48, 1, function (u, v) { const p = bodyPoint(u, 1, direction); p[2] += direction * (0.002 - 0.014 * v); return p; }, null, direction > 0);
    [0.913, 0.983].forEach(function (height) {
      for (let i = 0; i < 84; i++) {
        tube(stitches, function (t) { const p = bodyPoint((i + t * 0.64) / 84, height, direction); p[2] += direction * 0.004; return p; }, 0.0015, 1);
      }
    });
    function handlePath(u) {
      if (u < 0.30) { const t = u / 0.30; return [-0.44 + 0.04 * t, 0.43 + 1.03 * t, direction * 0.132]; }
      if (u > 0.70) { const t = (u - 0.70) / 0.30; return [0.40 + 0.04 * t, 1.46 - 1.03 * t, direction * 0.132]; }
      const t = (u - 0.30) / 0.40, s = 1 - t;
      return [-0.40 * s * s * s - 1.20 * s * s * t + 1.20 * s * t * t + 0.40 * t * t * t, 1.46 + 1.16 * t * s, direction * (0.132 - 0.028 * Math.sin(t * Math.PI))];
    }
    function strapPoint(u, width, depth) {
      const p = handlePath(u), a = handlePath(Math.max(0, u - 0.0001)), b = handlePath(Math.min(1, u + 0.0001));
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      const halfWidth = 0.056 * (1 - 0.05 * Math.sin(u * Math.PI));
      return [p[0] - dy / length * halfWidth * width, p[1] + dx / length * halfWidth * width, p[2] + depth * 0.006];
    }
    [-1, 1].forEach(function (depth) {
      surface(straps, 80, 2, function (u, v) { return strapPoint(u, v * 2 - 1, depth); }, null, depth < 0);
    });
    [-1, 1].forEach(function (edge) {
      surface(straps, 80, 1, function (u, v) { return strapPoint(u, edge, v * 2 - 1); }, null, edge > 0);
    });
    [0, 1].forEach(function (end) {
      surface(straps, 1, 1, function (u, v) { return strapPoint(end, u * 2 - 1, v * 2 - 1); }, null, end > 0);
    });
    [-0.80, 0.80].forEach(function (edge) {
      [-1, 1].forEach(function (depth) { tube(stitches, function (u) { return strapPoint(u, edge, depth * 1.25); }, 0.0012, 56); });
    });
    [-0.44, 0.44].forEach(function (x) {
      surface(reinforcement, 2, 2, function (u, v) { return [x + (u - 0.5) * 0.123, 0.36 + v * 0.137, direction * 0.143]; }, null, direction < 0);
      const corners = [[x - 0.051, 0.37], [x + 0.051, 0.37], [x + 0.051, 0.486], [x - 0.051, 0.486]];
      [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]].forEach(function (segment) {
        const a = corners[segment[0]], b = corners[segment[1]];
        tube(stitches, function (t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, direction * 0.145]; }, 0.0014, 4);
      });
    });
  });
  return meshes;
}

function scarf() {
  const silk = part('silk'), back = part('silk'), edge = part('silk');
  silk.name = 'scarf-front'; back.name = 'scarf-back'; edge.name = 'scarf-rolled-hem';
  silk.material = Object.assign({}, MAT.silk, { color: [0.99, 0.99, 0.985], gloss: 0.22, satin: true, grain: 0.08, cloth: true, flutter: true });
  back.material = Object.assign({}, silk.material);
  edge.material = Object.assign({}, silk.material, { print: false, color: [0.95, 0.95, 0.945], gloss: 0.18 });
  function p(u, v) {
    const drop = 1 - v, across = 2 * u - 1;
    const x = across * (1.075 - drop * (1 - drop) * (0.060 + 0.018 * across)) + 0.007 * drop * drop;
    const y = (v - 0.5) * 2.15 + 0.021 * (1 - across * across) * (1 - 0.45 * drop) - 0.008 * across * drop;
    const spread = 0.24 + 0.76 * Math.sqrt(drop + 0.025);
    const center = 0.48 + 0.035 * drop - 0.016 * drop * drop;
    function fold(at, width) { const d = (u - at) / width; return Math.exp(-d * d * 0.5); }
    // A few unequal folds spread downward from the upper support. Their
    // curved paths and different widths avoid a repeating, quilted surface.
    const ease = 0.42 + 0.58 * (1 - Math.pow(1 - drop, 2));
    let z = -0.035 * (1 - across * across) * (0.4 + 0.6 * drop);
    z += ease * (
      0.070 * fold(center, 0.024 + 0.042 * drop)
      - 0.043 * fold(center - 0.22 * spread, 0.042 + 0.065 * drop)
      - 0.031 * fold(center + 0.27 * spread, 0.065 + 0.060 * drop)
      + 0.024 * fold(center - 0.44 * spread, 0.033 + 0.043 * drop)
      + 0.023 * fold(center + 0.47 * spread, 0.050 + 0.040 * drop)
    );
    // A small one-sided drape breaks the symmetry without sharp creases.
    // Front/back UVs stay paired for sticker editing on the curved sheet.
    z += 0.011 * fold(0.17 + 0.11 * drop * drop, 0.10) * Math.exp(-Math.pow((drop - 0.63) / 0.34, 2));
    z += 0.008 * (u - 0.45) * drop * drop;
    return [x, y, z];
  }
  surface(silk, 64, 64, function (u, v) { const point = p(u, v); point[2] += 0.0025; return point; });
  surface(back, 64, 64, function (u, v) { const point = p(u, v); point[2] -= 0.0025; return point; }, function (u, v) { return [1 - u, v]; }, true);
  tube(edge, function (u) {
    const segment = Math.min(3, Math.floor(u * 4)), t = u * 4 - segment;
    return segment === 0 ? p(t, 0) : segment === 1 ? p(1, t) : segment === 2 ? p(1 - t, 1) : p(0, 1 - t);
  }, 0.0045, 160, true);
  return [silk, back, edge];
}

const BUILDERS = { phone: phone, tshirt: tshirt, pillow: pillow, fan: fan, coaster: coaster, cup: cup, bag: bag, scarf: scarf };

function createModel(key) {
  const build = BUILDERS[key];
  if (!build) throw new Error('未知物件类型');
  const meshes = build().filter(function (mesh) { return mesh.vertices.length; });
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  meshes.forEach(function (mesh) {
    for (let i = 0; i < mesh.vertices.length; i += 8) {
      for (let axis = 0; axis < 3; axis++) { min[axis] = Math.min(min[axis], mesh.vertices[i + axis]); max[axis] = Math.max(max[axis], mesh.vertices[i + axis]); }
    }
  });
  const center = min.map(function (n, i) { return (n + max[i]) / 2; });
  const scale = 2.5 / Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  let radius = 0;
  meshes.forEach(function (mesh) {
    for (let i = 0; i < mesh.vertices.length; i += 8) {
      let length = 0;
      for (let axis = 0; axis < 3; axis++) { mesh.vertices[i + axis] = (mesh.vertices[i + axis] - center[axis]) * scale; length += mesh.vertices[i + axis] * mesh.vertices[i + axis]; }
      radius = Math.max(radius, Math.sqrt(length));
    }
    mesh.vertices = new Float32Array(mesh.vertices);
  });
  const cloth = key === 'tshirt' ? { anchor: (1.06 - center[1]) * scale, length: 2.41 * scale }
    : key === 'scarf' ? { kind: 'scarf', anchor: (1.075 - center[1]) * scale, length: 2.15 * scale } : null;
  return { meshes: meshes, radius: radius + (key === 'scarf' ? 0.08 : 0), product: PRODUCTS.find(function (p) { return p.key === key; }), cloth: cloth, unitScale: scale };
}

module.exports = { PRODUCTS: PRODUCTS, createModel: createModel };
