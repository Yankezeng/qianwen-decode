const engine = require('../../utils/pattern-engine.js');
const { favorites, palettes } = require('../../utils/stores.js');
const { renderPattern, stagePreset, isDarkHex, CLOTH_INDIGO } = require('../../utils/pattern-renderer.js');

const MODES = [
  { key: 'single', label: '单枚' },
  { key: 'tile4', label: '四方' },
  { key: 'mirror', label: '镜像' },
];

const SCALES = [
  { key: 0.85, label: '留白' },
  { key: 1, label: '标准' },
  { key: 1.15, label: '满版' },
];

const GUIDE_TYPES = [
  { key: 'auto', label: '自适应' },
  { key: 'grid9', label: '九宫格' },
  { key: 'symmetry', label: '对称轴' },
  { key: 'radial', label: '放射线' },
];

const BGS = [
  { key: 'paper', label: '宣纸白', color: '#F5F4EF', dark: false },
  // 银饰专属：靛蓝土布衬底（带织纹），苗寨银器就是压在深靛布上陈列的
  { key: 'cloth', label: '靛蓝衬布', color: CLOTH_INDIGO, dark: true, cloth: true },
  { key: 'ink', label: '深靛蓝', color: '#1B365D', dark: true },
  { key: 'coal', label: '炭黑', color: '#23262B', dark: true },
];

function formatPaletteView(palette) {
  return (palette || []).map(function (c) {
    return {
      name: c.name,
      hex: c.hex,
      rgb: c.rgb,
      rgbText: 'rgb(' + c.rgb.join(', ') + ')',
      ratio: c.ratio,
      ratioPct: Math.round(c.ratio * 100),
    };
  });
}

function getNavMetrics() {
  let statusBarHeight = 24;
  let navHeight = 44;
  try {
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    statusBarHeight = win.statusBarHeight || 24;
    if (wx.getMenuButtonBoundingClientRect) {
      const cap = wx.getMenuButtonBoundingClientRect();
      if (cap && cap.height) {
        navHeight = (cap.top - statusBarHeight) * 2 + cap.height;
      }
    }
  } catch (e) {}
  return { statusBarHeight: statusBarHeight, navHeight: Math.max(40, navHeight) };
}

