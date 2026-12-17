(function(){
var module={exports:{}}, exports=module.exports;
const SAMPLE_SIZE = 320;
const STICKER_COLOR = '#1B365D';
const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function analyzePixels(rgba, width, height, region) {
  let transparent = 0;
  let opaque = 0;
  let totalPixels = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if (region && !region[i >> 2]) continue;
    totalPixels++;
    if (rgba[i] < 64) transparent++;
    if (rgba[i] > 180) opaque++;
  }
  const alpha = transparent > totalPixels * 0.02 && opaque > 0;
  const values = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    const j = i * 4;
    const value = alpha ? rgba[j + 3] : Math.round(0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]);
    values[i] = value;
    if (region && !region[i]) continue;
    histogram[value]++;
    total += value;
  }

  // Otsu separates the two brightness groups. The midpoint gives flat ink
  // and background colors room on both sides of the default threshold.
  let best = 0;
  let contrast = 0;
  let threshold = 127;
  let lowerCount = 0;
  let lowerTotal = 0;
  for (let value = 0; value < 255; value++) {
    lowerCount += histogram[value];
    lowerTotal += histogram[value] * value;
    const upperCount = totalPixels - lowerCount;
    if (!lowerCount || !upperCount) continue;
    const lowerMean = lowerTotal / lowerCount;
    const upperMean = (total - lowerTotal) / upperCount;
    const score = lowerCount * upperCount * (upperMean - lowerMean) ** 2;
    if (score > best) {
      best = score;
      contrast = upperMean - lowerMean;
      threshold = Math.round((upperMean + lowerMean) / 2);
    }
  }

  // Use the dominant color around the border as the default background.
  let darkBorder = 0;
  let border = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (region && !region[i]) continue;
      const inside = x > 0 && y > 0 && x < width - 1 && y < height - 1;
      if (inside && (!region || (region[i - 1] && region[i + 1] && region[i - width] && region[i + width]))) continue;
      border++;
      if (values[y * width + x] <= threshold) darkBorder++;
    }
  }
  return { rgba, width, height, values, threshold, light: alpha || darkBorder > border / 2, alpha, contrast, region, totalPixels };
}

function removeSpecks(mask, width, height, minimum) {
  const visited = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (visited[start]) continue;
    const color = mask[start];
    let count = 1;
    let touchesBorder = false;
    queue[0] = start;
    visited[start] = 1;
    for (let head = 0; head < count; head++) {
      const i = queue[head];
      const x = i % width;
      const y = Math.floor(i / width);
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) touchesBorder = true;
      for (const [dx, dy] of DIRECTIONS) {
        const nextX = x + dx;
        const nextY = y + dy;
        if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) continue;
        const next = nextY * width + nextX;
        if (visited[next] || mask[next] !== color) continue;
        visited[next] = 1;
        queue[count++] = next;
      }
    }
    if (count < minimum && (color || !touchesBorder)) {
      for (let i = 0; i < count; i++) mask[queue[i]] = 1 - color;
    }
  }
}

