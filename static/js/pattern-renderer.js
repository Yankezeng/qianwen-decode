(function(){
var module={exports:{}}, exports=module.exports;
// 黔纹解码 · 非遗工艺级 Canvas 2D 纹样渲染引擎
// 根据 craft 自动切换渲染通道：
// - 苗绣：丝线平行排针光泽 + 数纱十字挑花肌理 + 双层对比滚边 + 锯齿绣边
// - 蜡染：全幅分支冰裂纹 + 蓝靛晕染柔边 + 点蜡连珠
// - 银饰：金属高光渐变 + 浮雕投影 + 镂空花丝与炸珠颗粒
//
// 底色通道（bg）：
// - '#hex' / 'transparent'：直接指定
// - 'auto'：按工艺取陈列底色——银饰铺深靛土布衬底（带织纹与展台暗角），刺绣/蜡染走宣纸白
// - 'cloth'：强制深靛衬布
// - darkStage: true：底色由页面（CSS）提供时，画布保持透明但配色按暗底处理

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') {
    return 'rgba(27,54,93,' + alpha + ')';
  }
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean;
  const r = parseInt(full.slice(0, 2), 16) || 27;
  const g = parseInt(full.slice(2, 4), 16) || 54;
  const b = parseInt(full.slice(4, 6), 16) || 93;
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

function isDarkHex(hex) {
  if (!hex || hex === 'transparent') return false;
  const clean = hex.replace('#', '');
  if (clean.length < 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) < 128;
}

function luminanceOf(hex) {
  if (!hex || typeof hex !== 'string') return 128;
  const clean = hex.replace('#', '');
  if (clean.length < 6) return 128;
  return parseInt(clean.slice(0, 2), 16) * 0.299 +
    parseInt(clean.slice(2, 4), 16) * 0.587 +
    parseInt(clean.slice(4, 6), 16) * 0.114;
}

// 深底提亮：银饰里的靛蓝辅色（#1B365D）落在深靛衬布上会糊成一片，
// 按比例与月白混色抬到中明度——既保留辅色的纵深，又不丢银器的亮度层次。
function liftForDark(hex, amount) {
  const clean = (hex || '').replace('#', '');
  if (clean.length < 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const tR = 157, tG = 179, tB = 203;
  function mix(c, t) { return Math.round(c + (t - c) * amount); }
  const toHex = function (n) { return ('0' + n.toString(16)).slice(-2); };
  return '#' + toHex(mix(r, tR)) + toHex(mix(g, tG)) + toHex(mix(b, tB));
}

// 深靛土布衬底——银饰在苗寨就是压在靛蓝土布上陈列的，暗底才是它的真实语境
const CLOTH_INDIGO = '#101E33';

// 工艺默认底色：银饰上衬布，刺绣/蜡染仍走宣纸白
const CRAFT_STAGE_BG = {
  silver: CLOTH_INDIGO,
  batik: '#F5F4EF',
  embroidery: '#F5F4EF',
};

/**
 * 解析底色。支持几种写法：
 * - 直接给 hex（'#F5F4EF' / 'transparent'）
 * - 'auto'：按工艺自动取默认底色（银饰 = 深靛衬布）
 * - 'cloth'：强制深靛衬布
 * - 'none'：完全不铺底（底色由页面提供，如工作台台面）
 */
function resolveStage(bg, craft) {
  const kind = detectCraftKind(craft);
  if (!bg || bg === 'auto') {
    return { color: CRAFT_STAGE_BG[kind] || '#F5F4EF', cloth: kind === 'silver', kind: kind };
  }
  if (bg === 'none') {
    return { color: 'none', cloth: false, kind: kind };
  }
  if (bg === 'cloth' || bg === CLOTH_INDIGO) {
    return { color: CLOTH_INDIGO, cloth: true, kind: kind };
  }
  return { color: bg, cloth: false, kind: kind };
}

function resolveStageBg(bg, craft) {
  return resolveStage(bg, craft).color;
}

// 页面级底色预设（供工作台等页面复用，保持与 Canvas 渲染同一处定义）
function stagePreset(craft) {
  const stage = resolveStage('auto', craft);
  if (stage.cloth) {
    return {
      key: 'cloth',
      label: '靛蓝衬布',
      color: CLOTH_INDIGO,
      dark: true,
      cloth: true,
      token: 'cloth',
    };
  }
  return {
    key: 'paper',
    label: '宣纸白',
    color: '#F5F4EF',
    dark: false,
    cloth: false,
    token: '#F5F4EF',
  };
}

// 靛蓝土布的织纹与染斑：让暗底是一块布，而不是一个纯色方块
function drawClothTexture(ctx, size) {
  ctx.save();
  // 经线（竖向，细密，带手织粗细不匀）
  const warp = Math.max(2, size * 0.009);
  let wi = 0;
  for (let x = 0; x < size; x += warp) {
    const slub = wi % 5 === 0 ? 1.7 : (wi % 3 === 0 ? 0.55 : 1);
    ctx.fillStyle = 'rgba(206, 224, 250, ' + (0.062 * slub).toFixed(3) + ')';
    ctx.fillRect(x, 0, Math.max(1, warp * 0.38), size);
    wi++;
  }
  // 纬线（横向，略稀且压暗，形成经纬交错）
  const weft = Math.max(2, size * 0.012);
  for (let y = 0; y < size; y += weft) {
    ctx.fillStyle = 'rgba(2, 8, 18, 0.25)';
    ctx.fillRect(0, y, size, Math.max(1, weft * 0.32));
  }
  // 靛染不匀的大块淡斑（固定坐标，保证每次渲染完全一致）
  const blotches = [
    [0.24, 0.22, 0.34],
    [0.72, 0.35, 0.26],
    [0.55, 0.78, 0.30],
    [0.16, 0.68, 0.22],
  ];
  blotches.forEach(function (b) {
    const g = ctx.createRadialGradient(b[0] * size, b[1] * size, 0, b[0] * size, b[1] * size, b[2] * size);
    g.addColorStop(0, 'rgba(150, 178, 214, 0.055)');
    g.addColorStop(1, 'rgba(150, 178, 214, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
  // 展台聚光 + 四周暗角，把视线收到银器上
  const v = ctx.createRadialGradient(size * 0.5, size * 0.44, size * 0.10, size * 0.5, size * 0.5, size * 0.80);
  v.addColorStop(0, 'rgba(255, 255, 255, 0.075)');
  v.addColorStop(0.45, 'rgba(255, 255, 255, 0.012)');
  v.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function detectCraftKind(craft) {
  if (!craft || typeof craft !== 'string') return 'embroidery';
  if (craft.indexOf('银饰') !== -1) return 'silver';
  if (craft.indexOf('蜡染') !== -1) return 'batik';
  return 'embroidery';
}

/**
 * 解析配色。darkStage 用于「底色由页面提供（画布透明）」的场景：
 * 画布本身不画底，但银饰仍需按暗底处理辅色提亮与冷光包边。
 */
function resolveColors(palette, variant, bg, craft, darkStage) {
  const darkBg = isDarkHex(bg) || darkStage === true;
  const craftKind = detectCraftKind(craft);
  if (variant === 'lineart') {
    const stroke = darkBg ? '#F5F4EF' : '#1B365D';
    return {
      c0: stroke,
      c1: hexToRgba(stroke, 0.72),
      c2: hexToRgba(stroke, 0.42),
      ink: stroke,
      paper: bg && bg !== 'transparent' ? bg : '#F5F4EF',
      lineart: true,
      craftKind: craftKind,
      isCrossStitch: craft && (craft.indexOf('数纱') !== -1 || craft.indexOf('挑花') !== -1),
      darkBg: darkBg,
    };
  }
  const c0 = (palette && palette[0] && palette[0].hex) || '#1B365D';
  let c1 = (palette && palette[1] && palette[1].hex) || '#C83E37';
  const c2 = (palette && palette[2] && palette[2].hex) || '#EBF0F2';
  // 银饰压深底时提亮过暗的辅色，否则靛蓝铺在靛蓝布上等于消失
  let silverC0 = c0;
  if (darkBg && craftKind === 'silver') {
    if (luminanceOf(c1) < 112) c1 = liftForDark(c1, 0.58);
    if (luminanceOf(c0) < 96) silverC0 = liftForDark(c0, 0.5);
  }
  return {
    c0: silverC0,
    c1: c1,
    c2: c2,
    ink: darkBg ? '#EBF0F2' : '#1B365D',
    paper: bg && bg !== 'transparent' ? bg : '#F5F4EF',
    lineart: false,
    craftKind: craftKind,
    isCrossStitch: craft && (craft.indexOf('数纱') !== -1 || craft.indexOf('挑花') !== -1),
    darkBg: darkBg,
  };
}

function makeSilverGradient(ctx, s) {
  const grad = ctx.createLinearGradient(0, -s * 0.4, s * 0.35, s * 0.4);
  grad.addColorStop(0, '#F8FAFC');
  grad.addColorStop(0.32, '#CFD7DF');
  grad.addColorStop(0.62, '#8F9CA9');
  grad.addColorStop(1, '#EEF2F6');
  return grad;
}

// 核心工艺填充：苗绣排针丝光 / 蜡染晕染 / 银饰金属渐变
// 顺序：填充 → 描边 → 苗绣排针（clip 到形状）。
// 注意：排针必须放在描边之后，否则最后一根针脚会残留在 current path 上，
// 被随后的 ctx.stroke() 当成纹样轮廓再描一遍，形成一条贯穿画面的斜线。
function paintCraftShape(ctx, s, col, fillColor, strokeColor, lineWidth, stitchAngle) {
  if (!col.lineart) {
    ctx.save();
    if (col.craftKind === 'silver') {
      // 深底上用暗投影托起银片（浅投影在靛蓝布上完全看不见）
      ctx.shadowColor = col.darkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(27, 54, 93, 0.22)';
      ctx.shadowBlur = s * (col.darkBg ? 0.032 : 0.025);
      ctx.shadowOffsetY = s * (col.darkBg ? 0.012 : 0.01);
      ctx.fillStyle = fillColor === col.c0 ? makeSilverGradient(ctx, s) : fillColor;
      ctx.fill();
    } else {
      if (col.craftKind === 'batik') {
        ctx.shadowColor = hexToRgba(fillColor, 0.28);
        ctx.shadowBlur = s * 0.024;
      }
      ctx.fillStyle = fillColor;
      ctx.fill();
    }
    ctx.restore();
  }

  // 描边 + 苗绣双层滚边（current path 此时仍是形状本体）
  ctx.save();
  ctx.strokeStyle = strokeColor || col.c0;
  ctx.lineWidth = lineWidth || s * 0.015;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  // 暗底银器描一圈冷光包边，模拟靛蓝土布上的金属反光
  if (!col.lineart && col.craftKind === 'silver' && col.darkBg) {
    ctx.strokeStyle = 'rgba(206, 226, 248, 0.20)';
    ctx.lineWidth = (lineWidth || s * 0.015) * 2.4;
    ctx.stroke();
  }
  if (!col.lineart && col.craftKind === 'embroidery') {
    ctx.strokeStyle = hexToRgba(col.c2, 0.55);
    ctx.lineWidth = (lineWidth || s * 0.015) * 0.42;
    ctx.stroke();
  }
  ctx.restore();

  // 苗绣丝线排针质感（clip 到形状本体后沿角度画细密丝光线）
  if (!col.lineart && col.craftKind === 'embroidery') {
    ctx.save();
    ctx.clip();
    const step = Math.max(2, s * 0.016);
    const diag = s * 1.1;
    ctx.rotate(stitchAngle || 0.45);
    ctx.lineWidth = Math.max(0.7, s * 0.005);
    for (let pos = -diag; pos <= diag; pos += step) {
      const idx = Math.round(pos / step);
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(15,25,40,0.09)';
      ctx.beginPath();
      ctx.moveTo(pos, -diag);
      ctx.lineTo(pos, diag);
      ctx.stroke();
    }
    if (col.isCrossStitch) {
      ctx.rotate(-((stitchAngle || 0.45) * 2));
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      for (let pos2 = -diag; pos2 <= diag; pos2 += step * 1.5) {
        ctx.beginPath();
        ctx.moveTo(pos2, -diag);
        ctx.lineTo(pos2, diag);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawSawtoothRing(ctx, cx, cy, rInner, rOuter, teeth, color, lineWidth) {
  ctx.save();
  ctx.beginPath();
  const total = teeth * 2;
  for (let i = 0; i <= total; i++) {
    const ang = (i / total) * Math.PI * 2;
    const rad = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawBeadRing(ctx, cx, cy, radius, count, dotR, color, silverLook) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const bx = cx + Math.cos(a) * radius;
    const by = cy + Math.sin(a) * radius;
    ctx.beginPath();
    ctx.arc(bx, by, dotR, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (silverLook) {
      ctx.beginPath();
      ctx.arc(bx - dotR * 0.28, by - dotR * 0.28, dotR * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fill();
    }
  }
  ctx.restore();
}

// 蜡染全幅分支冰裂纹网络
function drawCrackleTexture(ctx, size, col) {
  if (col.lineart) return;
  ctx.save();
  const alpha = col.craftKind === 'batik' ? 0.14 : 0.06;
  ctx.strokeStyle = hexToRgba(col.ink, alpha);
  ctx.lineWidth = size * 0.0038;
  ctx.lineCap = 'round';
  const branches = [
    [[0.04, 0.16], [0.18, 0.22], [0.24, 0.38], [0.16, 0.56], [0.28, 0.72]],
    [[0.18, 0.22], [0.34, 0.14], [0.46, 0.04]],
    [[0.24, 0.38], [0.38, 0.36]],
    [[0.94, 0.14], [0.78, 0.24], [0.84, 0.44], [0.72, 0.60], [0.88, 0.78]],
    [[0.78, 0.24], [0.64, 0.16], [0.56, 0.05]],
    [[0.08, 0.88], [0.26, 0.76], [0.42, 0.84], [0.58, 0.95]],
    [[0.92, 0.86], [0.74, 0.78], [0.62, 0.88]],
  ];
  branches.forEach(function (pts) {
    ctx.beginPath();
    pts.forEach(function (pt, idx) {
      if (idx === 0) ctx.moveTo(pt[0] * size, pt[1] * size);
      else ctx.lineTo(pt[0] * size, pt[1] * size);
    });
    ctx.stroke();
  });
  ctx.restore();
}

// 精致双线护框与四角苗绣回纹
function drawFrameOrnaments(ctx, size, col) {
  if (col.showFrame === false) return;
  const s = size;
  const pad = s * 0.055;
  ctx.save();
  ctx.strokeStyle = hexToRgba(col.c0, col.lineart ? 0.35 : 0.22);
  ctx.lineWidth = s * 0.006;
  if (col.craftKind === 'embroidery') {
    ctx.setLineDash([s * 0.022, s * 0.014]);
  }
  ctx.strokeRect(pad, pad, s - pad * 2, s - pad * 2);
  ctx.setLineDash([]);

  // 四角回纹
  const p = s * 0.055;
  const L = s * 0.135;
  const step = s * 0.036;
  ctx.strokeStyle = hexToRgba(col.c0, col.lineart ? 0.55 : 0.50);
  ctx.lineWidth = s * 0.011;
  ctx.lineCap = 'square';
  const corners = [
    [1, 1, p, p],
    [-1, 1, s - p, p],
    [1, -1, p, s - p],
    [-1, -1, s - p, s - p],
  ];
  corners.forEach(function (c) {
    const sx = c[0], sy = c[1], ox = c[2], oy = c[3];
    ctx.beginPath();
    ctx.moveTo(ox, oy + sy * L);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox + sx * L, oy);
    ctx.lineTo(ox + sx * L, oy + sy * step * 1.35);
    ctx.lineTo(ox + sx * step * 1.35, oy + sy * step * 1.35);
    ctx.lineTo(ox + sx * step * 1.35, oy + sy * step * 2.35);
    ctx.stroke();
  });
  ctx.restore();
}

function drawButterfly(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.51;
  drawFrameOrnaments(ctx, s, col);

  function drawWingPair(side) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(side, 1);

    // 上翼主瓣
    ctx.beginPath();
    ctx.moveTo(s * 0.03, -s * 0.04);
    ctx.bezierCurveTo(s * 0.16, -s * 0.37, s * 0.41, -s * 0.35, s * 0.39, -s * 0.11);
    ctx.bezierCurveTo(s * 0.37, s * 0.02, s * 0.18, s * 0.05, s * 0.03, s * 0.02);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.016, side * 0.5);

    // 上翼破线绣内斑
    ctx.beginPath();
    ctx.moveTo(s * 0.09, -s * 0.06);
    ctx.bezierCurveTo(s * 0.18, -s * 0.26, s * 0.32, -s * 0.25, s * 0.30, -s * 0.11);
    ctx.bezierCurveTo(s * 0.28, -s * 0.02, s * 0.16, -s * 0.01, s * 0.09, -s * 0.06);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c1, col.lineart ? col.c0 : col.c2, s * 0.011, -side * 0.4);

    // 翅眼同心银珠环
    ctx.beginPath();
    ctx.arc(s * 0.23, -s * 0.13, s * 0.046, 0, Math.PI * 2);
    paintCraftShape(ctx, s, col, col.c2, col.c0, s * 0.010, 0);

    ctx.beginPath();
    ctx.arc(s * 0.23, -s * 0.13, s * 0.018, 0, Math.PI * 2);
    ctx.fillStyle = col.c1;
    ctx.fill();

    // 下翼
    ctx.beginPath();
    ctx.moveTo(s * 0.03, s * 0.03);
    ctx.bezierCurveTo(s * 0.22, s * 0.05, s * 0.36, s * 0.19, s * 0.26, s * 0.31);
    ctx.bezierCurveTo(s * 0.17, s * 0.37, s * 0.06, s * 0.25, s * 0.03, s * 0.11);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.015, -side * 0.3);

    // 下翼镂空水滴纹
    ctx.beginPath();
    ctx.ellipse(s * 0.17, s * 0.18, s * 0.054, s * 0.028, 0.55, 0, Math.PI * 2);
    paintCraftShape(ctx, s, col, col.c2, col.c0, s * 0.01, 0);

    // 触角卷须与端珠
    ctx.beginPath();
    ctx.moveTo(s * 0.015, -s * 0.18);
    ctx.quadraticCurveTo(s * 0.055, -s * 0.34, s * 0.13, -s * 0.37);
    ctx.strokeStyle = col.c0;
    ctx.lineWidth = s * 0.014;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s * 0.135, -s * 0.365, s * 0.018, 0, Math.PI * 2);
    ctx.fillStyle = col.c1;
    ctx.fill();

    ctx.restore();
  }

  drawWingPair(1);
  drawWingPair(-1);

  // 蝴蝶中轴身躯
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.02, s * 0.038, s * 0.20, 0, 0, Math.PI * 2);
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.015, 0);

  ctx.strokeStyle = col.lineart ? col.c0 : col.c2;
  ctx.lineWidth = s * 0.01;
  [-0.09, -0.03, 0.03, 0.09, 0.15].forEach(function (dy) {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.024, cy + s * dy);
    ctx.lineTo(cx + s * 0.024, cy + s * dy);
    ctx.stroke();
  });

  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.18, s * 0.044, 0, Math.PI * 2);
  paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.014, 0);
  ctx.restore();
}

function drawSpiral(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  drawCrackleTexture(ctx, s, col);

  // 外圈蜡染锯齿护边 + 点蜡连珠
  drawSawtoothRing(ctx, cx, cy, s * 0.38, s * 0.43, 28, hexToRgba(col.c0, 0.78), s * 0.012);
  drawBeadRing(ctx, cx, cy, s * 0.455, 20, s * 0.013, col.c0, false);

  ctx.save();
  if (col.craftKind === 'batik' && !col.lineart) {
    ctx.shadowColor = hexToRgba(col.c0, 0.28);
    ctx.shadowBlur = s * 0.022;
  }
  for (let arm = 0; arm < 2; arm++) {
    ctx.beginPath();
    const turns = 2.7;
    const steps = 140;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = arm * Math.PI + t * turns * Math.PI * 2;
      const rad = s * 0.045 + t * s * 0.32;
      const x = cx + Math.cos(angle) * rad;
      const y = cy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = arm === 0 ? col.c0 : col.c1;
    ctx.lineWidth = s * (arm === 0 ? 0.032 : 0.020);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // 中心太极涡眼
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.058, 0, Math.PI * 2);
  paintCraftShape(ctx, s, col, col.c2, col.c0, s * 0.018, 0.3);
  ctx.restore();
}

/* ── 铜鼓太阳纹 · 形状文法参数化重建 ────────────────────────────────
 * 不是描摹照片，而是从照片读出构成规则，再用旋转/阵列重新生成。
 * 参数取自 _datasets/gen_sun_motif.py 对 mr-030（贵州苗族蜡染实拍）的重建：
 *   外圈三角芒 → 芒根点阵 → 双圈 → 四出大瓣 → 八出小瓣 → 瓣间涡卷 → 花心
 * 七层结构，改 rays / dots 就能得到另一枚铜鼓，不用重画。
 */
const SUN_SHAPE = {
  rays: 24,        // 外圈芒数
  dots: 30,        // 芒根点阵
  bigPetals: 4,    // 四出大瓣
  smallPetals: 8,  // 八出小瓣
  coreDots: 14,    // 花心连珠
  spiralTurns: 1.6,
};

// 极坐标：0° 朝正上，顺时针为正
function sunPolar(r, deg) {
  const a = (deg * Math.PI) / 180;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}

// 追加一枚尖头花瓣到当前路径（不自开路径，便于整组一次性工艺填充）
function addSunPetalPath(ctx, cx, cy, angDeg, rIn, rOut, halfW) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angDeg * Math.PI) / 180);
  const rMid = rIn + (rOut - rIn) * 0.62;
  const hw = (halfW * Math.PI) / 180;
  const ctrlX = Math.sin(hw) * rMid;
  const ctrlY = -Math.cos(hw) * rMid;
  ctx.moveTo(0, -rIn);
  ctx.bezierCurveTo(ctrlX, ctrlY, ctrlX * 0.34, -rOut, 0, -rOut);
  ctx.bezierCurveTo(-ctrlX * 0.34, -rOut, -ctrlX, ctrlY, 0, -rIn);
  ctx.closePath();
  ctx.restore();
}

