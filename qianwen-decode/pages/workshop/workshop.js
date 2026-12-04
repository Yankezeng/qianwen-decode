const engine = require('../../utils/pattern-engine.js');
const { cloud } = require('../../utils/cloud');
const { orders } = require('../../utils/stores.js');
const { renderPattern } = require('../../utils/pattern-renderer.js');

const PRODUCTS = [
  { key: 'cup', label: '陶瓷杯', sub: '圆柱弧面釉印' },
  { key: 'bag', label: '帆布袋', sub: '粗麻织物网印' },
  { key: 'scarf', label: '丝巾', sub: '真丝斜垂印染' },
];

const STAGE_THEMES = [
  { key: 'studio', label: '宣纸台面', bg: '#EAE6DC', dark: false },
  { key: 'indigo', label: '深靛展台', bg: '#1B365D', dark: true },
];

Page({
  data: {
    products: PRODUCTS,
    product: 'cup',
    productLabel: '陶瓷杯',
    printMode: 'single', // single | tile4
    printScale: 92, // 65 ~ 125 (%)
    stageThemes: STAGE_THEMES,
    stageTheme: 'studio',
    previewPattern: null,
    patternPicker: [],
    pickerIndex: 0,
    extracted: false,
    authState: 'checking',
    orderNo: '',
    orderList: [],
    orderError: '',
    submitting: false,
  },

  onLoad: function () {
    const list = engine.patterns.map(function (p) {
      return {
        id: p.id,
        name: p.name,
        craft: p.craft,
        motif: p.motif,
        palette: p.palette,
        semantics: p.semantics,
      };
    });
    this._imageCache = {};
    this.setData({ patternPicker: list, previewPattern: list[0] });
  },

  onReady: function () {
    this.initCanvases();
  },

  onShow: function () {
    // 从工作台 switchTab 进来时，组件自身的选中态同步不可靠，这里显式写死
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar) {
      tabBar.setData({ selected: 1 });
    }

    const app = getApp();
    const incomingId = app.globalData && app.globalData.activePatternId;
    const customPal = app.globalData && app.globalData.activeCustomPalette;
    if (incomingId && this.data.patternPicker.length) {
      const idx = this.data.patternPicker.findIndex(function (p) { return p.id === incomingId; });
      if (idx >= 0) {
        const base = this.data.patternPicker[idx];
        const nextPattern = customPal && customPal.length
          ? Object.assign({}, base, { palette: customPal })
          : base;
        this.setData({
          pickerIndex: idx,
          previewPattern: nextPattern,
        }, function () {
          this.renderMockup();
        }.bind(this));
      }
      app.globalData.activePatternId = '';
      app.globalData.activeCustomPalette = null;
    }
    this.restore();
  },

  initCanvases: function () {
    const that = this;
    const query = wx.createSelectorQuery().in(this);
    query.select('#mockup-canvas').fields({ node: true, size: true });
    query.select('#pattern-src-canvas').fields({ node: true, size: true });
    query.exec(function (res) {
      if (!res || !res[0] || !res[0].node || !res[1] || !res[1].node) return;
      that._mockupCanvas = res[0].node;
      that._srcCanvas = res[1].node;
      that.renderMockup();
    });
  },

  loadCanvasImage: function (canvas, src) {
    const key = src;
    if (this._imageCache[key]) {
      return Promise.resolve(this._imageCache[key]);
    }
    const that = this;
    return new Promise(function (resolve, reject) {
      const img = canvas.createImage();
      img.onload = function () {
        that._imageCache[key] = img;
        resolve(img);
      };
      img.onerror = function (err) {
        reject(err);
      };
      img.src = src;
    });
  },

  async renderMockup() {
    if (!this._mockupCanvas || !this._srcCanvas || !this.data.previewPattern) {
      return;
    }
    const mockupCanvas = this._mockupCanvas;
    const srcCanvas = this._srcCanvas;
    const product = this.data.product;
    const p = this.data.previewPattern;
    const printMode = this.data.printMode;
    const ps = (this.data.printScale || 92) / 100;
    const isDarkTheme = this.data.stageTheme === 'indigo';

    const S = 560;
    const dpr = 2;
    if (mockupCanvas.width !== S * dpr) {
      mockupCanvas.width = S * dpr;
      mockupCanvas.height = S * dpr;
    }
    const ctx = mockupCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. 影棚台面渐变底
    const bgGrad = ctx.createRadialGradient(S * 0.5, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.68);
    if (isDarkTheme) {
      bgGrad.addColorStop(0, '#294B7D');
      bgGrad.addColorStop(1, '#142947');
    } else {
      bgGrad.addColorStop(0, '#FAF8F2');
      bgGrad.addColorStop(1, '#E6E1D5');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, S, S);

    // 2. 在源画布绘制透明底纹样
    const srcSize = 480;
    if (srcCanvas.width !== srcSize) {
      srcCanvas.width = srcSize;
      srcCanvas.height = srcSize;
    }
    const srcCtx = srcCanvas.getContext('2d');
    renderPattern(srcCtx, srcSize, {
      motif: p.motif,
      craft: p.craft,
      palette: p.palette,
      mode: printMode,
      variant: 'color',
      bg: 'transparent',
      scale: 1,
      params: p.render_params || null,
    });

    // 3. 加载白坯底图与高光遮罩图
    try {
      const baseSrc = '/assets/workshop/' + product + '-base.png';
      const overSrc = '/assets/workshop/' + product + '-overlay.png';
      const imgs = await Promise.all([
        this.loadCanvasImage(mockupCanvas, baseSrc),
        this.loadCanvasImage(mockupCanvas, overSrc),
      ]);
      const baseImg = imgs[0];
      const overImg = imgs[1];

      // 绘制白坯底图
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(baseImg, 0, 0, S, S);

      // 4. 逐列曲面/织物变形贴图（multiply 正片叠底）
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';

      if (product === 'cup') {
        const cx = 0.455 * S;
        const rxMid = 0.220 * S;
        const strips = 56;
        const sw = srcSize / strips;
        const dh = 0.36 * S * ps;
        const baseY = 0.515 * S - dh * 0.5;
        const span = Math.PI * 0.72 * Math.min(1.12, ps);
        for (let i = 0; i < strips; i++) {
          const u0 = i / strips;
          const u1 = (i + 1) / strips;
          const uc = (u0 + u1) * 0.5;
          const t0 = (u0 - 0.5) * span;
          const t1 = (u1 - 0.5) * span;
          const tc = (uc - 0.5) * span;
          const x0 = cx + Math.sin(t0) * rxMid;
          const x1 = cx + Math.sin(t1) * rxMid;
          const dw = Math.max(0.8, x1 - x0);
          const arcDrop = 0.028 * S * Math.cos(tc * 1.1);
          ctx.globalAlpha = 0.88 * Math.pow(Math.max(0.25, Math.cos(tc)), 0.4);
          ctx.drawImage(srcCanvas, u0 * srcSize, 0, sw, srcSize, x0, baseY + arcDrop, dw + 0.6, dh);
        }
      } else if (product === 'bag') {
        const cx = 0.50 * S;
        const cy = 0.615 * S;
        const boxW = 0.36 * S * ps;
        const boxH = 0.36 * S * ps;
        const strips = 36;
        const sw = srcSize / strips;
        const dw = boxW / strips;
        ctx.globalAlpha = 0.88;
        for (let i = 0; i < strips; i++) {
          const u = i / strips;
          const dx = cx - boxW * 0.5 + i * dw;
          const foldShift = Math.sin((u - 0.5) * Math.PI * 2.5) * (S * 0.005);
          ctx.drawImage(srcCanvas, u * srcSize, 0, sw, srcSize, dx, cy - boxH * 0.5 + foldShift, dw + 0.6, boxH);
        }
      } else {
        // 丝巾：斜垂角度 + 柔软褶皱波纹
        const w = 0.48 * S * ps;
        const strips = 40;
        const sw = srcSize / strips;
        const dw = w / strips;
        ctx.translate(0.50 * S, 0.50 * S);
        ctx.rotate(-0.095);
        ctx.globalAlpha = 0.90;
        for (let i = 0; i < strips; i++) {
          const u = i / strips;
          const dx = -w * 0.5 + i * dw;
          const silkWave = Math.sin(u * Math.PI * 3.2) * (S * 0.008);
          ctx.drawImage(srcCanvas, u * srcSize, 0, sw, srcSize, dx, -w * 0.5 + silkWave, dw + 0.6, w);
        }
      }
      ctx.restore();

      // 5. 叠加陶瓷高光/织物折痕遮罩
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(overImg, 0, 0, S, S);
    } catch (err) {
      // 忽略单次图片加载异常
    }
  },

  onExportMockup: function () {
    if (!this._mockupCanvas) return;
    // 样机画布 backing store 为 560×560 逻辑尺寸 × dpr(2) = 1120×1120，
    // 导出区域必须取 canvas.width / canvas.height，传 560 会只截到左上角。
    const canvas = this._mockupCanvas;
    const outW = canvas.width || 1120;
    const outH = canvas.height || 1120;
    wx.showLoading({ title: '生成高清打样图…' });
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
        wx.showToast({ title: '导出失败', icon: 'none' });
      },
    });
  },

  async restore() {
    this.setData({ authState: 'checking' });
    const result = await getApp().ensureSession();
    if (result.error || !result.data) {
      getApp().resetSession();
      this.setData({ authState: 'signed-out', orderList: [] });
      return;
    }
    this.setData({ authState: 'signed-in' });
    this.loadOrders();
  },

  async onSignedIn() {
    getApp().resetSession();
    await this.restore();
  },

  async loadOrders() {
    const res = await orders.list();
    if (res.error) {
      this.setData({ orderError: res.error.message || '读取打样单失败', orderList: [] });
      return;
    }
    const enriched = (res.data || []).map(function (item) {
      const found = item.patternId ? engine.getById(item.patternId) : null;
      return Object.assign({}, item, {
        thumbPattern: found || {
          id: item.patternId || 'custom',
          motif: 'diamond',
          palette: item.palette && item.palette.length ? item.palette : [{ hex: '#1B365D' }, { hex: '#C83E37' }],
        },
      });
    });
    this.setData({ orderList: enriched, orderError: '' });
  },

  onProductTap: function (e) {
    const key = e.currentTarget.dataset.key;
    const item = PRODUCTS.filter(function (p) { return p.key === key; })[0];
    this.setData({ product: key, productLabel: item ? item.label : '陶瓷杯' }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onPrintModeTap: function (e) {
    this.setData({ printMode: e.currentTarget.dataset.mode }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onStageThemeTap: function (e) {
    this.setData({ stageTheme: e.currentTarget.dataset.theme }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onScaleChanging: function (e) {
    this.setData({ printScale: e.detail.value });
    this.renderMockup();
  },

  onScaleChange: function (e) {
    this.setData({ printScale: e.detail.value }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onPickerChange: function (e) {
    const idx = Number(e.detail.value);
    this.setData({ pickerIndex: idx, previewPattern: this.data.patternPicker[idx] }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onTakePhoto: function () {
    const that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      success: function (res) {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        wx.showToast({ title: '已选图，提取能力待接入', icon: 'none' });
        that.setData({ extracted: true });
      },
      fail: function () {},
    });
  },

  async onSubmitOrder() {
    if (this.data.submitting) return;
    if (this.data.authState !== 'signed-in') {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    const p = this.data.previewPattern || {};
    const no = 'QW' + Date.now().toString().slice(-8);
    this.setData({ submitting: true });
    const res = await orders.create({
      orderNo: no,
      product: this.data.productLabel,
      patternId: p.id || '',
      patternName: p.name || '',
      palette: p.palette || [],
    });
    this.setData({ submitting: false });
    if (res.error) {
      wx.showToast({ title: res.error.message || '保存失败', icon: 'none' });
      return;
    }
    this.setData({ orderNo: no });
    wx.showToast({ title: '打样单已保存', icon: 'none' });
    this.loadOrders();
  },

  onRemoveOrder(e) {
    const id = e.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '删除打样单',
      content: '确认删除这条打样记录吗？',
      confirmColor: '#C83E37',
      success: async function (modalRes) {
        if (!modalRes.confirm) return;
        const res = await orders.remove(id);
        if (res.error) {
          wx.showToast({ title: '删除失败', icon: 'none' });
          return;
        }
        that.loadOrders();
      },
    });
  },

  async onSignOut() {
    await cloud.auth.signOut();
    getApp().resetSession();
    this.setData({ authState: 'signed-out', orderList: [], orderNo: '' });
  },
});
