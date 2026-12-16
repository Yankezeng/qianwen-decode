const engine = require('../../utils/pattern-engine.js');
const { cloud } = require('../../utils/cloud');
const { orders } = require('../../utils/stores.js');
const { renderPattern } = require('../../utils/pattern-renderer.js');
const { drawVector } = require('../../utils/pattern-vector');
const { isStickerId, listStickers, readVector } = require('../../utils/vector-stickers');

const { PRODUCTS } = require('../../utils/workshop-models');
const { Workshop3D } = require('../../utils/workshop-3d');
const { SHIRT_COLORS } = require('../../utils/workshop-tshirt');
const { getPrintArea, defaultPlacement, constrainPlacement } = require('../../utils/workshop-print-layout');

const STAGE_THEMES = [
  { key: 'studio', label: '宣纸台面', bg: '#EAE6DC', dark: false },
  { key: 'indigo', label: '深靛展台', bg: '#1B365D', dark: true },
];

Page({
  data: {
    products: PRODUCTS,
    product: 'phone',
    productLabel: '手机壳',
    productMaterial: PRODUCTS[0].material,
    productMenuOpen: false,
    modelLoading: true,
    modelError: '',
    shirtColors: SHIRT_COLORS,
    shirtColor: SHIRT_COLORS[0].hex,
    shirtColorLabel: SHIRT_COLORS[0].label,
    shirtColorDraft: SHIRT_COLORS[0].hex,
    shirtColorError: '',
    printMode: 'single', // single | tile4
    printScale: 92, // 65 ~ 125 (%)
    stickerEnabled: true,
    stickerEditing: false,
    printFace: 'back',
    printFaces: getPrintArea('phone').faces,
    stickerTitle: getPrintArea('phone').title,
    stickerHint: getPrintArea('phone').hint,
    stickerMessage: '',
    stageThemes: STAGE_THEMES,
    stageTheme: 'studio',
    previewPattern: null,
    patternPicker: [],
    pickerIndex: 0,
    authState: 'checking',
    loginPromptVisible: false,
    checkingSaveSession: false,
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
        render_params: p.render_params,
      };
    });
    this._unloaded = false;
    this._sessionCheckId = 0;
    this._saveAfterLogin = false;
    this._stickerLayouts = {};
    this._catalog = list;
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
    let list = this.data.patternPicker;
    try { list = this._catalog.concat(listStickers()); } catch (error) {}
    const incomingIndex = incomingId ? list.findIndex(p => p.id === incomingId) : -1;
    const current = this.data.previewPattern;
    const currentIndex = current ? list.findIndex(p => p.id === current.id) : -1;
    const patch = { patternPicker: list, pickerIndex: Math.max(0, incomingIndex >= 0 ? incomingIndex : currentIndex) };
    if (incomingIndex >= 0) {
      const base = list[incomingIndex];
      patch.previewPattern = customPal && customPal.length && !isStickerId(base.id)
        ? Object.assign({}, base, { palette: customPal })
        : base;
      if (isStickerId(base.id)) patch.printMode = 'single';
    } else if (currentIndex < 0) {
      patch.previewPattern = list[0];
    }
    if (incomingId) {
      app.globalData.activePatternId = '';
      app.globalData.activeCustomPalette = null;
    }
    this.setData(patch, () => {
      if (patch.printMode && this.data.stickerEnabled) this.syncStickerControls();
      this.renderMockup();
    });
    if (this._viewer && !this.data.modelError && !this.data.loginPromptVisible) this._viewer.resume();
    if (!this.data.submitting) this.restore();
  },

  onHide: function () {
    this._gesture = null;
    if (this._viewer) this._viewer.pause();
    this.setData({ productMenuOpen: false });
  },

  onUnload: function () {
    this._unloaded = true;
    this._sessionCheckId++;
    this._saveAfterLogin = false;
    if (this._viewer) this._viewer.dispose();
    this._viewer = null;
  },

  onResize: function () {
    if (!this._viewer) return;
    const that = this;
    wx.createSelectorQuery().in(this).select('#mockup-canvas').fields({ size: true }).exec(function (res) {
      if (that._viewer && res && res[0]) {
        that._viewer.resize(res[0].width, res[0].height, that._pixelRatio);
      }
    });
  },

  initCanvases: function () {
    const that = this;
    this.setData({ modelLoading: true, modelError: '' });
    const query = wx.createSelectorQuery().in(this);
    query.select('#mockup-canvas').fields({ node: true, size: true });
    query.select('#pattern-src-canvas').fields({ node: true, size: true });
    query.exec(function (res) {
      if (that._unloaded) return;
      try {
        if (!res || !res[0] || !res[0].node || !res[1] || !res[1].node) throw new Error('模型画布未就绪，请点击重试');
        if (that._viewer) that._viewer.dispose();
        that._mockupCanvas = res[0].node;
        that._srcCanvas = res[1].node;
        const info = wx.getWindowInfo ? wx.getWindowInfo() : { pixelRatio: 2 };
        that._pixelRatio = info.pixelRatio || 2;
        that._viewer = new Workshop3D(that._mockupCanvas);
        that._viewer.resize(res[0].width, res[0].height, that._pixelRatio);
        that._viewer.setProduct(that.data.product);
        that._textureKey = '';
        that.renderMockup();
        if (that.data.stickerEditing) that._viewer.setStickerEditing(true, that.data.printFace);
      } catch (err) {
        that.setData({ modelLoading: false, modelError: err.message || '3D 模型加载失败，请重试' });
      }
    });
  },

  renderMockup: function () {
    if (!this._viewer || !this._srcCanvas || !this.data.previewPattern) return;
    try {
      const p = this.data.previewPattern;
      const showFrame = false;
      // Bounded full prints repeat the original motif in the renderer. Other
      // objects retain their existing composed tile texture and wrapping.
      const textureMode = this.data.stickerEnabled && this.data.printMode === 'tile4' ? 'single' : this.data.printMode;
      const key = JSON.stringify([p.id, p.palette, p.motif, p.craft, p.render_params, textureMode, showFrame]);
      if (key !== this._textureKey) {
        const size = 512;
        this._srcCanvas.width = size;
        this._srcCanvas.height = size;
        const ctx = this._srcCanvas.getContext('2d');
        if (isStickerId(p.id)) {
          const vector = readVector(p.id);
          if (!vector) throw new Error('此贴纸在本机不可用，请切换纹样');
          drawVector(ctx, size, vector, p.palette[0].hex);
        } else {
          renderPattern(ctx, size, {
            motif: p.motif,
            craft: p.craft,
            palette: p.palette,
            mode: textureMode,
            variant: 'color',
            bg: 'transparent',
            scale: 1,
            showFrame: showFrame,
            params: p.render_params || null,
          });
        }
        this._viewer.setTexture(this._srcCanvas);
        this._textureKey = key;
      }
      this._viewer.setOptions({
        scale: (this.data.printScale || 92) / 100,
        tiled: this.data.printMode === 'tile4',
        dark: this.data.stageTheme === 'indigo',
        shirtColor: this.data.shirtColor,
        placements: this.data.stickerEnabled ? this.getStickerPlacements() : null,
        printGuide: this.data.stickerEnabled && this.data.stickerEditing,
        printFace: this.data.printFace,
      });
      if (this.data.modelLoading || this.data.modelError) this.setData({ modelLoading: false, modelError: '' });
    } catch (err) {
      this.setData({ modelLoading: false, modelError: err.message || '纹样贴图失败，请重试' });
    }
  },

  onCanvasError: function () {
    this.setData({ modelLoading: false, modelError: '3D 画布暂不可用，请点击重试' });
  },

  onContextLost: function () {
    if (this._viewer) { this._viewer.pause(); this._viewer.lost = true; }
    this.setData({ modelLoading: false, modelError: '3D 显示已暂停，请点击重新加载' });
  },

  onContextRestored: function () { this.initCanvases(); },

  onRetryModel: function () { this.initCanvases(); },

  onToggleProductMenu: function () {
    this.setData({ productMenuOpen: !this.data.productMenuOpen });
  },

  onResetView: function () {
    this._gesture = null;
    if (this._viewer) {
      if (this.data.stickerEditing) this._viewer.setPrintFace(this.data.printFace);
      else this._viewer.reset();
    }
  },

  getStickerPlacements: function () {
    if (!this._stickerLayouts) this._stickerLayouts = {};
    const key = this.data.product + ':' + this.data.printMode;
    if (!this._stickerLayouts[key]) {
      const placements = {};
      getPrintArea(this.data.product).faces.forEach(function (face) { placements[face.key] = defaultPlacement(this.data.product, this.data.printMode); }, this);
      this._stickerLayouts[key] = placements;
    }
    return this._stickerLayouts[key];
  },

  syncStickerControls: function () {
    const area = getPrintArea(this.data.product);
    const patch = { stickerEnabled: !!area, stickerHint: area ? area.hint : '', stickerTitle: area ? area.title : '', printFaces: area ? area.faces : [], stickerMessage: '' };
    if (area) {
      patch.printFace = area.faces.some(function (face) { return face.key === this.data.printFace; }, this) ? this.data.printFace : area.faces[0].key;
      patch.printScale = Math.round(this.getStickerPlacements()[patch.printFace].scale * 100);
    }
    else { patch.stickerEditing = false; patch.printScale = 92; }
    this.setData(patch);
  },

  applyStickerPlacement: function (candidate) {
    const placements = this.getStickerPlacements(), face = this.data.printFace;
    const result = constrainPlacement(this.data.product, this.data.printMode, candidate, placements[face]);
    placements[face] = result.placement;
    const message = result.limited
      ? result.reason === 'camera' ? '已到摄像头避让区，请向下移动或缩小贴纸'
        : result.reason === 'cutout' ? '已到扇纸下沿，请避开镂空与扇骨，向上移动或缩小贴纸'
          : '已到可印区域边界，请缩小贴纸或向内移动'
      : '';
    this.setData({ printScale: Math.round(result.placement.scale * 100), stickerMessage: message });
    if (message && (!this._lastLimitNotice || Date.now() - this._lastLimitNotice > 1800)) {
      this._lastLimitNotice = Date.now();
      wx.showToast({ title: result.reason === 'camera' ? '请避开摄像头区域' : result.reason === 'cutout' ? '请避开镂空扇骨区域' : '贴纸超出可印区域', icon: 'none' });
    }
    this.renderMockup();
  },

  onToggleStickerEditing: function () {
    if (!this.data.stickerEnabled || !this._viewer) return;
    this._gesture = null;
    const editing = !this.data.stickerEditing;
    this.setData({ stickerEditing: editing, stickerMessage: '' });
    this._viewer.setStickerEditing(editing, this.data.printFace);
  },

  onPrintFaceTap: function (e) {
    const area = getPrintArea(this.data.product);
    if (!area) return;
    const face = e.currentTarget.dataset.face;
    if (!area.faces.some(function (item) { return item.key === face; })) return;
    this._gesture = null;
    this.setData({ printFace: face });
    this.syncStickerControls();
    if (this._viewer) this._viewer.setPrintFace(face);
    this.renderMockup();
  },

  onResetSticker: function () {
    if (!this.data.stickerEnabled) return;
    this.getStickerPlacements()[this.data.printFace] = defaultPlacement(this.data.product, this.data.printMode);
    this.syncStickerControls();
    this.renderMockup();
  },

  onShirtColorTap: function (e) {
    this.applyShirtColor(e.currentTarget.dataset.hex);
  },

  onShirtColorInput: function (e) {
    this.setData({ shirtColorDraft: e.detail.value, shirtColorError: '' });
  },

  onApplyShirtColor: function () {
    this.applyShirtColor(this.data.shirtColorDraft);
  },

  applyShirtColor: function (value) {
    let hex = String(value || '').trim();
    if (hex.charAt(0) !== '#') hex = '#' + hex;
    if (!/^#[\da-f]{6}$/i.test(hex)) {
      this.setData({ shirtColorError: '请输入 6 位颜色值，例如 #6C7868' });
      return;
    }
    hex = hex.toUpperCase();
    const preset = SHIRT_COLORS.find(function (c) { return c.hex === hex; });
    this.setData({ shirtColor: hex, shirtColorDraft: hex, shirtColorLabel: preset ? preset.label : '自定义', shirtColorError: '' }, function () {
      if (this._viewer) this._viewer.setOptions({ shirtColor: hex });
    }.bind(this));
  },

  onModelTouchStart: function (e) {
    if (!this._viewer || this.data.modelError) return;
    const touches = e.touches || [];
    if (this.data.stickerEnabled && this.data.stickerEditing) {
      const placement = this.getStickerPlacements()[this.data.printFace];
      if (touches.length >= 2) this._gesture = { kind: 'sticker-pinch', distance: this.touchDistance(touches), placement: Object.assign({}, placement) };
      else if (touches[0]) this._gesture = { kind: 'sticker-move', x: touches[0].clientX, y: touches[0].clientY };
      return;
    }
    if (touches.length >= 2) {
      this._gesture = { kind: 'pinch', distance: this.touchDistance(touches), zoom: this._viewer.zoom };
    } else if (touches[0]) {
      this._gesture = { kind: 'rotate', x: touches[0].clientX, y: touches[0].clientY };
    }
  },

  touchDistance: function (touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.max(1, Math.sqrt(dx * dx + dy * dy));
  },

  onModelTouchMove: function (e) {
    const touches = e.touches || [];
    const gesture = this._gesture;
    if (!gesture || !this._viewer) return;
    if (this.data.stickerEnabled && this.data.stickerEditing) {
      if (touches.length >= 2) {
        if (gesture.kind !== 'sticker-pinch') { this.onModelTouchStart(e); return; }
        this.applyStickerPlacement(Object.assign({}, gesture.placement, { scale: gesture.placement.scale * this.touchDistance(touches) / gesture.distance }));
      } else if (touches[0]) {
        if (gesture.kind !== 'sticker-move') { this.onModelTouchStart(e); return; }
        const delta = this._viewer.stickerDelta(touches[0].clientX - gesture.x, touches[0].clientY - gesture.y);
        const current = this.getStickerPlacements()[this.data.printFace];
        this.applyStickerPlacement({ x: current.x + delta[0], y: current.y + delta[1], scale: current.scale });
        gesture.x = touches[0].clientX;
        gesture.y = touches[0].clientY;
      }
      return;
    }
    if (touches.length >= 2) {
      if (gesture.kind !== 'pinch') { this.onModelTouchStart(e); return; }
      this._viewer.setZoom(gesture.zoom * this.touchDistance(touches) / gesture.distance);
    } else if (touches[0]) {
      if (gesture.kind !== 'rotate') { this.onModelTouchStart(e); return; }
      this._viewer.rotate(touches[0].clientX - gesture.x, touches[0].clientY - gesture.y);
      gesture.x = touches[0].clientX;
      gesture.y = touches[0].clientY;
    }
  },

  onModelTouchEnd: function (e) {
    this._gesture = null;
    if (e.touches && e.touches.length) this.onModelTouchStart(e);
  },

  onExportMockup: function () {
    if (!this._viewer || this.data.modelLoading || this.data.modelError) {
      wx.showToast({ title: '请等待模型加载完成', icon: 'none' });
      return;
    }
    // Editing guides are UI only; exported images contain just the product.
    this._viewer.setOptions({ printGuide: false });
    const restoreGuide = function () {
      if (this._viewer) this._viewer.setOptions({ printGuide: this.data.stickerEnabled && this.data.stickerEditing });
    }.bind(this);
    // Export the complete backing store, including the current 3D orientation.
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
        restoreGuide();
        wx.hideLoading();
        wx.previewImage({ urls: [res.tempFilePath] });
      },
      fail: function () {
        restoreGuide();
        wx.hideLoading();
        wx.showToast({ title: '导出失败', icon: 'none' });
      },
    });
  },

  async restore() {
    const checkId = ++this._sessionCheckId;
    this.setData({ authState: 'checking' });
    let result;
    try { result = await getApp().ensureSession(); }
    catch (error) { result = { error: error }; }
    if (this._unloaded || checkId !== this._sessionCheckId) return;
    if (result.error || !result.data) {
      getApp().resetSession();
      this.setData({ authState: 'signed-out', orderList: [] });
      return;
    }
    this.setData({ authState: 'signed-in' });
    await this.loadOrders();
  },

  async onSignedIn() {
    getApp().resetSession();
    await this.restore();
    if (this._unloaded || this.data.authState !== 'signed-in') return;
    const continueSaving = this._saveAfterLogin;
    this.onCloseLoginPrompt();
    if (continueSaving) await this.onSubmitOrder();
  },

  onCloseLoginPrompt: function () {
    this._saveAfterLogin = false;
    this.setData({ loginPromptVisible: false });
    if (this._resumeAfterLogin && this._viewer && !this.data.modelError) this._viewer.resume();
    this._resumeAfterLogin = false;
  },

  onStopPropagation: function () {},

  async loadOrders() {
    const res = await orders.list();
    if (this._unloaded || this.data.authState !== 'signed-in') return;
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
    const item = PRODUCTS.find(function (p) { return p.key === key; });
    if (!item) return;
    this._gesture = null;
    const area = getPrintArea(key);
    this.setData({ product: key, productLabel: item.label, productMaterial: item.material, productMenuOpen: false, stickerEditing: false, printFace: area ? area.faces[0].key : 'front' }, function () {
      try {
        this.syncStickerControls();
        if (this._viewer) this._viewer.setProduct(key);
        this.renderMockup();
      } catch (err) {
        this.setData({ modelError: err.message || '模型切换失败，请重试' });
      }
    }.bind(this));
  },

  onPrintModeTap: function (e) {
    this.setData({ printMode: e.currentTarget.dataset.mode }, function () {
      if (this.data.stickerEnabled) this.syncStickerControls();
      this.renderMockup();
    }.bind(this));
  },

  onStageThemeTap: function (e) {
    this.setData({ stageTheme: e.currentTarget.dataset.theme }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onScaleChanging: function (e) {
    if (this.data.stickerEnabled) {
      this.applyStickerPlacement(Object.assign({}, this.getStickerPlacements()[this.data.printFace], { scale: Number(e.detail.value) / 100 }));
      return;
    }
    this.setData({ printScale: e.detail.value });
    this.renderMockup();
  },

  onScaleChange: function (e) {
    if (this.data.stickerEnabled) { this.onScaleChanging(e); return; }
    this.setData({ printScale: e.detail.value }, function () {
      this.renderMockup();
    }.bind(this));
  },

  onPickerChange: function (e) {
    const idx = Number(e.detail.value);
    const pattern = this.data.patternPicker[idx];
    if (!pattern) return;
    const sticker = isStickerId(pattern.id);
    this.setData({ pickerIndex: idx, previewPattern: pattern, printMode: sticker ? 'single' : this.data.printMode }, function () {
      if (sticker && this.data.stickerEnabled) this.syncStickerControls();
      this.renderMockup();
    }.bind(this));
  },

  onTakePhoto: function () {
    wx.navigateTo({ url: '/pages/pattern-capture/pattern-capture' });
  },

  async onSubmitOrder() {
    if (this.data.submitting) return;
    const checkId = ++this._sessionCheckId;
    this.setData({ submitting: true, checkingSaveSession: true });
    try {
      // Refresh the cached session at the moment of saving, so a restored or
      // expired login is handled before the existing order API is called.
      const app = getApp();
      app.resetSession();
      const session = await app.ensureSession();
      if (this._unloaded || checkId !== this._sessionCheckId) return;
      if (session.error) {
        wx.showToast({ title: session.error.message || '登录状态检查失败，请重试', icon: 'none' });
        return;
      }
      if (!session.data) {
        app.resetSession();
        this._saveAfterLogin = true;
        this._resumeAfterLogin = !!(this._viewer && !this._viewer.paused);
        if (this._viewer) this._viewer.pause();
        this.setData({ authState: 'signed-out', orderList: [], orderError: '', loginPromptVisible: true });
        return;
      }
      this.setData({ authState: 'signed-in', checkingSaveSession: false });
      const p = this.data.previewPattern || {};
      const no = 'QW' + Date.now().toString().slice(-8);
      const res = await orders.create({
        orderNo: no,
        product: this.data.productLabel,
        patternId: p.id || '',
        patternName: p.name || '',
        palette: p.palette || [],
      });
      if (this._unloaded) return;
      if (res.error) {
        wx.showToast({ title: res.error.message || '保存失败', icon: 'none' });
        return;
      }
      this.setData({ orderNo: no });
      wx.showToast({ title: '打样单已保存', icon: 'none' });
      await this.loadOrders();
    } catch (error) {
      if (!this._unloaded) wx.showToast({ title: error.message || '保存失败，请重试', icon: 'none' });
    } finally {
      if (!this._unloaded) this.setData({ submitting: false, checkingSaveSession: false });
    }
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
    this._sessionCheckId++;
    this._saveAfterLogin = false;
    this.setData({ authState: 'signed-out', orderList: [], orderNo: '', loginPromptVisible: false });
  },
});