function strokeSunSpiral(ctx, cx, cy, r, turns, startDeg, lw, color) {
  ctx.save();
  ctx.beginPath();
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = sunPolar(r * (0.15 + 0.85 * t), startDeg + t * 360 * turns);
    if (i === 0) ctx.moveTo(cx + p.x, cy + p.y);
    else ctx.lineTo(cx + p.x, cy + p.y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawSun(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  const P = Object.assign({}, SUN_SHAPE, col.sunParams || {});
  ctx.save();

  // ① 外圈三角芒：24 枚合进一条路径，只做一次排针/晕染填充
  const rBase = s * 0.348, rTip = s * 0.458;
  const halfW = (360 / P.rays) * 0.42;
  ctx.beginPath();
  for (let i = 0; i < P.rays; i++) {
    const ang = (i * 360) / P.rays;
    const a1 = sunPolar(rBase, ang - halfW);
    const a2 = sunPolar(rBase, ang + halfW);
    const ap = sunPolar(rTip, ang);
    ctx.moveTo(cx + ap.x, cy + ap.y);
    ctx.lineTo(cx + a1.x, cy + a1.y);
    ctx.lineTo(cx + a2.x, cy + a2.y);
    ctx.closePath();
  }
  paintCraftShape(ctx, s, col, col.c0, hexToRgba(col.c0, 0.85), s * 0.007, 0.15);

  // ② 芒根点阵（点蜡连珠）
  drawBeadRing(ctx, cx, cy, s * 0.319, P.dots, s * 0.0094, col.c0,
    col.craftKind === 'silver' && !col.lineart);

  // ③ 双圈
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.286, 0, Math.PI * 2);
  ctx.strokeStyle = col.c0;
  ctx.lineWidth = s * 0.0123;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.264, 0, Math.PI * 2);
  ctx.lineWidth = s * 0.0054;
  ctx.stroke();

  // ④ 四出大瓣（正十字）
  ctx.beginPath();
  for (let i = 0; i < P.bigPetals; i++) {
    addSunPetalPath(ctx, cx, cy, (i * 360) / P.bigPetals + (P.petalOffset || 0),
      s * 0.065, s * 0.246, 24);
  }
  paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.009, 1.0);

  // 冰裂纹只落在花瓣内部：蜡染的冰裂本来就是在留白处崩开的，放到空白区会像划痕
  ctx.save();
  ctx.clip();
  drawCrackleTexture(ctx, s, col);
  ctx.restore();

  // ⑤ 八出小瓣（斜向 22.5° 错位，压在大瓣之上）
  ctx.beginPath();
  const smallStep = 360 / P.smallPetals;
  for (let i = 0; i < P.smallPetals; i++) {
    addSunPetalPath(ctx, cx, cy, i * smallStep + smallStep / 2, s * 0.094, s * 0.181, 11);
  }
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.006, 0.6);

  // ⑥ 瓣间涡卷（涡妥母题的微缩引用）
  for (let i = 0; i < P.bigPetals; i++) {
    const ang = (360 / P.bigPetals) * i + 360 / (P.bigPetals * 2);
    const o = sunPolar(s * 0.188, ang);
    strokeSunSpiral(ctx, cx + o.x, cy + o.y, s * 0.042, P.spiralTurns, ang + 180,
      s * 0.0078, col.lineart ? col.c0 : col.c1);
  }

  // ⑦ 花心
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.062, 0, Math.PI * 2);
  ctx.strokeStyle = col.c0;
  ctx.lineWidth = s * 0.011;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.022, 0, Math.PI * 2);
  ctx.fillStyle = col.lineart ? col.c0 : col.c1;
  ctx.fill();

  drawBeadRing(ctx, cx, cy, s * 0.042, P.coreDots, s * 0.0062, col.c0, false);
  ctx.restore();
}

