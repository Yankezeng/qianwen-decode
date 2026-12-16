// Run: node scripts/test-discover.cjs. Exercises the actual entry page offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const appRoot = path.join(root, 'qianwen-decode');
const file = path.join(appRoot, 'pages/discover/discover.js');
const axesRoute = 'pages/mood-axes/mood-axes';
const app = JSON.parse(fs.readFileSync(path.join(appRoot, 'app.json'), 'utf8'));
assert.ok(app.pages.includes(axesRoute), 'The axes must be registered as a page');
assert.ok(!app.tabBar.list.some(tab => tab.pagePath === axesRoute), 'The axes open on the navigation stack');

// Both supported project roots must keep the new cover dependencies in the package.
const required = ['data/discover-photos.js', 'utils/discover-navigation.js',
  'pages/discover/discover-cover.wxss', 'assets/discover'];
for (const configFile of ['project.config.json', 'qianwen-decode/project.config.json']) {
  const config = JSON.parse(fs.readFileSync(path.join(root, configFile), 'utf8'));
  const configuredRoot = path.resolve(path.dirname(path.join(root, configFile)), config.miniprogramRoot);
  assert.equal(configuredRoot, appRoot);
  assert.equal(config.setting.ignoreDevUnusedFiles, false);
  for (const dependency of required) {
    const rule = config.packOptions.include.find(rule => rule.value === dependency);
    assert.ok(rule, configFile + ' must explicitly include ' + dependency);
    const stat = fs.statSync(path.join(configuredRoot, dependency));
    assert.equal(rule.type, stat.isDirectory() ? 'folder' : 'file');
  }
}

let page;
let lastNavigation;
let reportPosterVisibility;
const calls = [];
const tabBar = { setData(value) { calls.push(['tab', value]); } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
  require: createRequire(file),
  Page(value) { page = value; },
  wx: {
    getWindowInfo: () => ({ windowWidth: 390, statusBarHeight: 47 }),
    getMenuButtonBoundingClientRect: () => ({ top: 51, left: 291, bottom: 83, height: 32 }),
    setNavigationBarColor(value) { calls.push(['color', value]); },
    createIntersectionObserver() {
      return {
        relativeToViewport() { return this; },
        observe(selector, callback) {
          assert.equal(selector, '#pattern-posters');
          reportPosterVisibility = ratio => callback({ intersectionRatio: ratio });
        },
        disconnect() { calls.push(['poster-observer-disconnected']); },
      };
    },
    navigateTo(value) { lastNavigation = value; calls.push(['navigate', value.url]); },
  },
});
assert.ok(page, 'The discovery module must register its Page without throwing');
page.data = JSON.parse(JSON.stringify(page.data));
page.setData = function (patch, callback) {
  Object.assign(this.data, patch);
  if (callback) callback();
};
page.getTabBar = () => tabBar;
page.onLoad();
page.onReady();
page.onShow();
assert.ok(page.data.total > 0, 'Initial search must populate the discovery gallery');
assert.ok(page.data.results.length);
assert.equal(page.data.navTop, 51);
assert.equal(page.data.navHeight, 32);
assert.ok(page.data.navRight >= 390 - 291);
assert.ok(calls.some(([kind, data]) => kind === 'tab' && data.selected === 0));
assert.deepEqual(page.data.posterPatterns.map(pattern => pattern.id).sort(), page.data.results.map(pattern => pattern.id).sort());
assert.equal(page.data.postersReady, false);
reportPosterVisibility(0.03);
assert.equal(page.data.postersReady, false);
reportPosterVisibility(0.4);
assert.equal(page.data.postersReady, true);
assert.equal(page.data.postersVisible, true);
page.onPosterChange({ detail: { current: 1 } });
const poster = page.data.posterPatterns[page.data.posterIndex];
page.onOpenDetail({ currentTarget: { dataset: { id: poster.id } } });
assert.equal(calls.at(-1)[1], '/pages/workbench/workbench?id=' + poster.id);
reportPosterVisibility(0);
assert.equal(page.data.postersVisible, false);
assert.equal(page.data.postersReady, true);

