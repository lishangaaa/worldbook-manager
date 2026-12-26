  // ============================================================
  // 基础工具
  // ============================================================

  function escapeHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  function sanitizeFilename(name) {
    return String(name == null ? '' : name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, '_').slice(0, 80) || 'worldbook';
  }
  function asArray(v) {
    return Array.isArray(v) ? v : [];
  }
  function sortNames(list) {
    return [...asArray(list)].sort((a, b) =>
      String(a).localeCompare(String(b), 'zh-Hans-CN', { numeric: true, sensitivity: 'base' })
    );
  }
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }
  function timestamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }
  function truncate(str, n) {
    const s = String(str || '');
    return s.length > n ? s.slice(0, n) : s;
  }
  function notify(type, msg, title) {
    try {
      const t = (typeof toastr !== 'undefined' && toastr) || (window.parent && window.parent.toastr);
      if (t && typeof t[type] === 'function') {
        t[type](msg, title);
        return;
      }
    } catch (e) { /* ignore */ }
    try { console.log('[WBM][' + type + ']', msg); } catch (e) {}
  }
  function getHostWindow() {
    try {
      if (window.parent && window.parent !== window && window.parent.document) return window.parent;
    } catch (e) {}
    return window;
  }
  function getHostDocument() {
    try {
      const hw = getHostWindow();
      if (hw.document && hw.document.head) return hw.document;
    } catch (e) {}
    return document;
  }
  function getTavern() {
    try {
      if (typeof TavernHelper !== 'undefined' && TavernHelper) return TavernHelper;
    } catch (e) {}
    const pw = getHostWindow();
    return (pw && pw.TavernHelper) || {};
  }
  function getST() {
    try {
      if (typeof SillyTavern !== 'undefined' && SillyTavern) return SillyTavern;
    } catch (e) {}
    const pw = getHostWindow();
    return (pw && pw.SillyTavern) || {};
  }
  function loadPrefs() {
    try {
      const ls = window.localStorage || (window.parent && window.parent.localStorage);
      const raw = ls && ls.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }
  function savePrefs(obj) {
    try {
      const ls = window.localStorage || (window.parent && window.parent.localStorage);
      if (ls) ls.setItem(LS_KEY, JSON.stringify(obj));
    } catch (e) {}
  }
  function getLocalStorage() {
    try {
      const ls = window.localStorage || (window.parent && window.parent.localStorage);
      if (ls) return ls;
    } catch (e) {}
    return null;
  }
  function getSTContext() {
    const st = getST();
    try {
      if (st && typeof st.getContext === 'function') {
        const ctx = st.getContext();
        if (ctx && typeof ctx === 'object') return ctx;
      }
    } catch (e) { /* 回退到 st 自身 */ }
    return st && typeof st === 'object' ? st : {};
  }
  function numOr(v, fallback) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? n : fallback;
  }
  function isRegExpLike(v) {
    return v instanceof RegExp || !!(v && typeof v === 'object' && typeof v.source === 'string');
  }
  function keywordText(v) {
    if (typeof v === 'string') return v;
    if (isRegExpLike(v)) return v.source || '';
    return String(v == null ? '' : v);
  }
  function keywordTexts(list) {
    return asArray(list).map(keywordText).filter(Boolean);
  }
  // 导出到 ST JSON 时使用 ST 原生格式：正则关键词写回 "/pattern/flags"，
  // 否则重新导入后会被当成普通字面关键词（flags 与正则语义全部丢失）。
  function keywordStText(v) {
    if (isRegExpLike(v)) {
      try { return new RegExp(v.source, v.flags || '').toString(); } catch (e) { return String(v.source || ''); }
    }
    return String(v == null ? '' : v);
  }
  function keywordStTexts(list) {
    return asArray(list).map(keywordStText).filter(Boolean);
  }
  function rebuildKeywordValue(original, text) {
    if (typeof original === 'string') return text;
    if (isRegExpLike(original)) {
      try { return new RegExp(text, original.flags || ''); } catch (e) { return text; }
    }
    return text;
  }
  function dedupeKeywords(list) {
    const out = [];
    const seen = new Set();
    for (const item of asArray(list)) {
      const text = keywordText(item).trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(item);
    }
    return out;
  }
  function parseKeywordList(str) {
    const out = [];
    const seen = new Set();
    String(str || '').split(/[,，\n;；]/).forEach((part) => {
      const s = part.trim();
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push(s);
    });
    return out;
  }
  function cloneDeep(v) {
    if (v instanceof RegExp) return new RegExp(v.source, v.flags);
    if (Array.isArray(v)) return v.map(cloneDeep);
    if (v && typeof v === 'object') {
      if (isRegExpLike(v)) return new RegExp(v.source, v.flags || '');
      const out = {};
      for (const k of Object.keys(v)) {
        // 用 defineProperty 写自有属性：遇到 "__proto__" 这类键时不会走原型 setter，
        // 避免导入/快照条目被污染原型
        Object.defineProperty(out, k, {
          value: cloneDeep(v[k]),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    return v;
  }
  function cloneEntries(list) {
    return asArray(list).map(cloneDeep);
  }
  function fingerprint(v) {
    try {
      return JSON.stringify(v, (k, val) => (isRegExpLike(val) ? { __wbm_re: val.source, flags: val.flags || '' } : val));
    } catch (e) {
      return String(v);
    }
  }
  function testRegex(regex, text) {
    regex.lastIndex = 0;
    const r = regex.test(String(text == null ? '' : text));
    regex.lastIndex = 0;
    return r;
  }
  function replaceWithRegex(text, regex, replacement) {
    regex.lastIndex = 0;
    const r = String(text == null ? '' : text).replace(regex, replacement);
    regex.lastIndex = 0;
    return r;
  }

