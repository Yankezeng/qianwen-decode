(function () {
  'use strict';

  var PATTERNS = window.QWPatterns.patterns;
  var Engine = window.QWEngine;
  var Vector = window.QWVector;
  var Renderer = window.QWRenderer;
  var PATTERN_BY_ID = new Map(PATTERNS.map(function (item) { return [item.id, item]; }));

  var TABS = ['discover', 'extract', 'workshop'];
  var MAX_IMAGE_SIDE = 320;
  var LIBRARY_KEY = 'qw_web_stickers_v1';
  var FIXED_COLORS = ['#1B365D', '#C83E37', '#E3B23C', '#4F7A6B', '#C9D1D9'];

  function el(id) { return document.getElementById(id); }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }
  function readFileAsDataUrl() { return null; }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  var toastTimer = 0;
  function toast(message) {
    var node = el('toast');
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.hidden = true; }, 2300);
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  // ---------------------------------------------------------------------------
  // Pattern artwork (uses the project's original Canvas renderer)
  // ---------------------------------------------------------------------------
  var artCache = new Map();
  function patternArt(pattern, options) {
    options = options || {};
    var size = options.size || 240;
    var key = [
      pattern.id, size, options.bg || 'auto', options.mode || 'single',
      options.showFrame === false ? 'noframe' : 'frame',
      options.darkStage ? 'dark' : 'light', options.scale || 1
    ].join('|');
    if (artCache.has(key)) return artCache.get(key);
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    try {
      Renderer.renderPattern(ctx, size, {
        motif: pattern.motif,
        craft: pattern.craft,
        palette: pattern.palette || [],
        mode: options.mode || 'single',
        variant: 'color',
        bg: options.bg || 'auto',
        scale: options.scale || 1,
        params: pattern.render_params || null,
        darkStage: options.darkStage === true,
        showFrame: options.showFrame !== false
      });
    } catch (error) {
      console.error('pattern render failed', error);
    }
    var entry = { canvas: canvas, url: canvas.toDataURL('image/png') };
    artCache.set(key, entry);
    return entry;
  }

  // ---------------------------------------------------------------------------
  // Discover / search
  // ---------------------------------------------------------------------------
  var discoverState = {
    craft: '全部', tags: new Set(), keyword: '', axisX: 0.5, axisY: 0.5,
    results: []
  };

  function initDiscover() {
    var heroPattern = PATTERN_BY_ID.get('qw_yq_004') || PATTERNS[0];
    try {
      el('hero-art').src = patternArt(heroPattern, {
        size: 520, bg: 'none', darkStage: true, showFrame: false
      }).url;
    } catch (error) {
      el('hero-art').hidden = true;
    }
    renderCraftChips();
    renderTagChips();
    bindDiscover();
    runSearch();
  }

  function renderCraftChips() {
    var crafts = [
      { key: '全部', label: '全部', count: PATTERNS.length },
      { key: '苗绣', label: '苗绣', count: PATTERNS.filter(function (p) { return p.craft.indexOf('苗绣') !== -1; }).length },
      { key: '蜡染', label: '蜡染', count: PATTERNS.filter(function (p) { return p.craft.indexOf('蜡染') !== -1; }).length },
      { key: '银饰', label: '银饰', count: PATTERNS.filter(function (p) { return p.craft.indexOf('银饰') !== -1; }).length }
    ];
    el('craft-chips').innerHTML = crafts.map(function (item) {
      return '<button type="button" class="chip' + (discoverState.craft === item.key ? ' active' : '') +
        '" data-craft="' + escapeHtml(item.key) + '" title="' + item.count + ' 条纹样">' +
        escapeHtml(item.label) + '</button>';
    }).join('');
  }

  function renderTagChips() {
    var tags = Engine.allTags.slice(0, 8);
    el('tag-chips').innerHTML = tags.map(function (item) {
      return '<button type="button" class="chip' + (discoverState.tags.has(item.tag) ? ' active' : '') +
        '" data-tag="' + escapeHtml(item.tag) + '">' + escapeHtml(item.tag) + '</button>';
    }).join('');
  }

  var searchTimer = 0;
  function scheduleSearch(delay) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, delay == null ? 130 : delay);
  }

  function runSearch() {
    var result = Engine.search({
      axisX: discoverState.axisX,
      axisY: discoverState.axisY,
      tags: Array.from(discoverState.tags),
      craft: discoverState.craft,
      keyword: discoverState.keyword
    });
    discoverState.results = result.list;
    el('result-count').textContent = '找到 ' + result.total + ' 条纹样 · 按相似度排序';
    var grid = el('pattern-grid');
    if (!result.total) {
      grid.innerHTML = '';
      el('pattern-empty').hidden = false;
      return;
    }
    el('pattern-empty').hidden = true;
    grid.innerHTML = result.list.map(function (entry) {
      var pattern = entry.pattern;
      var art = patternArt(pattern, { size: 220 });
      var tags = pattern.semantics.mood_tags.slice(0, 2).map(function (tag) {
        return '<span>' + escapeHtml(tag) + '</span>';
      }).join('');
      return '<article class="pattern-card" tabindex="0" role="button" data-pattern-id="' +
        escapeHtml(pattern.id) + '" aria-label="查看 ' + escapeHtml(pattern.name) + '">' +
        '<div class="pattern-thumb"><img src="' + art.url + '" alt="' + escapeHtml(pattern.name) + '" loading="lazy"></div>' +
        '<div class="pattern-meta"><h3>' + escapeHtml(pattern.name) + '</h3>' +
        '<p>' + escapeHtml(pattern.craft) + '</p>' +
        '<div class="pattern-tags">' + tags + '</div></div></article>';
    }).join('');
  }

  function bindDiscover() {
    el('search-input').addEventListener('input', function (event) {
      discoverState.keyword = event.target.value;
      el('search-clear').hidden = !discoverState.keyword;
      scheduleSearch();
    });
    el('search-clear').addEventListener('click', function () {
      el('search-input').value = '';
      discoverState.keyword = '';
      el('search-clear').hidden = true;
      runSearch();
    });
    el('craft-chips').addEventListener('click', function (event) {
      var button = event.target.closest('[data-craft]');
      if (!button) return;
      discoverState.craft = button.dataset.craft;
      renderCraftChips();
      runSearch();
    });
    el('tag-chips').addEventListener('click', function (event) {
      var button = event.target.closest('[data-tag]');
      if (!button) return;
      var tag = button.dataset.tag;
      if (discoverState.tags.has(tag)) discoverState.tags.delete(tag);
      else discoverState.tags.add(tag);
      renderTagChips();
      runSearch();
    });
    el('axis-x').addEventListener('input', function (event) {
      discoverState.axisX = Number(event.target.value);
      scheduleSearch(140);
    });
    el('axis-y').addEventListener('input', function (event) {
      discoverState.axisY = Number(event.target.value);
      scheduleSearch(140);
    });
    el('reset-filters').addEventListener('click', function () {
      discoverState.craft = '全部';
      discoverState.tags.clear();
      discoverState.keyword = '';
      discoverState.axisX = 0.5;
      discoverState.axisY = 0.5;
      el('search-input').value = '';
      el('search-clear').hidden = true;
      el('axis-x').value = '0.5';
      el('axis-y').value = '0.5';
      renderCraftChips();
      renderTagChips();
      runSearch();
    });
    el('pattern-grid').addEventListener('click', function (event) {
      var card = event.target.closest('[data-pattern-id]');
      if (card && PATTERN_BY_ID.has(card.dataset.patternId)) openPatternSheet(PATTERN_BY_ID.get(card.dataset.patternId));
    });
    el('pattern-grid').addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      var card = event.target.closest('[data-pattern-id]');
      if (!card) return;
      event.preventDefault();
      if (PATTERN_BY_ID.has(card.dataset.patternId)) openPatternSheet(PATTERN_BY_ID.get(card.dataset.patternId));
    });
  }

  // ---------------------------------------------------------------------------
  // Pattern detail sheet
  // ---------------------------------------------------------------------------
  var sheetCloseTimer = 0;
  function openPatternSheet(pattern) {
    clearTimeout(sheetCloseTimer);
    var art = patternArt(pattern, { size: 520 });
    var tags = pattern.semantics.mood_tags.map(function (tag) {
      return '<span class="chip">' + escapeHtml(tag) + '</span>';
    }).join('');
    var palette = (pattern.palette || []).map(function (color) {
      return '<span class="palette-item"><span class="palette-dot" style="background:' + escapeHtml(color.hex) +
        '"></span>' + escapeHtml(color.name) + ' ' + Math.round(color.ratio * 100) + '%</span>';
    }).join('');
    el('sheet-content').innerHTML =
      '<div class="sheet-hero"><img src="' + art.url + '" alt="' + escapeHtml(pattern.name) + '"></div>' +
      '<div class="sheet-title"><h2>' + escapeHtml(pattern.name) + '</h2>' +
      '<div class="sheet-craft">' + escapeHtml(pattern.craft) + ' · ' + escapeHtml(pattern.region) + '</div></div>' +
      '<div class="sheet-tags">' + tags + '</div>' +
      '<p class="sheet-note">' + escapeHtml(pattern.decode_note || '') + '</p>' +
      '<div class="sheet-palette">' + palette + '</div>' +
      '<div class="sheet-actions">' +
      '<button type="button" class="btn btn-primary" id="sheet-use">用于文创预览</button>' +
      '<button type="button" class="btn btn-outline" id="sheet-extract">去提取纹样</button></div>';
    el('sheet-use').addEventListener('click', function () {
      setWorkshopArt({ kind: 'pattern', pattern: pattern });
      closeSheet();
      switchTab('workshop');
    });
    el('sheet-extract').addEventListener('click', function () {
      closeSheet();
      switchTab('extract');
    });
    el('sheet-backdrop').hidden = false;
    el('pattern-sheet').hidden = false;
    requestAnimationFrame(function () {
      el('pattern-sheet').classList.add('open');
    });
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    el('pattern-sheet').classList.remove('open');
    document.body.style.overflow = '';
    clearTimeout(sheetCloseTimer);
    sheetCloseTimer = setTimeout(function () {
      el('pattern-sheet').hidden = true;
      el('sheet-backdrop').hidden = true;
    }, 260);
  }

  function initSheet() {
    el('sheet-close').addEventListener('click', closeSheet);
    el('sheet-backdrop').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !el('pattern-sheet').hidden) closeSheet();
    });
  }

  // ---------------------------------------------------------------------------
  // Sticker library (local browser storage)
  // ---------------------------------------------------------------------------
  var library = [];
  var vectorThumbCache = new Map();

  function loadLibrary() {
    try {
      var parsed = JSON.parse(localStorage.getItem(LIBRARY_KEY) || '[]');
      library = Array.isArray(parsed) ? parsed.filter(function (item) {
        return item && typeof item.id === 'string' && item.vector && Array.isArray(item.vector.contours);
      }) : [];
    } catch (error) {
      library = [];
    }
  }

  function saveLibrary() {
    try {
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
      return true;
    } catch (error) {
      console.warn('library save failed', error);
      return false;
    }
  }

  function vectorPreviewUrl(sticker, size) {
    size = size || 180;
    var key = [sticker.id, size, sticker.color].join('|');
    if (vectorThumbCache.has(key)) return vectorThumbCache.get(key);
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    try {
      Vector.drawVector(ctx, size, sticker.vector, sticker.color || '#1B365D');
    } catch (error) {
      console.error(error);
    }
    var url = canvas.toDataURL('image/png');
    vectorThumbCache.set(key, url);
    return url;
  }

  function renderLibrary() {
    var grid = el('library-grid');
    el('library-count').textContent = String(library.length);
    el('library-empty').hidden = library.length > 0;
    grid.innerHTML = library.map(function (sticker) {
      return '<div class="library-item" data-lib-id="' + escapeHtml(sticker.id) + '">' +
        '<img src="' + vectorPreviewUrl(sticker) + '" alt="' + escapeHtml(sticker.name) + '" data-action="use">' +
        '<div class="lib-name">' + escapeHtml(sticker.name) + '</div>' +
        '<div class="lib-actions"><button type="button" data-action="use">使用</button>' +
        '<button type="button" class="del" data-action="delete" aria-label="删除">×</button></div></div>';
    }).join('');
  }

  function removeStickerById(id) {
    var index = library.findIndex(function (item) { return item.id === id; });
    if (index < 0) return;
    library.splice(index, 1);
    saveLibrary();
    renderLibrary();
    if (typeof currentExtract !== 'undefined' && currentExtract && currentExtract.id === id) currentExtract = null;
    if (workshopState.artKey === 'sticker:' + id) {
      setWorkshopArt({ kind: 'pattern', pattern: PATTERNS[0] });
    } else {
      renderPicker();
    }
  }

  // ---------------------------------------------------------------------------
  // Extract
  // ---------------------------------------------------------------------------
  var extractState = {
    canvas: null, rgba: null, width: 0, height: 0, region: null, sample: null,
    threshold: 127, light: false, vector: null, color: '#1B365D',
    sourceColor: '', lastSourceColor: '', token: 0, raf: 0, busy: false, loadSeq: 0
  };
  var currentExtract = null;

  function initExtract() {
    el('choose-btn').addEventListener('click', function () { el('photo-input').click(); });
    el('photo-input').addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) handlePhoto(file);
    });
    el('threshold').addEventListener('input', function (event) {
      extractState.threshold = Number(event.target.value);
      el('threshold-value').textContent = String(extractState.threshold);
      scheduleVector();
    });
    el('invert-btn').addEventListener('click', function () {
      if (!extractState.sample) return;
      extractState.light = !extractState.light;
      syncThresholdUI();
      updateVectorPreview();
    });
    el('ai-retry-btn').addEventListener('click', function () {
      if (!extractState.canvas || extractState.busy) return;
      runAI();
    });
    el('whole-btn').addEventListener('click', function () {
      if (!extractState.canvas) return;
      extractState.region = null;
      extractState.sample = Vector.analyzePixels(extractState.rgba, extractState.width, extractState.height);
      extractState.threshold = extractState.sample.threshold;
      extractState.light = extractState.sample.light;
      el('whole-btn').hidden = true;
      syncThresholdUI();
      setAIStatus('fallback', '已切换为整图手动提取');
      updateVectorPreview();
    });
    el('color-chips').addEventListener('click', function (event) {
      var button = event.target.closest('[data-color]');
      if (!button) return;
      extractState.color = button.dataset.color;
      renderColorChips();
      if (extractState.vector) {
        el('vector-preview').innerHTML = Vector.toSvg(extractState.vector, extractState.color);
      }
    });
    el('download-svg').addEventListener('click', downloadExtractSvg);
    el('download-png').addEventListener('click', downloadExtractPng);
    el('use-workshop').addEventListener('click', useExtractInWorkshop);
    el('save-sticker').addEventListener('click', saveExtractSticker);
    el('library-grid').addEventListener('click', function (event) {
      var item = event.target.closest('[data-lib-id]');
      if (!item) return;
      var id = item.dataset.libId;
      var sticker = library.find(function (entry) { return entry.id === id; });
      if (!sticker) return;
      var action = event.target.closest('[data-action]');
      if (action && action.dataset.action === 'delete') {
        if (window.confirm('删除「' + sticker.name + '」？')) removeStickerById(id);
        return;
      }
      setWorkshopArt({ kind: 'sticker', sticker: sticker });
      switchTab('workshop');
    });
    setAIStatus('idle', '等待选择图片');
  }

  function handlePhoto(file) {
    if (!file || !/^image\//.test(file.type)) {
      toast('请选择 JPG、PNG 等图片');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast('图片太大，请选择 20MB 以内的图片');
      return;
    }
    var url = URL.createObjectURL(file);
    var image = new Image();
    var loadId = ++extractState.loadSeq;
    image.onload = function () {
      URL.revokeObjectURL(url);
      if (loadId !== extractState.loadSeq) return;
      var scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
      var width = Math.max(1, Math.round(image.naturalWidth * scale));
      var height = Math.max(1, Math.round(image.naturalHeight * scale));
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, width, height);
      var pixels = ctx.getImageData(0, 0, width, height);
      extractState.canvas = canvas;
      extractState.rgba = pixels.data;
      extractState.width = width;
      extractState.height = height;
      extractState.region = null;
      extractState.sample = Vector.analyzePixels(extractState.rgba, width, height);
      extractState.threshold = extractState.sample.threshold;
      extractState.light = extractState.sample.light;
      extractState.vector = null;
      extractState.sourceColor = '';
      extractState.lastSourceColor = '';
      extractState.color = '#1B365D';
      el('source-preview').src = canvas.toDataURL('image/png');
      el('extract-workspace').hidden = false;
      el('whole-btn').hidden = true;
      el('vector-preview').innerHTML = '<span class="placeholder">等待提取</span>';
      el('sticker-name').value = '';
      syncThresholdUI();
      renderColorChips();
      updateExtractButtons();
      updateVectorPreview();
      setAIStatus('loading', 'AI 正在加载（首次约 26MB）…');
      runAI();
    };
    image.onerror = function () {
      URL.revokeObjectURL(url);
      if (loadId !== extractState.loadSeq) return;
      toast('这张图片无法读取，请换一张 JPG 或 PNG');
    };
    image.src = url;
  }

  function setAIStatus(state, text) {
    var node = el('ai-status');
    node.dataset.state = state;
    el('ai-status-text').textContent = text;
  }

  function syncThresholdUI() {
    el('threshold').value = String(extractState.threshold);
    el('threshold-value').textContent = String(extractState.threshold);
    el('invert-btn').textContent = extractState.light ? '已反相' : '反相';
  }

  function renderColorChips() {
    var colors = FIXED_COLORS.slice();
    var html = '';
    if (extractState.sourceColor) {
      html += '<button type="button" class="swatch' + (extractState.color === extractState.sourceColor ? ' active' : '') +
        ' source" data-color="' + escapeHtml(extractState.sourceColor) + '" title="使用原图主色" style="background:' +
        escapeHtml(extractState.sourceColor) + '"></button>';
    }
    html += colors.map(function (color) {
      return '<button type="button" class="swatch' + (extractState.color === color ? ' active' : '') +
        '" data-color="' + color + '" title="' + color + '" style="background:' + color + '"></button>';
    }).join('');
    el('color-chips').innerHTML = html;
  }

  function updateExtractButtons() {
    var hasVector = !!extractState.vector;
    el('download-svg').disabled = !hasVector;
    el('download-png').disabled = !hasVector;
    el('use-workshop').disabled = !hasVector;
    el('save-sticker').disabled = !hasVector;
  }

  function scheduleVector() {
    if (extractState.raf) return;
    extractState.raf = requestAnimationFrame(function () {
      extractState.raf = 0;
      updateVectorPreview();
    });
  }

  function updateVectorPreview() {
    if (!extractState.sample) return;
    var vector = null;
    try {
      vector = Vector.vectorizePattern(extractState.sample, extractState.threshold, extractState.light);
    } catch (error) {
      console.error('vectorize failed', error);
    }
    extractState.vector = vector;
    if (!vector) {
      extractState.sourceColor = '';
      extractState.lastSourceColor = '';
      el('vector-preview').innerHTML = '<span class="placeholder">未提取到清晰轮廓。请调整阈值，或换一张对比更明显的照片。</span>';
      renderColorChips();
      updateExtractButtons();
      return;
    }
    extractState.sourceColor = vector.sourceColor || '#1B365D';
    if (extractState.lastSourceColor !== extractState.sourceColor) {
      extractState.lastSourceColor = extractState.sourceColor;
      renderColorChips();
    }
    el('vector-preview').innerHTML = Vector.toSvg(vector, extractState.color);
    updateExtractButtons();
  }

  async function runAI() {
    if (!extractState.canvas) return;
    var token = ++extractState.token;
    extractState.busy = true;
    el('ai-retry-btn').disabled = true;
    setAIStatus('loading', 'AI 正在加载（首次约 26MB）…');
    try {
      if (!window.QWYoloWeb) throw new Error('本地 AI 模块未加载');
      var result = await window.QWYoloWeb.segment(
        extractState.rgba, extractState.width, extractState.height,
        function (text) {
          if (token === extractState.token) setAIStatus('loading', text);
        }
      );
      if (token !== extractState.token) return;
      if (result.found && result.mask) {
        var region = result.mask;
        if (region.length !== extractState.width * extractState.height) {
          throw new Error('AI 返回的选区尺寸不匹配');
        }
        extractState.region = region;
        extractState.sample = Vector.analyzePixels(extractState.rgba, extractState.width, extractState.height, region);
        extractState.threshold = extractState.sample.threshold;
        extractState.light = extractState.sample.light;
        el('whole-btn').hidden = false;
        setAIStatus('success', 'AI 已识别到纹样 · 置信度 ' + Math.round((result.score || 0) * 100) + '%');
      } else {
        extractState.region = null;
        extractState.sample = Vector.analyzePixels(extractState.rgba, extractState.width, extractState.height);
        extractState.threshold = extractState.sample.threshold;
        extractState.light = extractState.sample.light;
        el('whole-btn').hidden = true;
        setAIStatus('fallback', 'AI 未识别到清晰纹样（最高置信度 ' +
          Math.round((result.score || 0) * 100) + '%），已切换手动提取');
      }
      if (token !== extractState.token) return;
      syncThresholdUI();
      updateVectorPreview();
    } catch (error) {
      if (token !== extractState.token) return;
      console.warn('AI segmentation failed', error);
      extractState.region = null;
      extractState.sample = Vector.analyzePixels(extractState.rgba, extractState.width, extractState.height);
      extractState.threshold = extractState.sample.threshold;
      extractState.light = extractState.sample.light;
      el('whole-btn').hidden = true;
      syncThresholdUI();
      setAIStatus('fallback', 'AI 加载失败，已切换手动提取');
      updateVectorPreview();
    } finally {
      if (token === extractState.token) {
        extractState.busy = false;
        el('ai-retry-btn').disabled = false;
      }
    }
  }

  function saveExtractSticker() {
    if (!extractState.vector) {
      toast('还没有可保存的纹样');
      return;
    }
    var name = (el('sticker-name').value || '').trim() || ('我的纹样 ' + (library.length + 1));
    var sticker = {
      id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
      name: name,
      color: extractState.color,
      vector: {
        width: extractState.vector.width,
        height: extractState.vector.height,
        contours: extractState.vector.contours
      },
      createdAt: Date.now()
    };
    library.unshift(sticker);
    while (library.length > 40) library.pop();
    if (!saveLibrary()) {
      library.shift();
      toast('浏览器存储已满，保存失败');
      return;
    }
    renderLibrary();
    renderPicker();
    el('sticker-name').value = '';
    toast('已存入我的纹样');
  }

  function downloadExtractSvg() {
    if (!extractState.vector) return;
    var svg = Vector.toSvg(extractState.vector, extractState.color);
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      'qianwen-pattern-' + Date.now() + '.svg');
  }

  function downloadExtractPng() {
    if (!extractState.vector) return;
    var canvas = document.createElement('canvas');
    var size = 1024;
    canvas.width = size;
    canvas.height = size;
    Vector.drawVector(canvas.getContext('2d'), size, extractState.vector, extractState.color);
    canvas.toBlob(function (blob) {
      if (blob) downloadBlob(blob, 'qianwen-pattern-' + Date.now() + '.png');
    }, 'image/png');
  }

  function useExtractInWorkshop() {
    if (!extractState.vector) {
      toast('还没有可用的纹样');
      return;
    }
    var name = (el('sticker-name').value || '').trim() || '当前提取';
    currentExtract = {
      id: '__current',
      name: name,
      color: extractState.color,
      rev: Date.now(),
      vector: {
        width: extractState.vector.width,
        height: extractState.vector.height,
        contours: extractState.vector.contours
      }
    };
    setWorkshopArt({ kind: 'sticker', sticker: currentExtract, temporary: true });
    switchTab('workshop');
    toast('已带入文创工坊');
  }

  // ---------------------------------------------------------------------------
  // Workshop
  // ---------------------------------------------------------------------------
  var PRODUCT_DEFS = {
    bag: { label: '帆布包', base: 'static/img/bag-base.png', overlay: 'static/img/bag-overlay.png' },
    cup: { label: '随行杯', base: 'static/img/cup-base.png', overlay: 'static/img/cup-overlay.png' },
    scarf: { label: '丝巾', base: 'static/img/scarf-base.png', overlay: 'static/img/scarf-overlay.png' }
  };
  var productAssets = {};
  var workshopState = {
    product: 'bag', mode: 'single', scale: 90, theme: 'paper',
    art: { kind: 'pattern', pattern: PATTERNS[0] },
    artKey: 'pattern:' + PATTERNS[0].id,
    ready: false
  };
  var tileCache = new Map();

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { reject(new Error('无法加载图片 ' + src)); };
      image.src = src;
    });
  }

  function roundedRectPath(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.arcTo(x + width, y, x + width, y + r, r);
    ctx.lineTo(x + width, y + height - r);
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
    ctx.lineTo(x + r, y + height);
    ctx.arcTo(x, y + height, x, y + height - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function buildPrintMask(product, base) {
    var size = 560;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');

    if (product === 'bag') {
      ctx.fillStyle = '#ffffff';
      roundedRectPath(ctx, 128, 171, 303, 318, 28);
      ctx.fill();
    } else if (product === 'cup') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(127, 127);
      ctx.quadraticCurveTo(256, 113, 385, 127);
      ctx.lineTo(376, 442);
      ctx.quadraticCurveTo(256, 470, 136, 442);
      ctx.closePath();
      ctx.fill();
    } else {
      // The scarf is a soft, irregular cloth; use its own silhouette as the print area.
      ctx.drawImage(base, 0, 0, size, size);
      var clothPixels = ctx.getImageData(0, 0, size, size);
      for (var i = 3; i < clothPixels.data.length; i += 4) {
        clothPixels.data[i] = clothPixels.data[i] > 235 ? 255 : 0;
      }
      ctx.putImageData(clothPixels, 0, 0);
    }

    var pixels = ctx.getImageData(0, 0, size, size);
    var data = pixels.data;
    var bbox = { x: size, y: size, x2: 0, y2: 0 };
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var index = (y * size + x) * 4;
        if (data[index + 3] > 0) {
          data[index] = 255;
          data[index + 1] = 255;
          data[index + 2] = 255;
          if (x < bbox.x) bbox.x = x;
          if (y < bbox.y) bbox.y = y;
          if (x > bbox.x2) bbox.x2 = x;
          if (y > bbox.y2) bbox.y2 = y;
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return {
      canvas: canvas,
      bbox: { x: bbox.x, y: bbox.y, w: Math.max(1, bbox.x2 - bbox.x + 1), h: Math.max(1, bbox.y2 - bbox.y + 1) }
    };
  }

  function initWorkshop() {
    el('product-tabs').addEventListener('click', function (event) {
      var button = event.target.closest('[data-product]');
      if (!button) return;
      workshopState.product = button.dataset.product;
      document.querySelectorAll('#product-tabs .product-tab').forEach(function (node) {
        node.classList.toggle('active', node === button);
      });
      renderWorkshop();
    });
    el('mode-tabs').addEventListener('click', function (event) {
      var button = event.target.closest('[data-mode]');
      if (!button) return;
      workshopState.mode = button.dataset.mode;
      document.querySelectorAll('#mode-tabs button').forEach(function (node) {
        node.classList.toggle('active', node === button);
      });
      renderWorkshop();
    });
    el('print-scale').addEventListener('input', function (event) {
      workshopState.scale = Number(event.target.value);
      scheduleWorkshop();
    });
    el('stage-theme-chips').addEventListener('click', function (event) {
      var button = event.target.closest('[data-theme]');
      if (!button) return;
      workshopState.theme = button.dataset.theme;
      document.querySelectorAll('#stage-theme-chips .chip').forEach(function (node) {
        node.classList.toggle('active', node === button);
      });
      renderWorkshop();
    });
    el('pattern-picker').addEventListener('click', function (event) {
      var item = event.target.closest('[data-picker-kind]');
      if (!item) return;
      if (item.dataset.pickerKind === 'pattern' && PATTERN_BY_ID.has(item.dataset.id)) {
        setWorkshopArt({ kind: 'pattern', pattern: PATTERN_BY_ID.get(item.dataset.id) });
      } else if (item.dataset.pickerKind === 'sticker') {
        if (item.dataset.id === '__current' && currentExtract) {
          setWorkshopArt({ kind: 'sticker', sticker: currentExtract, temporary: true });
        } else {
          var sticker = library.find(function (entry) { return entry.id === item.dataset.id; });
          if (sticker) setWorkshopArt({ kind: 'sticker', sticker: sticker });
        }
      }
    });
    el('download-mockup').addEventListener('click', function () {
      if (!workshopState.ready) {
        toast('预览图还在准备中');
        return;
      }
      var canvas = el('mockup-canvas');
      canvas.toBlob(function (blob) {
        if (blob) downloadBlob(blob, 'qianwen-' + PRODUCT_DEFS[workshopState.product].label + '-' + Date.now() + '.png');
      }, 'image/png');
    });
    el('goto-extract').addEventListener('click', function () { switchTab('extract'); });

    renderPicker();
    Promise.all(Object.keys(PRODUCT_DEFS).map(function (key) {
      var def = PRODUCT_DEFS[key];
      return Promise.all([loadImage(def.base), loadImage(def.overlay)]).then(function (images) {
        var mask = buildPrintMask(key, images[0]);
        productAssets[key] = {
          base: images[0], overlay: images[1], mask: mask.canvas, bbox: mask.bbox
        };
      });
    })).then(function () {
      workshopState.ready = true;
      renderWorkshop();
    }).catch(function (error) {
      console.error('product assets failed', error);
      toast('文创素材加载失败，请刷新页面重试');
    });
  }

  function setWorkshopArt(art) {
    workshopState.art = art;
    if (art.kind === 'pattern') workshopState.artKey = 'pattern:' + art.pattern.id;
    else workshopState.artKey = 'sticker:' + art.sticker.id;
    renderPicker();
    renderWorkshop();
  }

  function getArtLabel(art) {
    if (!art) return '';
    if (art.kind === 'pattern') return art.pattern.name + ' · ' + art.pattern.craft;
    return art.sticker.name + ' · 我的纹样';
  }

  function getWorkshopTile() {
    var art = workshopState.art;
    var mode = workshopState.mode;
    var key = workshopState.artKey + '|' + mode;
    if (art.kind === 'sticker') key += '|' + art.sticker.color + '|' + (art.sticker.rev || '');
    if (tileCache.has(key)) return tileCache.get(key);

    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');
    if (art.kind === 'pattern') {
      try {
        Renderer.renderPattern(ctx, 512, {
          motif: art.pattern.motif,
          craft: art.pattern.craft,
          palette: art.pattern.palette || [],
          mode: mode === 'tile' ? 'tile4' : 'single',
          variant: 'color',
          bg: 'none',
          scale: 1,
          params: art.pattern.render_params || null,
          darkStage: false,
          showFrame: false
        });
      } catch (error) {
        console.error('print pattern render failed', error);
      }
    } else {
      try {
        Vector.drawVector(ctx, 512, art.sticker.vector, art.sticker.color || '#1B365D');
      } catch (error) {
        console.error('print sticker render failed', error);
      }
    }
    tileCache.set(key, canvas);
    return canvas;
  }

  var workshopRaf = 0;
  function scheduleWorkshop() {
    if (workshopRaf) return;
    workshopRaf = requestAnimationFrame(function () {
      workshopRaf = 0;
      renderWorkshop();
    });
  }

  function renderWorkshop() {
    if (!workshopState.ready) return;
    var def = PRODUCT_DEFS[workshopState.product];
    var assets = productAssets[workshopState.product];
    if (!def || !assets) return;

    var canvas = el('mockup-canvas');
    canvas.width = 1120;
    canvas.height = 1120;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    var gradient = ctx.createRadialGradient(480, 300, 60, 560, 560, 900);
    if (workshopState.theme === 'indigo') {
      gradient.addColorStop(0, '#24415F');
      gradient.addColorStop(1, '#0B1524');
    } else {
      gradient.addColorStop(0, '#F7F3EA');
      gradient.addColorStop(1, '#DDD6C7');
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1120, 1120);

    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.save();
    ctx.shadowColor = 'rgba(7, 16, 29, .28)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 11;
    ctx.drawImage(assets.base, 0, 0, 560, 560);
    ctx.restore();

    var print = document.createElement('canvas');
    print.width = 560;
    print.height = 560;
    var printCtx = print.getContext('2d');
    var tile = getWorkshopTile();
    var bbox = assets.bbox;
    var scale = Math.max(0.55, Math.min(1.4, workshopState.scale / 100));
    var minSide = Math.min(bbox.w, bbox.h);

    if (workshopState.mode === 'single') {
      var drawnSize = minSide * 0.80 * scale;
      printCtx.drawImage(tile, bbox.x + (bbox.w - drawnSize) / 2, bbox.y + (bbox.h - drawnSize) / 2, drawnSize, drawnSize);
    } else {
      var tileSize = minSide * 0.52 * scale;
      for (var y = bbox.y - tileSize; y < bbox.y + bbox.h + tileSize; y += tileSize) {
        for (var x = bbox.x - tileSize; x < bbox.x + bbox.w + tileSize; x += tileSize) {
          printCtx.drawImage(tile, x, y, tileSize, tileSize);
        }
      }
    }
    printCtx.globalCompositeOperation = 'destination-in';
    printCtx.drawImage(assets.mask, 0, 0, 560, 560);
    printCtx.globalCompositeOperation = 'source-over';

    ctx.drawImage(print, 0, 0, 560, 560);
    ctx.globalAlpha = 0.86;
    ctx.drawImage(assets.overlay, 0, 0, 560, 560);
    ctx.globalAlpha = 1;

    el('stage-caption').textContent = def.label + ' · ' + (workshopState.mode === 'tile' ? '四方' : '单枚');
    el('picker-current').textContent = getArtLabel(workshopState.art);
  }

  function renderPicker() {
    var items = [];
    if (currentExtract) {
      items.push({
        kind: 'sticker', id: currentExtract.id, name: currentExtract.name,
        url: vectorPreviewUrl(currentExtract), key: 'sticker:' + currentExtract.id, mine: true
      });
    }
    library.forEach(function (sticker) {
      if (currentExtract && sticker.id === currentExtract.id) return;
      items.push({
        kind: 'sticker', id: sticker.id, name: sticker.name,
        url: vectorPreviewUrl(sticker), key: 'sticker:' + sticker.id, mine: true
      });
    });
    PATTERNS.forEach(function (pattern) {
      items.push({
        kind: 'pattern', id: pattern.id, name: pattern.name,
        url: patternArt(pattern, { size: 220 }).url, key: 'pattern:' + pattern.id, mine: false
      });
    });
    el('pattern-picker').innerHTML = items.map(function (item) {
      return '<button type="button" class="picker-item' +
        (workshopState.artKey === item.key ? ' active' : '') + '" role="listitem" data-picker-kind="' +
        item.kind + '" data-id="' + escapeHtml(item.id) + '" title="' + escapeHtml(item.name) + '">' +
        (item.mine ? '<span class="mine">我的</span>' : '') +
        '<img src="' + item.url + '" alt="' + escapeHtml(item.name) + '" loading="lazy">' +
        '<span>' + escapeHtml(item.name) + '</span></button>';
    }).join('');
  }

  // ---------------------------------------------------------------------------
  // Tabs / boot
  // ---------------------------------------------------------------------------
  function switchTab(tab, updateHash) {
    if (TABS.indexOf(tab) === -1) tab = 'discover';
    document.querySelectorAll('.view').forEach(function (view) {
      view.hidden = view.dataset.view !== tab;
    });
    document.querySelectorAll('.tab').forEach(function (button) {
      button.classList.toggle('active', button.dataset.tab === tab);
    });
    if (updateHash !== false && location.hash !== '#' + tab) {
      history.replaceState(null, '', '#' + tab);
    }
    window.scrollTo(0, 0);
    if (tab === 'workshop') renderWorkshop();
  }

  function initTabs() {
    document.querySelectorAll('.tab').forEach(function (button) {
      button.addEventListener('click', function () { switchTab(button.dataset.tab); });
    });
    document.querySelectorAll('[data-goto]').forEach(function (button) {
      button.addEventListener('click', function () { switchTab(button.dataset.goto); });
    });
    window.addEventListener('hashchange', function () {
      switchTab((location.hash || '#discover').slice(1), false);
    });
  }

  function boot() {
    loadLibrary();
    initDiscover();
    renderLibrary();
    initExtract();
    initWorkshop();
    initSheet();
    initTabs();
    var initial = (location.hash || '#discover').slice(1);
    switchTab(TABS.indexOf(initial) === -1 ? 'discover' : initial, false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
