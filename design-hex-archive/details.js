/* 101 国服英雄、海克斯与特殊玩法攻略展示。 */
(function () {
  'use strict';
  var data = window.HEX_DATA;
  var heroes = Object.fromEntries(data.heroes.map(function (hero) { return [hero.id, hero]; }));
  var augments = Object.fromEntries(data.augments.map(function (aug) { return [aug.id, aug]; }));
  var GUIDE_GROUPS = window.HEX_GUIDE_GROUPS || [];
  var guideIds = [];
  var guideGroupById = {};
  GUIDE_GROUPS.forEach(function (group) {
    group.ids.forEach(function (id) {
      guideGroupById[id] = group;
      if (guideIds.indexOf(id) < 0) guideIds.push(id);
    });
  });
  var qualities = {prismatic: '棱彩', gold: '黄金', silver: '白银', special: '特殊'};

  function displayRank(items, item, key) {
    var list = items.slice().sort(function (a, b) {
      var diff = Number(b[key] || 0) - Number(a[key] || 0);
      return diff !== 0 ? diff : a.rank - b.rank;
    });
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === item.id) return i + 1;
    }
    return item.rank;
  }
  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character];
    });
  }
  function percent(value) { return value == null ? '暂无数据' : Number(value).toFixed(2) + '%'; }
  function delta(value) { return value == null ? '暂无数据' : (value > 0 ? '+' : '') + Number(value).toFixed(2); }
  function count(value) { return value == null ? '暂无数据' : Number(value).toLocaleString('zh-CN'); }
  function empty() { return '<p class="data-empty">暂无数据</p>'; }
  function icon(name) { return '<svg class="icon" aria-hidden="true"><use href="#ic-tabler-' + name + '"></use></svg>'; }
  function image(entity, folder, className) {
    var file = folder === 'spell' && entity.iconAlias ? entity.iconAlias : entity.id;
    if (entity.hasIcon) return '<img class="' + className + '" src="assets/' + folder + '/' + file + '.png" alt="">';
    return '<span class="' + className + ' image-fallback" aria-hidden="true">' + escapeHTML((entity.name || '?').slice(0, 1)) + '</span>';
  }
  function qualityTag(level) {
    return '<span class="quality quality-' + escapeHTML(level || 'special') + '">' + escapeHTML(qualities[level] || '特殊') + '</span>';
  }
  function entityCell(entity, folder) {
    return '<span class="pair-entity">' + image(entity, folder, folder === 'champ' ? 'avatar' : 'aug-tile') + '<span><strong>' + escapeHTML(entity.name) + '</strong>' + (folder === 'champ' ? '<small>' + escapeHTML(entity.title || '') + '</small>' : '') + '</span></span>';
  }
  function stat(label, value) { return '<div class="stat-item"><span class="stat-label">' + label + '</span><span class="stat-value">' + value + '</span></div>'; }
  function hashId(key, fallback) { return new URLSearchParams(location.hash.slice(1)).get(key) || fallback; }
  function header(title, extra) { return '<header class="card-head"><h2>' + title + '</h2>' + (extra || '') + '</header>'; }

  function guideHeroes(augId) {
    var source = ((data.augmentExtras || {})[String(augId)] || {}).heroes || [];
    return source.slice().sort(function (a, b) {
      return Number(a.rank || 9999) - Number(b.rank || 9999) || Number(b.reliable || 0) - Number(a.reliable || 0);
    }).filter(function (pair) { return !!heroes[pair.id]; });
  }
  function relatedGuides(extra) {
    var owned = {};
    ((extra && extra.augments) || []).forEach(function (pair) { owned[pair.id] = true; });
    var out = [];
    GUIDE_GROUPS.forEach(function (group) {
      group.ids.map(function (id) { return augments[id]; }).filter(Boolean).sort(function (a, b) { return b.pick - a.pick; }).forEach(function (aug) {
        if (owned[aug.id]) out.push(aug);
      });
    });
    return out;
  }

  function heroPage() {
    var page = document.getElementById('heroDetailPage');
    if (!page) return;
    var strip = document.getElementById('heroGuides');
    var hero = heroes[hashId('hero', 157)];
    if (!hero) {
      document.getElementById('heroHeader').innerHTML = empty();
      document.getElementById('heroAugCard').innerHTML = empty();
      document.getElementById('heroBuildCard').innerHTML = empty();
      if (strip) { strip.hidden = true; strip.innerHTML = ''; }
      return;
    }
    var extra = data.heroExtras[hero.id] || {};
    document.title = hero.name + ' · 英雄详情 · 海克斯档案';
    var heroHeader = document.getElementById('heroHeader');
    heroHeader.classList.toggle('has-art', hero.id === 114);
    heroHeader.innerHTML = (hero.id === 114 ? '<img class="hero-art" src="assets/splash-114.jpg" alt="">' : image(hero, 'champ', 'hero-portrait')) +
      '<div class="hero-header-copy"><div class="hero-title-row"><span class="tier-badge lg ' + escapeHTML(hero.tier.toLowerCase()) + '">' + escapeHTML(hero.tier) + '</span><h1>' + escapeHTML(hero.name) + '</h1></div>' +
      '<p class="hero-sub">' + escapeHTML(hero.title) + ' · ' + escapeHTML(hero.roles.join(' / ')) + '</p><div class="hero-stats">' +
      stat('胜率', percent(hero.wr)) + stat('登场率', percent(hero.pick)) + stat('对局数', count(hero.games)) + stat('英雄排名', '第 ' + displayRank(data.heroes, hero, 'wr') + ' 名') + '</div></div>';

    if (strip) {
      var guides = relatedGuides(extra);
      if (guides.length) {
        strip.hidden = false;
        strip.innerHTML = '<a class="hero-guide-label" href="guides.html">' + icon('book-outline') + '特殊玩法</a>' +
          guides.map(function (aug) {
            return '<a class="hero-guide-chip" href="guide-detail.html#aug=' + aug.id + '&amp;hero=' + hero.id + '" aria-label="查看' + escapeHTML(aug.name) + '的攻略" title="查看' + escapeHTML(aug.name) + '的攻略">' +
              image(aug, 'aug', 'aug-tile sm') + '<span>' + escapeHTML(aug.name) + '</span>' + icon('chevron-right-outline') + '</a>';
          }).join('');
      } else {
        strip.hidden = true;
        strip.innerHTML = '';
      }
    }

    var host = document.getElementById('heroAugCard');
    var list = extra.augments || [];
    host.innerHTML = header('海克斯搭配', '<span class="head-meta">胜率变化按百分点显示</span>') +
      '<div class="pair-toolbar"><span id="heroPairCount" class="toolbar-count"></span><span class="select-wrap"><select id="heroPairQuality" aria-label="筛选海克斯品质"><option value="all">全部品质</option><option value="prismatic">棱彩</option><option value="gold">黄金</option><option value="silver">白银</option><option value="special">特殊</option></select></span></div>' +
      '<div class="pair-scroll" id="heroPairScroll"><div class="pair-head hero-pair-grid"><span>海克斯</span><span>品质</span><span class="r">胜率</span><span class="r">胜率变化</span><span class="r">对局数</span><span></span></div><div id="heroPairs"></div></div>';
    function renderPairs() {
      var filter = document.getElementById('heroPairQuality').value;
      var filtered = list.filter(function (pair) { return filter === 'all' || pair.level === filter; });
      document.getElementById('heroPairCount').textContent = '共 ' + filtered.length + ' 个';
      document.getElementById('heroPairs').innerHTML = filtered.length ? filtered.map(function (pair) {
        var entity = Object.assign({}, augments[pair.id] || {}, pair);
        return '<a class="pair-row hero-pair-grid" href="augment-detail.html#aug=' + pair.id + '">' + entityCell(entity, 'aug') + qualityTag(entity.level) + '<span class="pair-number">' + percent(pair.wr) + '</span><span class="pair-number">' + delta(pair.delta) + '</span><span class="pair-number">' + count(pair.games) + '</span><span class="pair-arrow" aria-hidden="true">›</span></a>';
      }).join('') : empty();
    }
    document.getElementById('heroPairQuality').addEventListener('change', renderPairs);
    renderPairs();
    document.getElementById('heroBuildCard').innerHTML = buildPanels(extra);
    var tabs = Array.from(page.querySelectorAll('.detail-tab'));
    function updateTabHash(index) {
      try {
        var params = new URLSearchParams(location.hash.slice(1));
        params.set('tab', index === 1 ? 'build' : 'augments');
        history.replaceState(null, '', '#' + params.toString());
      } catch (e) { /* noop */ }
    }
    function activate(index) {
      tabs.forEach(function (tab, i) {
        tab.setAttribute('aria-selected', String(index === i));
        tab.tabIndex = index === i ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = index !== i;
      });
    }
    tabs.forEach(function (tab, index) {
      tab.onclick = function () { activate(index); updateTabHash(index); };
      tab.onkeydown = function (event) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        var next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + 1) % tabs.length;
        activate(next);
        updateTabHash(next);
        tabs[next].focus();
      };
    });
    activate(hashId('tab', '') === 'build' && tabs.length > 1 ? 1 : 0);
  }

  function equipmentRows(rows, key, limit) {
    if (!rows || !rows.length) return empty();
    var max = limit || 5;
    return rows.filter(function (row) { return !key || (row[key] || []).length; }).slice().sort(function (a, b) { return (b.pick || 0) - (a.pick || 0); }).slice(0, max).map(function (row) {
      var entities = key ? row[key] || [] : [row];
      return '<div class="equipment-row"><span class="equipment-icons">' + entities.map(function (entity) { return image(entity, key === 'spells' ? 'spell' : 'item', 'item-icon'); }).join('') + '</span><span class="equipment-copy"><strong>' + entities.map(function (entity) { return escapeHTML(entity.name); }).join(' · ') + '</strong><small>胜率 ' + percent(row.wr) + ' · 登场率 ' + percent(row.pick) + '</small></span></div>';
    }).join('');
  }
  function skillRows(rows, limit) {
    if (!rows || !rows.length) return empty();
    var max = limit || 2;
    return rows.slice(0, max).map(function (row) {
      return '<div class="skill-plan"><div class="skill-summary"><strong>' + (row.priority || []).map(escapeHTML).join(' → ') + '</strong><span>胜率 ' + percent(row.wr) + ' · 登场率 ' + percent(row.pick) + '</span></div><div class="skill-sequence">' + (row.sequence || []).map(function (skill, index) {
        return '<span class="skill-step' + (skill === 'R' ? ' is-ultimate' : '') + '"><small>' + (index + 1) + '</small><b>' + escapeHTML(skill) + '</b></span>';
      }).join('') + '</div></div>';
    }).join('');
  }
  function buildPanels(extra) {
    return '<div class="build-layout"><section class="panel detail-card">' + header('出装推荐') +
      '<div class="build-block"><h3 class="build-section-title">核心三件套</h3>' + equipmentRows(extra.cores, 'items') + '</div>' +
      '<div class="build-block"><h3 class="build-section-title">鞋子</h3>' + equipmentRows(extra.shoes) + '</div>' +
      '<div class="build-block"><h3 class="build-section-title">单件装备</h3>' + equipmentRows(extra.items) + '</div></section>' +
      '<div class="build-side"><section class="panel detail-card">' + header('技能加点', '<span class="scope-tag">该英雄的整体加点 · 未按海克斯区分</span>') + skillRows(extra.skills) + '</section>' +
      '<section class="panel detail-card">' + header('出门装备') + '<div class="build-block">' + equipmentRows(extra.starting, 'items') + '</div></section>' +
      '<section class="panel detail-card">' + header('召唤师技能') + '<div class="build-block">' + equipmentRows(extra.spells, 'spells') + '</div></section></div></div>';
  }

  function augmentPage() {
    if (!document.getElementById('augmentDetailPage')) return;
    var aug = augments[hashId('aug', 2087)];
    var host = document.getElementById('augLeftCard');
    if (!aug) {
      document.getElementById('augHeader').innerHTML = empty();
      host.innerHTML = empty();
      return;
    }
    document.title = aug.name + ' · 海克斯详情 · 海克斯档案';
    var guideCta = guideGroupById[aug.id]
      ? '<a class="guide-cta" href="guide-detail.html#aug=' + aug.id + '">' + icon('book-outline') + '查看玩法攻略' + icon('chevron-right-outline') + '</a>'
      : '';
    document.getElementById('augHeader').innerHTML = '<div class="aug-head-main">' + image(aug, 'aug', 'aug-tile big') + '<div class="aug-head-copy"><div class="aug-title-row"><h1>' + escapeHTML(aug.name) + '</h1>' + qualityTag(aug.level) + guideCta + '</div><p class="aug-desc">' + escapeHTML(aug.desc) + '</p></div></div><div class="aug-stats">' + stat('海克斯排名', '第 ' + displayRank(data.augments, aug, 'delta') + ' 名') + stat('胜率', percent(aug.wr)) + stat('胜率变化', delta(aug.delta) + '<small>百分点</small>') + stat('登场率', percent(aug.pick)) + stat('对局数', count(aug.games)) + '</div>';
    var pairs = ((data.augmentExtras[aug.id] || {}).heroes || []).slice().sort(function (a, b) { return b.delta - a.delta || b.games - a.games; });
    host.innerHTML = header('适配英雄', '<span class="head-meta">共 ' + pairs.length + ' 位 · 胜率变化按百分点显示</span>') +
      '<div class="pair-scroll"><div class="pair-head augment-pair-grid"><span>英雄</span><span class="r">搭配胜率</span><span class="r">胜率变化</span><span class="r">登场率</span><span class="r">对局数</span><span></span></div>' +
      (pairs.length ? pairs.map(function (pair) {
        var hero = Object.assign({}, heroes[pair.id] || {}, {id: pair.id});
        return '<a class="pair-row augment-pair-grid" href="hero-detail.html#hero=' + pair.id + '">' + entityCell(hero, 'champ') + '<span class="pair-number">' + percent(pair.wr) + '</span><span class="pair-number">' + delta(pair.delta) + '</span><span class="pair-number">' + percent(pair.pick) + '</span><span class="pair-number">' + count(pair.games) + '</span><span class="pair-arrow" aria-hidden="true">›</span></a>';
      }).join('') : empty()) + '</div>';
  }

  function guideCardHTML(aug) {
    var list = guideHeroes(aug.id);
    return '<a class="guide-card" href="guide-detail.html#aug=' + aug.id + '">' +
      '<div class="guide-card-top">' + image(aug, 'aug', 'aug-tile mid') + '<span class="guide-card-title">' + escapeHTML(aug.name) + '</span>' + qualityTag(aug.level) + '</div>' +
      '<p class="guide-card-desc">' + escapeHTML(aug.desc) + '</p>' +
      '<div class="guide-card-foot"><span class="guide-card-stat">胜率 <b>' + percent(aug.wr) + '</b></span><span class="guide-card-stat">登场率 <b>' + percent(aug.pick) + '</b></span><span class="guide-card-stat">适配 <b>' + count(list.length) + '</b> 位</span><span class="guide-card-arrow" aria-hidden="true">' + icon('chevron-right-outline') + '</span></div>' +
      '</a>';
  }
  function guidesPage() {
    var page = document.getElementById('guidesPage');
    if (!page) return;
    var host = document.getElementById('guideGroups');
    var total = 0;
    host.innerHTML = GUIDE_GROUPS.map(function (group) {
      var list = group.ids.map(function (id) { return augments[id]; }).filter(Boolean).sort(function (a, b) { return b.pick - a.pick; });
      total += list.length;
      return '<section class="guide-group" aria-labelledby="guide-group-' + group.key + '">' +
        '<div class="guide-group-head"><h2 id="guide-group-' + group.key + '">' + escapeHTML(group.title) + '</h2><span class="guide-group-desc">' + escapeHTML(group.desc) + '</span><span class="guide-group-count">' + list.length + ' 个</span></div>' +
        '<div class="guide-grid">' + list.map(guideCardHTML).join('') + '</div></section>';
    }).join('');
    var totalEl = document.getElementById('guideCount');
    if (totalEl) totalEl.textContent = '共 ' + total + ' 个套路';
  }

  function guideDetailPage() {
    var page = document.getElementById('guideDetailPage');
    if (!page) return;
    var params = new URLSearchParams(location.hash.slice(1));
    var augId = Number(params.get('aug'));
    var aug = augments[augId];
    if (!aug || !guideGroupById[augId]) {
      augId = guideIds[0];
      aug = augments[augId];
    }
    var group = guideGroupById[augId];
    var headerHost = document.getElementById('guideHeader');
    var fitList = document.getElementById('guideFitList');
    var buildHost = document.getElementById('guideBuildBody');
    var search = document.getElementById('guideHeroSearch');
    if (!aug || !group) {
      headerHost.innerHTML = empty();
      fitList.innerHTML = empty();
      buildHost.innerHTML = empty();
      return;
    }
    document.title = aug.name + ' · 攻略 · 海克斯档案';
    headerHost.innerHTML = '<div class="guide-head-top"><div class="aug-head-main">' + image(aug, 'aug', 'aug-tile big') + '<div class="aug-head-copy"><p class="guide-kicker">特殊玩法 · ' + escapeHTML(group.title) + '</p><div class="aug-title-row"><h1>' + escapeHTML(aug.name) + '</h1>' + qualityTag(aug.level) + '</div><p class="aug-desc">' + escapeHTML(aug.desc) + '</p></div></div>' +
      '<div class="guide-head-actions"><a class="btn secondary sm" href="augment-detail.html#aug=' + aug.id + '">' + icon('database-outline') + '海克斯数据' + icon('chevron-right-outline') + '</a></div></div>' +
      '<div class="aug-stats guide-head-stats">' + stat('海克斯排名', '第 ' + displayRank(data.augments, aug, 'delta') + ' 名') + stat('胜率', percent(aug.wr)) + stat('胜率变化', delta(aug.delta) + '<small>百分点</small>') + stat('登场率', percent(aug.pick)) + stat('对局数', count(aug.games)) + '</div>';

    var pairs = guideHeroes(aug.id);
    var wantedHero = Number(params.get('hero'));
    var selectedId = pairs.some(function (pair) { return pair.id === wantedHero; }) ? wantedHero : (pairs[0] ? pairs[0].id : null);
    var state = { q: '', selectedId: selectedId };

    function markSelected() {
      Array.prototype.forEach.call(fitList.querySelectorAll('.fit-row'), function (row) {
        var button = row.querySelector('[data-select-hero]');
        var on = button && Number(button.getAttribute('data-select-hero')) === state.selectedId;
        row.classList.toggle('is-selected', !!on);
        if (button) button.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function renderFit() {
      var q = state.q.trim().toLowerCase();
      var list = pairs.filter(function (pair) {
        if (!q) return true;
        var hero = heroes[pair.id] || {};
        return ((hero.name || '') + ' ' + (hero.title || '')).toLowerCase().indexOf(q) >= 0;
      });
      var countEl = document.getElementById('guideFitCount');
      if (countEl) countEl.textContent = pairs.length ? '共 ' + list.length + ' 位' : '暂无数据';
      if (!pairs.length) {
        fitList.innerHTML = empty();
        return;
      }
      if (!list.length) {
        fitList.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">' + icon('search-outline') + '</span><strong>没有找到匹配的英雄</strong><p>换一个关键词试试。</p><button class="btn secondary sm" type="button" data-fit-clear>清除搜索</button></div>';
        return;
      }
      fitList.innerHTML = list.map(function (pair) {
        var hero = heroes[pair.id];
        var selected = pair.id === state.selectedId;
        return '<div class="fit-row' + (selected ? ' is-selected' : '') + '" role="listitem">' +
          '<button class="fit-select" type="button" data-select-hero="' + pair.id + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
            image(hero, 'champ', 'avatar') +
            '<span class="fit-copy"><strong>' + escapeHTML(hero.name) + '</strong><small>' + escapeHTML(hero.title || '') + '</small></span>' +
            '<span class="fit-metrics" title="搭配胜率 ' + percent(pair.wr) + ' · 胜率变化 ' + delta(pair.delta) + ' 百分点"><b>' + percent(pair.wr) + '</b><small class="' + (pair.delta > 0 ? 'is-pos' : '') + '">' + delta(pair.delta) + '</small></span>' +
          '</button>' +
          '<a class="fit-link" href="hero-detail.html#hero=' + pair.id + '" aria-label="查看' + escapeHTML(hero.name) + '的英雄详情" title="查看英雄详情">' + icon('chevron-right-outline') + '</a>' +
        '</div>';
      }).join('');
    }
    function guideBuildBlocks(extra) {
      var blocks = [
        ['核心三件套', equipmentRows(extra.cores, 'items', 3)],
        ['鞋子', equipmentRows(extra.shoes, null, 3)],
        ['单件装备', equipmentRows(extra.items, null, 3)],
        ['出门装备', equipmentRows(extra.starting, 'items', 3)],
        ['召唤师技能', equipmentRows(extra.spells, 'spells', 3)]
      ];
      return blocks.map(function (block) {
        return '<section class="guide-build-block"><h3 class="build-section-title">' + block[0] + '</h3>' + block[1] + '</section>';
      }).join('');
    }
    function renderBuild() {
      var pair = null;
      pairs.forEach(function (item) { if (item.id === state.selectedId) pair = item; });
      if (!pair) {
        buildHost.innerHTML = '<div class="empty-state"><strong>暂无数据</strong><p>这个海克斯暂无适配英雄的加点和出装数据。</p></div>';
        return;
      }
      var hero = heroes[pair.id];
      var extra = data.heroExtras[String(pair.id)] || {};
      var heroBase = 'hero-detail.html#hero=' + pair.id;
      buildHost.innerHTML =
        '<header class="guide-hero-head"><span class="hero-cell">' + image(hero, 'champ', 'avatar') + '<span class="hero-text"><span class="hero-name">' + escapeHTML(hero.name) + '</span><span class="hero-title-line">' + escapeHTML(hero.title || '') + ' · ' + escapeHTML((hero.roles || []).join(' / ')) + '</span></span></span>' +
          '<a class="btn secondary sm" href="' + heroBase + '">查看英雄详情' + icon('chevron-right-outline') + '</a></header>' +
        '<div class="guide-hero-stats">' + stat('搭配胜率', percent(pair.wr)) + stat('胜率变化', delta(pair.delta) + '<small>百分点</small>') + stat('登场率', percent(pair.pick)) + stat('对局数', count(pair.games)) + '</div>' +
        '<div class="guide-build-content">' +
          '<section class="guide-section"><div class="guide-section-head"><h2>技能加点</h2><span class="scope-tag">整体加点 · 未按海克斯区分</span></div>' +
            '<p class="guide-section-note">101 暂无按海克斯区分的技能加点。以下为 101 该英雄的整体加点。</p>' + skillRows(extra.skills) + '</section>' +
          '<section class="guide-section"><div class="guide-section-head"><h2>出装推荐</h2><span class="scope-tag">整体出装 · 未按海克斯区分</span></div>' +
            '<p class="guide-section-note">本页暂无按海克斯区分的出装。以下为 101 该英雄的整体出装。完整列表见<a class="link-btn" href="' + heroBase + '&amp;tab=build">英雄详情的「出装与加点」</a>。</p>' +
            '<div class="guide-build-grid">' + guideBuildBlocks(extra) + '</div></section>' +
        '</div>';
    }
    if (search) {
      search.value = '';
      search.oninput = function () { state.q = search.value || ''; renderFit(); };
      search.onkeydown = function (event) {
        if (event.key !== 'Escape') return;
        if (search.value) { search.value = ''; state.q = ''; renderFit(); }
        else search.blur();
      };
    }
    fitList.onclick = function (event) {
      var clear = event.target.closest('[data-fit-clear]');
      if (clear) {
        if (search) { search.value = ''; search.focus(); }
        state.q = '';
        renderFit();
        return;
      }
      var button = event.target.closest('[data-select-hero]');
      if (!button) return;
      var nextId = Number(button.getAttribute('data-select-hero'));
      if (!isFinite(nextId) || !nextId || nextId === state.selectedId) return;
      state.selectedId = nextId;
      markSelected();
      renderBuild();
      try { history.replaceState(null, '', '#aug=' + augId + '&hero=' + nextId); } catch (e) { /* noop */ }
    };
    renderFit();
    renderBuild();
    if (wantedHero && state.selectedId === wantedHero) {
      var activeRow = fitList.querySelector('.fit-row.is-selected');
      if (activeRow && activeRow.scrollIntoView) activeRow.scrollIntoView({ block: 'nearest' });
    }
  }

  function render() { heroPage(); augmentPage(); guidesPage(); guideDetailPage(); }
  document.addEventListener('DOMContentLoaded', render);
  window.addEventListener('hashchange', render);
})();
