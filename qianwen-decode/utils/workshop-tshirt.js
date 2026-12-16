// Thin, open garment panels. Sleeves share the armhole boundary with the torso;
// collars, stitches and hems follow the same surface and deformation as the cloth.
const SHIRT_COLORS = [
  { hex: '#F4F3EF', label: '月白' },
  { hex: '#252B34', label: '墨黑' },
  { hex: '#304C70', label: '靛蓝' },
  { hex: '#8D4540', label: '朱砂' },
  { hex: '#6C7868', label: '苔绿' },
  { hex: '#D9BE9B', label: '奶杏' },
];

// Increase front/back spacing without changing the silhouette or soft folds.
const CLOTH_THICKNESS_SCALE = 1.10;

function normal(a, b, c) {
  const u = b.map(function (x, i) { return x - a[i]; });
  const v = c.map(function (x, i) { return x - a[i]; });
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return n.map(function (x) { return x / len; });
}

function mesh(name, tone, print) {
  return { name: name, vertices: [], material: { color: [0.96, 0.95, 0.94], tint: true, tone: tone || 1, print: !!print, opaqueInk: true, cloth: true, gloss: 0.015, grain: 0.16 } };
}

function surface(part, cols, rows, fn, reverse, uv) {
  const points = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const u = x / cols, v = y / rows, p = fn(u, v);
      const n = normal(p, fn(u + 0.0001, v), fn(u, v + 0.0001));
      points.push({ p: p, n: n.map(function (value) { return reverse ? -value : value; }), uv: uv ? uv(u, v, p) : [p[0] / 1.4 + 0.5, (p[1] + 1.35) / 2.4] });
    }
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = y * (cols + 1) + x, b = a + 1, c = a + cols + 1, d = c + 1;
      (reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).forEach(function (i) {
        const item = points[i]; part.vertices.push.apply(part.vertices, item.p.concat(item.n, item.uv));
      });
    }
  }
}

function tube(part, path, radius, segments) {
  const sides = radius < 0.002 ? 4 : 6;
  surface(part, segments || 64, sides, function (u, v) {
    const p = path(u), a = path(u + 0.0001), b = path(u - 0.0001);
    const dx = a[0] - b[0], dy = a[1] - b[1], length = Math.hypot(dx, dy) || 1;
    const angle = v * Math.PI * 2;
    return [p[0] - dy / length * radius * Math.cos(angle), p[1] + dx / length * radius * Math.cos(angle), p[2] + radius * Math.sin(angle)];
  });
}

