const { SAMPLE_SIZE, STICKER_COLOR, analyzePixels, vectorizePattern, drawVector, toSvg } = require('../../utils/pattern-vector');
const { listStickers, readVector, saveSticker, removeSticker } = require('../../utils/vector-stickers');
const { createPatternSegmenter } = require('../../utils/pattern-yolo');

function cancelled(error) {
  return /cancel/i.test(error && error.errMsg || '');
}

Page({
  data: {
    view: 'capture',
    photo: '',
    cropped: false,
    preview: '',
    busy: false,
    error: '',
    recognition: '',
    cameraOpen: false,
    cameraReady: false,
    takingPhoto: false,
    cameraPosition: 'back',
    threshold: 127,
    light: false,
    canInvert: true,
    canCrop: false,
    useSourceColor: false,
    sourceColor: STICKER_COLOR,
    stickerColor: STICKER_COLOR,
    name: '',
    saved: false,
    stickers: [],
    libraryError: '',
  },

  onLoad(options = {}) {
    this._alive = true;
    const { platform } = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
    this._platform = platform;
    this.setData({
      view: options.view === 'library' ? 'library' : 'capture',
      canCrop: typeof wx.cropImage === 'function',
      cameraPosition: ['mac', 'devtools'].includes(platform) ? 'front' : 'back',
    });
  },

  onReady() {
    this._canvasReady = new Promise(resolve => {
      wx.createSelectorQuery().in(this).select('#capture-canvas').fields({ node: true }).exec(result => {
        resolve(result && result[0] && result[0].node);
      });
    });
  },

  onShow() {
    try {
      this.setData({ stickers: listStickers(), libraryError: '' });
    } catch (error) {
      this.setData({ libraryError: '暂时无法读取本机贴纸，请重新打开页面。' });
    }
  },

  onHide() {
    this.onCloseCamera();
  },

  onUnload() {
    this._alive = false;
    if (this._segmenter) this._segmenter.dispose();
    clearTimeout(this._cameraTimer);
    this._cameraContext = null;
  },

  onViewTap(e) {
    if (e.currentTarget.dataset.view === 'library') this.onCloseCamera();
    this.setData({ view: e.currentTarget.dataset.view });
  },

  onOpenCamera() {
    if (this.data.busy || this.data.cameraOpen || this._choosing) return;
    if (this._platform === 'windows') {
      this.choosePhoto('camera');
      return;
    }
    if (!wx.canIUse('camera') || typeof wx.createCameraContext !== 'function') {
      this.setData({ error: '当前微信客户端无法调用摄像头，可从相册选图。' });
      return;
    }
    this.setData({ cameraOpen: true, error: '' });
    this._cameraTimer = setTimeout(() => this.onCameraError(), 20000);
  },

  onCameraReady() {
    if (!this.data.cameraOpen || this._cameraContext) return;
    const camera = wx.createCameraContext();
    if (!camera || typeof camera.takePhoto !== 'function') {
      this.onCameraError();
      return;
    }
    clearTimeout(this._cameraTimer);
    this._cameraContext = camera;
    this.setData({ cameraReady: true });
  },

  onCloseCamera() {
    clearTimeout(this._cameraTimer);
    this._cameraContext = null;
    if (this.data.cameraOpen) {
      this.setData({ cameraOpen: false, cameraReady: false, takingPhoto: false });
    }
  },

  onCameraError() {
    if (!this.data.cameraOpen) return;
    this.onCloseCamera();
    this.setData({ error: '无法开启摄像头。请检查微信的相机权限，确认摄像头可用后重试。' });
  },

  onCameraStop() {
    if (!this.data.cameraOpen) return;
    this.onCloseCamera();
    this.setData({ error: '摄像头已停止，请重新打开后拍摄。' });
  },

  onTakePhoto() {
    const camera = this._cameraContext;
    if (!camera || this.data.takingPhoto) return;
    this.setData({ takingPhoto: true, error: '' });
    const onFailure = () => {
      if (this._cameraContext === camera) {
        this.setData({ takingPhoto: false, error: '拍照失败，请重新拍摄。' });
      }
    };
    camera.takePhoto({
      quality: 'high',
      success: result => {
        if (this._cameraContext !== camera) return;
        if (!result.tempImagePath) {
          onFailure();
          return;
        }
        this.onCloseCamera();
        this.usePhoto(result.tempImagePath);
      },
      fail: onFailure,
    });
  },

  usePhoto(path) {
    this._originalPhoto = path;
    this.setData({ name: '', useSourceColor: false });
    this.readPhoto(path);
  },

  onChoosePhoto() {
    this.choosePhoto('album');
  },

  choosePhoto(source) {
    if (this.data.busy || this.data.cameraOpen || this._choosing) return;
    const camera = source === 'camera';
    this._choosing = true;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [source],
      ...(camera ? { camera: 'front' } : {}),
      success: result => {
        const file = result.tempFiles && result.tempFiles[0];
        if (this._alive && file && file.tempFilePath) this.usePhoto(file.tempFilePath);
      },
      fail: error => {
        if (!this._alive || cancelled(error)) return;
        this.setData({
          error: camera
            ? '无法开启摄像头。请检查微信的相机权限，确认摄像头可用后重试。'
            : '无法打开相册，请检查微信权限后重试。',
        });
      },
      complete: () => { this._choosing = false; },
    });
  },

  onCropPhoto() {
    if (!this._originalPhoto || this.data.busy || this._choosing || !this.data.canCrop) return;
    this._choosing = true;
    wx.cropImage({
      src: this._originalPhoto,
      cropScale: '1:1',
      success: result => {
        if (this._alive && result.tempFilePath) this.readPhoto(result.tempFilePath);
      },
      fail: error => {
        if (this._alive && !cancelled(error)) wx.showToast({ title: '裁剪不可用，请近拍单个纹样', icon: 'none' });
      },
      complete: () => { this._choosing = false; },
    });
  },

  onResetCrop() {
    if (this._originalPhoto && !this.data.busy) this.readPhoto(this._originalPhoto);
  },

  async readPhoto(path, manual = false) {
    this._sample = null;
    this._vector = null;
    this._savedSticker = null;
    this.setData({ photo: path, cropped: path !== this._originalPhoto, preview: '', saved: false, busy: true, error: '', recognition: '' });
    try {
      const canvas = await this._canvasReady;
      if (!canvas) throw new Error('Missing canvas');
      const image = await new Promise((resolve, reject) => {
        const source = canvas.createImage();
        source.onload = () => resolve(source);
        source.onerror = reject;
        source.src = path;
      });
      if (!this._alive) return;
      const scale = Math.min(1, SAMPLE_SIZE / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, width, height);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      this._sample = analyzePixels(rgba, width, height);
      let recognition = this._sample.alpha ? 'transparent' : 'manual';
      if (!manual && !this._sample.alpha) {
        try {
          if (!this._segmenter) this._segmenter = createPatternSegmenter(wx);
          const region = await this._segmenter.segment(this._sample);
          if (!this._alive) return;
          if (region) {
            this._sample = analyzePixels(rgba, width, height, region);
            recognition = 'model';
          } else recognition = 'no-match';
        } catch (error) {
          if (!this._alive) return;
          this._segmenter.dispose();
          this._segmenter = null;
          recognition = 'unavailable';
        }
      }
      this.setData({ recognition, threshold: this._sample.threshold, light: this._sample.light, canInvert: !this._sample.alpha });
      await this.updatePreview();
    } catch (error) {
      if (this._alive) this.setData({ busy: false, error: '无法读取这张图片，请重拍或换一张 JPG、PNG 图片。' });
    }
  },

  onManualExtraction() {
    if (!this.data.busy && this.data.photo) this.readPhoto(this.data.photo, true);
  },

  async updatePreview() {
    if (!this._sample) return;
    this._vector = null;
    this._savedSticker = null;
    this.setData({ busy: true, saved: false, error: '' });
    try {
      const vector = vectorizePattern(this._sample, this.data.threshold, this.data.light);
      if (!vector) {
        this.setData({ preview: '', error: '未提取到清晰轮廓。请框选单个纹样、调整阈值或换一张对比更明显的照片。' });
        return;
      }
      const color = this.data.useSourceColor ? vector.sourceColor : STICKER_COLOR;
      const canvas = await this._canvasReady;
      if (!this._alive) return;
      const size = 512;
      canvas.width = size;
      canvas.height = size;
      drawVector(canvas.getContext('2d'), size, vector, color);
      const preview = await new Promise((resolve, reject) => wx.canvasToTempFilePath({
        canvas, width: size, height: size, destWidth: size, destHeight: size, fileType: 'png',
        success: result => resolve(result.tempFilePath), fail: reject,
      }));
      if (!this._alive) return;
      this._vector = vector;
      this.setData({ preview, sourceColor: vector.sourceColor, stickerColor: color });
    } catch (error) {
      if (this._alive) this.setData({ preview: '', error: '矢量预览生成失败，请调整阈值后重试。' });
    } finally {
      if (this._alive) this.setData({ busy: false });
    }
  },

  onThresholdChange(e) {
    if (this.data.busy || !this._sample) return;
    this.setData({ threshold: Number(e.detail.value) });
    this.updatePreview();
  },

  onInvert() {
    if (this.data.busy || !this.data.canInvert || !this._sample) return;
    this.setData({ light: !this.data.light });
    this.updatePreview();
  },

  onColorTap(e) {
    const useSourceColor = e.currentTarget.dataset.color === 'source';
    if (this.data.busy || !this._vector || useSourceColor === this.data.useSourceColor) return;
    this.setData({ useSourceColor });
    this.updatePreview();
  },

  onNameInput(e) {
    this._savedSticker = null;
    this.setData({ name: e.detail.value, saved: false });
  },

  saveDraft() {
    if (this.data.busy || !this._vector) return null;
    if (this._savedSticker) return this._savedSticker;
    try {
      const name = this.data.name.trim() || '照片纹样 ' + (this.data.stickers.length + 1);
      this._savedSticker = saveSticker(name, this._vector, this.data.stickerColor);
      this.setData({ name, saved: true, stickers: [this._savedSticker].concat(this.data.stickers), libraryError: '' });
      return this._savedSticker;
    } catch (error) {
      wx.showToast({ title: '保存失败，请检查本机存储空间', icon: 'none' });
      return null;
    }
  },

  onSave() {
    if (this.saveDraft()) wx.showToast({ title: '已存入我的贴纸', icon: 'success' });
  },

  onSaveAndUse() {
    const sticker = this.saveDraft();
    if (sticker) this.openWorkshop(sticker.id);
  },

  onUseSticker(e) {
    this.openWorkshop(e.currentTarget.dataset.id);
  },

  openWorkshop(id) {
    const app = getApp();
    app.globalData.activePatternId = id;
    app.globalData.activeCustomPalette = null;
    wx.switchTab({
      url: '/pages/workshop/workshop',
      fail() {
        if (app.globalData.activePatternId === id) app.globalData.activePatternId = '';
        wx.showToast({ title: '无法打开工坊，请重试', icon: 'none' });
      },
    });
  },

  onCopySvg(e) {
    const item = this.data.stickers.find(sticker => sticker.id === e.currentTarget.dataset.id);
    if (!item) return;
    const showCopyError = () => wx.showToast({ title: '未能复制贴纸', icon: 'none' });
    try {
      const vector = readVector(item.id);
      if (!vector) throw new Error('Missing SVG');
      wx.setClipboardData({ data: toSvg(vector, item.palette[0].hex), fail: showCopyError });
    } catch (error) {
      showCopyError();
    }
  },

  onDeleteSticker(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除贴纸',
      content: '删除后，工坊将无法再引用这枚本机贴纸。',
      confirmColor: '#B84332',
      success: result => {
        if (!result.confirm || !this._alive) return;
        try {
          removeSticker(id);
          if (this._savedSticker && this._savedSticker.id === id) {
            this._savedSticker = null;
            this.setData({ saved: false });
          }
          this.setData({ stickers: this.data.stickers.filter(sticker => sticker.id !== id) });
        } catch (error) {
          wx.showToast({ title: '删除失败，请重试', icon: 'none' });
        }
      },
    });
  },
});
