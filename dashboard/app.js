(function () {
  'use strict';

  /* =========================================================================
     State
     ========================================================================= */
  const state = {
    query: '',
    category: '',
    chain: '',
    minTvl: '',
    preTokenOnly: true,
    sortKey: 'implied_value_usd',
    sortDir: 'desc',
    selected: null,
    view: 'pretoken', // 'pretoken' or 'launched'
  };

  const radar = window.RADAR;
  const preTokenRows = radar?.rows ?? [];
  const launchedRows = radar?.launched ?? [];

  /* =========================================================================
     Format helpers
     ========================================================================= */
  /** Add thousands separators manually (no locale). */
  function addCommas(numStr) {
    return numStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** Compact money: 1.2M, 3.4B, etc. with manual commas. */
  function fmtMoney(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e12) return '$' + addCommas((n / 1e12).toFixed(1)) + 'T';
    if (abs >= 1e9) return '$' + addCommas((n / 1e9).toFixed(1)) + 'B';
    if (abs >= 1e6) return '$' + addCommas((n / 1e6).toFixed(1)) + 'M';
    if (abs >= 1e3) return '$' + addCommas((n / 1e3).toFixed(1)) + 'K';
    return '$' + addCommas(Math.round(n).toString());
  }

  /** Signed percentage with one decimal. */
  function fmtPct(n) {
    if (n === null || n === undefined) return '—';
    const sign = n > 0 ? '+' : '';
    return sign + n.toFixed(1) + '%';
  }

  /** Age as "2.4 y" or "180 d". */
  function fmtAge(days) {
    if (days === null || days === undefined) return '—';
    if (days >= 365) return (days / 365).toFixed(1) + ' y';
    return days + ' d';
  }

  /** Whole number with thousands separators (manual). */
  function fmtInt(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return addCommas(Math.round(n).toString());
  }

  /** Chain tag element. */
  function chainTag(name) {
    const span = document.createElement('span');
    span.className = 'chain-tag';
    span.textContent = name;
    return span;
  }

  /* =========================================================================
     DOM references
     ========================================================================= */
  const els = {
    status: document.getElementById('status'),
    statProtocols: document.getElementById('stat-protocols'),
    statWatchlist: document.getElementById('stat-watchlist'),
    statHighest: document.getElementById('stat-highest'),
    statMedian: document.getElementById('stat-median'),
    search: document.getElementById('search'),
    filterCategory: document.getElementById('filter-category'),
    filterChain: document.getElementById('filter-chain'),
    filterTvl: document.getElementById('filter-tvl'),
    filterPretoken: document.getElementById('filter-pretoken'),
    sortSelect: document.getElementById('sort-select'),
    btnCsv: document.getElementById('btn-csv'),
    boardBody: document.getElementById('board-body'),
    drawer: document.getElementById('drawer'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    drawerClose: document.getElementById('drawer-close'),
    drawerTitle: document.getElementById('drawer-title'),
    drawerBadges: document.getElementById('drawer-badges'),
    drawerFactors: document.getElementById('drawer-factors'),
    drawerSteps: document.getElementById('drawer-steps'),
    footerSource: document.getElementById('footer-source'),
    footerDate: document.getElementById('footer-date'),
    filterChips: null, // created dynamically
    liveCount: null,   // created dynamically
    tabPretoken: document.getElementById('tab-pretoken'),
    tabLaunched: document.getElementById('tab-launched'),
    countPretoken: document.getElementById('count-pretoken'),
    countLaunched: document.getElementById('count-launched'),
    launchedNote: document.getElementById('launched-note'),
    toolbar: document.querySelector('.toolbar'),
  };

  /* =========================================================================
     Initialisation
     ========================================================================= */
  function init() {
    if (!radar) {
      renderMissingRadar();
      return;
    }
    buildFilterChips();
    buildLiveCount();
    populateSelects();
    bindEvents();
    updateViewCounts();
    restoreFromHash();
    renderAll();
  }

  function renderMissingRadar() {
    els.boardBody.innerHTML = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty-state';
    td.textContent = 'window.RADAR not found. Ensure data.js loads before app.js.';
    tr.appendChild(td);
    els.boardBody.appendChild(tr);
  }

  /* =========================================================================
     Select population
     ========================================================================= */
  function populateSelects() {
    const cats = new Set();
    const chains = new Set();
    const allRowsCombined = [...preTokenRows, ...launchedRows];
    for (const r of allRowsCombined) {
      if (r.category) cats.add(r.category);
      for (const c of r.chains) chains.add(c);
    }
    const sortedCats = Array.from(cats).sort();
    const sortedChains = Array.from(chains).sort();

    for (const cat of sortedCats) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      els.filterCategory.appendChild(opt);
    }
    for (const ch of sortedChains) {
      const opt = document.createElement('option');
      opt.value = ch;
      opt.textContent = ch;
      els.filterChain.appendChild(opt);
    }
  }

  /* =========================================================================
     Filter chips row
     ========================================================================= */
  function buildFilterChips() {
    const div = document.createElement('div');
    div.className = 'filter-chips';
    div.id = 'filter-chips';
    els.filterChips = div;
    if (els.toolbar) {
      els.toolbar.insertAdjacentElement('afterend', div);
    }
  }

  function renderFilterChips() {
    if (!els.filterChips) return;
    const chips = [];
    if (state.query) chips.push({ label: 'Search: "' + state.query + '"', key: 'query' });
    if (state.category) chips.push({ label: 'Category: ' + state.category, key: 'category' });
    if (state.chain) chips.push({ label: 'Chain: ' + state.chain, key: 'chain' });
    if (state.minTvl) chips.push({ label: 'Min TVL: $' + fmtMoney(Number(state.minTvl)), key: 'minTvl' });
    if (!state.preTokenOnly) chips.push({ label: 'Include token protocols', key: 'preTokenOnly' });

    els.filterChips.innerHTML = '';
    if (chips.length === 0) return;

    for (const chip of chips) {
      const span = document.createElement('span');
      span.className = 'filter-chip';
      const txt = document.createTextNode(chip.label);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Clear ' + chip.label);
      btn.textContent = '×';
      btn.addEventListener('click', () => clearFilter(chip.key));
      span.appendChild(txt);
      span.appendChild(btn);
      els.filterChips.appendChild(span);
    }

    const clearAll = document.createElement('span');
    clearAll.className = 'filter-chip';
    clearAll.textContent = 'Clear all';
    clearAll.style.cursor = 'pointer';
    clearAll.addEventListener('click', clearAllFilters);
    els.filterChips.appendChild(clearAll);
  }

  function clearFilter(key) {
    switch (key) {
      case 'query': state.query = ''; els.search.value = ''; break;
      case 'category': state.category = ''; els.filterCategory.value = ''; break;
      case 'chain': state.chain = ''; els.filterChain.value = ''; break;
      case 'minTvl': state.minTvl = ''; els.filterTvl.value = ''; break;
      case 'preTokenOnly': state.preTokenOnly = true; els.filterPretoken.checked = true; break;
    }
    state.selected = null; // close drawer on filter change
    closeDrawer();
    renderAll();
  }

  function clearAllFilters() {
    state.query = '';
    state.category = '';
    state.chain = '';
    state.minTvl = '';
    state.preTokenOnly = true;
    els.search.value = '';
    els.filterCategory.value = '';
    els.filterChain.value = '';
    els.filterTvl.value = '';
    els.filterPretoken.checked = true;
    state.selected = null;
    closeDrawer();
    renderAll();
  }

  /* =========================================================================
     Live count
     ========================================================================= */
  function buildLiveCount() {
    const div = document.createElement('div');
    div.className = 'live-count';
    div.style.cssText = 'margin: 8px 0; font-size: 12px; color: var(--text-muted);';
    div.id = 'live-count';
    els.liveCount = div;
    const boardWrap = document.querySelector('.board-wrap');
    boardWrap?.parentNode?.insertBefore(div, boardWrap);
  }

  function renderLiveCount(filtered, total) {
    if (els.liveCount) {
      els.liveCount.textContent = 'Showing ' + filtered.length + ' of ' + total + ' protocols';
    }
  }

  /* =========================================================================
     Event binding
     ========================================================================= */
  function bindEvents() {
    els.search.addEventListener('input', debounce(() => {
      state.query = els.search.value.trim().toLowerCase();
      state.selected = null;
      closeDrawer();
      renderAll();
    }, 120));

    els.filterCategory.addEventListener('change', () => {
      state.category = els.filterCategory.value;
      state.selected = null;
      closeDrawer();
      renderAll();
    });

    els.filterChain.addEventListener('change', () => {
      state.chain = els.filterChain.value;
      state.selected = null;
      closeDrawer();
      renderAll();
    });

    els.filterTvl.addEventListener('change', () => {
      state.minTvl = els.filterTvl.value;
      state.selected = null;
      closeDrawer();
      renderAll();
    });

    els.filterPretoken.addEventListener('change', () => {
      state.preTokenOnly = els.filterPretoken.checked;
      state.selected = null;
      closeDrawer();
      renderAll();
    });

    els.sortSelect.addEventListener('change', () => {
      const [key, dir] = els.sortSelect.value.split(':');
      state.sortKey = key;
      state.sortDir = dir;
      updateSortHeaders();
      renderTable();
    });

    els.btnCsv.addEventListener('click', downloadCsv);

    els.drawerClose.addEventListener('click', closeDrawer);
    els.drawerBackdrop.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });

    window.addEventListener('hashchange', () => {
      if (!els.drawer.classList.contains('open')) restoreFromHash();
    });

    // View toggle
    els.tabPretoken.addEventListener('click', () => setView('pretoken'));
    els.tabLaunched.addEventListener('click', () => setView('launched'));
  }

  function setView(view) {
    state.view = view;
    state.selected = null;
    closeDrawer();
    if (view === 'pretoken') {
      els.tabPretoken.classList.add('active');
      els.tabPretoken.setAttribute('aria-selected', 'true');
      els.tabLaunched.classList.remove('active');
      els.tabLaunched.setAttribute('aria-selected', 'false');
      els.launchedNote.style.display = 'none';
    } else {
      els.tabLaunched.classList.add('active');
      els.tabLaunched.setAttribute('aria-selected', 'true');
      els.tabPretoken.classList.remove('active');
      els.tabPretoken.setAttribute('aria-selected', 'false');
      els.launchedNote.style.display = 'block';
    }
    updateSortHeaders();
    renderTable();
  }

  function updateViewCounts() {
    if (els.countPretoken) els.countPretoken.textContent = preTokenRows.length;
    if (els.countLaunched) els.countLaunched.textContent = launchedRows.length;
  }

  /* =========================================================================
     Filter & sort pipeline
     ========================================================================= */
  function filterRows() {
    let rows = state.view === 'pretoken' ? preTokenRows : launchedRows;
    if (state.query) {
      rows = rows.filter(r =>
        r.name.toLowerCase().includes(state.query) ||
        r.slug.toLowerCase().includes(state.query) ||
        (r.category && r.category.toLowerCase().includes(state.query))
      );
    }
    if (state.category) {
      rows = rows.filter(r => r.category === state.category);
    }
    if (state.chain) {
      rows = rows.filter(r => r.chains.includes(state.chain));
    }
    if (state.minTvl) {
      const min = Number(state.minTvl);
      rows = rows.filter(r => r.tvl_usd >= min);
    }
    if (state.preTokenOnly && state.view === 'pretoken') {
      rows = rows.filter(r => !r.records_token);
    }
    return rows;
  }

  function sortRows(rows) {
    const key = state.sortKey;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    return rows.slice().sort((a, b) => {
      let av = a[key];
      let bv = b[key];
      if (key === 'name') {
        av = a.name.toLowerCase();
        bv = b.name.toLowerCase();
      } else if (key === 'chains') {
        av = a.chains.join(',');
        bv = b.chains.join(',');
      } else if (key === 'change_7d') {
        av = a.change_7d ?? -999;
        bv = b.change_7d ?? -999;
      } else if (key === 'age_days') {
        av = a.age_days ?? -1;
        bv = b.age_days ?? -1;
      }
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return a.slug.localeCompare(b.slug) * dir;
    });
  }

  function updateSortHeaders() {
    document.querySelectorAll('.board th[data-sort]').forEach(th => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      const [key, dir] = th.dataset.sort.split(':');
      if (key === state.sortKey && dir === state.sortDir) {
        th.classList.add(state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      }
    });
  }

  /* =========================================================================
     Table rendering
     ========================================================================= */
  function renderTable() {
    const filtered = filterRows();
    const sorted = sortRows(filtered);
    const totalRows = state.view === 'pretoken' ? preTokenRows.length : launchedRows.length;
    renderLiveCount(sorted, totalRows);

    // Show/hide rank column header based on view
    const rankHeader = document.querySelector('.board th[data-sort="rank:asc"]');
    if (rankHeader) {
      rankHeader.style.display = state.view === 'pretoken' ? '' : 'none';
    }

    els.boardBody.innerHTML = '';
    const frag = document.createDocumentFragment();

    if (sorted.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'empty-state';
      td.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>No protocols match your filters';
      tr.appendChild(td);
      frag.appendChild(tr);
    } else {
      for (let i = 0; i < sorted.length; i++) {
        frag.appendChild(buildRow(sorted[i], i));
      }
    }
    els.boardBody.appendChild(frag);
    updateRowSelection();
  }

  function buildRow(r, index) {
    const tr = document.createElement('tr');
    tr.dataset.slug = r.slug;
    tr.tabIndex = 0;
    tr.setAttribute('role', 'button');
    tr.setAttribute('aria-label', 'Open details for ' + r.name);

    // Rank (hidden in launched view)
    const tdRank = document.createElement('td');
    tdRank.className = 'rank' + (r.rank <= 3 ? ' top3' : '');
    if (state.view === 'launched') {
      tdRank.style.display = 'none';
    }
    tdRank.textContent = '#' + (state.view === 'pretoken' ? r.rank : index + 1);
    tr.appendChild(tdRank);

    // Protocol name + category
    const tdProto = document.createElement('td');
    tdProto.className = 'proto-cell';
    const nameDiv = document.createElement('div');
    nameDiv.className = 'proto-name';
    nameDiv.textContent = r.name;
    tdProto.appendChild(nameDiv);
    const catDiv = document.createElement('div');
    catDiv.className = 'proto-category';
    catDiv.style.display = 'flex';
    catDiv.style.alignItems = 'center';
    catDiv.style.gap = '6px';
    catDiv.style.flexWrap = 'wrap';
    if (r.category) {
      catDiv.textContent = r.category;
    }
    // Candidacy badge
    if (r.candidacy_reason) {
      const badge = document.createElement('span');
      badge.className = 'candidacy-badge';
      badge.textContent = r.candidacy_reason;
      badge.title = 'Implied value discounted: ' + r.candidacy_reason;
      catDiv.appendChild(badge);
    }
    // Watchlist chip
    if (r.watchlist) {
      const chip = document.createElement('span');
      chip.className = 'watchlist-chip';
      chip.textContent = 'WATCHLIST';
      chip.title = 'On watchlist';
      catDiv.appendChild(chip);
    }
    tdProto.appendChild(catDiv);
    tr.appendChild(tdProto);

    // Chains (max 3, then +N more)
    const tdChains = document.createElement('td');
    tdChains.className = 'chains';
    const chainsToShow = r.chains.slice(0, 3);
    for (const ch of chainsToShow) tdChains.appendChild(chainTag(ch));
    if (r.chains.length > 3) {
      const more = document.createElement('span');
      more.className = 'chain-tag more';
      more.textContent = '+' + (r.chains.length - 3) + ' more';
      tdChains.appendChild(more);
    }
    tr.appendChild(tdChains);

    // TVL
    const tdTvl = document.createElement('td');
    tdTvl.className = 'tvl';
    tdTvl.textContent = fmtMoney(r.tvl_usd);
    tr.appendChild(tdTvl);

    // 7d change
    const tdChange = document.createElement('td');
    const changeEl = document.createElement('span');
    changeEl.className = 'change';
    if (r.change_7d === null) {
      changeEl.classList.add('unreported');
      changeEl.textContent = '—';
    } else if (r.change_7d > 0.5) {
      changeEl.classList.add('positive');
      changeEl.textContent = fmtPct(r.change_7d);
    } else if (r.change_7d < -0.5) {
      changeEl.classList.add('negative');
      changeEl.textContent = fmtPct(r.change_7d);
    } else {
      changeEl.classList.add('neutral');
      changeEl.textContent = fmtPct(r.change_7d);
    }
    tdChange.appendChild(changeEl);
    tr.appendChild(tdChange);

    // Implied value
    const tdImplied = document.createElement('td');
    tdImplied.className = 'implied-value';
    tdImplied.textContent = fmtMoney(r.implied_value_usd);
    tr.appendChild(tdImplied);

    // Farm cost
    const tdCost = document.createElement('td');
    tdCost.className = 'farm-cost' + (r.plan_cost_usd ? ' has-cost' : '');
    tdCost.textContent = r.plan_cost_usd ? fmtMoney(r.plan_cost_usd) + ' • ' + r.plan_minutes + ' min' : '—';
    tr.appendChild(tdCost);

    // Click / Enter to open drawer
    tr.addEventListener('click', () => openDrawer(r.slug));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openDrawer(r.slug); });

    return tr;
  }

  function updateRowSelection() {
    document.querySelectorAll('#board-body tr[data-slug]').forEach(tr => {
      const selected = tr.dataset.slug === state.selected;
      tr.classList.toggle('selected', selected);
      tr.setAttribute('aria-selected', selected);
    });
  }

  /* =========================================================================
     Drawer
     ========================================================================= */
  function openDrawer(slug) {
    const row = [...preTokenRows, ...launchedRows].find(r => r.slug === slug);
    if (!row) return;
    state.selected = slug;
    renderDrawer(row);
    els.drawer.classList.add('open');
    els.drawerBackdrop.classList.add('open');
    els.drawerBackdrop.setAttribute('aria-hidden', 'false');
    els.drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    location.hash = slug;
    updateRowSelection();
    els.drawerClose.focus();
  }

  function closeDrawer() {
    if (!els.drawer.classList.contains('open')) return;
    state.selected = null;
    els.drawer.classList.remove('open');
    els.drawerBackdrop.classList.remove('open');
    els.drawerBackdrop.setAttribute('aria-hidden', 'true');
    els.drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    history.replaceState(null, '', location.pathname + location.search);
    updateRowSelection();
  }

  function restoreFromHash() {
    const slug = location.hash.slice(1);
    if (slug && allRows.some(r => r.slug === slug)) {
      openDrawer(slug);
    }
  }

  function renderDrawer(row) {
    // Title
    els.drawerTitle.textContent = row.name + (row.category ? ' — ' + row.category : '');

    // Badges
    els.drawerBadges.innerHTML = '';
    els.drawerBadges.appendChild(makeBadge(row.growth_band));
    if (row.age_days !== null) {
      const ageBadge = document.createElement('span');
      ageBadge.className = 'badge';
      ageBadge.textContent = fmtAge(row.age_days);
      els.drawerBadges.appendChild(ageBadge);
    }
    if (row.watchlist) {
      els.drawerBadges.appendChild(makeBadge('watchlist'));
    }
    els.drawerBadges.appendChild(makeBadge(row.records_token ? 'has-token' : 'pretoken'));

    // Factors
    els.drawerFactors.innerHTML = '';
    const factorWrap = document.createElement('div');
    factorWrap.className = 'factor-grid';

    addFactor(factorWrap, 'TVL', fmtMoney(row.tvl_usd), '');
    addFactor(factorWrap, '7d change', row.change_7d === null ? 'unreported' : fmtPct(row.change_7d), row.change_7d > 0 ? 'teal' : row.change_7d < 0 ? '' : '');
    addFactor(factorWrap, 'Age', row.age_days === null ? 'unknown' : fmtAge(row.age_days), '');
    addFactor(factorWrap, 'Implied value', fmtMoney(row.implied_value_usd), 'amber');

    // Candidacy factor
    let candidacyText = '';
    let candidacyClass = '';
    if (row.candidacy_reason) {
      candidacyText = row.candidacy_reason + ' — implied value discounted (token for it already trades)';
      candidacyClass = 'amber';
    } else {
      candidacyText = 'candidate: records no token and is not a wrapped, staked or bridged product';
      candidacyClass = 'teal';
    }
    addFactor(factorWrap, 'Candidacy', candidacyText, candidacyClass);

    const explanation = document.createElement('p');
    explanation.style.cssText = 'margin-top: 12px; font-size: 12px; color: var(--text-muted); line-height: 1.6;';
    explanation.textContent = 'Implied value starts from ' + (row.category ? 'a ' + row.category.toLowerCase() + ' ' : '') + 'TVL base, scaled by ' + fmtPct(row.change_7d ?? 0) + ' weekly growth and ' + (row.age_days === null ? 'no age data' : fmtAge(row.age_days) + ' track record') + '.';
    factorWrap.appendChild(explanation);
    els.drawerFactors.appendChild(factorWrap);

    // Farm steps
    els.drawerSteps.innerHTML = '';
    const stepsHeader = document.createElement('h3');
    stepsHeader.textContent = 'Farm plan (' + row.farm_steps.length + ' steps, ~$' + row.plan_cost_usd + ' gas, ~' + row.plan_minutes + ' min)';
    els.drawerSteps.appendChild(stepsHeader);

    const ol = document.createElement('ol');
    ol.className = 'steps-list';
    for (let i = 0; i < row.farm_steps.length; i++) {
      const li = document.createElement('li');
      // Parse "Action: Detail" format
      const stepText = row.farm_steps[i];
      const colonIdx = stepText.indexOf(': ');
      const action = colonIdx > 0 ? stepText.slice(0, colonIdx) : stepText;
      const detail = colonIdx > 0 ? stepText.slice(colonIdx + 2) : '';

      const actionDiv = document.createElement('div');
      actionDiv.className = 'step-action';
      actionDiv.textContent = action;
      li.appendChild(actionDiv);

      const detailDiv = document.createElement('div');
      detailDiv.className = 'step-detail';
      detailDiv.textContent = detail;
      li.appendChild(detailDiv);

      const meta = document.createElement('div');
      meta.className = 'step-meta';
      // Note: we don't have per-step cost/risk in BoardRow, so show plan totals
      if (i === 0 && row.plan_cost_usd) {
        const costPill = document.createElement('span');
        costPill.className = 'step-pill cost';
        costPill.textContent = '$' + fmtMoney(row.plan_cost_usd) + ' gas';
        meta.appendChild(costPill);
      }
      if (i === 0) {
        const timePill = document.createElement('span');
        timePill.className = 'step-pill time';
        timePill.textContent = row.plan_minutes + ' min total';
        meta.appendChild(timePill);
      }
      li.appendChild(meta);
      ol.appendChild(li);
    }
    els.drawerSteps.appendChild(ol);
  }

  function makeBadge(type) {
    const span = document.createElement('span');
    span.className = 'badge badge-' + type;
    const labels = {
      surging: 'Surging',
      growing: 'Growing',
      flat: 'Flat',
      slipping: 'Slipping',
      unreported: 'Unreported',
      watchlist: 'Watchlist',
      pretoken: 'Pre-token',
      'has-token': 'Has token',
    };
    span.textContent = labels[type] || type;
    return span;
  }

  function addFactor(grid, label, value, extraClass) {
    const item = document.createElement('div');
    item.className = 'factor-item';
    const lbl = document.createElement('div');
    lbl.className = 'factor-label';
    lbl.textContent = label;
    const val = document.createElement('div');
    val.className = 'factor-value' + (extraClass ? ' ' + extraClass : '');
    val.textContent = value;
    item.appendChild(lbl);
    item.appendChild(val);
    grid.appendChild(item);
  }

  /* =========================================================================
     CSV download
     ========================================================================= */
  function downloadCsv() {
    const filtered = sortRows(filterRows());
    const headers = ['rank', 'slug', 'name', 'category', 'tvl_usd', 'change_7d', 'implied_value_usd'];
    const rows = filtered.map(r => [
      r.rank,
      r.slug,
      '"' + r.name.replace(/"/g, '""') + '"',
      '"' + (r.category || '').replace(/"/g, '""') + '"',
      r.tvl_usd,
      r.change_7d ?? '',
      r.implied_value_usd,
    ].join(','));
    const csv = [headers.join(','), ...rows].join('\n') + '\n';

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'token-radar.csv';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* =========================================================================
     Stat strip & footer
     ========================================================================= */
  function renderStats() {
    if (!radar?.stats) return;
    const s = radar.stats;
    els.statProtocols.textContent = fmtInt(s.protocols);
    els.statWatchlist.textContent = fmtInt(s.watchlist);
    const allRowsCombined = [...preTokenRows, ...launchedRows];
    const highest = allRowsCombined.length ? Math.max(...allRowsCombined.map(r => r.implied_value_usd)) : 0;
    els.statHighest.textContent = fmtMoney(highest);
    els.statHighest.classList.add('amber');
    els.statMedian.textContent = fmtMoney(s.medianImpliedUsd);
  }

  function renderStatus() {
    if (!radar) return;
    els.status.textContent = 'Snapshot: ' + radar.asOf + ' • ' + preTokenRows.length + ' pre-token protocols • ' + radar.watchlistCount + ' on watchlist';
    els.footerSource.textContent = 'Data source: ' + radar.source;
    els.footerDate.textContent = 'Snapshot: ' + radar.asOf;
  }

  /* =========================================================================
     Main render
     ========================================================================= */
  function renderAll() {
    renderStats();
    renderStatus();
    updateViewCounts();
    renderFilterChips();
    updateSortHeaders();
    renderTable();
  }

  /* =========================================================================
     Utility
     ========================================================================= */
  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  /* =========================================================================
     Boot
     ========================================================================= */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();