function halfWidth(y) { return 0.695 + 0.040 * Math.exp(-Math.pow((y - 0.80) / 0.28, 2)) - 0.008 * Math.exp(-Math.pow((y - 0.15) / 0.28, 2)) + 0.009 * Math.sin(y * 2); }
function neckY(x, back) {
  const edge = 0.31;
  if (Math.abs(x) < edge) return 1.04 - (back ? 0.065 : 0.265) * Math.sqrt(Math.max(0, 1 - Math.pow(x / edge, 2)));
  return 1.04 - (Math.abs(x) - edge) * 0.22 / (halfWidth(0.82) - edge);
}
function hemY(x) { return -1.35 + 0.013 * Math.sin(x * 7) + 0.009 * Math.cos(x * 13); }
function clothZ(x, y, back) {
  const t = Math.max(0, Math.min(1, (1.04 - y) / 2.4));
  const edge = Math.max(0, 1 - Math.pow(Math.abs(x) / halfWidth(y), 4));
  const folds = (0.010 * Math.sin(x * 14 + 0.6 * Math.sin(y * 2.1)) + 0.007 * Math.cos(x * 25 - y * 1.3)) * (0.28 + 0.72 * t);
  const shoulderSupport = 0.007 * Math.exp(-Math.pow((y - 0.78) / 0.25, 2));
  return (back ? -1 : 1) * (0.009 + 0.028 * edge + shoulderSupport) * CLOTH_THICKNESS_SCALE + folds;
}
function torso(u, v, back) {
  // Put grid columns exactly on both neck/shoulder junctions to avoid spikes.
  const r = u * 2 - 1, a = Math.abs(r), neckColumn = 10 / 22;
  const xRatio = (a <= neckColumn ? a / neckColumn * 0.31 : 0.31 + (a - neckColumn) / (1 - neckColumn) * (halfWidth(0.82) - 0.31)) / halfWidth(0.82) * (r < 0 ? -1 : 1);
  const xTop = xRatio * halfWidth(0.82);
  const top = neckY(xTop, back), low = hemY(xTop), y = low + (top - low) * v;
  const x = xRatio * halfWidth(y);
  return [x, y, clothZ(x, y, back)];
}
function armhole(v, side, back) {
  const y = 0.20 + 0.62 * v, x = side * halfWidth(y);
  return [x, y, clothZ(x, y, back)];
}
function sleeve(u, v, side, back) {
  const seam = armhole(v, side, back);
  const cuffX = side * (0.83 + 0.30 * v), cuffY = 0.035 + 0.205 * v;
  const x = seam[0] + (cuffX - seam[0]) * u;
  const y = seam[1] + (cuffY - seam[1]) * u - 0.020 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) + 0.024 * Math.sin(u * Math.PI) * v * v;
  const sleeveDepth = (back ? -1 : 1) * (0.010 + 0.017 * Math.sin(v * Math.PI)) * CLOTH_THICKNESS_SCALE;
  const z = seam[2] * (1 - u) + sleeveDepth * u + 0.007 * Math.sin(u * 9 + v * 4) * Math.sin(u * Math.PI);
  return [x, y, z];
}

