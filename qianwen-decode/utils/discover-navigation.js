// Pixel values match the native WeChat capsule, independent of rpx/device width.
function getDiscoverNavigation(win, capsule) {
  const width = Number(win && win.windowWidth) || 375;
  const statusBarHeight = Math.max(0, Number(win && win.statusBarHeight) || 24);
  const valid = capsule && capsule.height > 0 && capsule.left > 0 && capsule.left < width && capsule.top >= statusBarHeight;
  const navTop = valid ? capsule.top : statusBarHeight + 6;
  const navHeight = valid ? capsule.height : 32;
  return {
    navTop: navTop,
    navHeight: Math.max(28, navHeight),
    navRight: valid ? Math.ceil(width - capsule.left + 10) : 104,
    navSpace: navTop + Math.max(28, navHeight) + 12,
  };
}

module.exports = { getDiscoverNavigation: getDiscoverNavigation };