function simplify(points) {
  if (points.length <= 4) return points;
  // Split the closed ring at distant points before simplifying each arc.
  const [x, y] = points[0];
  let opposite = 1;
  let farthest = 0;
  for (let i = 1; i < points.length; i++) {
    const distance = (points[i][0] - x) ** 2 + (points[i][1] - y) ** 2;
    if (distance > farthest) {
      farthest = distance;
      opposite = i;
    }
  }
  const ring = points.concat([points[0]]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[opposite] = 1;
  const arcs = [[0, opposite], [opposite, points.length]];
  while (arcs.length) {
    const [start, end] = arcs.pop();
    const [ax, ay] = ring[start];
    const dx = ring[end][0] - ax;
    const dy = ring[end][1] - ay;
    const length = dx ** 2 + dy ** 2;
    let split = 0;
    let error = 0.65 ** 2;
    for (let i = start + 1; i < end; i++) {
      const rx = ring[i][0] - ax;
      const ry = ring[i][1] - ay;
      const t = length ? Math.max(0, Math.min(1, (rx * dx + ry * dy) / length)) : 0;
      const distance = (rx - t * dx) ** 2 + (ry - t * dy) ** 2;
      if (distance > error) {
        error = distance;
        split = i;
      }
    }
    if (split) {
      keep[split] = 1;
      arcs.push([start, split], [split, end]);
    }
  }
  const reduced = points.filter((_, index) => keep[index]);
  return reduced.length >= 3 ? reduced : points;
}

function traceContours(mask, width, height) {
  const stride = width + 1;
  const edges = new Uint8Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      if (!mask[pixel]) continue;
      const vertex = y * stride + x;
      if (!y || !mask[pixel - width]) edges[vertex] |= 1;
      if (x === width - 1 || !mask[pixel + 1]) edges[vertex + 1] |= 2;
      if (y === height - 1 || !mask[pixel + width]) edges[vertex + stride + 1] |= 4;
      if (!x || !mask[pixel - 1]) edges[vertex + stride] |= 8;
    }
  }
  const offsets = [1, stride, -1, -stride];
  const contours = [];
  for (let start = 0; start < edges.length; start++) {
    while (edges[start]) {
      const corners = [];
      let vertex = start;
      let direction = DIRECTIONS.findIndex((_, i) => edges[start] & (1 << i));
      let previous = -1;
      do {
        if (direction !== previous) corners.push([vertex % stride, Math.floor(vertex / stride)]);
        edges[vertex] &= ~(1 << direction);
        vertex += offsets[direction];
        previous = direction;
        // Turn right first when two contours touch diagonally. This keeps
        // separate shapes separate and preserves opposite winding for holes.
        const right = (previous + 1) % 4;
        const left = (previous + 3) % 4;
        direction = edges[vertex] & (1 << right) ? right : edges[vertex] & (1 << previous) ? previous : left;
      } while (vertex !== start);
      if (corners.length >= 4) contours.push(simplify(corners));
    }
  }
  return contours;
}

function vectorizePattern(sample, threshold, light) {
  const { width, height, values, rgba, alpha, contrast, region, totalPixels } = sample;
  if (!alpha && contrast < 14) return null;
  const mask = new Uint8Array(values.length);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = (!region || region[i]) && rgba[i * 4 + 3] >= 24 && ((values[i] > threshold) === light) ? 1 : 0;
  }
  removeSpecks(mask, width, height, Math.max(3, Math.round(totalPixels * 0.00006)));

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let ink = 0;
  const rgb = [0, 0, 0];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + 1);
    maxY = Math.max(maxY, y + 1);
    for (let c = 0; c < 3; c++) rgb[c] += rgba[i * 4 + c];
    ink++;
  }
  if (ink < Math.max(5, totalPixels * 0.001) || ink > totalPixels * 0.92) return null;
  const contours = traceContours(mask, width, height);
  return {
    width: maxX - minX,
    height: maxY - minY,
    contours: contours.map(points => points.flatMap(([x, y]) => [x - minX, y - minY])),
    sourceColor: '#' + rgb.map(value => Math.round(value / ink).toString(16).padStart(2, '0')).join(''),
  };
}

function drawVector(ctx, size, vector, color) {
  ctx.clearRect(0, 0, size, size);
  const scale = size * 0.88 / Math.max(vector.width, vector.height);
  const left = (size - vector.width * scale) / 2;
  const top = (size - vector.height * scale) / 2;
  ctx.beginPath();
  for (const points of vector.contours) {
    ctx.moveTo(left + points[0] * scale, top + points[1] * scale);
    for (let i = 2; i < points.length; i += 2) {
      ctx.lineTo(left + points[i] * scale, top + points[i + 1] * scale);
    }
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.fill();
}

function toSvg(vector, color) {
  const path = vector.contours.map(points => {
    let commands = `M${points[0]} ${points[1]}`;
    for (let i = 2; i < points.length; i += 2) commands += `L${points[i]} ${points[i + 1]}`;
    return commands + 'Z';
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vector.width} ${vector.height}"><path fill="${color}" d="${path}"/></svg>`;
}

module.exports = { SAMPLE_SIZE, STICKER_COLOR, analyzePixels, vectorizePattern, drawVector, toSvg };

window.QWVector = module.exports;
})();