function drawConcentric(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  const isSilver = col.craftKind === 'silver' && !col.lineart;
  ctx.save();

  drawSawtoothRing(ctx, cx, cy, s * 0.40, s * 0.455, 32, col.c0, s * 0.014);

  // 同心金属/弦纹层
  const rings = [
    { r: 0.37, w: 0.024, c: col.c0 },
    { r: 0.295, w: 0.015, c: col.c1 },
    { r: 0.215, w: 0.020, c: col.c0 },
    { r: 0.135, w: 0.014, c: col.c1 },
  ];
  rings.forEach(function (rg) {
    ctx.beginPath();
    ctx.arc(cx, cy, s * rg.r, 0, Math.PI * 2);
    ctx.strokeStyle = isSilver && rg.c === col.c0 ? makeSilverGradient(ctx, s) : rg.c;
    ctx.lineWidth = s * rg.w;
    ctx.stroke();
  });

  // 镂空银珠炸珠圈
  drawBeadRing(ctx, cx, cy, s * 0.332, 24, s * 0.013, col.c0, isSilver);
  drawBeadRing(ctx, cx, cy, s * 0.175, 14, s * 0.012, col.c1, isSilver);

  // 八角铜鼓星芒中心
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rad = i % 2 === 0 ? s * 0.105 : s * 0.048;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.012, 0.4);
  ctx.restore();
}