function createTshirt() {
  const front = mesh('tshirt-front', 1, true), back = mesh('tshirt-back', 1, true);
  surface(front, 44, 52, function (u, v) { return torso(u, v, false); });
  surface(back, 44, 52, function (u, v) { return torso(u, v, true); }, true, function (u, v, p) { return [0.5 - p[0] / 1.4, (p[1] + 1.35) / 2.4]; });
  const sleeves = mesh('tshirt-sleeves', 1, false);
  const cuffs = mesh('tshirt-cuff-hems', 0.97, false);
  const seam = mesh('tshirt-armhole-seams', 0.90, false);
  const stitch = mesh('tshirt-stitches', 0.79, false);
  const joining = mesh('tshirt-side-seams', 0.98, false);
  [-1, 1].forEach(function (side) {
    // Only sewn boundaries are joined; the bottom and both cuffs remain open.
    surface(joining, 24, 1, function (u, v) {
      const y = hemY(side * halfWidth(-1.35)) * (1 - u) + 0.20 * u;
      const x = side * (halfWidth(y) + 0.003 * Math.sin(v * Math.PI));
      return [x, y, clothZ(x, y, false) * (1 - v) + clothZ(x, y, true) * v];
    }, side > 0);
    surface(joining, 16, 1, function (u, v) {
      const x = side * (0.31 + u * (halfWidth(0.82) - 0.31)), y = neckY(x, false);
      return [x, y, clothZ(x, y, false) * (1 - v) + clothZ(x, y, true) * v];
    }, side < 0);
    [0, 1].forEach(function (edge) {
      surface(joining, 12, 1, function (u, v) {
        const a = sleeve(u, edge, side, false), b = sleeve(u, edge, side, true);
        return a.map(function (value, i) { return value * (1 - v) + b[i] * v; });
      }, (side > 0) !== (edge > 0));
    });
    [false, true].forEach(function (isBack) {
      surface(sleeves, 24, 24, function (u, v) { return sleeve(u, v, side, isBack); }, isBack !== (side < 0));
      surface(cuffs, 3, 24, function (u, v) {
        const p = sleeve(0.94 + u * 0.06, v, side, isBack); p[2] += isBack ? -0.0015 : 0.0015; return p;
      }, isBack !== (side < 0));
      tube(seam, function (v) { const p = armhole(v, side, isBack); p[2] += isBack ? -0.002 : 0.002; return p; }, 0.0035, 40);
      for (let i = 0; i < 30; i++) {
        tube(stitch, function (t) {
          const p = sleeve(0.018, (i + 0.68 * t) / 30, side, isBack); p[2] += isBack ? -0.0035 : 0.0035; return p;
        }, 0.0012, 1);
      }
      tube(stitch, function (v) { const p = sleeve(0.947, v, side, isBack); p[2] += isBack ? -0.003 : 0.003; return p; }, 0.0013, 32);
    });
  });
  const hem = mesh('tshirt-bottom-hem', 0.97, false);
  [false, true].forEach(function (isBack) {
    surface(hem, 64, 2, function (u, v) { const p = torso(u, v * 0.015, isBack); p[2] += isBack ? -0.0015 : 0.0015; return p; }, isBack);
    tube(stitch, function (u) { const p = torso(u, 0.017, isBack); p[2] += isBack ? -0.003 : 0.003; return p; }, 0.0014, 64);
  });

  const frontCollar = mesh('tshirt-front-collar', 0.97, false);
  const backCollar = mesh('tshirt-back-collar', 0.88, false);
  const facing = mesh('tshirt-inner-neck-facing', 0.86, false);
  function collarPoint(u, v, isBack) {
    const angle = Math.PI * u;
    const x = (0.31 - 0.025 * v) * Math.cos(angle);
    const y = 1.04 - ((isBack ? 0.065 : 0.265) - 0.040 * v) * Math.sin(angle) - 0.012 * v;
    return [x, y, clothZ(x, y, isBack) + (isBack ? -0.003 : 0.003)];
  }
  surface(frontCollar, 64, 5, function (u, v) { return collarPoint(u, v, false); }, true);
  surface(backCollar, 64, 5, function (u, v) { return collarPoint(u, v, true); });
  surface(facing, 48, 5, function (u, v) {
    const x = (u * 2 - 1) * 0.305;
    const low = neckY(x, false), high = neckY(x, true);
    const y = low + (high - low) * v;
    return [x, y, clothZ(x, y, true) + 0.001];
  });
  tube(stitch, function (u) { return collarPoint(u, 0.12, false).map(function (p, i) { return i === 2 ? p + 0.002 : p; }); }, 0.0012, 64);

  // Warm wooden shoulder supports sit between the front and rear fabric sheets.
  const hanger = { name: 'tshirt-wood-hanger', vertices: [], material: { color: [0.65, 0.39, 0.16], print: false, gloss: 0.18, grain: 0.12 } };
  [-1, 1].forEach(function (side) {
    surface(hanger, 36, 10, function (u, v) {
      const x = side * u * 0.72, y = 1.19 - 0.46 * u - 0.015 * Math.sin(u * Math.PI);
      const angle = v * Math.PI * 2, width = 0.042 + 0.012 * Math.sin(u * Math.PI);
      return [x + side * Math.sin(angle) * width * 0.44, y + Math.sin(angle) * width * 0.90, Math.cos(angle) * 0.012];
    }, side > 0);
  });
  const hook = { name: 'tshirt-hanger-hook', vertices: [], material: { color: [0.65, 0.67, 0.68], print: false, gloss: 0.70, grain: 0 } };
  tube(hook, function (u) {
    if (u < 0.3) return [0, 1.20 + u / 0.3 * 0.23, 0];
    const angle = -Math.PI / 2 + (u - 0.3) / 0.7 * Math.PI * 1.5;
    return [0.10 * Math.cos(angle), 1.53 + 0.10 * Math.sin(angle), 0];
  }, 0.008, 72);
  return [front, back, sleeves, cuffs, seam, stitch, hem, frontCollar, backCollar, facing, joining, hanger, hook];
}

module.exports = { createTshirt: createTshirt, SHIRT_COLORS: SHIRT_COLORS };
