const engine = require('../../utils/pattern-engine.js');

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
    axisXText: '0.50',
    axisYText: '0.50',
    axisLabelX: '均衡',
    axisLabelY: '均衡',
    axisMode: 'compact', // compact | expanded | collapsed
    selectedTags: [],
    hotTags: [],
    craft: '全部',
    crafts: CRAFTS,
    scatterDots: [],
    topMatch: null,
    radarLine: null,
    results: [],
    total: 0,
    keyword: '',
    heroPattern: null,
    layoutMode: 'grid',
    showTags: true,
    navSpace: 94,
  },

  onLoad: function () {
    const hotTags = engine.allTags.slice(0, 8).map(function (x) {
      return { tag: x.tag, active: false };
    });
    const heroPattern = engine.getById('qw_yq_004') || engine.patterns.filter(function (p) {
      return p.craft.indexOf('银饰') !== -1;
    })[0] || null;

    let statusBarHeight = 24;
    let navHeight = 44;
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      statusBarHeight = win.statusBarHeight || 24;
      if (wx.getMenuButtonBoundingClientRect) {
        const cap = wx.getMenuButtonBoundingClientRect();
        if (cap && cap.height) navHeight = (cap.top - statusBarHeight) * 2 + cap.height;
      }
    } catch (e) {}
    const navSpace = statusBarHeight + Math.max(40, navHeight);

    this.setData({ hotTags: hotTags, heroPattern: heroPattern, navSpace: navSpace });
    this.runSearch();
  },

  onReady: function () {
    this.measureAxisBoard();
  },

  // 自定义 tabBar 的高亮由页面驱动，组件自身拿不到可靠时机
  onShow: function () {
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar) {
      tabBar.setData({ selected: 0 });
    }
  },

  onPullDownRefresh: function () {
    this.runSearch();
    wx.stopPullDownRefresh();
  },

  measureAxisBoard: function () {
    if (this.data.axisMode === 'collapsed') return;
    const that = this;
    wx.createSelectorQuery().in(this).select('#axis-panel').boundingClientRect(function (rect) {
      if (!rect) return;
      that._axisRect = rect;
      that.updateRadarLine(that.data.topMatch);
    }).exec();
  },

  onToggleAxisMode: function (e) {
    const target = e.currentTarget.dataset.mode;
    const next = target || (this.data.axisMode === 'collapsed' ? 'compact' : 'collapsed');
    this._axisRect = null;
    const that = this;
    this.setData({ axisMode: next }, function () {
      if (next !== 'collapsed') {
        setTimeout(function () { that.measureAxisBoard(); }, 60);
      }
    });
  },

  onAxisTouchStart: function (e) {
    const that = this;
    const touch = e.touches && e.touches[0];
    this._axisDirty = false;
    wx.createSelectorQuery().in(this).select('#axis-panel').boundingClientRect(function (rect) {
      if (!rect) return;
      that._axisRect = rect;
      if (touch) {
        that.updateAxisByPoint(touch.clientX, touch.clientY, rect);
      }
    }).exec();
  },

  // 拖拽过程只做轻量更新（游标 + 散点高亮 + 雷达连线），
  // 画册列表延后到手指离开时再整体检索，避免每帧重排重绘十几张 Canvas 缩略图。
  onAxisTouchMove: function (e) {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    const now = Date.now();
    if (this._lastMoveTs && now - this._lastMoveTs < 40) return;
    this._lastMoveTs = now;
    if (this._axisRect) {
      this.updateAxisByPoint(touch.clientX, touch.clientY, this._axisRect);
    } else {
      this.onAxisTouchStart(e);
    }
  },

  onAxisTouchEnd: function () {
    if (!this._axisDirty) return;
    this._axisDirty = false;
    this.runSearch();
  },

  onScatterTap: function (e) {
    const x = Number(e.currentTarget.dataset.x);
    const y = Number(e.currentTarget.dataset.y);
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    this.setAxisCoords(x, y);
  },

  updateAxisByPoint: function (clientX, clientY, rect) {
    let x = (clientX - rect.left) / rect.width;
    let y = (clientY - rect.top) / rect.height;
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    this.setAxisCoords(x, 1 - y, true);
  },

  setAxisCoords: function (x, axisY, live) {
    this.setData({
      axisX: x,
      axisY: axisY,
      axisXText: x.toFixed(2),
      axisYText: axisY.toFixed(2),
      axisLabelX: this.labelX(x),
      axisLabelY: this.labelY(axisY),
    });
    if (live) {
      this._axisDirty = true;
      this.updateLiveRanking();
    } else {
      this.runSearch();
    }
  },

  labelX: function (v) {
    if (v < 0.33) return '克制精简';
    if (v > 0.66) return '繁复华丽';
    return '均衡';
  },

  labelY: function (v) {
    if (v < 0.33) return '沉静内敛';
    if (v > 0.66) return '热烈张扬';
    return '均衡';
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
      axisXText: '0.50',
      axisYText: '0.50',
      axisLabelX: '均衡',
      axisLabelY: '均衡',
      selectedTags: [],
      hotTags: hotTags,
      craft: '全部',
      keyword: '',
    });
    this.runSearch();
  },

  updateRadarLine: function (topMatch) {
    const rect = this._axisRect;
    if (!rect || !topMatch) {
      this.setData({ radarLine: null });
      return;
    }
    const x1 = this.data.axisX * rect.width;
    const y1 = (1 - this.data.axisY) * rect.height;
    const x2 = topMatch.axisX * rect.width;
    const y2 = (1 - topMatch.axisY) * rect.height;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 4) {
      this.setData({ radarLine: null });
      return;
    }
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    this.setData({
      radarLine: {
        left: x1.toFixed(1) + 'px',
        top: y1.toFixed(1) + 'px',
        width: len.toFixed(1) + 'px',
        deg: deg.toFixed(2),
      },
    });
  },

  // 检索排序（纯计算，不触碰视图）
  getRanking: function () {
    const res = engine.search({
      axisX: this.data.axisX,
      axisY: this.data.axisY,
      tags: this.data.selectedTags,
      craft: this.data.craft,
    });
    const keyword = (this.data.keyword || '').trim();
    let list = res.list;
    if (keyword) {
      list = list.filter(function (item) {
        const p = item.pattern;
        return p.name.indexOf(keyword) !== -1 || p.craft.indexOf(keyword) !== -1 ||
          p.region.indexOf(keyword) !== -1 || p.decode_note.indexOf(keyword) !== -1;
      });
    }
    return list;
  },

  buildScatter: function (list) {
    return list.map(function (item, idx) {
      const p = item.pattern;
      return {
        id: p.id,
        name: p.name,
        score: Math.round(item.score * 100),
        axisX: p.semantics.axis_x,
        axisY: p.semantics.axis_y,
        isTop: idx === 0,
        isNear: idx > 0 && idx < 3,
      };
    });
  },

  // 拖拽中的轻量刷新：只更新散点高亮与雷达连线，画册列表保持不动
  updateLiveRanking: function () {
    const list = this.getRanking();
    const scatterDots = this.buildScatter(list);
    const topMatch = scatterDots.length ? scatterDots[0] : null;
    this.setData({ scatterDots: scatterDots, topMatch: topMatch });
    this.updateRadarLine(topMatch);
  },

  // 完整检索：重建画册列表（会触发缩略图重绘，故仅在必要时机调用）
  runSearch: function () {
    const list = this.getRanking();
    const scatterDots = this.buildScatter(list);
    const topMatch = scatterDots.length ? scatterDots[0] : null;

    // 排序与匹配度都没变时跳过列表 setData，避免无谓的缩略图重绘
    const sig = list.map(function (item) {
      return item.pattern.id + ':' + Math.round(item.score * 100);
    }).join('|');
    if (sig === this._listSig) {
      this.setData({ scatterDots: scatterDots, topMatch: topMatch });
      this.updateRadarLine(topMatch);
      return;
    }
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
      scatterDots: scatterDots,
      topMatch: topMatch,
      results: viewList,
      total: viewList.length,
    });
    this.updateRadarLine(topMatch);
  },

  onOpenDetail: function (e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/workbench/workbench?id=' + id });
  },
});
