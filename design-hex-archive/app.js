/* 海克斯档案 · 交互与数据展示
   基础规范见 tokens.css / DESIGN.md。所有界面文案只使用中文。 */
(function () {
  'use strict';

  var DATA = window.HEX_DATA || {};
  DATA.heroes = DATA.heroes || [];
  DATA.augments = DATA.augments || [];
  DATA.heroExtras = DATA.heroExtras || {};
  DATA.augmentExtras = DATA.augmentExtras || {};

  var STORAGE_KEY = 'hexArchive.appearance.v2';
  var DEFAULT_STATE = { theme: 'light', accent: '#3B6FE8', wallpaper: '', opacity: 70, material: 'normal' };
  var MATERIALS = ['normal', 'frosted', 'glass'];

  var QUALITY_NAMES = { prismatic: '棱彩', gold: '黄金', silver: '白银', special: '特殊' };

  /* 会改变玩法的海克斯套路。分组只按效果归类，所有数字都来自 data.js 中已保存的 101 国服数据。 */
  window.HEX_GUIDE_GROUPS = [
    { key: 'loop', title: '技能循环', desc: '技能冷却与释放节奏发生变化', ids: [2087, 1058, 2123, 1088, 1349] },
    { key: 'convert', title: '属性转换', desc: '把一项属性转成另一项，或改变属性的收益方式', ids: [3018, 1030, 2018, 1205, 1206] },
    { key: 'shape', title: '形态改变', desc: '攻击距离或终极技能的使用方式改变', ids: [1004, 1134] },
    { key: 'crit', title: '伤害结构', desc: '技能伤害的结算方式改变', ids: [1048] }
  ];

  var heroById = {};
  DATA.heroes.forEach(function (hero) { heroById[hero.id] = hero; });
  var augmentById = {};
  DATA.augments.forEach(function (aug) { augmentById[aug.id] = aug; });
  var augmentsByRank = DATA.augments.slice().sort(function (a, b) { return a.rank - b.rank; });

  /* ---------- 字符串与数字 ---------- */
  function $(selector, scope) { return (scope || document).querySelector(selector); }
  function $all(selector, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(selector)); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function fmtInt(n) { return n == null ? '暂无数据' : Number(n).toLocaleString('en-US'); }
  function fmtPct(n, digits) { return Number(n || 0).toFixed(digits == null ? 2 : digits) + '%'; }
  function fmtDelta(n, digits) {
    var d = Number(n || 0);
    var text = Math.abs(d).toFixed(digits == null ? 2 : digits);
    return (d > 0 ? '+' : d < 0 ? '-' : '') + text + '%';
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function svgUse(id) { return '<svg class="icon" aria-hidden="true"><use href="#ic-tabler-' + id + '"></use></svg>'; }
  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /* ============================================================
     外观状态：浅色 / 深色、强调色、背景层
     ============================================================ */
  function normalizeHex(value) {
    var raw = String(value || '').trim();
    if (!raw) return null;
    if (raw.charAt(0) !== '#') raw = '#' + raw;
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      raw = '#' + raw.charAt(1) + raw.charAt(1) + raw.charAt(2) + raw.charAt(2) + raw.charAt(3) + raw.charAt(3);
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(raw)) return null;
    return raw.toUpperCase();
  }
  function hexToRgb(hex) {
    var h = normalizeHex(hex) || DEFAULT_STATE.accent;
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(function (v) {
      var n = Math.max(0, Math.min(255, Math.round(v)));
      return ('0' + n.toString(16)).slice(-2);
    }).join('').toUpperCase();
  }
  function mixRgb(from, to, weightTo) {
    return [0, 1, 2].map(function (i) { return from[i] + (to[i] - from[i]) * weightTo; });
  }
  function channelLum(c) {
    var v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function relativeLum(rgb) { return 0.2126 * channelLum(rgb[0]) + 0.7152 * channelLum(rgb[1]) + 0.0722 * channelLum(rgb[2]); }
  function contrast(a, b) {
    var la = relativeLum(a), lb = relativeLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  /* 从用户选择的强调色派生可读的文字/焦点色。
     浅色模式向黑色加深，深色模式向白色提亮，直到对卡片、页面底与选中浅底都达到 4.8:1。 */
  function deriveAccent(hex, theme) {
    var base = hexToRgb(hex);
    if (theme === 'dark') {
      var darkSurface = [27, 29, 33];
      var darkPage = [17, 18, 20];
      var darkSoft = mixRgb(darkSurface, base, 0.16);
      for (var i = 0; i <= 100; i++) {
        var cand = mixRgb(base, [255, 255, 255], i / 100);
        var h = rgbToHex(cand);
        var rgb = hexToRgb(h);
        if (contrast(rgb, darkSurface) >= 4.8 && contrast(rgb, darkPage) >= 4.8 && contrast(rgb, darkSoft) >= 4.8) return h;
      }
      return '#FFFFFF';
    }
    var lightSurface = [255, 255, 255];
    var lightPage = [244, 245, 247];
    var lightSoft = mixRgb(lightSurface, base, 0.12);
    for (var j = 0; j <= 100; j++) {
      var candL = mixRgb(base, [0, 0, 0], j / 100);
      var hL = rgbToHex(candL);
      var rgbL = hexToRgb(hL);
      if (contrast(rgbL, lightSurface) >= 4.8 && contrast(rgbL, lightPage) >= 4.8 && contrast(rgbL, lightSoft) >= 4.8) return hL;
    }
    return '#17181B';
  }

  function sanitizeState(candidate) {
    var next = Object.assign({}, DEFAULT_STATE, candidate || {});
    next.theme = next.theme === 'dark' ? 'dark' : 'light';
    next.accent = normalizeHex(next.accent) || DEFAULT_STATE.accent;
    next.wallpaper = typeof next.wallpaper === 'string' && next.wallpaper.indexOf('data:image/') === 0 ? next.wallpaper : '';
    var opacity = Number(next.opacity);
    next.opacity = isFinite(opacity) ? clamp(Math.round(opacity), 0, 100) : DEFAULT_STATE.opacity;
    next.material = MATERIALS.indexOf(next.material) >= 0 ? next.material : DEFAULT_STATE.material;
    return next;
  }
  function readStoredState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  var state = sanitizeState(Object.assign({}, DEFAULT_STATE, readStoredState()));

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) { return false; }
  }
  function notifyAppearanceUI() {
    if (typeof window.onAppearanceStateChange === 'function') window.onAppearanceStateChange();
  }
  function syncShellState() {
    var shell = document.querySelector('.app-shell');
    if (!shell) return;
    shell.dataset.material = state.material;
    shell.dataset.wallpaper = state.wallpaper ? 'on' : 'off';
  }
  function applyAppearance() {
    var root = document.documentElement;
    root.dataset.theme = state.theme;
    root.dataset.material = state.material;
    root.dataset.wallpaper = state.wallpaper ? 'on' : 'off';
    root.style.setProperty('--accent-base', state.accent);
    root.style.setProperty('--accent-ui-light', deriveAccent(state.accent, 'light'));
    root.style.setProperty('--accent-ui-dark', deriveAccent(state.accent, 'dark'));
    root.style.setProperty('--bg-wallpaper-image', state.wallpaper ? 'url("' + state.wallpaper + '")' : 'none');
    root.style.setProperty('--wallpaper-opacity', String(state.opacity / 100));
    syncShellState();
  }
  function setState(patch, options) {
    var opts = options || {};
    var previous = Object.assign({}, state);
    state = sanitizeState(Object.assign({}, state, patch || {}));
    applyAppearance();
    if (opts.persist === false) { notifyAppearanceUI(); return true; }
    if (!saveState()) {
      state = previous;
      applyAppearance();
      notifyAppearanceUI();
      return false;
    }
    notifyAppearanceUI();
    return true;
  }
  applyAppearance();

  /* ============================================================
     共享片段
     ============================================================ */
  function avatarHTML(hero, cls) {
    var extra = cls ? ' ' + cls : '';
    if (hero.hasIcon) return '<img class="avatar' + extra + '" src="assets/champ/' + hero.id + '.png" alt="">';
    return '<span class="avatar-fallback' + extra + '" aria-hidden="true">' + esc(String(hero.name || '?').slice(0, 1)) + '</span>';
  }
  function augTileHTML(aug, cls) {
    var extra = cls ? ' ' + cls : '';
    if (aug && aug.hasIcon && aug.id) {
      return '<span class="aug-tile' + extra + '"><img src="assets/aug/' + aug.id + '.png" alt=""></span>';
    }
    return '<span class="aug-tile is-fallback' + extra + '" aria-hidden="true">' + esc(String((aug && aug.name) || '?').replace(/\s+/g, '').slice(0, 1)) + '</span>';
  }
  function qualityHTML(level) {
    return '<span class="quality quality-' + esc(level) + '">' + esc(QUALITY_NAMES[level] || '特殊') + '</span>';
  }
  function tierBadgeHTML(tier, cls) {
    var t = String(tier || 'C').toLowerCase();
    return '<span class="tier-badge ' + t + (cls ? ' ' + cls : '') + '" title="强度 ' + esc(tier) + '" aria-label="强度 ' + esc(tier) + '">' + esc(tier) + '</span>';
  }
  function emptyStateHTML(title, text, action) {
    return '<div class="empty-state">' +
      '<span class="empty-icon" aria-hidden="true">' + svgUse('search-outline') + '</span>' +
      '<strong>' + esc(title) + '</strong>' +
      '<p>' + esc(text) + '</p>' +
      (action ? action : '') +
    '</div>';
  }
  /* ============================================================
     外壳导航
     ============================================================ */
  function initShellNav() {
    var shell = $('.app-shell');
    if (!shell) return;
    syncShellState();
    var meta = DATA.meta || {};
    var metadata = $('.tb-meta', shell);
    if (metadata) {
      metadata.innerHTML =
        '<span class="tb-chip">' + esc(meta.region || '国服') + '</span>' +
        '<span class="tb-chip"><span class="tb-chip-label">版本</span><span class="tb-chip-value">' + esc(meta.patch || '暂无数据') + '</span></span>' +
        '<span class="tb-chip"><span class="tb-chip-label">统计日期</span><span class="tb-chip-value">' + esc(meta.date || '暂无数据') + '</span></span>';
    }
    var active = shell.getAttribute('data-active');
    $all('.nav-item', shell).forEach(function (item) { item.removeAttribute('aria-current'); });
    if (active === 'data') {
      var dataLink = $('.nav-data', shell);
      if (dataLink) dataLink.setAttribute('aria-current', 'page');
    } else if (active === 'guides') {
      var guidesLink = $('.nav-guides', shell);
      if (guidesLink) guidesLink.setAttribute('aria-current', 'page');
    } else if (active === 'appearance') {
      var appearanceLink = $('.nav-appearance', shell);
      if (appearanceLink) appearanceLink.setAttribute('aria-current', 'page');
    }
  }

  /* ============================================================
     自定义下拉菜单
     原生 select 继续保存取值并在选中后触发 change；界面呈现为
     combobox 按钮 + listbox 浮层，支持鼠标、触屏与键盘操作。
     ============================================================ */
  function initSelectMenus(page) {
    var controls = [];
    var openControl = null;

    function closeOnOutside(event) {
      if (openControl && !openControl.wrap.contains(event.target)) openControl.close();
    }
    function closeOnResize() {
      if (openControl) openControl.close();
    }
    document.addEventListener('pointerdown', closeOnOutside, true);
    window.addEventListener('resize', closeOnResize);

    $all('.select-wrap', page).forEach(function (wrap) {
      var select = $('select', wrap);
      if (!select) return;

      var label = select.getAttribute('aria-label') || '';
      var optionList = Array.prototype.slice.call(select.options);
      var iconName = select.getAttribute('data-menu-icon') === 'sort' ? 'arrows-sort-outline' : 'filter-outline';
      var isOpen = false;
      var activeIndex = Math.max(0, select.selectedIndex);
      var typeBuffer = '';
      var typeAt = 0;
      var api;

      wrap.classList.add('is-enhanced');
      select.classList.add('select-native');
      select.setAttribute('tabindex', '-1');
      select.setAttribute('aria-hidden', 'true');
      Array.prototype.slice.call(wrap.children).forEach(function (child) {
        if (child !== select && child.classList && child.classList.contains('icon')) child.remove();
      });

      var trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'select-trigger';
      trigger.id = select.id + '-trigger';
      trigger.setAttribute('role', 'combobox');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-controls', select.id + '-menu');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.innerHTML =
        '<span class="select-icon" aria-hidden="true">' + svgUse(iconName) + '</span>' +
        '<span class="select-value"><span class="select-value-text"></span><span class="select-sizer" aria-hidden="true"></span></span>' +
        '<span class="select-chevron" aria-hidden="true">' + svgUse('chevron-down-outline') + '</span>';

      var menu = document.createElement('div');
      menu.className = 'select-menu';
      menu.id = select.id + '-menu';
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', label || '选项');
      menu.hidden = true;

      var options = optionList.map(function (option, index) {
        var item = document.createElement('div');
        item.className = 'select-option';
        item.id = select.id + '-option-' + index;
        item.setAttribute('role', 'option');
        item.setAttribute('data-value', option.value);
        item.setAttribute('aria-selected', 'false');
        var check = document.createElement('span');
        check.className = 'select-check';
        check.setAttribute('aria-hidden', 'true');
        check.innerHTML = svgUse('check-outline');
        var text = document.createElement('span');
        text.className = 'select-option-label';
        text.textContent = option.textContent;
        item.appendChild(check);
        item.appendChild(text);
        menu.appendChild(item);
        return item;
      });

      wrap.appendChild(trigger);
      wrap.appendChild(menu);

      var sizer = trigger.querySelector('.select-sizer');
      if (sizer) {
        optionList.forEach(function (option) {
          var ghost = document.createElement('span');
          ghost.textContent = option.textContent;
          sizer.appendChild(ghost);
        });
      }

      function sync() {
        var option = select.options[select.selectedIndex] || select.options[0];
        var text = option ? option.textContent : '';
        var valueNode = trigger.querySelector('.select-value-text');
        if (valueNode) valueNode.textContent = text;
        trigger.setAttribute('aria-label', label ? label + '，' + text : text);
        options.forEach(function (item, index) {
          item.setAttribute('aria-selected', optionList[index] === option ? 'true' : 'false');
        });
        if (!isOpen) activeIndex = Math.max(0, select.selectedIndex);
      }

      function setActive(index) {
        if (!options.length) return;
        activeIndex = ((index % options.length) + options.length) % options.length;
        options.forEach(function (item, i) { item.classList.toggle('is-active', i === activeIndex); });
        trigger.setAttribute('aria-activedescendant', options[activeIndex].id);
        if (menu.scrollHeight > menu.clientHeight) options[activeIndex].scrollIntoView({ block: 'nearest' });
      }

      function close(opts) {
        if (!isOpen) return;
        isOpen = false;
        wrap.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        menu.hidden = true;
        options.forEach(function (item) { item.classList.remove('is-active'); });
        if (openControl === api) openControl = null;
        if (opts && opts.focus) trigger.focus();
      }

      function open(initialIndex) {
        if (isOpen) return;
        if (openControl && openControl !== api) openControl.close();
        isOpen = true;
        openControl = api;
        wrap.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
        setActive(typeof initialIndex === 'number' ? initialIndex : Math.max(0, select.selectedIndex));
      }

      function commit(value) {
        var changed = select.value !== value;
        if (changed) {
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        sync();
        close({ focus: true });
      }

      trigger.addEventListener('click', function () {
        if (isOpen) close({ focus: true });
        else {
          trigger.focus();
          open();
        }
      });

      trigger.addEventListener('keydown', function (event) {
        var key = event.key;
        var isSpace = key === ' ' || key === 'Spacebar';
        if (event.ctrlKey || event.metaKey) return;
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault();
          if (!isOpen) open();
          else setActive(activeIndex + (key === 'ArrowDown' ? 1 : -1));
          return;
        }
        if (key === 'Home' || key === 'End') {
          event.preventDefault();
          if (!isOpen) open(key === 'Home' ? 0 : options.length - 1);
          else setActive(key === 'Home' ? 0 : options.length - 1);
          return;
        }
        if (key === 'Enter' || isSpace) {
          event.preventDefault();
          if (isOpen) commit(optionList[activeIndex].value);
          else open();
          return;
        }
        if (key === 'Escape') {
          if (isOpen) {
            event.preventDefault();
            close({ focus: true });
          }
          return;
        }
        if (key === 'Tab') {
          if (isOpen) close();
          return;
        }
        if (key.length === 1 && !event.altKey) {
          var now = Date.now();
          if (now - typeAt > 700) typeBuffer = '';
          typeBuffer += key.toLowerCase();
          typeAt = now;
          var start = isOpen ? activeIndex : Math.max(0, select.selectedIndex);
          var hit = -1;
          for (var step = 1; step <= options.length; step++) {
            var candidate = (start + step) % options.length;
            if (optionList[candidate].textContent.toLowerCase().indexOf(typeBuffer) === 0) {
              hit = candidate;
              break;
            }
          }
          if (hit >= 0) {
            event.preventDefault();
            if (!isOpen) open(hit);
            else setActive(hit);
          }
        }
      });

      menu.addEventListener('pointerover', function (event) {
        var item = event.target.closest ? event.target.closest('[role="option"]') : null;
        if (!item || !menu.contains(item)) return;
        var index = options.indexOf(item);
        if (index >= 0 && index !== activeIndex) setActive(index);
      });
      menu.addEventListener('pointerdown', function (event) { event.preventDefault(); });
      menu.addEventListener('click', function (event) {
        var item = event.target.closest ? event.target.closest('[role="option"]') : null;
        if (!item) return;
        commit(item.getAttribute('data-value'));
      });

      wrap.addEventListener('focusout', function () {
        window.setTimeout(function () {
          if (isOpen && !wrap.contains(document.activeElement)) close();
        }, 0);
      });

      api = { wrap: wrap, close: close, sync: sync };
      controls.push(api);
      select._selectMenu = api;
      sync();
    });

    return controls;
  }

  /* ============================================================
     数据网：英雄排行 / 海克斯排行 两个标签页
     ============================================================ */
  function winrateCellHTML(wr) {
    return '<span class="winrate-cell"><span class="winrate-value">' + Number(wr).toFixed(2) + '<small>%</small></span></span>';
  }
  function deltaClass(n) { return n > 0 ? 'delta-pos' : n < 0 ? 'delta-neg' : 'delta-zero'; }

  function initDataNetwork() {
    var page = $('#dataPage');
    if (!page) return;
    var tabs = $all('.data-tab', page);
    var panelHeroes = $('#panel-heroes');
    var panelAugments = $('#panel-augments');
    var heroSearch = $('#heroSearch');
    var heroRole = $('#heroRole');
    var heroSort = $('#heroSort');
    var augSearch = $('#augSearch');
    var augLevel = $('#augLevel');
    var augSort = $('#augSort');
    var heroRows = $('#heroRows');
    var augRows = $('#augRows');
    var heroCount = $('#heroCount');
    var augCount = $('#augCount');
    initSelectMenus(page);
    function syncMenu(select) {
      if (select && select._selectMenu) select._selectMenu.sync();
    }

    var view = {
      tab: 'heroes',
      heroes: { q: '', role: 'all', sort: 'wr' },
      augments: { q: '', level: 'all', sort: 'delta' }
    };

    function recommendedAug(hero) {
      var best = hero.bestAug ? augmentById[hero.bestAug] : null;
      if (best) return best;
      var pairs = ((DATA.heroExtras || {})[hero.id] || {}).augments || [];
      if (!pairs.length) return null;
      return pairs.slice().sort(function (a, b) { return (a.rank || 999) - (b.rank || 999); })[0] || null;
    }

    function heroRowHTML(hero, index) {
      var best = recommendedAug(hero);
      var bestHTML = best
        ? '<span class="aug-cell">' + augTileHTML(best) + '<span class="aug-name">' + esc(best.name) + '</span></span>'
        : '<span class="no-aug">暂无</span>';
      return '<a class="data-row hero-row hero-grid" href="hero-detail.html#hero=' + hero.id + '">' +
        '<span class="rank-num">' + (index + 1) + '</span>' +
        '<span class="hero-cell">' + avatarHTML(hero) +
          '<span class="hero-text"><span class="hero-name">' + esc(hero.name) + '</span>' +
          '<span class="hero-title-line">' + esc(hero.title) + '</span></span>' +
        '</span>' +
        '<span class="role-cell">' + esc(hero.roles.join(' / ')) + '</span>' +
        tierBadgeHTML(hero.tier) +
        winrateCellHTML(hero.wr) +
        '<span class="num-cell r col-pick">' + hero.pick.toFixed(2) + '%</span>' +
        bestHTML +
        '<span class="row-arrow" aria-hidden="true">' + svgUse('chevron-right-outline') + '</span>' +
      '</a>';
    }

    function augRowHTML(aug, index) {
      return '<a class="data-row aug-row aug-grid" href="augment-detail.html#aug=' + aug.id + '">' +
        '<span class="rank-num">' + (index + 1) + '</span>' +
        '<span class="aug-cell">' + augTileHTML(aug) + '<span class="aug-name">' + esc(aug.name) + '</span></span>' +
        qualityHTML(aug.level) +
        winrateCellHTML(aug.wr) +
        '<span class="num-cell r ' + deltaClass(aug.delta) + '">' + fmtDelta(aug.delta) + '</span>' +
        '<span class="num-cell r col-pick">' + aug.pick.toFixed(2) + '%</span>' +
        '<span class="row-arrow" aria-hidden="true">' + svgUse('chevron-right-outline') + '</span>' +
      '</a>';
    }

    function renderHeroes() {
      var v = view.heroes;
      var q = v.q.trim().toLowerCase();
      var list = DATA.heroes.filter(function (hero) {
        if (v.role !== 'all' && hero.roles.indexOf(v.role) < 0) return false;
        if (q) {
          var hay = (hero.name + ' ' + hero.title + ' ' + hero.roles.join(' ')).toLowerCase();
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      }).sort(function (a, b) {
        var diff = Number(b[v.sort] || 0) - Number(a[v.sort] || 0);
        return diff !== 0 ? diff : a.rank - b.rank;
      });
      heroCount.textContent = '共 ' + list.length + ' 位';
      if (!list.length) {
        heroRows.innerHTML = emptyStateHTML('没有找到匹配的英雄', '换一个关键词或筛选条件试试。', '<button class="btn secondary sm" type="button" data-clear="heroes">清除筛选</button>');
      } else {
        heroRows.innerHTML = list.map(function (hero, index) { return heroRowHTML(hero, index); }).join('');
      }
    }

    function renderAugments() {
      var v = view.augments;
      var q = v.q.trim().toLowerCase();
      var list = DATA.augments.filter(function (aug) {
        if (v.level !== 'all' && aug.level !== v.level) return false;
        if (q) {
          var hay = (aug.name + ' ' + (aug.desc || '')).toLowerCase();
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      }).sort(function (a, b) {
        var diff = Number(b[v.sort] || 0) - Number(a[v.sort] || 0);
        return diff !== 0 ? diff : a.rank - b.rank;
      });
      augCount.textContent = '共 ' + list.length + ' 个';
      if (!list.length) {
        augRows.innerHTML = emptyStateHTML('没有找到匹配的海克斯', '换一个关键词或筛选条件试试。', '<button class="btn secondary sm" type="button" data-clear="augments">清除筛选</button>');
      } else {
        augRows.innerHTML = list.map(function (aug, index) { return augRowHTML(aug, index); }).join('');
      }
    }

    function activateTab(tabName, options) {
      var opts = options || {};
      view.tab = tabName === 'augments' ? 'augments' : 'heroes';
      tabs.forEach(function (tab) {
        var on = tab.getAttribute('data-tab') === view.tab;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        if (on && opts.focus) tab.focus();
      });
      if (panelHeroes) panelHeroes.hidden = view.tab !== 'heroes';
      if (panelAugments) panelAugments.hidden = view.tab !== 'augments';
      if (opts.updateHash !== false) {
        try { history.replaceState(null, '', '#' + view.tab); } catch (e) { /* noop */ }
      }
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () { activateTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (event) {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) < 0) return;
        event.preventDefault();
        var next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        activateTab(tabs[next].getAttribute('data-tab'), { focus: true });
      });
    });

    heroSearch.addEventListener('input', function () { view.heroes.q = heroSearch.value || ''; renderHeroes(); });
    heroRole.addEventListener('change', function () { view.heroes.role = heroRole.value; renderHeroes(); });
    heroSort.addEventListener('change', function () { view.heroes.sort = heroSort.value; renderHeroes(); });
    augSearch.addEventListener('input', function () { view.augments.q = augSearch.value || ''; renderAugments(); });
    augLevel.addEventListener('change', function () { view.augments.level = augLevel.value; renderAugments(); });
    augSort.addEventListener('change', function () { view.augments.sort = augSort.value; renderAugments(); });

    page.addEventListener('click', function (event) {
      var clear = event.target.closest('[data-clear]');
      if (!clear) return;
      if (clear.getAttribute('data-clear') === 'heroes') {
        view.heroes.q = '';
        view.heroes.role = 'all';
        heroSearch.value = '';
        heroRole.value = 'all';
        syncMenu(heroRole);
        renderHeroes();
      } else {
        view.augments.q = '';
        view.augments.level = 'all';
        augSearch.value = '';
        augLevel.value = 'all';
        syncMenu(augLevel);
        renderAugments();
      }
    });

    function clearOnEscape(input) {
      input.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        if (input.value) {
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          input.blur();
        }
      });
    }
    clearOnEscape(heroSearch);
    clearOnEscape(augSearch);

    document.addEventListener('keydown', function (event) {
      var target = event.target;
      var tag = (target && target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable);
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        var input = view.tab === 'augments' ? augSearch : heroSearch;
        if (input.offsetParent !== null) {
          event.preventDefault();
          input.focus();
          input.select();
        }
      }
    });

    window.addEventListener('hashchange', function () {
      activateTab(location.hash.indexOf('augments') >= 0 ? 'augments' : 'heroes', { updateHash: false });
    });

    activateTab(location.hash.indexOf('augments') >= 0 ? 'augments' : 'heroes', { updateHash: false });
    renderHeroes();
    renderAugments();
  }

  /* ============================================================
     外观设置
     ============================================================ */
  function initAppearance() {
    var page = $('#appearancePage');
    if (!page) return;
    var themeButtons = $all('[data-theme-choice]', page);
    var accentButtons = $all('[data-accent-choice]', page);
    var accentColor = $('#accentColor');
    var materialButtons = $all('[data-material-choice]', page);
    var opacityInput = $('#wallpaperOpacity');
    var opacityValue = $('#opacityValue');
    var fileInput = $('#wallpaperInput');
    var currentWrap = $('#wallpaperCurrent');
    var thumb = $('#wallpaperThumb');
    var emptyTip = $('#wallpaperEmpty');
    var removeButton = $('#removeWallpaper');
    var message = $('#wallpaperMsg');
    var saveStateLabel = $('#saveState');
    var resetButton = $('#resetSettings');

    function setMessage(text) {
      if (!message) return;
      message.textContent = text || '';
      message.hidden = !text;
    }
    function markSaved(label) {
      if (saveStateLabel) saveStateLabel.textContent = label || '已保存';
    }
    function checkedGroup(buttons, attr, value) {
      buttons.forEach(function (button) {
        var on = button.getAttribute(attr) === value;
        button.setAttribute('aria-checked', on ? 'true' : 'false');
        button.tabIndex = on ? 0 : -1;
      });
    }
    function sync() {
      var current = Object.assign({}, state);
      checkedGroup(themeButtons, 'data-theme-choice', current.theme);
      checkedGroup(accentButtons, 'data-accent-choice', current.accent);
      if (!accentButtons.some(function (button) { return button.getAttribute('data-accent-choice') === current.accent; }) && accentButtons[0]) {
        accentButtons[0].tabIndex = 0;
      }
      checkedGroup(materialButtons, 'data-material-choice', current.material);
      if (accentColor) accentColor.value = current.accent;
      if (opacityInput) {
        opacityInput.value = String(current.opacity);
        opacityInput.style.setProperty('--fill', current.opacity + '%');
      }
      if (opacityValue) opacityValue.textContent = current.opacity + '%';
      if (currentWrap && thumb && emptyTip) {
        if (current.wallpaper) {
          thumb.src = current.wallpaper;
          currentWrap.hidden = false;
          emptyTip.hidden = true;
        } else {
          thumb.removeAttribute('src');
          currentWrap.hidden = true;
          emptyTip.hidden = false;
        }
      }
    }
    window.onAppearanceStateChange = sync;

    function chooseTheme(value) {
      if (setState({ theme: value })) markSaved();
    }
    function chooseAccent(value) {
      if (setState({ accent: value })) markSaved();
    }
    themeButtons.forEach(function (button) {
      button.addEventListener('click', function () { chooseTheme(button.getAttribute('data-theme-choice')); });
    });
    materialButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        if (setState({ material: button.getAttribute('data-material-choice') })) markSaved();
      });
    });
    accentButtons.forEach(function (button) {
      button.addEventListener('click', function () { chooseAccent(button.getAttribute('data-accent-choice')); });
    });
    if (accentColor) {
      accentColor.addEventListener('input', function () { chooseAccent(accentColor.value); });
    }

    function bindArrowGroup(buttons, attr, select) {
      buttons.forEach(function (button, index) {
        button.addEventListener('keydown', function (event) {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(event.key) < 0) return;
          event.preventDefault();
          var dir = (event.key === 'ArrowRight' || event.key === 'ArrowDown') ? 1 : -1;
          var next = buttons[(index + dir + buttons.length) % buttons.length];
          next.focus();
          select(next);
        });
      });
    }
    bindArrowGroup(themeButtons, 'data-theme-choice', function (button) { chooseTheme(button.getAttribute('data-theme-choice')); });
    bindArrowGroup(materialButtons, 'data-material-choice', function (button) {
      if (setState({ material: button.getAttribute('data-material-choice') })) markSaved();
    });
    bindArrowGroup(accentButtons, 'data-accent-choice', function (button) { chooseAccent(button.getAttribute('data-accent-choice')); });

    if (opacityInput) {
      opacityInput.addEventListener('input', function () {
        var value = clamp(Math.round(Number(opacityInput.value) || 0), 0, 100);
        if (opacityValue) opacityValue.textContent = value + '%';
        opacityInput.style.setProperty('--fill', value + '%');
        if (setState({ opacity: value }, { persist: false })) {
          // 滑动过程中即时预览，松手后再落盘，避免连续写入大壁纸。
          markSaved('保存中…');
        }
      });
      opacityInput.addEventListener('change', function () {
        var value = clamp(Math.round(Number(opacityInput.value) || 0), 0, 100);
        if (setState({ opacity: value })) markSaved();
        else setMessage('保存失败，请检查浏览器存储空间。');
      });
    }

    function handleWallpaperFile(file) {
      if (!file) return;
      if (!/^image\//.test(file.type || '')) {
        setMessage('请选择图片文件。');
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        setMessage('图片读取失败，请换一张试试。');
        fileInput.value = '';
      };
      reader.onload = function () {
        var image = new Image();
        image.onload = function () {
          var maxW = 1920, maxH = 1200;
          var scale = Math.min(1, maxW / image.width, maxH / image.height);
          var w = Math.max(1, Math.round(image.width * scale));
          var h = Math.max(1, Math.round(image.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0, w, h);
          var dataUrl;
          try { dataUrl = canvas.toDataURL('image/jpeg', 0.84); }
          catch (e) { dataUrl = ''; }
          fileInput.value = '';
          if (!dataUrl) {
            setMessage('图片处理失败，请换一张试试。');
            return;
          }
          if (setState({ wallpaper: dataUrl })) {
            markSaved();
            setMessage('壁纸已保存在这台电脑上。');
          } else {
            setMessage('图片太大，保存失败，请换一张更小的壁纸。');
          }
        };
        image.onerror = function () {
          setMessage('图片读取失败，请换一张试试。');
          fileInput.value = '';
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () { handleWallpaperFile(fileInput.files && fileInput.files[0]); });
    }
    if (removeButton) {
      removeButton.addEventListener('click', function () {
        if (setState({ wallpaper: '' })) {
          markSaved();
          setMessage('壁纸已移除。');
          if (fileInput) fileInput.value = '';
        } else {
          setMessage('移除失败，请重试。');
        }
      });
    }
    if (resetButton) {
      resetButton.addEventListener('click', function () {
        if (setState(Object.assign({}, DEFAULT_STATE))) {
          markSaved('已恢复默认');
          setMessage('');
          if (fileInput) fileInput.value = '';
        } else {
          setMessage('恢复默认失败，请检查浏览器存储空间。');
        }
      });
    }

    sync();
  }

  ready(function () {
    initShellNav();
    initDataNetwork();
    initAppearance();
  });
})();
