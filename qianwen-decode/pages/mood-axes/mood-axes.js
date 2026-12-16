const { search } = require('../../utils/pattern-engine.js');

Page({
  data: {
    axisX: 0.5,
    axisY: 0.5,
    axisXText: '0.50',
    axisYText: '0.50',
    axisLabelX: '均衡',
    axisLabelY: '均衡',
    scatterDots: [],
    radarLine: null,
    results: [],
  },

  onLoad: function () {
    this._filters = {};
    this.updateMatches(0.5, 0.5, true);
    const channel = typeof this.getOpenerEventChannel === 'function' ? this.getOpenerEventChannel() : null;
    if (!channel) return;

    this._channel = channel;
    this._channel.once('moodAxesContext', ({ axisX, axisY, craft, keyword, tags }) => {
      this._filters = { craft, keyword, tags };
      this.updateMatches(axisX, axisY, true);
    });
  },

  onReady: function () {
    this.measureBoard();
  },

  onResize: function () {
    this._gesture = null;
    this.measureBoard();
  },

  onUnload: function () {
    this._unloaded = true;
    this._gesture = null;
  },

  measureBoard: function () {
    wx.createSelectorQuery().in(this).select('#axis-panel').boundingClientRect((rect) => {
      if (this._unloaded || !rect || !rect.width || !rect.height) return;
      this._boardSize = rect;
      const { axisX, axisY, scatterDots } = this.data;
      this.setData({ radarLine: this.getRadarLine(axisX, axisY, scatterDots[0]) });
    }).exec();
  },

  onAxisTouchStart: function (e) {
    const touch = e.touches[0];
    if (!touch) return;

    // Re-measure the position because the page can scroll between gestures.
    const gesture = { point: touch, lastMove: 0 };
    this._gesture = gesture;
    wx.createSelectorQuery().in(this).select('#axis-panel').boundingClientRect((rect) => {
      if (this._gesture !== gesture || !rect || !rect.width || !rect.height) return;
      this._boardSize = gesture.rect = rect;
      this.updateByTouch(gesture, !!gesture.ended);
    }).exec();
  },

  onAxisTouchMove: function (e) {
    const gesture = this._gesture;
    const touch = e.touches[0];
    if (!gesture || gesture.ended || !touch) return;
    gesture.point = touch;

    const now = Date.now();
    if (gesture.rect && now - gesture.lastMove >= 40) {
      gesture.lastMove = now;
      this.updateByTouch(gesture, false);
    }
  },

  onAxisTouchEnd: function (e) {
    const gesture = this._gesture;
    if (!gesture) return;
    if (e.type !== 'touchcancel' && e.changedTouches && e.changedTouches[0]) gesture.point = e.changedTouches[0];
    gesture.ended = true;
    if (gesture.rect) this.updateByTouch(gesture, true);
  },

  updateByTouch: function (gesture, commit) {
    const { point, rect } = gesture;
    const x = Math.max(0, Math.min(1, (point.clientX - rect.left) / rect.width));
    const y = 1 - Math.max(0, Math.min(1, (point.clientY - rect.top) / rect.height));
    if (commit) this.commitCoords(x, y);
    else this.updateMatches(x, y, false);
  },

  onScatterTap: function (e) {
    const { x, y } = e.currentTarget.dataset;
    this.commitCoords(Number(x), Number(y));
  },

  onReset: function () {
    this.commitCoords(0.5, 0.5);
  },

  commitCoords: function (axisX, axisY) {
    this._gesture = null;
    this.updateMatches(axisX, axisY, true);
    if (this._channel) this._channel.emit('moodAxesChanged', { axisX, axisY });
  },

  updateMatches: function (axisX, axisY, updateResults) {
    const { list } = search({ ...this._filters, axisX, axisY });
    const scatterDots = list.map(({ pattern, score }, index) => ({
      id: pattern.id,
      name: pattern.name,
      score: Math.round(score * 100),
      axisX: pattern.semantics.axis_x,
      axisY: pattern.semantics.axis_y,
      isTop: index === 0,
      isNear: index > 0 && index < 3,
    }));
    const patch = {
      axisX,
      axisY,
      axisXText: axisX.toFixed(2),
      axisYText: axisY.toFixed(2),
      axisLabelX: axisX < 0.33 ? '克制精简' : axisX > 0.66 ? '繁复华丽' : '均衡',
      axisLabelY: axisY < 0.33 ? '沉静内敛' : axisY > 0.66 ? '热烈张扬' : '均衡',
      scatterDots,
      radarLine: this.getRadarLine(axisX, axisY, scatterDots[0]),
    };

    // Keep the thumbnail list stable while the cursor is moving.
    if (updateResults) {
      patch.results = list.map(({ pattern, score }) => ({ ...pattern, score: Math.round(score * 100) }));
    }
    this.setData(patch);
  },

  getRadarLine: function (axisX, axisY, topMatch) {
    if (!this._boardSize || !topMatch) return null;
    const { width, height } = this._boardSize;
    const x = axisX * width;
    const y = (1 - axisY) * height;
    const dx = topMatch.axisX * width - x;
    const dy = (1 - topMatch.axisY) * height - y;
    const length = Math.hypot(dx, dy);
    if (length < 4) return null;
    return { left: x, top: y, width: length, deg: Math.atan2(dy, dx) * 180 / Math.PI };
  },

  onOpenDetail: function (e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/workbench/workbench?id=' + id });
  },
});
