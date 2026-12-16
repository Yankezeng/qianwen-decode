const engine = require('../../utils/pattern-engine.js');
const discoverPhotos = require('../../data/discover-photos.js');
const { getDiscoverNavigation } = require('../../utils/discover-navigation.js');

const CRAFTS = [
  { key: '全部', label: '全部', count: engine.patterns.length },
  { key: '苗绣', label: '苗绣', count: engine.patterns.filter(function (p) { return p.craft.indexOf('苗绣') !== -1; }).length },
  { key: '蜡染', label: '蜡染', count: engine.patterns.filter(function (p) { return p.craft.indexOf('蜡染') !== -1; }).length },
  { key: '银饰', label: '银饰', count: engine.patterns.filter(function (p) { return p.craft.indexOf('银饰') !== -1; }).length },
];

const STRUCTURE_LABELS = {
  symmetry_x: '对称',
  symmetry_y: '对置',
  radial: '放射',
  grid: '网格',
  spiral: '螺旋',
  wave: '流线',
};

Page({
  data: {
    axisX: 0.5,
    axisY: 0.5,
    selectedTags: [],
    hotTags: [],
    craft: '全部',
    crafts: CRAFTS,
    topMatch: null,
    results: [],
    total: 0,
    keyword: '',
    featuredPattern: engine.getById('qw_yq_004'),
    heroSlides: discoverPhotos,
    heroIndex: 0,
    carouselPlaying: true,
    searchFocused: false,
    posterPatterns: engine.patterns.map(function (pattern) {
      const craft = pattern.craft.split(' · ')[0];
      const theme = { 蜡染: 'batik', 银饰: 'silver' }[craft] || 'embroidery';
      return Object.assign({ posterTheme: theme }, pattern);
    }),
    posterIndex: 0,
    postersReady: false,
    postersVisible: false,
    layoutMode: 'grid',
    showTags: true,
    navSpace: 94,
    navTop: 30,
    navHeight: 32,
    navRight: 104,
  },

  onLoad: function () {
    const hotTags = engine.allTags.slice(0, 8).map(function (x) {
      return { tag: x.tag, active: false };
    });
    let win = {};
    let capsule = null;
    try {
      win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      capsule = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
    } catch (e) {}
    this.setData(Object.assign({ hotTags: hotTags }, getDiscoverNavigation(win, capsule)));
    this.runSearch();
  },

  onReady: function () {
    if (typeof wx.createIntersectionObserver !== 'function') {
      this.setData({ postersReady: true, postersVisible: true });
      return;
    }
    this._posterObserver = wx.createIntersectionObserver(this, { thresholds: [0, 0.12] });
    this._posterObserver.relativeToViewport().observe('#pattern-posters', (entry) => {
      const visible = entry.intersectionRatio >= 0.12;
      if (visible === this.data.postersVisible) return;
      this.setData({ postersVisible: visible, postersReady: this.data.postersReady || visible });
    });
  },

  onUnload: function () {
    if (this._posterObserver) this._posterObserver.disconnect();
  },

  // 自定义 tabBar 的高亮由页面驱动，组件自身拿不到可靠时机
  onShow: function () {
    this.setData({ carouselPlaying: true, searchFocused: false });
    if (wx.setNavigationBarColor) wx.setNavigationBarColor({ frontColor: '#ffffff', backgroundColor: '#16233B' });
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar) {
      tabBar.setData({ selected: 0 });
    }
  },

  onHide: function () {
    this.setData({ carouselPlaying: false, searchFocused: false });
    if (wx.setNavigationBarColor) wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F6F7FA' });
  },

  onHeroChange: function (e) {
    this.setData({ heroIndex: e.detail.current });
  },

  onPosterChange: function (e) {
    this.setData({ posterIndex: e.detail.current });
  },

  onHeroImageError: function (e) {
    const id = e.currentTarget.dataset.id;
    const current = this.data.heroSlides[this.data.heroIndex];
    const remaining = this.data.heroSlides.filter(function (slide) { return slide.id !== id; });
    const currentIndex = current ? remaining.findIndex(function (slide) { return slide.id === current.id; }) : 0;
    this.setData({ heroSlides: remaining, heroIndex: Math.max(0, currentIndex) });
  },

  onSearchFocus: function () {
    this.setData({ searchFocused: true });
  },

  onSearchBlur: function () {
    this.setData({ searchFocused: false });
  },

  onPullDownRefresh: function () {
    this.runSearch();
    wx.stopPullDownRefresh();
  },

  onOpenMoodAxes: function () {
    const { axisX, axisY, selectedTags, craft, keyword } = this.data;
    wx.navigateTo({
      url: '/pages/mood-axes/mood-axes',
      events: {
        moodAxesChanged: (coords) => {
          this.setData({ axisX: coords.axisX, axisY: coords.axisY });
          this.runSearch();
        },
      },
      success: ({ eventChannel }) => {
        eventChannel.emit('moodAxesContext', { axisX, axisY, tags: selectedTags, craft, keyword });
      },
    });
  },

  onOpenPatternCapture: function () {
    wx.navigateTo({ url: '/pages/pattern-capture/pattern-capture' });
  },

  onTagTap: function (e) {
    const tag = e.currentTarget.dataset.tag;
    const tags = this.data.selectedTags.slice();
    const idx = tags.indexOf(tag);
    if (idx >= 0) tags.splice(idx, 1);
    else tags.push(tag);
    const hotTags = this.data.hotTags.map(function (x) {
      return { tag: x.tag, active: tags.indexOf(x.tag) !== -1 };
    });
    this.setData({ selectedTags: tags, hotTags: hotTags });
    this.runSearch();
  },

  onCraftTap: function (e) {
    this.setData({ craft: e.currentTarget.dataset.craft });
    this.runSearch();
  },

  onKeywordInput: function (e) {
    this.setData({ keyword: e.detail.value });
    this.runSearch();
  },

  onClearKeyword: function () {
    this.setData({ keyword: '' });
    this.runSearch();
  },

  onSearchTap: function () {
    this.runSearch();
  },

  onFilterTap: function () {
    this.setData({ showTags: !this.data.showTags });
  },

  onLayoutTap: function (e) {
    const layoutMode = e.currentTarget.dataset.layout;
    if (layoutMode === this.data.layoutMode) return;
    this.setData({ layoutMode: layoutMode });
  },

  onReset: function () {
    const hotTags = this.data.hotTags.map(function (x) {
      return { tag: x.tag, active: false };
    });
    this.setData({
      axisX: 0.5,
      axisY: 0.5,
      selectedTags: [],
      hotTags: hotTags,
      craft: '全部',
      keyword: '',
    });
    this.runSearch();
  },

  // 完整检索：重建画册列表（会触发缩略图重绘，故仅在必要时机调用）
  runSearch: function () {
    const { axisX, axisY, selectedTags, craft, keyword } = this.data;
    const { list } = engine.search({ axisX, axisY, tags: selectedTags, craft, keyword });

    // 排序与匹配度都没变时跳过列表 setData，避免无谓的缩略图重绘
    const sig = list.map(function (item) {
      return item.pattern.id + ':' + Math.round(item.score * 100);
    }).join('|');
    if (sig === this._listSig) return;
    this._listSig = sig;

    const viewList = list.map(function (item, index) {
      const p = item.pattern;
      return {
        id: p.id,
        name: p.name,
        craft: p.craft,
        region: p.region,
        motif: p.motif,
        palette: p.palette,
        semantics: p.semantics,
        structureTag: STRUCTURE_LABELS[p.semantics.structure_type] || '对称',
        matchTags: item.matchTags,
        allTags: p.semantics.mood_tags,
        score: Math.round(item.score * 100),
        rank: index + 1,
      };
    });
    this.setData({
      topMatch: list.length ? { name: list[0].pattern.name } : null,
      results: viewList,
      total: viewList.length,
    });
  },

  onOpenDetail: function (e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/workbench/workbench?id=' + id });
  },
});
