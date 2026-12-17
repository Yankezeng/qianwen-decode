(function(){
var module={exports:{}}, exports=module.exports;
function require(id){
  if (id === '../data/patterns.js') return window.QWPatterns;
throw new Error('Unsupported require: '+id);
}
// 双轴检索引擎：本地内存加权相似度计算，零网络请求
const { patterns } = require('../data/patterns.js');

const ALL_TAGS = (function () {
  const seen = {};
  patterns.forEach(function (p) {
    p.semantics.mood_tags.forEach(function (t) {
      seen[t] = (seen[t] || 0) + 1;
    });
  });
  return Object.keys(seen)
    .sort(function (a, b) {
      return seen[b] - seen[a];
    })
    .map(function (t) {
      return { tag: t, count: seen[t] };
    });
})();

// 用户选点与纹样坐标的加权距离；标签命中额外加权
function scorePattern(pattern, axisX, axisY, tags) {
  const s = pattern.semantics;
  const dx = s.axis_x - axisX;
  const dy = s.axis_y - axisY;
  const dist = Math.sqrt(dx * dx + dy * dy) / Math.sqrt(2); // 归一化到 0~1
  let tagHits = 0;
  if (tags && tags.length) {
    tags.forEach(function (t) {
      if (s.mood_tags.indexOf(t) !== -1) {
        tagHits += 1;
      }
    });
  }
  // 距离权重 0.72，标签权重 0.28；标签全命中时距离一致则更靠前
  const tagScore = tags && tags.length ? tagHits / tags.length : 0;
  return 1 - (0.72 * dist + 0.28 * (1 - tagScore));
}

function search(options) {
  const axisX = typeof options.axisX === 'number' ? options.axisX : 0.5;
  const axisY = typeof options.axisY === 'number' ? options.axisY : 0.5;
  const tags = options.tags || [];
  const craft = options.craft || '全部';
  const keyword = (options.keyword || '').trim();

  const list = patterns
    .filter(function (p) {
      return (craft === '全部' || p.craft.indexOf(craft) !== -1) &&
        (!keyword || p.name.indexOf(keyword) !== -1 || p.craft.indexOf(keyword) !== -1 ||
        p.region.indexOf(keyword) !== -1 || p.decode_note.indexOf(keyword) !== -1);
    })
    .map(function (p) {
      return {
        pattern: p,
        score: scorePattern(p, axisX, axisY, tags),
        matchTags: tags.filter(function (t) {
          return p.semantics.mood_tags.indexOf(t) !== -1;
        }),
      };
    })
    .sort(function (a, b) {
      return b.score - a.score;
    });

  return {
    list: list,
    total: list.length,
  };
}

function getById(id) {
  for (let i = 0; i < patterns.length; i += 1) {
    if (patterns[i].id === id) {
      return patterns[i];
    }
  }
  return null;
}

function rgbToHex(rgb) {
  return '#' + rgb.map(function (v) {
    const h = v.toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('').toUpperCase();
}

module.exports = {
  patterns: patterns,
  allTags: ALL_TAGS,
  search: search,
  getById: getById,
  rgbToHex: rgbToHex,
};

window.QWEngine = module.exports;
})();
