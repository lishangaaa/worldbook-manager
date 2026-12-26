
  // ============================================================
  // 列表渲染（虚拟滚动）
  // ============================================================

  function countNormalEntries(list) {
    let n = 0;
    for (const raw of asArray(list)) {
      if (!isBindingRaw(raw)) n++;
    }
    return n;
  }

  function renderBookOptions() {
    const sel = q('#wbm-book-select');
    if (!sel) return;
    sel.innerHTML = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = S.bookNames.length ? '选择世界书…' : '没有世界书';
    sel.appendChild(ph);
    for (const name of S.bookNames) {
      const opt = document.createElement('option');
      opt.value = name;
      const c = countsCache.get(name);
      opt.textContent = c == null ? name : `${name}（${c} 条）`;
      sel.appendChild(opt);
    }
    sel.value = S.currentBook && S.bookNames.includes(S.currentBook) ? S.currentBook : '';
  }

  function updateBookCountUI(name) {
    if (!S.root) return;
    const sel = q('#wbm-book-select');
    if (sel) {
      for (const opt of Array.from(sel.options)) {
        if (opt.value === name) {
          const c = countsCache.get(name);
          opt.textContent = c == null ? name : `${name}（${c} 条）`;
          break;
        }
      }
    }
    qa('#wbm-book-list .wbm-book').forEach((row) => {
      if (row.dataset.book !== name) return;
      const meta = row.querySelector('[data-book-count]');
      if (meta) {
        const c = countsCache.get(name);
        meta.textContent = c == null ? '' : `${c} 条`;
      }
    });
  }

  async function loadCountsInBackground(root) {
    const pending = S.bookNames.filter((n) => !countsCache.has(n));
    if (!pending.length) return;
    const worker = async () => {
      while (pending.length && S.root === root) {
        const name = pending.shift();
        let count = null;
        try {
          count = countNormalEntries(await WB.get(name));
        } catch (e) {
          count = null;
        }
        if (S.root !== root) break;
        // 读取期间该世界书可能已被删除或被打开（打开时 reloadBook 已写入最新计数）
        if (!S.bookNames.includes(name)) {
          countsCache.delete(name);
        } else if (S.currentBook !== name) {
          countsCache.set(name, count);
        }
        updateBookCountUI(name);
        saveCountsCache();
        await sleep(0);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (S.root === root && S.tab === 'books') renderBookList();
  }

  function passesQuickFilter(v, qf) {
    switch (qf) {
      case 'enabled': return v.enabled;
      case 'disabled': return !v.enabled;
      case 'constant': return v.type === 'constant';
      case 'empty-content': return !String(v.content || '').trim();
      case 'empty-keys': return v.type === 'selective' && v.keys.length === 0;
      case 'duplicate': return S.dupUids.has(v.uid);
      default: return true;
    }
  }

  function computeDuplicates() {
    const map = new Map();
    for (const v of S.viewEntries) {
      const c = String(v.content || '').trim();
      if (!c) continue;
      if (!map.has(c)) map.set(c, []);
      map.get(c).push(v.uid);
    }
    S.dupUids = new Set();
    S.dupGroupCount = 0;
    for (const uids of map.values()) {
      if (uids.length > 1) {
        S.dupGroupCount++;
        uids.forEach((u) => S.dupUids.add(u));
      }
    }
  }

  function applyFilters(opts) {
    const o = opts || {};
    const kw = S.search.trim().toLowerCase();
    const qf = S.quickFilter;
    S.filtered = S.viewEntries.filter((v) => {
      if (!passesQuickFilter(v, qf)) return false;
      if (kw) {
        if (!v._search) v._search = entrySearchText(v);
        if (!v._search.includes(kw)) return false;
      }
      return true;
    });
    renderEntryList(o);
    updateEntryUI();
  }

  // ---------- 虚拟滚动核心 ----------

  function getRowHeight(uid) {
    const h = S.heights.get(uid);
    return (typeof h === 'number' && h > 0) ? h : S.avgHeight;
  }

  function rebuildOffsets() {
    const n = S.filtered.length;
    const offsets = new Array(n + 1);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      offsets[i] = acc;
      acc += getRowHeight(S.filtered[i].uid);
    }
    offsets[n] = acc;
    S.offsets = offsets;
    S.totalHeight = acc;
    S.metricsDirty = false;
  }

  // 二分查找 y 所在的行下标（offsets 为各行起始偏移）
  function findIndexAtOffset(offsets, y) {
    const n = offsets.length - 1;
    if (n <= 0) return 0;
    if (y <= 0) return 0;
    if (y >= offsets[n]) return n - 1;
    let lo = 0;
    let hi = n - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (offsets[mid] <= y) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  function computeVirtualWindow() {
    const list = q('#wbm-entry-list');
    const n = S.filtered.length;
    if (!n) return null;
    if (S.metricsDirty || !S.offsets || S.offsets.length !== n + 1) rebuildOffsets();
    const viewport = Math.max(160, (list && list.clientHeight) || 560);
    const scrollTop = Math.max(0, (list && list.scrollTop) || 0);
    const topY = Math.max(0, scrollTop - VIRTUAL_OVERSCAN);
    const bottomY = scrollTop + viewport + VIRTUAL_OVERSCAN;
    let start = findIndexAtOffset(S.offsets, topY);
    let end = findIndexAtOffset(S.offsets, bottomY) + 1;
    if (end - start < MIN_WINDOW_ROWS) end = Math.min(n, start + MIN_WINDOW_ROWS);
    if (end > n) end = n;
    if (start >= n) start = Math.max(0, n - 1);
    if (start >= end) end = Math.min(n, start + 1);
    return {
      start,
      end,
      topPad: S.offsets[start],
      bottomPad: S.offsets[n] - S.offsets[end],
    };
  }

  function renderVirtual(force) {
    if (S.loading || S.loadError || !S.currentBook) return;
    const list = q('#wbm-entry-list');
    if (!list) return;
    const rowsEl = list.querySelector('#wbm-rows');
    const topPadEl = list.querySelector('#wbm-vpad-top');
    const bottomPadEl = list.querySelector('#wbm-vpad-bottom');
    if (!rowsEl || !topPadEl || !bottomPadEl) return;
    const w = computeVirtualWindow();
    if (!w) return;
    if (!force && S.win.start === w.start && S.win.end === w.end &&
      Math.abs(S.win.topPad - w.topPad) < 0.5 && Math.abs(S.win.bottomPad - w.bottomPad) < 0.5) {
      return;
    }
    let html = '';
    for (let i = w.start; i < w.end; i++) html += entryBlockHtml(S.filtered[i]);
    rowsEl.innerHTML = html;
    topPadEl.style.height = w.topPad + 'px';
    bottomPadEl.style.height = w.bottomPad + 'px';
    S.win = { start: w.start, end: w.end, topPad: w.topPad, bottomPad: w.bottomPad };
    measureRenderedRows();
  }

  // 测量当前窗口内各行的真实高度，更新高度缓存与上下占位
  function measureRenderedRows() {
    const list = q('#wbm-entry-list');
    if (!list) return;
    const els = list.querySelectorAll('#wbm-rows .wbm-entry');
    if (!els.length) return;
    let changed = false;
    let sum = 0;
    let cnt = 0;
    for (const el of els) {
      const h = el.getBoundingClientRect().height;
      if (!(h > 0)) continue; // 无布局环境（如测试 DOM）时保持估算值
      const uid = Number(el.dataset.uid);
      const old = S.heights.get(uid);
      if (old == null || Math.abs(old - h) > 0.5) {
        S.heights.set(uid, h);
        changed = true;
      }
      sum += h;
      cnt++;
    }
    if (!cnt) return;
    // 仅在首次拿到真实高度时校准平均行高，避免滚动过程中反复变化导致跳动
    if (!S.avgCalibrated) {
      const avg = sum / cnt;
      if (avg > 20 && avg < 600) {
        S.avgHeight = avg;
        S.avgCalibrated = true;
        changed = true;
      }
    }
    if (!changed) return;
    S.metricsDirty = true;
    const w = computeVirtualWindow();
    if (!w) return;
    const topPadEl = list.querySelector('#wbm-vpad-top');
    const bottomPadEl = list.querySelector('#wbm-vpad-bottom');
    if (topPadEl) topPadEl.style.height = w.topPad + 'px';
    if (bottomPadEl) bottomPadEl.style.height = w.bottomPad + 'px';
    if (w.start !== S.win.start || w.end !== S.win.end) {
      renderVirtual(true);
      return;
    }
    S.win.topPad = w.topPad;
    S.win.bottomPad = w.bottomPad;
  }

  // 滚动时用 rAF 更新窗口；同时挂一个定时器兜底（页面被隐藏/节流时 rAF 可能不触发）
  function onEntryListScroll() {
    if (S.scrollPending) return;
    S.scrollPending = true;
    const run = () => {
      if (!S.scrollPending) return;
      S.scrollPending = false;
      if (!S.root || S.loading || S.loadError) return;
      renderVirtual(false);
    };
    requestRaf(run);
    setTimeout(run, 60);
  }

  function setupListObservers(root) {
    const list = root.querySelector('#wbm-entry-list');
    if (!list) return;
    try {
      if (typeof ResizeObserver === 'function') {
        S.resizeObs = new ResizeObserver(() => {
          if (S.root === root && !S.loading && !S.loadError) renderVirtual(true);
        });
        S.resizeObs.observe(list);
        return;
      }
    } catch (e) { /* fall through */ }
    S.winResizeHandler = () => {
      if (S.root === root && !S.loading && !S.loadError) renderVirtual(true);
    };
    try { window.addEventListener('resize', S.winResizeHandler); } catch (e) {}
  }

  function renderEntryList(opts) {
    const o = opts || {};
    const list = q('#wbm-entry-list');
    if (!list) return;
    S.win = { start: -1, end: -1, topPad: -1, bottomPad: -1 };
    if (S.loading) {
      list.innerHTML = loadingListHtml('正在加载条目…');
      return;
    }
    if (!S.currentBook) {
      list.innerHTML = emptyListHtml('请先在上方选择一个世界书', { showIcon: false });
      return;
    }
    if (S.loadError) {
      list.innerHTML = emptyListHtml('加载失败：' + S.loadError, {
        showIcon: false,
        actionLabel: '重试',
        actionAttrs: 'data-retry-load',
      });
      return;
    }
    if (!S.viewEntries.length) {
      list.innerHTML = emptyListHtml('这本世界书还没有条目');
      return;
    }
    if (!S.filtered.length) {
      list.innerHTML = emptyListHtml('没有符合条件的条目', { showIcon: false });
      return;
    }
    list.innerHTML = '<div class="wbm-vpad" id="wbm-vpad-top"></div><div id="wbm-rows" role="presentation"></div><div class="wbm-vpad" id="wbm-vpad-bottom"></div>';
    S.metricsDirty = true;
    const targetScroll = o.keepScroll ? Math.max(0, o.scrollTop || 0) : 0;
    // 先把上下占位块撑起来（内容总高度恢复），再设置 scrollTop；
    // 否则此处 scrollHeight 仍等于视口高度，scrollTop 会被浏览器钳回 0，保位失效
    try { list.scrollTop = 0; } catch (e) {}
    renderVirtual(true);
    if (targetScroll > 0) {
      try { list.scrollTop = targetScroll; } catch (e) {}
      renderVirtual(true);
    }
  }

  // 键盘导航：把指定下标条目滚入视口并聚焦
  function focusEntryByIndex(idx) {
    const list = q('#wbm-entry-list');
    if (!list || !S.filtered.length) return;
    const i = Math.max(0, Math.min(S.filtered.length - 1, idx));
    const v = S.filtered[i];
    if (!v) return;
    if (S.metricsDirty) rebuildOffsets();
    const viewport = Math.max(160, list.clientHeight || 560);
    const top = S.offsets[i] || 0;
    const h = getRowHeight(v.uid);
    const curTop = list.scrollTop || 0;
    if (top < curTop + 4) list.scrollTop = Math.max(0, top - 4);
    else if (top + h > curTop + viewport - 4) list.scrollTop = Math.max(0, top + h - viewport + 4);
    renderVirtual(true);
    const row = list.querySelector(`.wbm-entry[data-uid="${v.uid}"] .wbm-row`);
    if (row && typeof row.focus === 'function') {
      try { row.focus({ preventScroll: true }); } catch (e) { try { row.focus(); } catch (x) {} }
    }
    announce((v.name || '未命名条目') + '，共 ' + S.filtered.length + ' 条，第 ' + (i + 1) + ' 条');
  }

  // ---------- 界面状态同步 ----------

  function announce(text) {
    const el = q('#wbm-live');
    if (el) el.textContent = String(text || '');
  }

  function updateEntryUI() {
    if (!S.root) return;
    const total = S.viewEntries.length;
    const matched = S.filtered.length;
    const stat = q('#wbm-entry-stat');
    if (stat) {
      if (!S.currentBook) stat.textContent = '';
      else if (S.loading) stat.textContent = '加载中…';
      else if (S.loadError) stat.textContent = '加载失败';
      else if (S.search.trim() || S.quickFilter !== 'all') stat.textContent = `匹配 ${matched} / 共 ${total} 条`;
      else stat.textContent = `共 ${total} 条`;
    }
    const hasBook = !!S.currentBook && !S.loading && !S.loadError;
    const selCount = S.selected.size;
    const info = q('#wbm-sel-info');
    if (info) {
      if (S.busy) {
        info.textContent = S.busyText || '处理中…';
        info.classList.add('is-active');
      } else if (selCount) {
        info.textContent = `已选中 ${selCount} 个条目`;
        info.classList.add('is-active');
      } else {
        info.textContent = hasBook ? '未选中条目' : '';
        info.classList.remove('is-active');
      }
    }
    qa('[data-entry-act]').forEach((btn) => {
      btn.disabled = S.busy || !hasBook || selCount === 0;
      const act = btn.dataset.entryAct;
      if (act === 'keywords' || act === 'group' || act === 'replace') {
        btn.classList.toggle('wbm-btn-active', S.drawer === act);
      }
    });
    qa('[data-sel-count]').forEach((el) => { el.textContent = String(selCount); });
    const undoBtn = q('#wbm-undo');
    if (undoBtn) {
      const stack = undoStacks.get(S.currentBook) || [];
      undoBtn.hidden = S.busy || !stack.length;
      undoBtn.title = stack.length ? '撤销上一步：' + stack[stack.length - 1].label : '撤销上一步';
    }
  }

  function updateBookUI() {
    if (!S.root) return;
    const total = S.bookNames.length;
    const stat = q('#wbm-book-stat');
    if (stat) {
      if (!total) stat.textContent = '';
      else if (S.bookSearch.trim() || S.bookFilter !== 'all') stat.textContent = `显示 ${S.filteredBooks.length} / 共 ${total} 本`;
      else stat.textContent = `共 ${total} 本`;
    }
    const selCount = S.bookNames.filter((n) => S.bookSelected.has(n)).length;
    const info = q('#wbm-book-sel-info');
    if (info) {
      if (S.busy) {
        info.textContent = S.busyText || '处理中…';
        info.classList.add('is-active');
      } else if (selCount) {
        info.textContent = `已选中 ${selCount} 本世界书`;
        info.classList.add('is-active');
      } else {
        info.textContent = '未选中世界书';
        info.classList.remove('is-active');
      }
    }
    const delBtn = q('[data-book-act="delete"]');
    if (delBtn) delBtn.disabled = S.busy || selCount === 0;
    qa('#wbm-book-list .wbm-book').forEach((el) => {
      const sel = S.bookSelected.has(el.dataset.book);
      el.classList.toggle('is-selected', sel);
      const cb = el.querySelector('[data-book-check]');
      if (cb) cb.checked = sel;
      const row = el.querySelector('.wbm-row');
      if (row) row.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
  }

  function renderBookList() {
    const list = q('#wbm-book-list');
    if (!list) return;
    for (const n of Array.from(S.bookSelected)) {
      if (!S.bookNames.includes(n)) S.bookSelected.delete(n);
    }
    if (!S.bookNames.length) {
      list.innerHTML = emptyListHtml('还没有任何世界书', { showIcon: false });
      S.filteredBooks = [];
      updateBookUI();
      return;
    }
    const kw = S.bookSearch.trim().toLowerCase();
    S.filteredBooks = S.bookNames.filter((name) => {
      if (kw && !name.toLowerCase().includes(kw)) return false;
      const b = S.bindings.get(name) || { global: false, chat: false, chars: new Map() };
      const bound = b.global || b.chat || b.chars.size > 0;
      switch (S.bookFilter) {
        case 'bound': return bound;
        case 'unbound': return !bound;
        case 'global': return b.global;
        case 'chat': return b.chat;
        case 'char': return b.chars.size > 0;
        default: return true;
      }
    });
    if (!S.filteredBooks.length) {
      list.innerHTML = emptyListHtml('没有符合条件的世界书', { showIcon: false });
      updateBookUI();
      return;
    }
    list.innerHTML = S.filteredBooks.map(bookRowHtml).join('');
    updateBookUI();
  }

  function syncEntrySelectionUI() {
    qa('#wbm-entry-list .wbm-entry').forEach((el) => {
      const uid = Number(el.dataset.uid);
      const sel = S.selected.has(uid);
      el.classList.toggle('is-selected', sel);
      const cb = el.querySelector('[data-check]');
      if (cb) cb.checked = sel;
      const row = el.querySelector('.wbm-row');
      if (row) row.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
  }

  function syncBookSelectionUI() {
    qa('#wbm-book-list .wbm-book').forEach((el) => {
      const sel = S.bookSelected.has(el.dataset.book);
      el.classList.toggle('is-selected', sel);
      const cb = el.querySelector('[data-book-check]');
      if (cb) cb.checked = sel;
    });
  }

  function toggleEntrySelection(uid) {
    if (S.selected.has(uid)) S.selected.delete(uid);
    else S.selected.add(uid);
    const el = q(`#wbm-entry-list .wbm-entry[data-uid="${uid}"]`);
    if (el) {
      const on = S.selected.has(uid);
      el.classList.toggle('is-selected', on);
      const cb = el.querySelector('[data-check]');
      if (cb) cb.checked = on;
      const row = el.querySelector('.wbm-row');
      if (row) row.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    updateEntryUI();
  }

  function toggleExpand(uid) {
    const list = q('#wbm-entry-list');
    const v = S.viewMap.get(uid);
    if (!list || !v) return;
    const el = list.querySelector(`.wbm-entry[data-uid="${uid}"]`);
    const open = !S.expanded.has(uid);
    if (open) S.expanded.add(uid);
    else S.expanded.delete(uid);
    if (!el) {
      renderVirtual(true);
      return;
    }
    el.classList.toggle('is-open', open);
    let detail = el.querySelector('.wbm-detail');
    if (open) {
      if (!detail) {
        detail = document.createElement('div');
        detail.className = 'wbm-detail';
        detail.innerHTML = detailHtml(v);
        el.appendChild(detail);
      }
    } else if (detail) {
      detail.remove();
    }
    S.heights.delete(uid);
    S.metricsDirty = true;
    measureRenderedRows();
  }

  function applyQuickSelect(kind) {
    if (!S.currentBook || S.loading || S.loadError) return;
    if (kind === 'none') S.selected.clear();
    else if (kind === 'all') S.filtered.forEach((v) => S.selected.add(v.uid));
    else if (kind === 'invert') {
      S.filtered.forEach((v) => {
        if (S.selected.has(v.uid)) S.selected.delete(v.uid);
        else S.selected.add(v.uid);
      });
    }
    syncEntrySelectionUI();
    updateEntryUI();
    announce('已选中 ' + S.selected.size + ' 个条目');
  }

  function applyBookQuick(kind) {
    if (kind === 'none') S.bookSelected.clear();
    else if (kind === 'all') S.filteredBooks.forEach((n) => S.bookSelected.add(n));
    else if (kind === 'invert') {
      S.filteredBooks.forEach((n) => {
        if (S.bookSelected.has(n)) S.bookSelected.delete(n);
        else S.bookSelected.add(n);
      });
    }
    syncBookSelectionUI();
    updateBookUI();
    announce('已选中 ' + S.bookSelected.size + ' 本世界书');
  }

  function toggleBookSelection(name) {
    if (S.bookSelected.has(name)) S.bookSelected.delete(name);
    else S.bookSelected.add(name);
    syncBookSelectionUI();
    updateBookUI();
  }

  // ============================================================
  // 切换世界书 / 重新加载
  // ============================================================

  async function selectBook(name) {
    if (S.busy) {
      const sel = q('#wbm-book-select');
      if (sel) sel.value = S.currentBook || '';
      notify('warning', '正在处理中，请稍候');
      return;
    }
    name = name || '';
    S.currentBook = name;
    S.selected.clear();
    S.expanded.clear();
    S.search = '';
    S.quickFilter = 'all';
    S.loadError = '';
    S.heights = new Map();
    S.avgHeight = DEFAULT_AVG_HEIGHT;
    S.avgCalibrated = false;
    S.metricsDirty = true;
    const searchInput = q('#wbm-search');
    if (searchInput) searchInput.value = '';
    const qf = q('#wbm-quick-filter');
    if (qf) qf.value = 'all';
    closeDrawer();
    const sel = q('#wbm-book-select');
    if (sel) sel.value = name;
    savePrefs({ book: name, tab: S.tab });
    if (!name) {
      S.rawAll = [];
      S.rawEntries = [];
      S.hasBindingEntry = false;
      S.viewEntries = [];
      S.viewMap = new Map();
      S.filtered = [];
      S.dupUids = new Set();
      S.loading = false;
      renderEntryList();
      updateEntryUI();
      return;
    }
    await reloadBook();
  }

  async function reloadBook(opts) {
    const o = opts || {};
    const preserve = !!o.preserveScroll;
    const book = S.currentBook;
    if (!book) return;
    const list = q('#wbm-entry-list');
    const prevScroll = preserve && list ? (list.scrollTop || 0) : 0;
    const token = ++S.loadToken;
    S.loading = true;
    S.loadError = '';
    if (!preserve) renderEntryList();
    updateEntryUI();
    try {
      const raw = await WB.get(book);
      if (token !== S.loadToken) return;
      S.rawAll = asArray(raw);
      S.rawEntries = S.rawAll.filter((r) => !isBindingRaw(r));
      S.hasBindingEntry = S.rawAll.length !== S.rawEntries.length;
      S.viewEntries = S.rawEntries.map(normalizeEntry);
      S.viewMap = new Map(S.viewEntries.map((v) => [v.uid, v]));
      const exists = new Set(S.viewEntries.map((v) => v.uid));
      for (const u of Array.from(S.selected)) if (!exists.has(u)) S.selected.delete(u);
      for (const u of Array.from(S.expanded)) if (!exists.has(u)) S.expanded.delete(u);
      computeDuplicates();
      countsCache.set(book, S.viewEntries.length);
      saveCountsCache();
      if (!preserve) {
        S.heights = new Map();
        S.avgHeight = DEFAULT_AVG_HEIGHT;
        S.avgCalibrated = false;
      }
      S.loading = false;
      updateBookCountUI(book);
      applyFilters({ keepScroll: preserve, scrollTop: prevScroll });
    } catch (e) {
      if (token !== S.loadToken) return;
      S.loading = false;
      S.rawAll = [];
      S.rawEntries = [];
      S.viewEntries = [];
      S.viewMap = new Map();
      S.filtered = [];
      S.loadError = e && e.message ? e.message : String(e);
      console.error('[WBM] 加载条目失败', e);
      renderEntryList();
      notify('error', '加载世界书失败：' + S.loadError);
      updateEntryUI();
    }
  }

  function switchTab(tab) {
    if (tab !== 'entries' && tab !== 'books') return;
    S.tab = tab;
    if (!S.root) return;
    qa('.wbm-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    qa('.wbm-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === tab));
    savePrefs({ book: S.currentBook, tab });
    if (tab === 'books') {
      renderBookList();
      refreshBindings();
    } else if (S.currentBook && !S.loading && !S.loadError) {
      renderVirtual(true);
    }
  }

  async function refreshBindings() {
    try {
      const map = await collectBindings();
      if (!S.root) return;
      S.bindings = map;
      if (S.tab === 'books') renderBookList();
    } catch (e) {
      console.warn('[WBM] 刷新绑定信息失败', e);
    }
  }

  function setBusy(busy, text) {
    S.busy = !!busy;
    S.busyText = text || '';
    if (S.root) S.root.classList.toggle('is-busy', S.busy);
    updateEntryUI();
    updateBookUI();
  }
  function setBusyText(text) {
    S.busyText = text || '';
    if (!S.root) return;
    const info = q('#wbm-sel-info');
    if (info && S.busy) info.textContent = S.busyText;
    const bookInfo = q('#wbm-book-sel-info');
    if (bookInfo && S.busy) bookInfo.textContent = S.busyText;
  }
