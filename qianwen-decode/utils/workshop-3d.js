// Small WebGL 1 renderer shared by the Mini Program canvas and development checks.
// A real depth buffer handles occlusion; cloth animates existing meshes on the GPU.
const { createModel } = require('./workshop-models');
const { ClothMotion, ScarfMotion } = require('./workshop-cloth-motion');
const { getPrintArea, getPrintLayout, defaultPlacement } = require('./workshop-print-layout');

const VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUV;
uniform mat4 uProjection;
uniform mat4 uModel;
uniform float uDistance;
uniform float uCloth;
uniform vec2 uSway;
uniform float uPhase;
uniform vec2 uClothRange;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUV;
vec3 drape(vec3 p) {
  float w = clamp((uClothRange.x - p.y) / max(uClothRange.y, 0.01), 0.0, 1.0);
  if (uCloth > 1.5) {
    // Move the draped sheet as a whole, with more give at the lower hem.
    // Temporal pulses bend broad areas instead of sending regular waves
    // across the fabric and competing with the underlying gravity folds.
    float softness = w * w;
    float across = clamp(p.x / 1.25, -1.0, 1.0);
    float breath = sin(uPhase * 0.71);
    float drift = sin(uPhase * 1.07 + 0.8);
    p.x += (uSway.x * 0.075 + drift * 0.0025) * softness;
    p.y += breath * 0.0015 * (0.75 + across * 0.25) * softness;
    p.z += (breath * 0.005 * (0.7 + across * 0.3)
      + drift * 0.0025 * (1.0 - across * across)
      + uSway.y * 0.085 + uSway.x * across * 0.035) * softness;
    return p;
  }
  float wave = sin(p.x * 5.0 + p.y * 3.0 + uPhase);
  p.x += uSway.x * w * w * 0.15;
  p.z += (uSway.y * 0.14 * w * w + uSway.x * wave * w * 0.028);
  return p;
}
void main() {
  vec3 localPosition = aPosition;
  vec3 localNormal = aNormal;
  if (uCloth > 0.5) {
    localPosition = drape(aPosition);
    vec3 axis = abs(aNormal.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 tangent = normalize(cross(axis, aNormal));
    vec3 bitangent = cross(aNormal, tangent);
    vec3 a = drape(aPosition + tangent * 0.002) - localPosition;
    vec3 b = drape(aPosition + bitangent * 0.002) - localPosition;
    localNormal = normalize(cross(a, b));
  }
  vec4 p = uModel * vec4(localPosition, 1.0);
  vPosition = p.xyz;
  vNormal = mat3(uModel) * localNormal;
  vUV = aUV;
  p.z -= uDistance;
  gl_Position = uProjection * p;
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUV;
uniform sampler2D uPattern;
uniform vec3 uColor;
uniform float uPrint;
uniform vec2 uFinish;
uniform float uGrain;
uniform float uScale;
uniform float uTiled;
uniform vec2 uCoverage;
uniform vec2 uCenter;
uniform float uOpaqueInk;
uniform vec4 uPrintFlags;
uniform vec4 uPrintBounds;
uniform vec4 uPrintExclude;
uniform vec4 uRepeat;
uniform vec4 uPrintShape;
float rectangle(vec2 p, vec4 r) {
  return step(r.x, p.x) * step(r.y, p.y) * step(p.x, r.z) * step(p.y, r.w);
}
float rectangleLine(vec2 p, vec4 r) {
  float outer = rectangle(p, r + vec4(-0.003, -0.002, 0.003, 0.002));
  float inner = rectangle(p, r + vec4(0.003, 0.002, -0.003, -0.002));
  return max(0.0, outer - inner);
}
vec2 shapePoint(vec2 uv) {
  vec2 p = uv - vec2(0.5, uPrintShape.x > 1.5 ? 0.0 : 0.5);
  if (uPrintShape.x > 1.5) p.x *= 2.0;
  return p;
}
float shapeMask(vec2 uv) {
  if (uPrintShape.x < 0.5) return 1.0;
  vec2 p = shapePoint(uv);
  float mask = step(length(p), uPrintShape.y);
  if (uPrintShape.x > 1.5) mask *= step(uPrintShape.z, length(p)) * step(abs(p.x) * uPrintShape.w, p.y);
  return mask;
}
float shapeLine(vec2 uv) {
  if (uPrintShape.x < 0.5) return 0.0;
  vec2 p = shapePoint(uv);
  float line = 1.0 - step(0.0035, abs(length(p) - uPrintShape.y));
  if (uPrintShape.x > 1.5) {
    line = max(line, 1.0 - step(0.0035, abs(length(p) - uPrintShape.z)));
    line = max(line, 1.0 - step(0.0035, abs(p.y - abs(p.x) * uPrintShape.w)));
  }
  return line;
}
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 base = uColor;
  vec2 uv = (vUV - uCenter) / (uCoverage * uScale) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  if (uTiled > 0.5) { uv = fract((vUV - 0.5) / uScale + 0.5); inside = 1.0; }
  if (uPrintFlags.z > 0.5) {
    uv = (fract(uv * uRepeat.xy) - 0.5) / uRepeat.zw + 0.5;
    inside *= rectangle(uv, vec4(0.0, 0.0, 1.0, 1.0));
  }
  if (uPrintFlags.x > 0.5) inside *= rectangle(vUV, uPrintBounds) * shapeMask(vUV) * (1.0 - rectangle(vUV, uPrintExclude) * uPrintFlags.y);
  vec4 ink = texture2D(uPattern, vec2(uv.x, 1.0 - uv.y));
  base = mix(base, mix(base * ink.rgb, ink.rgb, uOpaqueInk), ink.a * inside * uPrint * 0.94);
  float guide = max(rectangleLine(vUV, uPrintBounds) * shapeMask(vUV), shapeLine(vUV) * rectangle(vUV, uPrintBounds) * shapeMask(vUV));
  guide = max(guide, rectangleLine(vUV, uPrintExclude) * uPrintFlags.y);
  guide *= step(0.35, fract((vUV.x + vUV.y) * 85.0)) * uPrintFlags.w;
  base = mix(base, vec3(0.16, 0.47, 0.80), guide * 0.85);
  float weave = sin(vUV.x * 1250.0) * sin(vUV.y * 1250.0);
  base *= 1.0 - uGrain * 0.075 + weave * uGrain * 0.055;
  vec3 light = normalize(vec3(-0.6, 0.9, 1.5));
  vec3 fill = normalize(vec3(0.8, 0.2, -0.6));
  float diffuse = max(dot(n, light), 0.0);
  float rim = max(dot(n, fill), 0.0);
  vec3 eye = normalize(vec3(0.0, 0.0, 6.0) - vPosition);
  float highlight = max(dot(n, normalize(light + eye)), 0.0);
  // Silk catches a soft, broad sheen rather than the sharp white reflections
  // used for glazed ceramics. Fine folds remain legible while moving.
  float shine = mix(pow(highlight, 48.0), pow(highlight, 12.0) * 0.35, uFinish.y) * uFinish.x;
  shine += pow(1.0 - max(dot(n, eye), 0.0), 3.0) * uFinish.x * uFinish.y * 0.10;
  vec3 color = base * (0.48 + diffuse * 0.48 + rim * 0.18) + vec3(shine * 0.38);
  gl_FragColor = vec4(color, 1.0);
}`;

const BG_VERTEX = `
attribute vec2 aPosition;
varying vec2 vUV;
void main() { vUV = aPosition * 0.5 + 0.5; gl_Position = vec4(aPosition, 0.999, 1.0); }
`;
const BG_FRAGMENT = `
precision mediump float;
varying vec2 vUV;
uniform float uDark;
uniform float uAspect;
void main() {
  vec2 p = vUV - vec2(0.5, 0.56);
  p.x *= uAspect;
  float glow = clamp(1.0 - length(p) * 1.3, 0.0, 1.0);
  vec3 lightBg = mix(vec3(0.87, 0.86, 0.82), vec3(0.98, 0.97, 0.94), glow);
  vec3 darkBg = mix(vec3(0.045, 0.09, 0.16), vec3(0.15, 0.24, 0.36), glow);
  vec2 shadowPoint = (vUV - vec2(0.5, 0.13)) / vec2(0.30, 0.038);
  float shadow = exp(-dot(shadowPoint, shadowPoint) * 2.0);
  vec3 bg = mix(lightBg, darkBg, uDark) * (1.0 - shadow * 0.15);
  gl_FragColor = vec4(bg, 1.0);
}`;

function program(gl, vertexSource, fragmentSource) {
  const shaders = [];
  const result = gl.createProgram();
  try {
    [vertexSource, fragmentSource].forEach(function (source, i) {
      const shader = gl.createShader(i === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER);
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || '3D 着色器编译失败');
      gl.attachShader(result, shader);
    });
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result) || '3D 渲染器链接失败');
    return result;
  } catch (error) {
    gl.deleteProgram(result);
    throw error;
  } finally {
    shaders.forEach(function (shader) { gl.deleteShader(shader); });
  }
}

function locations(gl, shader, attributes, uniforms) {
  const result = {};
  attributes.forEach(function (name) { result[name] = gl.getAttribLocation(shader, name); });
  uniforms.forEach(function (name) { result[name] = gl.getUniformLocation(shader, name); });
  return result;
}

function rotation(x, y) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y);
  return new Float32Array([cy, sx * sy, -cx * sy, 0, 0, cx, sx, 0, sy, -sx * cy, cx * cy, 0, 0, 0, 0, 1]);
}

function perspective(aspect) {
  const f = 1 / Math.tan(Math.PI / 8), near = 0.1, far = 40;
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
}

class Workshop3D {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('当前设备未能启用 WebGL，请重试或更新微信');
    this.gl = gl;
    this.meshes = [];
    this.shader = program(gl, VERTEX, FRAGMENT);
    this.bgShader = program(gl, BG_VERTEX, BG_FRAGMENT);
    this.loc = locations(gl, this.shader, ['aPosition', 'aNormal', 'aUV'], ['uProjection', 'uModel', 'uDistance', 'uPattern', 'uColor', 'uPrint', 'uFinish', 'uGrain', 'uScale', 'uTiled', 'uCoverage', 'uCenter', 'uCloth', 'uSway', 'uPhase', 'uClothRange', 'uOpaqueInk', 'uPrintFlags', 'uPrintBounds', 'uPrintExclude', 'uRepeat', 'uPrintShape']);
    this.bgLoc = locations(gl, this.bgShader, ['aPosition'], ['uDark', 'uAspect']);
    this.background = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.background);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 0]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.options = { scale: 0.92, tiled: false, dark: false, shirtColor: '#F4F3EF' };
    this.zoom = 1;
  }

  setProduct(key) {
    this.pause();
    const model = createModel(key);
    const area = getPrintArea(key);
    const gl = this.gl;
    this.meshes.forEach(function (mesh) { gl.deleteBuffer(mesh.buffer); });
    this.meshes = model.meshes.filter(function (mesh) { return !mesh.material.internal; }).map(function (mesh) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      const side = area && area.surfaces[mesh.name] || '';
      return { buffer: buffer, material: mesh.material, count: mesh.vertices.length / 8, printSide: side };
    });
    this.product = model.product;
    this.radius = model.radius;
    this.cloth = model.cloth;
    this.editingSticker = false;
    this.printArea = area;
    // Physical UV spans let a screen-space drag move the sticker at the same
    // speed as the finger in the fixed front/back editing view.
    this.printSpan = area ? area.dimensions.map(function (n) { return n * model.unitScale; }) : null;
    this.printPanels = area ? model.meshes.filter(function (mesh) { return !!area.surfaces[mesh.name]; }) : [];
    this.paused = false;
    this.reset();
  }

  reset() {
    this.pause();
    this.paused = false;
    this.pitch = this.product.pose[0];
    this.yaw = this.product.pose[1];
    this.zoom = 1;
    this.motion = this.cloth ? this.cloth.kind === 'scarf' ? new ScarfMotion(this.pitch, this.yaw) : new ClothMotion(this.pitch, this.yaw) : null;
    this.draw();
    if (this.cloth && this.cloth.kind === 'scarf') this.animate();
  }

  resize(width, height, dpr) {
    this.cssWidth = width;
    this.cssHeight = height;
    const ratio = Math.min(dpr || 2, 2);
    this.canvas.width = Math.max(1, Math.round(width * ratio));
    this.canvas.height = Math.max(1, Math.round(height * ratio));
    this.draw();
  }

  setTexture(sourceCanvas) {
    const gl = this.gl;
    // Pixel arrays work on both browser and WeChat WebGL implementations; canvas
    // objects from a different 2D context are not accepted by every WeChat device.
    const image = sourceCanvas.getContext('2d').getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength));
    this.draw();
  }

  setOptions(options) {
    Object.assign(this.options, options);
    this.draw();
    if (this.cloth && this.cloth.kind === 'scarf' && !this.editingSticker) this.animate();
  }

  setPrintFace(face) {
    this.pause();
    this.pitch = 0;
    this.yaw = this.product.key !== 'phone' && face === 'back' ? Math.PI : 0;
    this.motion = this.cloth ? this.cloth.kind === 'scarf' ? new ScarfMotion(this.pitch, this.yaw) : new ClothMotion(this.pitch, this.yaw) : null;
    this.paused = false;
    this.draw();
    if (this.cloth && this.cloth.kind === 'scarf' && !this.editingSticker) this.animate();
  }

  setStickerEditing(editing, face) {
    this.editingSticker = editing;
    this.options.printGuide = editing;
    this.options.printFace = face;
    if (editing) this.setPrintFace(face); else {
      this.draw();
      if (this.cloth && this.cloth.kind === 'scarf') this.animate();
    }
  }

  stickerDelta(dx, dy) {
    const mode = this.options.tiled ? 'tile4' : 'single', face = this.options.printFace;
    const placement = this.options.placements && this.options.placements[face] || defaultPlacement(this.product.key, mode);
    const point = this.pointAtPrintUV(face, placement.x, placement.y);
    if (point) {
      const screen = this.projectPrintPoint(point), uv = this.pickPrintUV(face, screen[0] + dx, screen[1] + dy);
      if (uv) return [uv[0] - placement.x, uv[1] - placement.y];
    }
    const aspect = this.canvas.width / this.canvas.height;
    const halfAngle = Math.atan(Math.tan(Math.PI / 8) * Math.min(1, aspect));
    const distance = this.radius / Math.sin(halfAngle) * 1.12 / this.zoom;
    const worldPerPixel = 2 * distance * Math.tan(Math.PI / 8) / this.cssHeight;
    return [dx * worldPerPixel / this.printSpan[0], -dy * worldPerPixel / this.printSpan[1]];
  }

  pointAtPrintUV(face, u, v) {
    for (const mesh of this.printPanels) {
      if (this.printArea.surfaces[mesh.name] !== face) continue;
      const p = mesh.vertices;
      for (let i = 0; i < p.length; i += 24) {
        const ax = p[i + 6], ay = p[i + 7], bx = p[i + 14], by = p[i + 15], cx = p[i + 22], cy = p[i + 23];
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(det) < 1e-12) continue;
        const a = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / det;
        const b = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / det, c = 1 - a - b;
        if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) return [0, 1, 2].map(function (axis) { return p[i + axis] * a + p[i + 8 + axis] * b + p[i + 16 + axis] * c; });
      }
    }
    return null;
  }

  cameraDistance() {
    const aspect = this.canvas.width / this.canvas.height;
    return this.radius / Math.sin(Math.atan(Math.tan(Math.PI / 8) * Math.min(1, aspect))) * 1.12 / this.zoom;
  }

  projectPrintPoint(point) {
    const m = rotation(this.pitch, this.yaw), p = [0, 1, 2].map(function (axis) { return m[axis] * point[0] + m[4 + axis] * point[1] + m[8 + axis] * point[2]; });
    const f = 1 / Math.tan(Math.PI / 8), depth = this.cameraDistance() - p[2], aspect = this.canvas.width / this.canvas.height;
    return [(0.5 + p[0] * f / aspect / depth * 0.5) * this.cssWidth, (0.5 - p[1] * f / depth * 0.5) * this.cssHeight];
  }

  pickPrintUV(face, screenX, screenY) {
    const m = rotation(this.pitch, this.yaw), aspect = this.canvas.width / this.canvas.height, tangent = Math.tan(Math.PI / 8);
    function inverse(p) { return [0, 4, 8].map(function (axis) { return m[axis] * p[0] + m[axis + 1] * p[1] + m[axis + 2] * p[2]; }); }
    const origin = inverse([0, 0, this.cameraDistance()]);
    const ray = inverse([(screenX / this.cssWidth * 2 - 1) * aspect * tangent, (1 - screenY / this.cssHeight * 2) * tangent, -1]);
    let nearest = Infinity, hit = null;
    for (const mesh of this.printPanels) {
      if (this.printArea.surfaces[mesh.name] !== face) continue;
      const p = mesh.vertices;
      for (let i = 0; i < p.length; i += 24) {
        const ex = p[i + 8] - p[i], ey = p[i + 9] - p[i + 1], ez = p[i + 10] - p[i + 2];
        const fx = p[i + 16] - p[i], fy = p[i + 17] - p[i + 1], fz = p[i + 18] - p[i + 2];
        const hx = ray[1] * fz - ray[2] * fy, hy = ray[2] * fx - ray[0] * fz, hz = ray[0] * fy - ray[1] * fx;
        const det = ex * hx + ey * hy + ez * hz;
        if (Math.abs(det) < 1e-10) continue;
        const sx = origin[0] - p[i], sy = origin[1] - p[i + 1], sz = origin[2] - p[i + 2];
        const u = (sx * hx + sy * hy + sz * hz) / det;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex;
        const v = (ray[0] * qx + ray[1] * qy + ray[2] * qz) / det;
        if (v < -1e-6 || u + v > 1 + 1e-6) continue;
        const t = (fx * qx + fy * qy + fz * qz) / det;
        if (t <= 0 || t >= nearest) continue;
        nearest = t;
        hit = [p[i + 6] * (1 - u - v) + p[i + 14] * u + p[i + 22] * v, p[i + 7] * (1 - u - v) + p[i + 15] * u + p[i + 23] * v];
      }
    }
    return hit;
  }

  rotate(dx, dy) {
    this.yaw = (this.yaw + dx * 0.011) % (Math.PI * 2);
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + dy * 0.009));
    if (this.motion) { this.motion.impulse(dx, dy); this.animate(); }
    else this.draw();
  }

  animate() {
    if (this._frame != null || !this.motion || this.paused || !this.gl || this.lost || this.editingSticker) return;
    const tick = function (time) {
      this._frame = null;
      if (!this.gl || this.paused || this.lost || !this.motion) return;
      // Subtle ambient silk motion only needs 30 frames per second. Hidden
      // pages and disposed viewers use the same cancellation path as T-shirts.
      if (this.cloth && this.cloth.kind === 'scarf' && this._lastTime != null && time - this._lastTime < 31) { this.animate(); return; }
      const elapsed = this._lastTime == null ? 1 / 60 : Math.max(0.001, (time - this._lastTime) / 1000);
      this._lastTime = time;
      const active = this.motion.step(elapsed, this.pitch, this.yaw);
      this.draw();
      if (active) this.animate(); else this._lastTime = null;
    }.bind(this);
    this._usesCanvasRAF = typeof this.canvas.requestAnimationFrame === 'function';
    this._frame = this._usesCanvasRAF ? this.canvas.requestAnimationFrame(tick) : setTimeout(function () { tick(Date.now()); }, 16);
  }

  pause() {
    this.paused = true;
    if (this._frame != null) {
      if (this._usesCanvasRAF && this.canvas.cancelAnimationFrame) this.canvas.cancelAnimationFrame(this._frame);
      else clearTimeout(this._frame);
    }
    this._frame = null;
    this._lastTime = null;
  }

  resume() { this.paused = false; this.draw(); if (this.motion) this.animate(); }

  // At maximum zoom the bounding sphere still fits, even while rotating.
  setZoom(value) { this.zoom = Math.max(0.78, Math.min(1.12, value)); this.draw(); }

  draw() {
    if (!this.gl || this.lost) return;
    const gl = this.gl, canvas = this.canvas;
    const aspect = canvas.width / canvas.height;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.96, 0.95, 0.92, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.bgShader);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.background);
    gl.enableVertexAttribArray(this.bgLoc.aPosition);
    gl.vertexAttribPointer(this.bgLoc.aPosition, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(this.bgLoc.uDark, this.options.dark ? 1 : 0);
    gl.uniform1f(this.bgLoc.uAspect, aspect);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.bgLoc.aPosition);
    if (!this.product) return;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.shader);
    const l = this.loc;
    gl.uniformMatrix4fv(l.uProjection, false, perspective(aspect));
    gl.uniformMatrix4fv(l.uModel, false, rotation(this.motion ? this.motion.pitch : this.pitch, this.motion ? this.motion.yaw : this.yaw));
    gl.uniform2fv(l.uSway, this.motion ? [this.motion.x, this.motion.y] : [0, 0]);
    gl.uniform1f(l.uPhase, this.motion ? this.motion.phase : 0);
    gl.uniform2fv(l.uClothRange, this.cloth ? [this.cloth.anchor, this.cloth.length] : [0, 1]);
    const halfAngle = Math.atan(Math.tan(Math.PI / 8) * Math.min(1, aspect));
    gl.uniform1f(l.uDistance, this.radius / Math.sin(halfAngle) * 1.12 / this.zoom);
    gl.uniform1f(l.uScale, this.options.scale);
    // The fan's texture already contains the selected tile layout. Confine
    // that complete layout to its safe print area instead of cutting repeats
    // against the curved outer rim or the open lower skeleton.
    gl.uniform1f(l.uTiled, this.options.tiled && !this.product.boundedPrint && !this.printArea ? 1 : 0);
    gl.uniform2fv(l.uCoverage, this.product.coverage);
    gl.uniform2fv(l.uCenter, this.product.center || [0.5, 0.5]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(l.uPattern, 0);
    const hex = /^#[\da-f]{6}$/i.test(this.options.shirtColor) ? this.options.shirtColor.slice(1) : 'F4F3EF';
    const clothColor = [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; });
    this.meshes.forEach(function (mesh) {
      const editable = !!(this.printArea && mesh.printSide);
      gl.uniform4fv(l.uPrintFlags, [editable ? 1 : 0, editable && this.printArea.exclude ? 1 : 0, editable && this.options.tiled ? 1 : 0, editable && this.options.printGuide && this.options.printFace === mesh.printSide ? 1 : 0]);
      gl.uniform4fv(l.uPrintBounds, this.printArea ? this.printArea.bounds : [0, 0, 1, 1]);
      gl.uniform4fv(l.uPrintExclude, this.printArea && this.printArea.exclude ? this.printArea.exclude : [0, 0, 0, 0]);
      const shape = editable && this.printArea.shape;
      gl.uniform4fv(l.uPrintShape, shape ? [shape.kind === 'fan' ? 2 : 1, shape.radius, shape.inner || 0, shape.halfAngle ? 1 / Math.tan(shape.halfAngle) : 0] : [0, 1, 0, 0]);
      if (editable) {
        const mode = this.options.tiled ? 'tile4' : 'single';
        const layout = getPrintLayout(this.product.key, mode);
        const placement = this.options.placements && this.options.placements[mesh.printSide] || defaultPlacement(this.product.key, mode);
        gl.uniform1f(l.uScale, placement.scale);
        gl.uniform2fv(l.uCenter, [placement.x, placement.y]);
        gl.uniform2fv(l.uCoverage, layout.coverage);
        const printWidth = layout.coverage[0] * this.printSpan[0], printHeight = layout.coverage[1] * this.printSpan[1];
        const columns = 2, rows = Math.max(1, Math.round(columns * printHeight / printWidth));
        const cellWidth = printWidth / columns, cellHeight = printHeight / rows, side = Math.min(cellWidth, cellHeight);
        // Whole rows/columns plus square cells keep motifs complete and
        // undistorted at every sticker size, with no half motifs at the rim.
        gl.uniform4fv(l.uRepeat, [columns, rows, side / cellWidth, side / cellHeight]);
      } else {
        gl.uniform1f(l.uScale, this.options.scale);
        gl.uniform2fv(l.uCenter, this.product.center || [0.5, 0.5]);
        gl.uniform2fv(l.uCoverage, this.product.coverage);
        gl.uniform4fv(l.uRepeat, [1, 1, 1, 1]);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      [[l.aPosition, 3, 0], [l.aNormal, 3, 12], [l.aUV, 2, 24]].forEach(function (attr) {
        gl.enableVertexAttribArray(attr[0]); gl.vertexAttribPointer(attr[0], attr[1], gl.FLOAT, false, 32, attr[2]);
      });
      gl.uniform3fv(l.uColor, mesh.material.tint ? clothColor.map(function (c) { return c * mesh.material.tone; }) : mesh.material.color);
      gl.uniform1f(l.uCloth, mesh.material.flutter ? this.editingSticker ? 0 : 2 : mesh.material.cloth ? 1 : 0);
      gl.uniform1f(l.uOpaqueInk, mesh.material.opaqueInk ? 1 : 0);
      gl.uniform1f(l.uPrint, mesh.material.print ? 1 : 0);
      gl.uniform2fv(l.uFinish, [mesh.material.gloss, mesh.material.satin ? 1 : 0]);
      gl.uniform1f(l.uGrain, mesh.material.grain);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }, this);
    [l.aPosition, l.aNormal, l.aUV].forEach(function (index) { gl.disableVertexAttribArray(index); });
  }

  dispose() {
    this.pause();
    const gl = this.gl;
    if (!gl) return;
    this.meshes.forEach(function (mesh) { gl.deleteBuffer(mesh.buffer); });
    gl.deleteBuffer(this.background);
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this.shader);
    gl.deleteProgram(this.bgShader);
    this.meshes = [];
    this.printPanels = [];
    this.gl = null;
  }
}

module.exports = { Workshop3D: Workshop3D };
