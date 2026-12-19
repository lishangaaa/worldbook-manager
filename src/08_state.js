
  // ============================================================
  // 状态与缓存
  // ============================================================

  const S = {
    root: null,
    bookNames: [],
    currentBook: '',
    rawAll: [],
    rawEntries: [],
    hasBindingEntry: false,
    viewEntries: [],
    viewMap: new Map(),
    filtered: [],
    selected: new Set(),
    expanded: new Set(),
    dupUids: new Set(),
    dupGroupCount: 0,
    search: '',
    quickFilter: 'all',
    loadToken: 0,
    loading: false,
    loadError: '',
    busy: false,
    busyText: '',
    drawer: null,
    tab: 'entries',
    bindings: new Map(),
    bookSearch: '',
    bookFilter: 'all',
    filteredBooks: [],
    bookSelected: new Set(),
    searchTimer: null,
    mounted: false,

    // 虚拟滚动
    heights: new Map(),          // uid -> 实测高度（px）
    avgHeight: DEFAULT_AVG_HEIGHT,
    avgCalibrated: false,
    offsets: [],
    totalHeight: 0,
    metricsDirty: true,
    win: { start: -1, end: -1, topPad: -1, bottomPad: -1 },
    scrollRaf: 0,
    scrollPending: false,
    resizeObs: null,
    winResizeHandler: null,
  };

  const countsCache = new Map(); // book -> number
  const undoStacks = new Map();  // book -> [{ entries, label, at }]

  function q(sel) {
    return S.root ? S.root.querySelector(sel) : null;
  }
  function qa(sel) {
    return S.root ? Array.from(S.root.querySelectorAll(sel)) : [];
  }

  function cancelRaf(id) {
    try {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      else clearTimeout(id);
    } catch (e) {}
  }
  function requestRaf(cb) {
    try {
      if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
    } catch (e) {}
    return setTimeout(cb, 16);
  }

  function loadCountsCache() {
    try {
      const ls = getLocalStorage();
      if (!ls) return;
      const raw = ls.getItem(COUNT_CACHE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      if (!data.ts || Date.now() - data.ts > COUNT_CACHE_TTL) return;
      const counts = data.counts || {};
      for (const name of Object.keys(counts)) {
        const n = counts[name];
        if (typeof n === 'number' && Number.isFinite(n) && n >= 0 && !countsCache.has(name)) {
          countsCache.set(name, n);
        }
      }
    } catch (e) { /* ignore */ }
  }

  function saveCountsCache() {
    try {
      const ls = getLocalStorage();
      if (!ls) return;
      const counts = {};
      for (const [name, n] of countsCache) {
        if (typeof n === 'number' && Number.isFinite(n)) counts[name] = n;
      }
      ls.setItem(COUNT_CACHE_KEY, JSON.stringify({ ts: Date.now(), counts }));
    } catch (e) { /* ignore */ }
  }

  function resetState() {
    if (S.searchTimer) { clearTimeout(S.searchTimer); S.searchTimer = null; }
    if (S.scrollRaf) { cancelRaf(S.scrollRaf); S.scrollRaf = 0; }
    S.scrollPending = false;
    if (S.resizeObs) { try { S.resizeObs.disconnect(); } catch (e) {} S.resizeObs = null; }
    if (S.winResizeHandler) { try { window.removeEventListener('resize', S.winResizeHandler); } catch (e) {} S.winResizeHandler = null; }
    S.root = null;
    S.currentBook = '';
    S.rawAll = [];
    S.rawEntries = [];
    S.hasBindingEntry = false;
    S.viewEntries = [];
    S.viewMap = new Map();
    S.filtered = [];
    S.selected = new Set();
    S.expanded = new Set();
    S.dupUids = new Set();
    S.dupGroupCount = 0;
    S.search = '';
    S.quickFilter = 'all';
    S.loadToken++;
    S.loading = false;
    S.loadError = '';
    S.busy = false;
    S.busyText = '';
    S.drawer = null;
    S.tab = 'entries';
    S.bindings = new Map();
    S.bookSearch = '';
    S.bookFilter = 'all';
    S.filteredBooks = [];
    S.bookSelected = new Set();
    S.heights = new Map();
    S.avgHeight = DEFAULT_AVG_HEIGHT;
    S.avgCalibrated = false;
    S.offsets = [];
    S.totalHeight = 0;
    S.metricsDirty = true;
    S.win = { start: -1, end: -1, topPad: -1, bottomPad: -1 };
    S.mounted = false;
  }

  function pushUndo(book, entries, label) {
    if (!book) return;
    const stack = undoStacks.get(book) || [];
    stack.push({ entries, label, at: Date.now() });
    while (stack.length > UNDO_LIMIT) stack.shift();
    undoStacks.set(book, stack);
  }