function drawDiamond(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  drawFrameOrnaments(ctx, s, col);
  ctx.save();

  function diamondPath(x, y, rx, ry) {
    ctx.beginPath();
    ctx.moveTo(x, y - ry);
    ctx.lineTo(x + rx, y);
    ctx.lineTo(x, y + ry);
    ctx.lineTo(x - rx, y);
    ctx.closePath();
  }

  const offsets = [
    [0.21, 0.21], [0.79, 0.21], [0.21, 0.79], [0.79, 0.79],
  ];
  offsets.forEach(function (o, idx) {
    diamondPath(s * o[0], s * o[1], s * 0.135, s * 0.135);
    paintCraftShape(ctx, s, col, hexToRgba(idx % 2 === 0 ? col.c0 : col.c1, 0.22), col.c0, s * 0.013, 0.78);

    diamondPath(s * o[0], s * o[1], s * 0.06, s * 0.06);
    paintCraftShape(ctx, s, col, col.c1, col.c1, s * 0.01, -0.78);
  });

  diamondPath(cx, cy, s * 0.36, s * 0.36);
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.018, 0.78);

  diamondPath(cx, cy, s * 0.255, s * 0.255);
  paintCraftShape(ctx, s, col, col.c2, col.lineart ? col.c0 : col.c1, s * 0.016, -0.78);

  diamondPath(cx, cy, s * 0.145, s * 0.145);
  paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.014, 0.78);

  ctx.strokeStyle = col.lineart ? col.c0 : col.c2;
  ctx.lineWidth = s * 0.016;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.085, cy);
  ctx.lineTo(cx + s * 0.085, cy);
  ctx.moveTo(cx, cy - s * 0.085);
  ctx.lineTo(cx, cy + s * 0.085);
  ctx.stroke();
  ctx.restore();
}

