// Real page logic with a local fake session/order API; never contacts the cloud.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.resolve(__dirname, '../qianwen-decode/pages/workshop/workshop.js');
const source = fs.readFileSync(file, 'utf8');
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function fixture() {
  let page;
  const calls = [], notices = [];
  const state = { session: { data: null }, create: null, sessionReads: 0, pause: 0, resume: 0 };
  const app = { globalData: {}, resetSession() {}, ensureSession: async () => { state.sessionReads++; return await state.session; } };
  const orders = {
    create: async payload => { calls.push(payload); return state.create ? await state.create : { data: payload }; },
    list: async () => ({ data: [] }),
  };
  vm.runInNewContext(source, {
    require(name) {
      if (name === '../../utils/cloud') return { cloud: { auth: { signOut: async () => {} } } };
      if (name === '../../utils/stores.js') return { orders };
      return require(path.resolve(path.dirname(file), name));
    },
    Page(value) { page = value; }, getApp: () => app, wx: { showToast: value => notices.push(value.title) }, Date,
  });
  page.data = JSON.parse(JSON.stringify(page.data));
  page.setData = function(patch, callback) { Object.assign(this.data, patch); if (callback) callback(); };
  page.onLoad();
  page._viewer = { paused: false, pause() { this.paused = true; state.pause++; }, resume() { this.paused = false; state.resume++; }, dispose() {} };
  return { page, state, calls, notices };
}
(async () => {
  {
    const { page, state, calls } = fixture();
    await page.restore();
    assert.equal(page.data.loginPromptVisible, false, 'Opening the workshop never requests login');
    assert.equal(calls.length, 0);
    const design = JSON.stringify([page.data.product, page.data.previewPattern, page.getStickerPlacements()]);
    await page.onSubmitOrder();
    assert.equal(page.data.loginPromptVisible, true);
    assert.equal(page.data.submitting, false);
    assert.equal(calls.length, 0);
    assert.equal(state.pause, 1, 'A covered model stops drawing');
    page.onCloseLoginPrompt();
    assert.equal(page.data.loginPromptVisible, false);
    assert.equal(state.resume, 1);
    assert.equal(JSON.stringify([page.data.product, page.data.previewPattern, page.getStickerPlacements()]), design, 'Dismissal keeps the design');
    state.session = { data: { user: { id: 'local-user' } } };
    await page.onSignedIn();
    assert.equal(calls.length, 0, 'Cancelled saving is not resumed by a later login');
  }
  {
    const { page, state, calls } = fixture();
    // A stale UI label must not bypass the session check.
    page.data.authState = 'signed-in';
    await page.onSubmitOrder();
    assert.equal(page.data.loginPromptVisible, true, 'Expired login requests authentication');
    state.session = { data: { user: { id: 'local-user' } } };
    await page.onSignedIn();
    assert.equal(calls.length, 1, 'Successful login continues the pending save exactly once');
    assert.equal(page.data.loginPromptVisible, false);
    assert.equal(page.data.submitting, false);
    assert.deepEqual(Object.keys(calls[0]).sort(), ['orderNo', 'palette', 'patternId', 'patternName', 'product'].sort());
  }
  {
    const { page, state, calls } = fixture();
    // A stale signed-out label must not block a restored session.
    page.data.authState = 'signed-out';
    const waiting = deferred(); state.session = waiting.promise;
    const saving = page.onSubmitOrder();
    assert.equal(page.data.checkingSaveSession, true);
    await page.onSubmitOrder();
    assert.equal(state.sessionReads, 1, 'Repeated taps do not duplicate the session check');
    waiting.resolve({ data: { user: { id: 'local-user' } } });
    await saving;
    assert.equal(calls.length, 1);
    assert.equal(page.data.loginPromptVisible, false);
  }
  {
    const { page, state, calls, notices } = fixture();
    state.session = { data: null, error: { message: '网络不可用，请重试' } };
    await page.onSubmitOrder();
    assert.equal(calls.length, 0);
    assert.equal(page.data.loginPromptVisible, false, 'A session service failure is not reported as logged out');
    assert.equal(page.data.submitting, false);
    assert.equal(notices.pop(), '网络不可用，请重试');
    state.session = { data: { user: { id: 'local-user' } } };
    state.create = { error: { message: '保存失败，请重试' } };
    await page.onSubmitOrder();
    assert.equal(calls.length, 1);
    assert.equal(page.data.submitting, false);
    assert.equal(notices.pop(), '保存失败，请重试');
    state.create = null;
    await page.onSubmitOrder();
    assert.equal(calls.length, 2, 'A failed save can be retried');
  }
  {
    const { page, state, calls } = fixture();
    const old = deferred(); state.session = old.promise;
    const restoring = page.restore();
    state.session = { data: { user: { id: 'local-user' } } };
    await page.onSubmitOrder();
    old.resolve({ data: null }); await restoring;
    assert.equal(calls.length, 1);
    assert.equal(page.data.authState, 'signed-in', 'A late page restore cannot overwrite the save-time session');
  }
  {
    const { page, state, calls } = fixture();
    const waiting = deferred(); state.session = waiting.promise;
    const saving = page.onSubmitOrder(); page.onUnload();
    waiting.resolve({ data: { user: { id: 'local-user' } } }); await saving;
    assert.equal(calls.length, 0, 'Leaving the page cancels a pending session gate');
  }
  console.log('PASS: on-demand login, close without data loss, login-and-continue, fresh sessions, duplicate taps, failures, retries and async lifecycle races.');
})().catch(error => { console.error(error); process.exitCode = 1; });
