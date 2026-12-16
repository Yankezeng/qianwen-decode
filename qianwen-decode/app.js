const { cloud } = require('./utils/cloud');

App({
    globalData: {
        appName: '黔纹解码',
        palette: {
            ink: '#1B365D',
            inkSoft: '#2E4E75',
            gray: '#4B5B6B',
            vermilion: '#C83E37',
            paper: '#F5F4EF',
            line: '#E5E2DA',
        },
        activePatternId: '',
        // 只在本次冷启动播放开场；切换页面或从后台返回不重播。
        hasSeenLaunch: false,
    },

    onLaunch: function () {
        // 会话由各页 onShow 通过 ensureSession 恢复。
    },

    onShow: function () {
        // 会话由各页 onShow 通过 ensureSession 恢复；邮箱验证码登录不需要原生授权回调。
    },

    ensureSession: function () {
        if (!this.sessionPromise) {
            this.sessionPromise = cloud.auth.getSession();
        }
        return this.sessionPromise;
    },

    resetSession: function () {
        this.sessionPromise = null;
    },
});