function drawFish(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  drawFrameOrnaments(ctx, s, col);

  function singleFish(flipY) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flipY, flipY);

    ctx.beginPath();
    ctx.moveTo(-s * 0.30, -s * 0.15);
    ctx.quadraticCurveTo(0, -s * 0.32, s * 0.23, -s * 0.12);
    ctx.lineTo(s * 0.36, -s * 0.22);
    ctx.lineTo(s * 0.32, -s * 0.10);
    ctx.lineTo(s * 0.38, -s * 0.01);
    ctx.lineTo(s * 0.22, -s * 0.06);
    ctx.quadraticCurveTo(-s * 0.02, -s * 0.02, -s * 0.30, -s * 0.15);
    ctx.closePath();

    paintCraftShape(ctx, s, col, flipY > 0 ? col.c0 : col.c1, col.c0, s * 0.016, flipY * 0.4);

    ctx.strokeStyle = col.lineart ? col.c0 : col.c2;
    ctx.lineWidth = s * 0.011;
    [-0.08, 0.0, 0.08].forEach(function (dx) {
      ctx.beginPath();
      ctx.arc(s * dx, -s * 0.15, s * 0.056, -Math.PI * 0.65, Math.PI * 0.35);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.arc(-s * 0.18, -s * 0.15, s * 0.022, 0, Math.PI * 2);
    ctx.fillStyle = col.lineart ? col.c0 : col.c2;
    ctx.fill();

    ctx.restore();
  }

  singleFish(1);
  singleFish(-1);

  ctx.save();
  [-0.095, 0, 0.095].forEach(function (dx, i) {
    ctx.beginPath();
    ctx.arc(cx + s * dx, cy, s * (i === 1 ? 0.032 : 0.018), 0, Math.PI * 2);
    paintCraftShape(ctx, s, col, i === 1 ? col.c1 : col.c2, col.c0, s * 0.012, 0);
  });
  ctx.restore();
}

