// 预构建索引：色系桶 / 意象标签桶 / 坐标分桶
// 由 patterns 派生，保证与核心数据一致；小程序启动时一次构建，检索在本地内存完成。
const { patterns } = require('./patterns.js');

const colorBuckets = {
  冷色: [], 暖色: [], 中性: [],
};
const moodTagIndex = {};
const coordBuckets = {};
const GRID = 4; // 4x4 坐标分桶

patterns.forEach(function (p) {
  // 色系：按占比最高的颜色归类
  const top = p.palette[0];
  const r = top.rgb[0];
  const g = top.rgb[1];
  const b = top.rgb[2];
  let bucket = '中性';
  if (b >= r && b >= g) {
    bucket = '冷色';
  } else if (r >= b && r >= g) {
    bucket = '暖色';
  }
  colorBuckets[bucket].push(p.id);

  // 意象标签
  p.semantics.mood_tags.forEach(function (tag) {
    if (!moodTagIndex[tag]) {
      moodTagIndex[tag] = [];
    }
    moodTagIndex[tag].push(p.id);
  });

  // 坐标分桶
  const cx = Math.min(GRID - 1, Math.floor(p.semantics.axis_x * GRID));
  const cy = Math.min(GRID - 1, Math.floor(p.semantics.axis_y * GRID));
  const key = cx + '-' + cy;
  if (!coordBuckets[key]) {
    coordBuckets[key] = [];
  }
  coordBuckets[key].push(p.id);
});

module.exports = { colorBuckets, moodTagIndex, coordBuckets, GRID };
