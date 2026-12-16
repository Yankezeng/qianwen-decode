// 纹样渲染组件：基于非遗工艺级 Canvas 2D 矢量引擎绘制，支持离屏缓存 PNG，
// 支持 craft 工艺材质区分、scale 缩放、单枚/四方/镜像拼贴与精密参考线叠加。
const { renderPattern } = require('../../utils/pattern-renderer.js');
const { drawVector } = require('../../utils/pattern-vector');
const { isStickerId, readVector } = require('../../utils/vector-stickers');

const CACHE = {};
const CACHE_KEYS = [];
const MAX_CACHE = 100;

function makeCacheKey(motif, craft, palette, mode, variant, bg, px, scale, params, dark, frame) {
  const palStr = (palette || []).map(function (c) { return c.hex; }).join(',');
  let pStr = '';
  if (params && typeof params === 'object') {
    pStr = Object.keys(params).sort().map(function (k) { return k + ':' + params[k]; }).join(',');
  }
  return [motif || 'diamond', craft || '', palStr, mode || 'single', variant || 'color', bg || 'auto', px, scale || 1, pStr, dark ? 'dark' : 'light', frame === false ? 'noframe' : 'frame'].join('|');
}

function setCache(key, val) {
  if (!CACHE[key]) {
    CACHE_KEYS.push(key);
    if (CACHE_KEYS.length > MAX_CACHE) {
      const oldest = CACHE_KEYS.shift();
      delete CACHE[oldest];
    }
  }
  CACHE[key] = val;
}

function resolveGuidePreset(guideType, pattern) {
  if (guideType && guideType !== 'auto') {
    return guideType;
  }
  const st = (pattern && pattern.semantics && pattern.semantics.structure_type) ||
    (pattern && pattern.structureType) || 'symmetry_x';
  if (st === 'radial') return 'radial';
  if (st === 'grid') return 'grid9';
  return 'symmetry';
}