function drawBird(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.52;
  drawCrackleTexture(ctx, s, col);

  function drawWing(side) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(s * 0.04, -s * 0.04);
    ctx.lineTo(s * 0.41, -s * 0.26);
    ctx.lineTo(s * 0.36, -s * 0.11);
    ctx.lineTo(s * 0.40, -s * 0.02);
    ctx.lineTo(s * 0.29, s * 0.04);
    ctx.lineTo(s * 0.33, s * 0.12);
    ctx.lineTo(s * 0.05, s * 0.08);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.016, side * 0.45);

    ctx.beginPath();
    ctx.moveTo(s * 0.09, -s * 0.01);
    ctx.lineTo(s * 0.29, -s * 0.13);
    ctx.lineTo(s * 0.23, s * 0.03);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c2, col.lineart ? col.c0 : col.c1, s * 0.012, -side * 0.3);

    ctx.beginPath();
    ctx.moveTo(s * 0.02, s * 0.14);
    ctx.lineTo(s * 0.17, s * 0.37);
    ctx.lineTo(s * 0.05, s * 0.32);
    ctx.closePath();
    paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.012, side * 0.2);
    ctx.restore();
  }

  drawWing(1);
  drawWing(-1);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.17);
  ctx.lineTo(cx + s * 0.078, cy + s * 0.02);
  ctx.lineTo(cx, cy + s * 0.25);
  ctx.lineTo(cx - s * 0.078, cy + s * 0.02);
  ctx.closePath();
  paintCraftShape(ctx, s, col, col.c1, col.c0, s * 0.016, 0.2);

  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.23, s * 0.058, 0, Math.PI * 2);
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.014, 0);

  [[-0.065, -0.355], [0, -0.385], [0.065, -0.355]].forEach(function (pt) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.28);
    ctx.lineTo(cx + s * pt[0], cy + s * pt[1]);
    ctx.strokeStyle = col.c1;
    ctx.lineWidth = s * 0.014;
    ctx.lineCap = 'round';
    ctx.stroke();
  });
  ctx.restore();
}

