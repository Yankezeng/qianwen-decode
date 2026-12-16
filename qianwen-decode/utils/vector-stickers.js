const INDEX_KEY = 'qw_vector_stickers_v1';
const ID_PREFIX = 'qw_sticker_';

function isStickerId(id) {
  return typeof id === 'string' && id.indexOf(ID_PREFIX) === 0;
}

function listStickers() {
  const items = wx.getStorageSync(INDEX_KEY);
  return Array.isArray(items) ? items : [];
}

function readVector(id) {
  return isStickerId(id) ? wx.getStorageSync(id) || null : null;
}

function saveSticker(name, vector, color) {
  const items = listStickers();
  const id = ID_PREFIX + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  const item = { id, name, craft: '我的贴纸', palette: [{ name: '贴纸色', hex: color, ratio: 1 }] };
  wx.setStorageSync(id, { width: vector.width, height: vector.height, contours: vector.contours });
  try {
    wx.setStorageSync(INDEX_KEY, [item].concat(items));
  } catch (error) {
    wx.removeStorageSync(id);
    throw error;
  }
  return item;
}

function removeSticker(id) {
  if (!isStickerId(id)) return;
  const items = listStickers();
  const vector = readVector(id);
  wx.removeStorageSync(id);
  try {
    wx.setStorageSync(INDEX_KEY, items.filter(item => item.id !== id));
  } catch (error) {
    if (vector) wx.setStorageSync(id, vector);
    throw error;
  }
}

module.exports = { isStickerId, listStickers, readVector, saveSticker, removeSticker };
