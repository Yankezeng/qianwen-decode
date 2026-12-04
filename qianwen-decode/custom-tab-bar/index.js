Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: 'pages/discover/discover',
        text: '发现',
        icon: '/assets/icons/tab-discover.png',
        activeIcon: '/assets/icons/tab-discover-active.png'
      },
      {
        pagePath: 'pages/workshop/workshop',
        text: '工坊',
        icon: '/assets/icons/tab-workshop.png',
        activeIcon: '/assets/icons/tab-workshop-active.png'
      },
      {
        pagePath: 'pages/mine/mine',
        text: '我的',
        icon: '/assets/icons/tab-mine.png',
        activeIcon: '/assets/icons/tab-mine-active.png'
      }
    ]
  },

  // 自定义 tabBar 的 attached 早于路由落定，单靠它取 getCurrentPages()
  // 会拿到上一个页面，选中态就错位。三个时机都同步一次兜底：
  // attached / ready / 页面 show，页面 onShow 里还会再显式写一次。
  lifetimes: {
    attached: function () {
      this.syncSelected();
    },
    ready: function () {
      this.syncSelected();
    }
  },

  pageLifetimes: {
    show: function () {
      this.syncSelected();
    }
  },

  methods: {
    syncSelected: function () {
      const pages = getCurrentPages();
      if (!pages.length) return;
      const route = (pages[pages.length - 1].route || '').replace(/^\//, '');
      const index = this.data.list.findIndex(function (item) {
        return item.pagePath === route;
      });
      if (index >= 0 && index !== this.data.selected) {
        this.setData({ selected: index });
      }
    },

    onSwitchTab: function (e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.list[index];
      if (!item) return;

      const pages = getCurrentPages();
      const current = pages.length ? (pages[pages.length - 1].route || '').replace(/^\//, '') : '';

      // 点的是当前页：switchTab 是空操作，改成回到顶部，避免"点了没反应"
      if (current === item.pagePath) {
        this.setData({ selected: index });
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
        return;
      }

      // 先亮起再跳，跳转失败降级 reLaunch，避免停在原地没有任何反馈
      this.setData({ selected: index });

      const url = '/' + item.pagePath;
      wx.switchTab({
        url: url,
        fail: function () {
          wx.reLaunch({ url: url });
        }
      });
    }
  }
});