Component({
  properties: {
    pattern: {
      type: Object,
      value: {},
      observer: function () { this.scheduleRender(); },
    },
    size: {
      type: String,
      value: '220rpx',
    },
    mode: {
      type: String,
      value: 'single',
      observer: function () { this.scheduleRender(); },
    },
    variant: {
      type: String,
      value: 'color',
      observer: function () { this.scheduleRender(); },
    },
    scale: {
      type: Number,
      value: 1,
      observer: function () { this.scheduleRender(); },
    },
    showGuides: {
      type: Boolean,
      value: false,
    },
    guideType: {
      type: String,
      value: 'auto',
      observer: function () { this.updateGuidePreset(); },
    },
    bg: {
      type: String,
      // 'auto' = 按工艺自动取陈列底色（银饰 → 深靛衬布，其余 → 宣纸白）
      value: 'auto',
      observer: function () { this.scheduleRender(); },
    },
    renderPx: {
      type: Number,
      value: 380,
    },
    // 画布透明、底色由页面提供时，用它告知渲染器「场景是暗底」（银饰陈列衬布）
    dark: {
      type: Boolean,
      value: false,
      observer: function () { this.scheduleRender(); },
    },
    // 是否绘制纹样自带的双线护框与四角回纹；主视觉里关掉可避免被容器裁切出残缺角标
    frame: {
      type: Boolean,
      value: true,
      observer: function () { this.scheduleRender(); },
    },
    rounded: {
      type: Boolean,
      value: true,
    },
  },

  data: {
    imgSrc: '',
    useFallbackCanvas: false,
    missingSticker: false,
    activeGuide: 'symmetry',
  },

  lifetimes: {
    attached: function () {
      this._alive = true;
      this.updateGuidePreset();
      this.scheduleRender();
    },
    detached: function () {
      this._alive = false;
    },
  },

  methods: {
    updateGuidePreset: function () {
      this.setData({
        activeGuide: resolveGuidePreset(this.data.guideType, this.data.pattern),
      });
    },

    scheduleRender: function () {
      this.updateGuidePreset();
      const p = this.data.pattern;
      if (!p || !p.palette || !p.palette.length) {
        return;
      }
      const motif = p.motif || 'diamond';
      const craft = p.craft || '';
      const mode = this.data.mode || 'single';
      const variant = this.data.variant || 'color';
      const bg = this.data.bg || 'auto';
      const px = this.data.renderPx || 380;
      const scale = this.data.scale || 1;
      const params = (p.render_params && typeof p.render_params === 'object') ? p.render_params : null;
      const dark = this.data.dark === true;
      const frame = this.data.frame !== false;
      const sticker = isStickerId(p.id);
      let vector = null;
      if (sticker) {
        try { vector = readVector(p.id); } catch (error) {}
        if (!vector) {
          this._lastKey = '';
          this._pendingKey = '';
          this.setData({ imgSrc: '', useFallbackCanvas: false, missingSticker: true });
          return;
        }
      }
      if (this.data.missingSticker) this.setData({ missingSticker: false });
      const key = sticker
        ? [p.id, px, p.palette[0].hex].join('|')
        : makeCacheKey(motif, craft, p.palette, mode, variant, bg, px, scale, params, dark, frame);

      // 渲染参数完全没变（列表重排、父级 setData 等）时直接跳过，
      // 避免同一张纹样被反复重绘 Canvas。
      if (this._lastKey === key) {
        return;
      }

      if (CACHE[key]) {
        this._pendingKey = '';
        this._lastKey = key;
        if (this.data.imgSrc !== CACHE[key] || this.data.useFallbackCanvas) {
          this.setData({ imgSrc: CACHE[key], useFallbackCanvas: false });
        }
        return;
      }

      const draw = function (ctx) {
        if (vector) drawVector(ctx, px, vector, p.palette[0].hex);
        else renderPattern(ctx, px, { motif, craft, palette: p.palette, mode, variant, bg, scale, params, darkStage: dark, showFrame: frame });
      };

      try {
        if (typeof wx !== 'undefined' && typeof wx.createOffscreenCanvas === 'function') {
          const offscreen = wx.createOffscreenCanvas({ type: '2d', width: px, height: px });
          const ctx = offscreen && offscreen.getContext('2d');
          if (ctx && typeof offscreen.toDataURL === 'function') {
            draw(ctx);
            const dataUrl = offscreen.toDataURL('image/png');
            if (dataUrl && dataUrl.indexOf('data:image/') === 0) {
              setCache(key, dataUrl);
              this._lastKey = key;
              this._pendingKey = '';
              this.setData({ imgSrc: dataUrl, useFallbackCanvas: false });
              return;
            }
          }
        }
      } catch (e) {
        // 降级到内嵌 Canvas 2D
      }

      this._pendingKey = key;
      this.renderOnInlineCanvas(px, key, draw);
    },

    renderOnInlineCanvas: function (px, key, draw) {
      const that = this;
      this.setData({ useFallbackCanvas: true }, function () {
        const query = wx.createSelectorQuery().in(that);
        query.select('#thumb-canvas').fields({ node: true, size: true }).exec(function (res) {
          if (!that._alive || that._pendingKey !== key || !res || !res[0] || !res[0].node) {
            return;
          }
          const canvas = res[0].node;
          canvas.width = px;
          canvas.height = px;
          const ctx = canvas.getContext('2d');
          draw(ctx);
          // 画布已呈现正确内容，记录 key 以跳过后续重复渲染
          that._lastKey = key;
          if (typeof canvas.toDataURL === 'function') {
            try {
              const url = canvas.toDataURL('image/png');
              if (url && url.indexOf('data:image/') === 0) {
                setCache(key, url);
                that.setData({ imgSrc: url, useFallbackCanvas: false });
              }
            } catch (err) {}
          }
        });
      });
    },
  },
});