function drawWave(ctx, s, col) {
  drawCrackleTexture(ctx, s, col);
  ctx.save();
  if (col.craftKind === 'batik' && !col.lineart) {
    ctx.shadowColor = hexToRgba(col.c0, 0.22);
    ctx.shadowBlur = s * 0.018;
  }
  const rows = [0.22, 0.42, 0.62, 0.82];
  rows.forEach(function (ry, rIdx) {
    const baseY = s * ry;
    const amp = s * 0.082;
    const color = rIdx % 2 === 0 ? col.c0 : col.c1;

    ctx.beginPath();
    ctx.moveTo(s * 0.05, baseY);
    ctx.bezierCurveTo(s * 0.17, baseY - amp, s * 0.27, baseY - amp, s * 0.35, baseY);
    ctx.bezierCurveTo(s * 0.43, baseY + amp, s * 0.57, baseY + amp, s * 0.65, baseY);
    ctx.bezierCurveTo(s * 0.73, baseY - amp, s * 0.83, baseY - amp, s * 0.95, baseY);
    ctx.strokeStyle = color;
    ctx.lineWidth = s * 0.028;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s * 0.05, baseY + s * 0.052);
    ctx.bezierCurveTo(s * 0.17, baseY + s * 0.052 - amp * 0.65, s * 0.27, baseY + s * 0.052 - amp * 0.65, s * 0.35, baseY + s * 0.052);
    ctx.bezierCurveTo(s * 0.43, baseY + s * 0.052 + amp * 0.65, s * 0.57, baseY + s * 0.052 + amp * 0.65, s * 0.65, baseY + s * 0.052);
    ctx.bezierCurveTo(s * 0.73, baseY + s * 0.052 - amp * 0.65, s * 0.83, baseY + s * 0.052 - amp * 0.65, s * 0.95, baseY + s * 0.052);
    ctx.strokeStyle = hexToRgba(col.c0, 0.45);
    ctx.lineWidth = s * 0.011;
    ctx.stroke();
  });

  [0.21, 0.79].forEach(function (px) {
    [0.13, 0.52].forEach(function (py) {
      ctx.beginPath();
      ctx.arc(s * px, s * py, s * 0.018, 0, Math.PI * 2);
      ctx.fillStyle = col.c1;
      ctx.fill();
    });
  });
  ctx.restore();
}

function drawLeaf(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.52;
  drawFrameOrnaments(ctx, s, col);
  ctx.save();

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.38);
  ctx.lineTo(cx + s * 0.075, cy - s * 0.17);
  ctx.lineTo(cx + s * 0.31, cy - s * 0.23);
  ctx.lineTo(cx + s * 0.18, cy - s * 0.02);
  ctx.lineTo(cx + s * 0.36, cy + s * 0.09);
  ctx.lineTo(cx + s * 0.14, cy + s * 0.14);
  ctx.lineTo(cx + s * 0.19, cy + s * 0.28);
  ctx.lineTo(cx, cy + s * 0.20);
  ctx.lineTo(cx - s * 0.19, cy + s * 0.28);
  ctx.lineTo(cx - s * 0.14, cy + s * 0.14);
  ctx.lineTo(cx - s * 0.36, cy + s * 0.09);
  ctx.lineTo(cx - s * 0.18, cy - s * 0.02);
  ctx.lineTo(cx - s * 0.31, cy - s * 0.23);
  ctx.lineTo(cx - s * 0.075, cy - s * 0.17);
  ctx.closePath();
  paintCraftShape(ctx, s, col, col.c0, col.c0, s * 0.018, 0.35);

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.25);
  ctx.lineTo(cx + s * 0.05, cy - s * 0.08);
  ctx.lineTo(cx + s * 0.20, cy - s * 0.13);
  ctx.lineTo(cx + s * 0.10, cy + s * 0.02);
  ctx.lineTo(cx + s * 0.22, cy + s * 0.08);
  ctx.lineTo(cx, cy + s * 0.12);
  ctx.lineTo(cx - s * 0.22, cy + s * 0.08);
  ctx.lineTo(cx - s * 0.10, cy + s * 0.02);
  ctx.lineTo(cx - s * 0.20, cy - s * 0.13);
  ctx.lineTo(cx - s * 0.05, cy - s * 0.08);
  ctx.closePath();
  paintCraftShape(ctx, s, col, col.c1, col.lineart ? col.c0 : col.c2, s * 0.012, -0.35);

  ctx.strokeStyle = col.lineart ? col.c0 : col.c2;
  ctx.lineWidth = s * 0.014;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.37);
  ctx.lineTo(cx, cy - s * 0.23);
  ctx.moveTo(cx, cy + s * 0.05);
  ctx.lineTo(cx + s * 0.19, cy - s * 0.11);
  ctx.moveTo(cx, cy + s * 0.05);
  ctx.lineTo(cx - s * 0.19, cy - s * 0.11);
  ctx.stroke();
  ctx.restore();
}

