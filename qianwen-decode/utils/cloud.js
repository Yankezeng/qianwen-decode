// 云服务客户端：全应用唯一实例，使用 publicConfig 前端公钥初始化。
// endpoint / publishableKey 均来自 workbuddy_cloud_service 的返回结果。
const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');

const publicConfig = {
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_2hy0M9A5vMHH0oI1c8Gw4V_6HQ0MXprAPOnN7V6v8fLBKVIW9ItCszu',
    workBuddyOAuthClientId: 'cb_jq6QyEPkOkJXPcpz0JxS_wbapp_2hy0M9A5vMHH0oI1c8Gw4V',
};

const cloud = createMiniProgramWorkBuddyCloud({
    endpoint: publicConfig.endpoint,
    publishableKey: publicConfig.publishableKey,
    workBuddyOAuthClientId: publicConfig.workBuddyOAuthClientId,
    wx: createDiagnosticWx(wx),
});

module.exports = { cloud, publicConfig };