const slides = page.data.heroSlides;
assert.ok(slides.length > 1);
assert.equal(new Set(slides.map(slide => slide.id)).size, slides.length);
for (const slide of slides) assert.ok(fs.statSync(path.join(appRoot, slide.src)).size > 0);
page.onHeroChange({ detail: { current: 1 } });
assert.equal(page.data.heroIndex, 1);
page.onHide();
assert.equal(page.data.carouselPlaying, false, 'A hidden page stops autoplay');
page.onShow();
assert.equal(page.data.carouselPlaying, true);
page.onHeroImageError({ currentTarget: { dataset: { id: slides[1].id } } });
assert.equal(page.data.heroSlides.length, slides.length - 1);
assert.ok(!page.data.heroSlides.some(slide => slide.id === slides[1].id));
page.onKeywordInput({ detail: { value: '蝴蝶' } });
assert.ok(page.data.total > 0);
assert.ok(page.data.results.every(result => result.name.includes('蝴蝶')));
page.onClearKeyword();
assert.ok(page.data.total > 1);
assert.equal(page.data.featuredPattern.name, '银角蝶纹');
page.onOpenDetail({ currentTarget: { dataset: { id: page.data.featuredPattern.id } } });
assert.equal(calls.at(-1)[1], '/pages/workbench/workbench?id=qw_yq_004');
const id = page.data.results[0].id;
page.onOpenDetail({ currentTarget: { dataset: { id } } });
assert.ok(calls.some(([kind, url]) => kind === 'navigate' && url.endsWith('?id=' + id)));

page.onCraftTap({ currentTarget: { dataset: { craft: '苗绣' } } });
page.onOpenMoodAxes();
assert.equal(lastNavigation.url, '/' + axesRoute);
let axes;
let receiveContext;
const navigation = lastNavigation;
const axesFile = path.join(appRoot, axesRoute + '.js');
const chartRect = { left: 20, top: 60, width: 300, height: 200 };
const measurements = [];
vm.runInNewContext(fs.readFileSync(axesFile, 'utf8'), {
  require: createRequire(axesFile),
  Page(value) { axes = value; },
  wx: {
    createSelectorQuery() {
      return {
        in() { return this; },
        select() { return this; },
        boundingClientRect(callback) { measurements.push(() => callback(chartRect)); return this; },
        exec() {},
      };
    },
    navigateTo(value) { calls.push(['navigate', value.url]); },
  },
});
axes.setData = page.setData;
axes.getOpenerEventChannel = () => ({
  once(name, callback) { assert.equal(name, 'moodAxesContext'); receiveContext = callback; },
  emit(name, value) { navigation.events[name](value); },
});
axes.onLoad();
navigation.success({ eventChannel: { emit(name, value) { assert.equal(name, 'moodAxesContext'); receiveContext(value); } } });
assert.deepEqual(Array.from(axes.data.results, result => result.id), Array.from(page.data.results, result => result.id));
axes.onReady();
measurements.shift()();
assert.ok(axes.data.radarLine);
axes.onAxisTouchStart({ touches: [{ clientX: 35, clientY: 70 }] });
axes.onAxisTouchEnd({ type: 'touchend', changedTouches: [{ clientX: 260, clientY: 220 }] });
measurements.shift()(); // A quick gesture may end before the layout query returns.
assert.equal(axes.data.axisX, 0.8);
assert.equal(axes.data.axisYText, '0.20');
assert.equal(page.data.axisX, axes.data.axisX);
assert.equal(page.data.axisY, axes.data.axisY);
assert.equal(page.data.results[0].id, axes.data.results[0].id);
const match = axes.data.results[0];
axes.onOpenDetail({ currentTarget: { dataset: { id: match.id } } });
assert.equal(calls.at(-1)[1], '/pages/workbench/workbench?id=' + match.id);
axes.onReset();
assert.equal(page.data.axisX, 0.5);
assert.equal(page.data.craft, '苗绣');

page.onUnload();
assert.equal(calls.at(-1)[0], 'poster-observer-disconnected');
console.log('PASS: discovery search and carousels, axes navigation, drag and result sharing, and workbench links.');