function drawFlower(ctx, s, col) {
  const cx = s * 0.5, cy = s * 0.5;
  drawFrameOrnaments(ctx, s, col);
  ctx.save();

  drawBeadRing(ctx, cx, cy, s * 0.43, 16, s * 0.012, hexToRgba(col.c0, 0.58), false);

  const petals = 8;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.085);
    ctx.lineTo(s * 0.08, -s * 0.23);
    ctx.lineTo(0, -s * 0.39);
    ctx.lineTo(-s * 0.08, -s * 0.23);
    ctx.closePath();

    paintCraftShape(ctx, s, col, i % 2 === 0 ? col.c0 : col.c1, col.c0, s * 0.014, 0.78);

    ctx.beginPath();
    ctx.moveTo(0, -s * 0.13);
    ctx.lineTo(0, -s * 0.31);
    ctx.strokeStyle = col.lineart ? col.c0 : col.c2;
    ctx.lineWidth = s * 0.010;
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.115, 0, Math.PI * 2);
  paintCraftShape(ctx, s, col, col.c2, col.c0, s * 0.018, 0);

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.048, 0, Math.PI * 2);
  ctx.fillStyle = col.c1;
  ctx.fill();
  ctx.restore();
}

function drawSingleMotif(ctx, size, motif, palette, variant, bg, craft, params, darkStage, showFrame) {
  const col = resolveColors(palette, variant, bg, craft, darkStage);
  col.showFrame = showFrame !== false;
  if (params && typeof params === 'object') {
    col.sunParams = params;
  }
  switch (motif) {
    case 'butterfly': drawButterfly(ctx, size, col); break;
    case 'spiral': drawSpiral(ctx, size, col); break;
    case 'sun': drawSun(ctx, size, col); break;
    case 'concentric': drawConcentric(ctx, size, col); break;
    case 'diamond': drawDiamond(ctx, size, col); break;
    case 'fish': drawFish(ctx, size, col); break;
    case 'bird': drawBird(ctx, size, col); break;
    case 'wave': drawWave(ctx, size, col); break;
    case 'leaf': drawLeaf(ctx, size, col); break;
    case 'flower': drawFlower(ctx, size, col); break;
    default: drawDiamond(ctx, size, col); break;
  }
}

/**
 * 统一绘制入口：支持 craft 材质通道、scale 缩放、single / tile4 / mirror、color / lineart
 */
function renderPattern(ctx, size, options) {
  const opts = options || {};
  const motif = opts.motif || 'diamond';
  const palette = opts.palette || [];
  const mode = opts.mode || 'single';
  const variant = opts.variant || 'color';
  const craft = opts.craft || '';
  const scale = typeof opts.scale === 'number' ? opts.scale : 1;
  const params = opts.params || null;
  // darkStage：底色由页面提供（画布透明）时，显式告知「场景是暗底」
  const darkStage = opts.darkStage === true;
  const showFrame = opts.showFrame !== false;
  // bg 支持 hex / 'transparent' / 'auto' / 'cloth'，由工艺决定默认陈列底色
  const stage = resolveStage(opts.bg, craft);
  const bg = stage.color;

  ctx.clearRect(0, 0, size, size);
  if (bg && bg !== 'transparent' && bg !== 'none') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    if (stage.cloth) {
      drawClothTexture(ctx, size);
    }
  }

  ctx.save();
  if (scale !== 1) {
    ctx.translate(size * 0.5, size * 0.5);
    ctx.scale(scale, scale);
    ctx.translate(-size * 0.5, -size * 0.5);
  }

  if (mode === 'tile4') {
    const half = size * 0.5;
    for (let row = 0; row < 2; row++) {
      for (let colIdx = 0; colIdx < 2; colIdx++) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(colIdx * half, row * half, half, half);
        ctx.clip();
        ctx.translate(colIdx * half, row * half);
        drawSingleMotif(ctx, half, motif, palette, variant, bg, craft, params, darkStage, showFrame);
        ctx.restore();
      }
    }
    ctx.restore();
    return;
  }

  if (mode === 'mirror') {
    const half = size * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, half, size);
    ctx.clip();
    ctx.translate(0, size * 0.25);
    drawSingleMotif(ctx, half, motif, palette, variant, bg, craft, params, darkStage, showFrame);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(half, 0, half, size);
    ctx.clip();
    ctx.translate(size, size * 0.25);
    ctx.scale(-1, 1);
    drawSingleMotif(ctx, half, motif, palette, variant, bg, craft, params, darkStage, showFrame);
    ctx.restore();
    ctx.restore();
    return;
  }

  drawSingleMotif(ctx, size, motif, palette, variant, bg, craft, params, darkStage, showFrame);
  ctx.restore();
}

module.exports = {
  renderPattern: renderPattern,
  hexToRgba: hexToRgba,
  isDarkHex: isDarkHex,
  resolveStage: resolveStage,
  resolveStageBg: resolveStageBg,
  stagePreset: stagePreset,
  detectCraftKind: detectCraftKind,
  CLOTH_INDIGO: CLOTH_INDIGO,
};

window.QWRenderer = module.exports;
})();
