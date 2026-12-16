const PACKAGED_VIDEO = '/packages/discover-media/discover-loop.mp4';

Component({
  data: {
    videoSrc: '',
    videoFailed: false,
  },

  lifetimes: {
    attached() {
      // video 支持本地文件路径，先将代码包内的资源写入可播放的本地路径。
      const videoSrc = wx.env.USER_DATA_PATH + '/discover-loop.mp4';
      const fs = wx.getFileSystemManager();
      fs.readFile({
        filePath: PACKAGED_VIDEO,
        success: ({ data }) => {
          fs.writeFile({
            filePath: videoSrc,
            data,
            success: () => this.setData({ videoSrc }),
            fail: () => this.onVideoError(),
          });
        },
        fail: () => this.onVideoError(),
      });
    },
  },

  methods: {
    onVideoError() {
      this.setData({ videoSrc: '', videoFailed: true });
    },
  },
});