function drawExportGuides(ctx, size, guideType, structureType, dark) {
  const preset = guideType !== 'auto'
    ? guideType
    : (structureType === 'radial' ? 'radial' : (structureType === 'grid' ? 'grid9' : 'symmetry'));
  const inkLine = dark ? 'rgba(245,244,239,0.35)' : 'rgba(27,54,93,0.32)';
  const vermLine = 'rgba(200,62,55,0.55)';
  ctx.save();
  ctx.lineWidth = Math.max(1, size * 0.002);
  ctx.setLineDash([size * 0.015, size * 0.012]);

  // 中轴
  ctx.strokeStyle = preset === 'symmetry' ? vermLine : inkLine;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  if (preset === 'grid9') {
    ctx.strokeStyle = inkLine;
    ctx.beginPath();
    [1 / 3, 2 / 3].forEach(function (r) {
      ctx.moveTo(size * r, 0);
      ctx.lineTo(size * r, size);
      ctx.moveTo(0, size * r);
      ctx.lineTo(size, size * r);
    });
    ctx.stroke();
  } else if (preset === 'symmetry' || preset === 'radial') {
    ctx.strokeStyle = inkLine;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size, size);
    ctx.moveTo(size, 0);
    ctx.lineTo(0, size);
    ctx.stroke();
    if (preset === 'radial') {
      ctx.strokeStyle = vermLine;
      [0.22, 0.39].forEach(function (rad) {
        ctx.beginPath();
        ctx.arc(size * 0.5, size * 0.5, size * rad, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
  }
  ctx.restore();
}

Page({
  data: {
    statusBarHeight: 24,
    navHeight: 44,
    id: '',
    pattern: null,
    originPalette: [],
    paletteSwapped: false,
    paletteView: [],
    structureLabel: '',
    anatomyNote: '',
    modes: MODES,
    mode: 'single',
    scales: SCALES,
    stageScale: 1,
    guideTypes: GUIDE_TYPES,
    guideType: 'auto',
    bgs: BGS,
    bgColor: '#F5F4EF',
    bgKey: 'paper',
    bgLabel: '宣纸白',
    isDarkStage: false,
    isSilver: false,
    showGuides: false,
    copied: '',
    exportFormat: 'hex',
    formats: [
      { key: 'hex', label: 'HEX' },
      { key: 'rgb', label: 'RGB' },
      { key: 'css', label: 'CSS' },
      { key: 'json', label: 'JSON' },
    ],
    baseStyle: 'lineart',
    baseBg: 'transparent',
    baseScale: 2,
    baseWithGuides: true,
    related: [],
    authState: 'checking',
    isFav: false,
    favId: null,
  },

  onLoad: function (options) {
    const nav = getNavMetrics();
    const id = options.id || '';
    const raw = engine.getById(id) || engine.patterns[0];
    const p = Object.assign({}, raw, { palette: raw.palette.slice() });
    const labels = {
      symmetry_x: '左右对称',
      symmetry_y: '上下对称',
      radial: '中心放射',
      grid: '网格阵列',
      spiral: '螺旋连续',
      wave: '波形连绵',
    };
    const stLabel = labels[p.semantics.structure_type] || p.semantics.structure_type;
    const anatomyNote = stLabel + ' · 繁简 ' + Math.round(p.semantics.axis_x * 100) + '% · 张扬 ' + Math.round(p.semantics.axis_y * 100) + '%';
    const all = engine.patterns.filter(function (x) {
      return x.id !== p.id && x.semantics.structure_type === p.semantics.structure_type;
    }).slice(0, 3).map(function (x) {
      return {
        id: x.id,
        name: x.name,
        craft: x.craft,
        palette: x.palette,
        motif: x.motif,
        semantics: x.semantics,
      };
    });
    // 陈列底色按工艺走：银饰默认深靛衬布，刺绣/蜡染仍是宣纸白
    const stage = stagePreset(p.craft);
    this.setData({
      statusBarHeight: nav.statusBarHeight,
      navHeight: nav.navHeight,
      id: p.id,
      pattern: p,
      originPalette: raw.palette,
      paletteView: formatPaletteView(p.palette),
      structureLabel: stLabel,
      anatomyNote: anatomyNote,
      related: all,
      bgKey: stage.key,
      bgColor: stage.color,
      bgLabel: stage.label,
      isDarkStage: stage.dark,
      isSilver: stage.cloth,
    });
  },

  onShow: function () {
    this.checkFav();
  },

  onReady: function () {
    this.drawPaletteCanvas();
  },

  onBackTap: function () {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/discover/discover' });
    }
  },

  async checkFav() {
    const result = await getApp().ensureSession();
    if (result.error || !result.data) {
      getApp().resetSession();
      this.setData({ authState: 'signed-out', isFav: false, favId: null });
      return;
    }
    this.setData({ authState: 'signed-in' });
    const res = await favorites.list();
    if (res.error) return;
    const mine = (res.data || []).filter(function (f) {
      return f.patternId === this.data.id;
    }.bind(this));
    this.setData({ isFav: mine.length > 0, favId: mine.length ? mine[0].id : null });
  },

  async onToggleFav() {
    if (this.data.authState !== 'signed-in') {
      wx.showToast({ title: '请先在“我的”登录', icon: 'none' });
      return;
    }
    const p = this.data.pattern;
    if (this.data.isFav) {
      const res = await favorites.remove(this.data.favId);
      if (res.error) {
        wx.showToast({ title: '取消收藏失败', icon: 'none' });
        return;
      }
      this.setData({ isFav: false, favId: null });
      wx.showToast({ title: '已取消收藏', icon: 'none' });
    } else {
      const res = await favorites.create({
        patternId: p.id,
        patternName: p.name,
        craft: p.craft,
        region: p.region,
        motif: p.motif,
        palette: p.palette,
      });
      if (res.error) {
        wx.showToast({ title: res.error.message || '收藏失败', icon: 'none' });
        return;
      }
      this.setData({ isFav: true, favId: res.data ? res.data.id : null });
      wx.showToast({ title: '已收藏到云端', icon: 'none' });
    }
  },

  // 配色主辅色轮换试色
  onSwapPalette: function () {
    const cur = this.data.pattern.palette;
    if (!cur || cur.length < 2) return;
    const rotated = cur.slice(1).concat([cur[0]]);
    // 保持占比字段按原始顺序或同步携带色值
    const nextPattern = Object.assign({}, this.data.pattern, { palette: rotated });
    const isOrigin = rotated[0].hex === this.data.originPalette[0].hex;
    const that = this;
    this.setData({
      pattern: nextPattern,
      paletteView: formatPaletteView(rotated),
      paletteSwapped: !isOrigin,
    }, function () {
      that.drawPaletteCanvas();
    });
  },

  onResetPalette: function () {
    const origin = this.data.originPalette.slice();
    const nextPattern = Object.assign({}, this.data.pattern, { palette: origin });
    const that = this;
    this.setData({
      pattern: nextPattern,
      paletteView: formatPaletteView(origin),
      paletteSwapped: false,
    }, function () {
      that.drawPaletteCanvas();
    });
  },

  async onSavePalette() {
    if (this.data.authState !== 'signed-in') {
      wx.showToast({ title: '请先在“我的”登录', icon: 'none' });
      return;
    }
    const p = this.data.pattern;
    const res = await palettes.create({
      name: p.name + (this.data.paletteSwapped ? ' · 变奏' : ' · 原色'),
      patternId: p.id,
      patternName: p.name,
      colors: p.palette,
    });
    if (res.error) {
      wx.showToast({ title: res.error.message || '保存失败', icon: 'none' });
      return;
    }
    wx.showToast({ title: '已存入配色库', icon: 'none' });
  },

  onModeTap: function (e) {
    this.setData({ mode: e.currentTarget.dataset.mode });
  },

  onScaleTap: function (e) {
    this.setData({ stageScale: Number(e.currentTarget.dataset.scale) });
  },

  onBgTap: function (e) {
    const key = e.currentTarget.dataset.key;
    const item = BGS.filter(function (b) { return b.key === key; })[0] || BGS[0];
    this.setData({
      bgKey: item.key,
      bgColor: item.color,
      bgLabel: item.label,
      isDarkStage: item.dark,
    });
  },

  onToggleGuides: function () {
    this.setData({ showGuides: !this.data.showGuides });
  },

  onGuideTypeTap: function (e) {
    this.setData({ guideType: e.currentTarget.dataset.guide });
  },

  onCopyColor: function (e) {
    const hex = e.currentTarget.dataset.hex;
    const rgbText = e.currentTarget.dataset.rgb;
    const format = this.data.exportFormat;
    const text = format === 'rgb' ? rgbText : hex;
    const that = this;
    wx.setClipboardData({
      data: String(text),
      success: function () {
        that.setData({ copied: hex });
        wx.showToast({ title: '已复制 ' + text, icon: 'none' });
        setTimeout(function () {
          that.setData({ copied: '' });
        }, 1500);
      },
    });
  },

  onFormatChange: function (e) {
    this.setData({ exportFormat: e.currentTarget.dataset.format });
  },

  onCopyAll: function () {
    const p = this.data.pattern;
    const format = this.data.exportFormat;
    let text = '';
    if (format === 'css') {
      text = p.palette.map(function (c, i) {
        return '  --pattern-color-' + (i + 1) + ': ' + c.hex + '; /* ' + c.name + ' */';
      }).join('\n');
      text = ':root {\n' + text + '\n}';
    } else if (format === 'json') {
      text = JSON.stringify(p.palette.map(function (c) {
        return { name: c.name, hex: c.hex, rgb: c.rgb, ratio: c.ratio };
      }), null, 2);
    } else if (format === 'rgb') {
      text = p.palette.map(function (c) {
        return c.name + ' rgb(' + c.rgb.join(', ') + ')';
      }).join('\n');
    } else {
      text = p.palette.map(function (c) {
        return c.name + ' ' + c.hex + '  ' + Math.round(c.ratio * 100) + '%';
      }).join('\n');
    }
    wx.setClipboardData({
      data: text,
      success: function () {
        wx.showToast({ title: '整套配色已复制', icon: 'none' });
      },
    });
  },

  drawPaletteCanvas: function () {
    const p = this.data.pattern;
    if (!p) return;
    const that = this;
    const query = wx.createSelectorQuery().in(this);
    query.select('#palette-canvas').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) return;
      const canvas = res[0].node;
      that._paletteCanvas = canvas;
      const ctx = canvas.getContext('2d');
      const dpr = 2;
      canvas.width = 720 * dpr;
      canvas.height = 360 * dpr;
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#F5F4EF';
      ctx.fillRect(0, 0, 720, 360);
      ctx.fillStyle = '#1B365D';
      ctx.fillRect(0, 0, 720, 72);
      ctx.fillStyle = '#FCFBF8';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('黔纹解码 · ' + p.name, 28, 46);
      ctx.fillStyle = '#AEBFD2';
      ctx.font = '18px sans-serif';
      ctx.fillText(p.craft + ' · ' + p.region, 440, 44);

      let rx = 28;
      const totalW = 664;
      p.palette.forEach(function (c) {
        const w = totalW * c.ratio;
        ctx.fillStyle = c.hex;
        ctx.fillRect(rx, 92, w, 18);
        rx += w;
      });

      const n = p.palette.length;
      const gap = 14;
      const cw = (totalW - gap * (n - 1)) / n;
      p.palette.forEach(function (c, i) {
        const x = 28 + i * (cw + gap);
        ctx.fillStyle = c.hex;
        ctx.fillRect(x, 128, cw, 130);
        ctx.strokeStyle = '#E5E2DA';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, 128, cw, 130);

        ctx.fillStyle = '#1B365D';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(c.name + '  ' + Math.round(c.ratio * 100) + '%', x, 286);
        ctx.fillStyle = '#4B5B6B';
        ctx.font = '17px monospace';
        ctx.fillText(c.hex, x, 314);
        ctx.fillText('rgb(' + c.rgb.join(', ') + ')', x, 338);
      });
    });
  },

  onExportPaletteImage: function () {
    if (!this._paletteCanvas) {
      this.drawPaletteCanvas();
      wx.showToast({ title: '正在准备画布，请再试一次', icon: 'none' });
      return;
    }
    // 画布 backing store 已按 dpr 放大（720×360 逻辑尺寸 × 2 = 1440×720），
    // 导出区域必须用 canvas.width / canvas.height，否则只会截取左上四分之一。
    const canvas = this._paletteCanvas;
    const outW = canvas.width || 1440;
    const outH = canvas.height || 720;
    wx.showLoading({ title: '生成色卡…' });
    wx.canvasToTempFilePath({
      canvas: canvas,
      x: 0,
      y: 0,
      width: outW,
      height: outH,
      destWidth: outW,
      destHeight: outH,
      fileType: 'png',
      success: function (res) {
        wx.hideLoading();
        wx.previewImage({ urls: [res.tempFilePath] });
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '色卡生成失败', icon: 'none' });
      },
    });
  },

  onBaseStyleTap: function (e) {
    this.setData({ baseStyle: e.currentTarget.dataset.style });
  },

  onBaseBgTap: function (e) {
    this.setData({ baseBg: e.currentTarget.dataset.bg });
  },

  onBaseScaleTap: function (e) {
    this.setData({ baseScale: Number(e.currentTarget.dataset.scale) });
  },

  onToggleBaseGuides: function () {
    this.setData({ baseWithGuides: !this.data.baseWithGuides });
  },

  onExportBase: function () {
    const p = this.data.pattern;
    if (!p) return;
    const size = 720 * this.data.baseScale;
    const bgMap = { transparent: 'transparent', paper: '#F5F4EF', cloth: 'cloth' };
    const bg = bgMap[this.data.baseBg] || '#F5F4EF';
    const variant = this.data.baseStyle;
    const mode = this.data.mode;
    const stageScale = this.data.stageScale;
    const withGuides = this.data.baseWithGuides;
    const guideType = this.data.guideType;

    wx.showLoading({ title: '渲染底图中…' });
    const query = wx.createSelectorQuery().in(this);
    query.select('#base-export-canvas').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) {
        wx.hideLoading();
        wx.showToast({ title: '画布初始化失败', icon: 'none' });
        return;
      }
      const canvas = res[0].node;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      renderPattern(ctx, size, {
        motif: p.motif,
        craft: p.craft,
        palette: p.palette,
        mode: mode,
        variant: variant,
        bg: bg,
        scale: stageScale,
        params: p.render_params || null,
      });
      if (withGuides) {
        // 参考线在深底上要用亮色，否则整层辅助线埋在靛蓝里
        const stageDark = bg === 'cloth' || isDarkHex(bg);
        drawExportGuides(ctx, size, guideType, p.semantics && p.semantics.structure_type, stageDark);
      }
      wx.canvasToTempFilePath({
        canvas: canvas,
        width: size,
        height: size,
        destWidth: size,
        destHeight: size,
        fileType: 'png',
        success: function (out) {
          wx.hideLoading();
          wx.previewImage({ urls: [out.tempFilePath] });
        },
        fail: function () {
          wx.hideLoading();
          wx.showToast({ title: '底图导出失败', icon: 'none' });
        },
      });
    });
  },

  onGoWorkshop: function () {
    const app = getApp();
    app.globalData.activePatternId = this.data.id;
    app.globalData.activeCustomPalette = this.data.paletteSwapped ? this.data.pattern.palette : null;
    wx.switchTab({ url: '/pages/workshop/workshop' });
  },

  onOpenRelated: function (e) {
    const id = e.currentTarget.dataset.id;
    wx.redirectTo({ url: '/pages/workbench/workbench?id=' + id });
  },
});
