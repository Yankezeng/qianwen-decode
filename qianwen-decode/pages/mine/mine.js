const { cloud } = require('../../utils/cloud');
const { favorites, palettes, orders } = require('../../utils/stores.js');
const engine = require('../../utils/pattern-engine.js');
const { isStickerId, readVector } = require('../../utils/vector-stickers');

const TABS = [
  { key: 'favorites', label: '收藏纹样' },
  { key: 'palettes', label: '配色库' },
  { key: 'orders', label: '打样单' },
];

function fallbackPalette(palette) {
  return palette && palette.length
    ? palette
    : [{ name: '靛蓝', hex: '#1B365D', ratio: 0.6 }, { name: '朱砂', hex: '#C83E37', ratio: 0.4 }];
}

function formatDate(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const m = iso.match(/\d{4}-(\d{2}-\d{2})/);
  return m ? m[1] : '';
}

Page({
  data: {
    authState: 'checking',
    user: null,
    tabs: TABS,
    activeTab: 'favorites',
    favorites: [],
    palettes: [],
    orders: [],
    loadError: '',
  },

  onShow: function () {
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar) {
      tabBar.setData({ selected: 2 });
    }
    this.restore();
  },

  async restore() {
    this.setData({ authState: 'checking' });
    const result = await getApp().ensureSession();
    if (result.error || !result.data) {
      getApp().resetSession();
      this.setData({ authState: 'signed-out', user: null });
      return;
    }
    this.setData({
      authState: 'signed-in',
      user: { name: result.data.user && result.data.user.name ? result.data.user.name : '纹样设计者' },
    });
    this.loadAll();
  },

  async onSignedIn() {
    getApp().resetSession();
    await this.restore();
  },

  async loadAll() {
    const results = await Promise.all([favorites.list(), palettes.list(), orders.list()]);
    const errors = results.filter(function (r) { return r.error; });
    if (errors.length) {
      this.setData({ loadError: errors[0].error.message || '数据读取失败' });
    }

    const favList = (results[0].data || []).map(function (item) {
      const p = item.patternId ? engine.getById(item.patternId) : null;
      return Object.assign({}, item, {
        dateText: formatDate(item.createdAt),
        thumbPattern: p || {
          id: item.patternId || 'fav',
          craft: item.craft || '',
          motif: item.motif || 'diamond',
          palette: fallbackPalette(item.palette),
        },
        paletteView: fallbackPalette(item.palette),
      });
    });

    const palList = (results[1].data || []).map(function (item) {
      const p = item.patternId ? engine.getById(item.patternId) : null;
      return Object.assign({}, item, {
        dateText: formatDate(item.createdAt),
        thumbPattern: p
          ? Object.assign({}, p, { palette: fallbackPalette(item.colors) })
          : {
              id: item.patternId || 'pal',
              motif: 'diamond',
              palette: fallbackPalette(item.colors),
            },
        colorsView: fallbackPalette(item.colors),
      });
    });

    const orderList = (results[2].data || []).map(function (item) {
      const p = item.patternId ? engine.getById(item.patternId) : null;
      return Object.assign({}, item, {
        dateText: formatDate(item.createdAt),
        thumbPattern: p || {
          id: item.patternId || 'order',
          motif: 'diamond',
          palette: fallbackPalette(item.palette),
        },
        paletteView: fallbackPalette(item.palette),
      });
    });

    this.setData({
      favorites: favList,
      palettes: palList,
      orders: orderList,
      loadError: errors.length ? this.data.loadError : '',
    });
  },

  onTabTap: function (e) {
    this.setData({ activeTab: e.currentTarget.dataset.key });
  },

  onRemove(e) {
    const kind = e.currentTarget.dataset.kind;
    const id = e.currentTarget.dataset.id;
    const label = kind === 'favorites' ? '收藏纹样' : (kind === 'palettes' ? '配色方案' : '打样单');
    const store = kind === 'favorites' ? favorites : (kind === 'palettes' ? palettes : orders);
    const that = this;
    wx.showModal({
      title: '确认移除',
      content: '确定要删除这条' + label + '记录吗？',
      confirmColor: '#C83E37',
      success: async function (modalRes) {
        if (!modalRes.confirm) return;
        const res = await store.remove(id);
        if (res.error) {
          wx.showToast({ title: '删除失败', icon: 'none' });
          return;
        }
        wx.showToast({ title: '已删除', icon: 'none' });
        that.loadAll();
      },
    });
  },

  onCopyPalette: function (e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.palettes[idx];
    if (!item || !item.colorsView) return;
    const text = item.colorsView.map(function (c) {
      return (c.name || '') + ' ' + c.hex;
    }).join('  ');
    wx.setClipboardData({
      data: text,
      success: function () {
        wx.showToast({ title: '已复制色值', icon: 'none' });
      },
    });
  },

  onCopyPaletteCss: function (e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.palettes[idx];
    if (!item || !item.colorsView) return;
    const body = item.colorsView.map(function (c, i) {
      return '  --pattern-color-' + (i + 1) + ': ' + c.hex + '; /* ' + (c.name || '') + ' */';
    }).join('\n');
    wx.setClipboardData({
      data: ':root {\n' + body + '\n}',
      success: function () {
        wx.showToast({ title: '已复制 CSS 变量', icon: 'none' });
      },
    });
  },

  onApplyPaletteWorkshop: function (e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.palettes[idx];
    if (!item) return;
    const app = getApp();
    app.globalData.activePatternId = item.patternId || engine.patterns[0].id;
    app.globalData.activeCustomPalette = item.colorsView || null;
    wx.switchTab({ url: '/pages/workshop/workshop' });
  },

  onOpenPattern: function (e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/workbench/workbench?id=' + id });
  },

  onOpenOrderWorkshop: function (e) {
    const id = e.currentTarget.dataset.id;
    if (isStickerId(id)) {
      let vector;
      try { vector = readVector(id); } catch (error) {}
      if (!vector) {
        wx.showToast({ title: '此贴纸在本机不可用', icon: 'none' });
        return;
      }
    }
    if (id) {
      getApp().globalData.activePatternId = id;
    }
    wx.switchTab({ url: '/pages/workshop/workshop' });
  },

  onOpenStickerLibrary: function () {
    wx.navigateTo({ url: '/pages/pattern-capture/pattern-capture?view=library' });
  },

  onGoDiscover: function () {
    wx.switchTab({ url: '/pages/discover/discover' });
  },

  onGoWorkshop: function () {
    wx.switchTab({ url: '/pages/workshop/workshop' });
  },

  async onSignOut() {
    await cloud.auth.signOut();
    getApp().resetSession();
    this.setData({ authState: 'signed-out', user: null, favorites: [], palettes: [], orders: [] });
  },
});
