// A short, local-only brand introduction, independent of login or network requests.
const INTRO_MS = 2500;
const EXIT_MS = 260;
const HOME = '/pages/discover/discover';

Page({
  data: {
    playing: false,
    leaving: false,
    motifs: ['butterfly', 'flower', 'fish', 'leaf'],
  },

  onLoad: function () {
    this._alive = true;
    this._remaining = INTRO_MS;
    const app = getApp();
    this._seen = !!app.globalData.hasSeenLaunch;
  },

  onReady: function () {
    this._ready = true;
    if (this._seen) {
      this.navigateHome();
      return;
    }
    this.setData({ playing: true });
    this.resumeIntro();
  },

  onShow: function () {
    this._hidden = false;
    if (this._ready && !this._navigating) {
      if (this.data.leaving) this.navigateHome();
      else this.resumeIntro();
    }
  },

  onHide: function () {
    this._hidden = true;
    this.pauseIntro();
    clearTimeout(this._exitTimer);
  },

  onUnload: function () {
    this._alive = false;
    this.pauseIntro();
    clearTimeout(this._exitTimer);
  },

  resumeIntro: function () {
    if (this._introTimer || this._hidden || this.data.leaving) return;
    this._startedAt = Date.now();
    this._introTimer = setTimeout(() => {
      this._introTimer = null;
      this._startedAt = null;
      this._remaining = 0;
      this.enterApp();
    }, Math.max(0, this._remaining));
  },

  pauseIntro: function () {
    clearTimeout(this._introTimer);
    this._introTimer = null;
    if (this._startedAt != null) {
      this._remaining = Math.max(0, this._remaining - (Date.now() - this._startedAt));
      this._startedAt = null;
    }
  },

  enterApp: function () {
    if (!this._alive || this._navigating || this.data.leaving) return;
    this.pauseIntro();
    this.setData({ leaving: true });
    this._exitTimer = setTimeout(() => {
      if (this._alive && !this._hidden) this.navigateHome();
    }, EXIT_MS);
  },

  navigateHome: function () {
    if (!this._alive || this._navigating) return;
    this._navigating = true;
    const app = getApp();
    app.globalData.hasSeenLaunch = true;
    wx.switchTab({
      url: HOME,
      fail: () => {
        // Recover automatically without adding controls to the introduction.
        if (!this._alive) return;
        wx.reLaunch({
          url: HOME,
          fail: () => {
            this._navigating = false;
            app.globalData.hasSeenLaunch = false;
            if (this._alive) {
              this.setData({ leaving: false });
              this._remaining = 1000;
              this.resumeIntro();
            }
          },
        });
      },
    });
  },
});
