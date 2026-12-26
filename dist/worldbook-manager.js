// 世界书批量管理 v3.1.1 —— 酒馆助手脚本
// 作者：离殇
// 完全重构版：原生 DOM、虚拟滚动、无 jQuery 依赖、内置云端更新
// 本文件由 src/ 自动生成，请修改 src/ 后执行 node scripts/build.mjs
(() => {
  'use strict';

  const CLOUD_CONFIG = {
  "baseUrls": [
    "https://raw.githubusercontent.com/lishangaaa/worldbook-manager/main/dist",
    "https://cdn.jsdelivr.net/gh/lishangaaa/worldbook-manager@main/dist",
    "https://fastly.jsdelivr.net/gh/lishangaaa/worldbook-manager@main/dist"
  ],
  "manifest": "manifest.json",
  "repoUrl": "https://github.com/lishangaaa/worldbook-manager",
  "loaderVersion": "1.0.0"
};

  // ============================================================
  // 常量
  // ============================================================

  const VERSION = '3.1.1';
  const UNDO_LIMIT = 8;
  const LS_KEY = 'wbm_prefs_v3';
  const COUNT_CACHE_KEY = 'wbm_counts_v3';
  const COUNT_CACHE_TTL = 30 * 60 * 1000; // 条目数缓存 30 分钟
  const BTN_ID = 'wbm-magic-btn';
  const LEGACY_BTN_ID = 'wb-batch-manager-btn-magic';
  const BINDING_UID = 1000001; // 酒馆助手绑定数据条目的固定 uid
  const BINDING_FIELD = 'tavern_helper';

  // 虚拟滚动参数
  const DEFAULT_AVG_HEIGHT = 88;
  const VIRTUAL_OVERSCAN = 320;
  const MIN_WINDOW_ROWS = 12;

  // JSZip 3.10.1 的 SRI（三个 CDN 文件字节一致，已核对）
  const JSZIP_SRI = 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG';

  const TYPE_LABELS = { constant: '常驻', selective: '绿灯', vectorized: '向量' };
  const POSITION_LABELS = {
    before_character_definition: '角色定义前',
    after_character_definition: '角色定义后',
    before_example_messages: '示例对话前',
    after_example_messages: '示例对话后',
    before_author_note: '作者注释前',
    after_author_note: '作者注释后',
    at_depth: '@深度',
    outlet: 'Outlet',
  };
  const ROLE_LABELS = { system: '系统', user: '用户', assistant: '助手' };
  const LOGIC_LABELS = { and_any: '次要任一', and_all: '次要全部', not_all: '次要非全', not_any: '次要全非' };
  const FIELD_LABELS = { content: '内容', name: '标题', key: '主关键词', keysecondary: '次要关键词' };

  const ICONS = {
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.5A2.5 2.5 0 0 1 4.5 2H20v20H4.5A2.5 2.5 0 0 1 2 19.5z"/><path d="M2 17.5A2.5 2.5 0 0 1 4.5 15H20"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.2-9.4L3 10"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
  };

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


  // ============================================================
  // 世界书数据模型
  // ============================================================

  // 酒馆助手会为绑定了脚本的世界书注入一条「绑定数据」条目（固定 uid 1000001，
  // extra.tavern_helper 中保存脚本绑定数据）。它不是普通条目，界面必须隐藏它，
  // 否则误删会丢失世界书脚本绑定。
  function isBindingRaw(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const ex = raw.extra;
    if (ex && typeof ex === 'object' && Object.prototype.hasOwnProperty.call(ex, BINDING_FIELD)) return true;
    return Number(raw.uid) === BINDING_UID;
  }

  // 酒馆助手当前把 group / groupWeight / groupOverride / addMemo 等酒馆原生字段放在
  // WorldbookEntry 顶层（部分旧版本放在 extra 中），读取时按「顶层优先、extra 兜底」。
  function readImplicit(raw, key, extraKeys) {
    if (raw && raw[key] !== undefined && raw[key] !== null) return raw[key];
    const ex = raw && raw.extra && typeof raw.extra === 'object' ? raw.extra : null;
    if (ex) {
      const keys = extraKeys && extraKeys.length ? extraKeys : [key];
      for (const k of keys) {
        if (ex[k] !== undefined && ex[k] !== null) return ex[k];
      }
    }
    return undefined;
  }

  // 写入顶层字段（当前酒馆助手读取的位置）；如果旧数据在 extra 里已有旧键，则同步更新，
  // 不给干净条目额外塞冗余字段
  function setGroupField(raw, field, val) {
    const ex = raw.extra && typeof raw.extra === 'object' ? raw.extra : null;
    if (field === 'group') {
      raw.group = val;
      if (ex && Object.prototype.hasOwnProperty.call(ex, 'group')) ex.group = val;
    } else if (field === 'groupWeight') {
      raw.groupWeight = val;
      if (ex && Object.prototype.hasOwnProperty.call(ex, 'group_weight')) ex.group_weight = val;
      if (ex && Object.prototype.hasOwnProperty.call(ex, 'groupWeight')) ex.groupWeight = val;
    } else if (field === 'groupOverride') {
      raw.groupOverride = val;
      if (ex && Object.prototype.hasOwnProperty.call(ex, 'group_override')) ex.group_override = val;
      if (ex && Object.prototype.hasOwnProperty.call(ex, 'groupOverride')) ex.groupOverride = val;
    }
  }

  function normalizeEntry(raw) {
    const s = raw.strategy || {};
    const p = raw.position || {};
    const rec = raw.recursion || {};
    const eff = raw.effect || {};
    const type = s.type === 'constant' ? 'constant' : s.type === 'vectorized' ? 'vectorized' : 'selective';
    const keys = keywordTexts(s.keys);
    const keysSecondary = keywordTexts(s.keys_secondary && s.keys_secondary.keys);
    const uid = Number(raw.uid);
    return {
      uid,
      name: raw.name || '',
      content: raw.content || '',
      enabled: raw.enabled !== false,
      type,
      keys,
      keysSecondary,
      logic: (s.keys_secondary && s.keys_secondary.logic) || 'and_any',
      scanDepth: s.scan_depth,
      order: numOr(p.order, 0),
      positionType: p.type || 'at_depth',
      depth: numOr(p.depth, 0),
      role: p.role || 'system',
      probability: numOr(raw.probability, 100),
      group: String(readImplicit(raw, 'group') || ''),
      groupWeight: numOr(readImplicit(raw, 'groupWeight', ['groupWeight', 'group_weight']), 100),
      groupOverride: !!readImplicit(raw, 'groupOverride', ['groupOverride', 'group_override']),
      recursion: {
        preventIncoming: !!rec.prevent_incoming,
        preventOutgoing: !!rec.prevent_outgoing,
        delayUntil: rec.delay_until == null ? null : rec.delay_until,
      },
      effect: {
        sticky: eff.sticky == null ? null : eff.sticky,
        cooldown: eff.cooldown == null ? null : eff.cooldown,
        delay: eff.delay == null ? null : eff.delay,
      },
      raw,
    };
  }

  function entrySearchText(v) {
    return [
      v.name, v.uid, v.order, TYPE_LABELS[v.type] || v.type,
      v.keys.join(','), v.keysSecondary.join(','), v.group,
      (v.content || '').slice(0, 1500),
    ].join('\n').toLowerCase();
  }

  function ensureStrategy(raw) {
    if (!raw.strategy || typeof raw.strategy !== 'object') raw.strategy = {};
    const s = raw.strategy;
    if (!s.type) s.type = 'selective';
    if (!Array.isArray(s.keys)) s.keys = [];
    if (!s.keys_secondary || typeof s.keys_secondary !== 'object') s.keys_secondary = { logic: 'and_any', keys: [] };
    if (!Array.isArray(s.keys_secondary.keys)) s.keys_secondary.keys = [];
    if (!s.keys_secondary.logic) s.keys_secondary.logic = 'and_any';
    return s;
  }
  // 只读获取，不修改 raw：否则批量操作开始前对比 fingerprint 时，
  // ensureStrategy 补出的默认字段会被误判为「有修改」并写入无效的撤销快照
  function keywordArray(raw, which) {
    const s = raw && raw.strategy && typeof raw.strategy === 'object' ? raw.strategy : null;
    if (!s) return [];
    if (which === 'secondary') {
      return s.keys_secondary && Array.isArray(s.keys_secondary.keys) ? s.keys_secondary.keys : [];
    }
    return Array.isArray(s.keys) ? s.keys : [];
  }
  function setKeywordArray(raw, which, arr) {
    const s = ensureStrategy(raw);
    if (which === 'secondary') s.keys_secondary.keys = arr;
    else s.keys = arr;
  }
  // 对关键词数组做正则替换：未匹配的关键词保持原样（不 trim、不重建），
  // 仅把真正发生替换的项写回；去重/删除空项也算变更。
  function transformKeywordTexts(arr, regex, safeRepl) {
    let changed = false;
    const next = [];
    const seen = new Set();
    for (const item of asArray(arr)) {
      const oldText = keywordText(item);
      const replaced = replaceWithRegex(oldText, regex, safeRepl);
      const newText = replaced === oldText ? oldText : replaced.trim();
      if (newText !== oldText) changed = true;
      if (!newText) { changed = true; continue; }
      if (seen.has(newText)) { changed = true; continue; }
      seen.add(newText);
      next.push(newText === oldText ? item : rebuildKeywordValue(item, newText));
    }
    return { changed, next };
  }

  // 导出为可直接导入 SillyTavern 的世界书 JSON（纯函数，不修改原始条目，忽略绑定数据条目）
  function exportWorldbookFile(rawEntries) {
    const logicMap = { and_any: 0, not_all: 1, not_any: 2, and_all: 3 };
    const positionMap = {
      before_character_definition: 0,
      after_character_definition: 1,
      before_author_note: 2,
      after_author_note: 3,
      at_depth: 4,
      before_example_messages: 5,
      after_example_messages: 6,
      outlet: 7,
    };
    const roleMap = { system: 0, user: 1, assistant: 2 };
    const result = { entries: {} };
    let displayIndexFallback = 0;

    asArray(rawEntries).forEach((raw) => {
      if (!raw || isBindingRaw(raw)) return;
      const s = raw.strategy || {};
      const p = raw.position || {};
      const rec = raw.recursion || {};
      const eff = raw.effect || {};
      const type = s.type || 'selective';
      const posType = p.type || 'before_character_definition';
      const scanDepthVal = s.scan_depth;
      const index = numOr(readImplicit(raw, 'displayIndex'), displayIndexFallback);

      result.entries[String(raw.uid)] = {
        uid: raw.uid,
        key: keywordStTexts(s.keys),
        keysecondary: keywordStTexts(s.keys_secondary && s.keys_secondary.keys),
        comment: raw.name || '',
        content: raw.content || '',
        constant: type === 'constant',
        vectorized: type === 'vectorized',
        selective: type !== 'vectorized',
        selectiveLogic: logicMap[(s.keys_secondary && s.keys_secondary.logic) || 'and_any'] ?? 0,
        addMemo: readImplicit(raw, 'addMemo') !== undefined ? !!readImplicit(raw, 'addMemo') : true,
        order: numOr(p.order, 0),
        position: positionMap[posType] ?? 0,
        disable: raw.enabled === false,
        ignoreBudget: !!readImplicit(raw, 'ignoreBudget'),
        excludeRecursion: !!rec.prevent_incoming,
        preventRecursion: !!rec.prevent_outgoing,
        matchPersonaDescription: !!readImplicit(raw, 'matchPersonaDescription'),
        matchCharacterDescription: !!readImplicit(raw, 'matchCharacterDescription'),
        matchCharacterPersonality: !!readImplicit(raw, 'matchCharacterPersonality'),
        matchCharacterDepthPrompt: !!readImplicit(raw, 'matchCharacterDepthPrompt'),
        matchScenario: !!readImplicit(raw, 'matchScenario'),
        matchCreatorNotes: !!readImplicit(raw, 'matchCreatorNotes'),
        delayUntilRecursion: rec.delay_until == null ? 0 : rec.delay_until,
        probability: nzOr(raw.probability, 100),
        useProbability: true,
        depth: numOr(p.depth, 4),
        outletName: String(readImplicit(raw, 'outletName') || ''),
        group: String(readImplicit(raw, 'group') || ''),
        groupOverride: !!readImplicit(raw, 'groupOverride', ['groupOverride', 'group_override']),
        groupWeight: numOr(readImplicit(raw, 'groupWeight', ['groupWeight', 'group_weight']), 100),
        scanDepth: scanDepthVal === 'same_as_global' || scanDepthVal == null ? null : (typeof scanDepthVal === 'number' ? scanDepthVal : null),
        caseSensitive: readImplicit(raw, 'caseSensitive') ?? null,
        matchWholeWords: readImplicit(raw, 'matchWholeWords') ?? null,
        useGroupScoring: readImplicit(raw, 'useGroupScoring') ?? null,
        automationId: String(readImplicit(raw, 'automationId', ['automationId', 'automation_id']) || ''),
        role: posType === 'at_depth' ? (roleMap[p.role] ?? 0) : null,
        sticky: eff.sticky == null ? 0 : eff.sticky,
        cooldown: eff.cooldown == null ? 0 : eff.cooldown,
        delay: eff.delay == null ? 0 : eff.delay,
        triggers: (() => {
          const t = readImplicit(raw, 'triggers');
          return Array.isArray(t) ? t : [];
        })(),
        displayIndex: index,
        characterFilter: readImplicit(raw, 'characterFilter') || { isExclude: false, names: [], tags: [] },
      };
      displayIndexFallback++;
    });

    return result;
  }

  // 同上，但 0 是合法值（probability 0 表示永不触发，不能当缺省）
  function nzOr(v, fallback) {
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }


  // ============================================================
  // 酒馆助手 API 适配层（全部做特性检测与降级）
  // ============================================================

  const WB = {
    names() {
      const th = getTavern();
      try {
        if (typeof th.getWorldbookNames === 'function') return asArray(th.getWorldbookNames());
      } catch (e) {
        console.warn('[WBM] getWorldbookNames 失败', e);
      }
      try {
        if (typeof th.getLorebooks === 'function') return asArray(th.getLorebooks());
      } catch (e) {
        console.warn('[WBM] getLorebooks 失败', e);
      }
      return [];
    },

    async get(name) {
      const th = getTavern();
      if (typeof th.getWorldbook !== 'function') throw new Error('当前酒馆助手版本不支持读取世界书');
      return asArray(await th.getWorldbook(name));
    },

    async replace(name, entries, opts) {
      const th = getTavern();
      const render = (opts && opts.render) || 'debounced';
      if (typeof th.replaceWorldbook === 'function') {
        await th.replaceWorldbook(name, entries, { render });
        return;
      }
      if (typeof th.createOrReplaceWorldbook === 'function') {
        await th.createOrReplaceWorldbook(name, entries, { render });
        return;
      }
      throw new Error('当前酒馆助手版本不支持写入世界书');
    },

    async updateWith(name, updater, opts) {
      const th = getTavern();
      if (typeof th.updateWorldbookWith === 'function') {
        return asArray(await th.updateWorldbookWith(name, updater, opts));
      }
      // 降级：读取 → 修改 → 整体写回
      const list = await WB.get(name);
      const next = await updater(list);
      await WB.replace(name, next, opts);
      return await WB.get(name);
    },

    async deleteEntries(name, predicate, opts) {
      const th = getTavern();
      if (typeof th.deleteWorldbookEntries === 'function') {
        const r = await th.deleteWorldbookEntries(name, predicate, opts);
        return {
          deleted_entries: r && r.deleted_entries ? asArray(r.deleted_entries) : [],
          worldbook: r && r.worldbook ? asArray(r.worldbook) : null,
        };
      }
      // 降级：过滤后整体写回
      const list = await WB.get(name);
      const deleted = [];
      const remain = [];
      for (const entry of list) {
        if (predicate(entry)) deleted.push(entry);
        else remain.push(entry);
      }
      await WB.replace(name, remain, opts);
      return { deleted_entries: deleted, worldbook: remain };
    },

    async deleteBook(name) {
      const th = getTavern();
      if (typeof th.deleteWorldbook === 'function') return !!await th.deleteWorldbook(name);
      if (typeof th.deleteLorebook === 'function') return !!await th.deleteLorebook(name);
      throw new Error('当前酒馆助手版本不支持删除世界书');
    },

    globalNames() {
      const th = getTavern();
      try {
        if (typeof th.getGlobalWorldbookNames === 'function') return asArray(th.getGlobalWorldbookNames());
      } catch (e) { /* fall through */ }
      try {
        if (typeof th.getLorebookSettings === 'function') {
          const s = th.getLorebookSettings();
          return asArray(s && s.selected_global_lorebooks);
        }
      } catch (e) { /* ignore */ }
      return [];
    },

    async rebindGlobals(names) {
      const th = getTavern();
      if (typeof th.rebindGlobalWorldbooks === 'function') {
        await th.rebindGlobalWorldbooks(names);
        return;
      }
      if (typeof th.setLorebookSettings === 'function') {
        th.setLorebookSettings({ selected_global_lorebooks: names });
        return;
      }
      throw new Error('当前酒馆助手版本不支持修改全局世界书');
    },

    chatName() {
      const th = getTavern();
      try {
        if (typeof th.getChatWorldbookName === 'function') return th.getChatWorldbookName('current') || null;
      } catch (e) { /* ignore */ }
      try {
        if (typeof th.getChatLorebook === 'function') return th.getChatLorebook() || null;
      } catch (e) { /* ignore */ }
      return null;
    },

    // 当前聊天绑定：新 API rebindChatWorldbook 只能改成另一本存在的世界书，
    // 置空需借助仍被导出的旧接口 setChatLorebook(null)
    canUnbindChat() {
      const th = getTavern();
      return typeof th.setChatLorebook === 'function';
    },

    async unbindChat() {
      const th = getTavern();
      if (typeof th.setChatLorebook !== 'function') return false;
      await th.setChatLorebook(null);
      return true;
    },

    async charNames(character) {
      const th = getTavern();
      try {
        if (typeof th.getCharWorldbookNames === 'function') return await resolveMaybe(th.getCharWorldbookNames(character));
      } catch (e) { /* fall through */ }
      try {
        if (typeof th.getCharLorebooks === 'function') return await resolveMaybe(th.getCharLorebooks({ name: character }));
      } catch (e) { /* ignore */ }
      return null;
    },

    async rebindChar(character, wb) {
      const th = getTavern();
      if (typeof th.rebindCharWorldbooks === 'function') {
        await th.rebindCharWorldbooks(character, wb);
        return;
      }
      throw new Error('当前酒馆助手版本不支持修改角色卡世界书绑定');
    },
  };

  // 兼容旧式异步返回（部分 API 在不同版本中可能是同步或 Promise）
  async function resolveMaybe(v) {
    return (v && typeof v.then === 'function') ? await v : v;
  }

  // ============================================================
  // 样式（注入宿主页面，全部以 .wbm- 前缀隔离）
  // ============================================================

  const STYLE = `
<style id="wbm-style">
.wbm-app, .wbm-dialog {
  --wbm-accent: #2b9fbe;
  --wbm-accent-soft: rgba(43, 159, 190, .14);
  --wbm-danger: #e06060;
  --wbm-danger-soft: rgba(224, 96, 96, .12);
  --wbm-ok: #3f9d63;
  --wbm-ok-soft: rgba(63, 157, 99, .13);
  --wbm-warn: #d0902f;
  --wbm-warn-soft: rgba(208, 144, 47, .12);
  --wbm-border: rgba(128, 140, 150, .24);
  --wbm-panel: rgba(128, 140, 150, .075);
  --wbm-panel-strong: rgba(128, 140, 150, .14);
  --wbm-muted: var(--SmartThemeQuoteColor, #98a2ad);
  --wbm-text: var(--SmartThemeBodyColor, #e6e8eb);
  font-family: var(--mainFontFamily, -apple-system, "Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--wbm-text);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.wbm-app *, .wbm-dialog * { box-sizing: border-box; }
.wbm-app [hidden], .wbm-dialog [hidden] { display: none !important; }

.wbm-app {
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 100%;
  height: min(70vh, 760px);
  min-height: 420px;
  text-align: left;
  margin: 0 auto;
}
.wbm-app.is-busy .wbm-actions .wbm-btn,
.wbm-app.is-busy .wbm-chip { opacity: .55; }

/* ---------- header ---------- */
.wbm-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; flex-shrink: 0; }
.wbm-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.wbm-logo { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--wbm-accent-soft); color: var(--wbm-accent); flex-shrink: 0; }
.wbm-logo svg { width: 18px; height: 18px; }
.wbm-title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: .2px; display: flex; align-items: center; gap: 6px; line-height: 1.2; }
.wbm-ver { font-size: 10px; font-weight: 600; color: var(--wbm-accent); background: var(--wbm-accent-soft); padding: 1px 6px; border-radius: 999px; letter-spacing: .3px; cursor: pointer; }
.wbm-sub { margin: 2px 0 0; font-size: 11px; color: var(--wbm-muted); }
.wbm-tabs { display: inline-flex; padding: 3px; gap: 2px; border-radius: 11px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); flex-shrink: 0; }
.wbm-tab { font: inherit; border: 0; background: transparent; color: var(--wbm-muted); font-weight: 600; font-size: 12.5px; padding: 6px 16px; border-radius: 8px; cursor: pointer; transition: background .16s, color .16s; }
.wbm-tab:hover { color: var(--wbm-text); }
.wbm-tab.is-active { background: var(--wbm-accent); color: #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, .16); }

/* ---------- panels ---------- */
.wbm-panel { display: none; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; }
.wbm-panel.is-active { display: flex; }

/* ---------- controls ---------- */
.wbm-toolbar { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
.wbm-select, .wbm-input {
  font: inherit; color: inherit; background: var(--wbm-panel); border: 1px solid var(--wbm-border);
  border-radius: 9px; outline: none; height: 34px; padding: 0 10px; min-width: 0;
  transition: border-color .15s, box-shadow .15s;
}
.wbm-book-select { flex: 1 1 200px; max-width: 100%; font-weight: 600; }
.wbm-select-sm { flex: 0 1 auto; max-width: 140px; color: var(--wbm-muted); }
.wbm-select:focus, .wbm-input:focus, .wbm-search:focus-within { border-color: var(--wbm-accent); box-shadow: 0 0 0 2px var(--wbm-accent-soft); }
.wbm-search { display: flex; align-items: center; gap: 6px; flex: 1 1 160px; min-width: 140px; height: 34px; padding: 0 10px; border: 1px solid var(--wbm-border); border-radius: 9px; background: var(--wbm-panel); transition: border-color .15s, box-shadow .15s; }
.wbm-search svg { width: 14px; height: 14px; color: var(--wbm-muted); flex-shrink: 0; }
.wbm-search input { flex: 1; min-width: 0; border: 0; background: transparent; color: inherit; outline: none; font: inherit; height: 100%; padding: 0; }
.wbm-search input::placeholder, .wbm-input::placeholder { color: var(--wbm-muted); opacity: .75; }
.wbm-stat { font-size: 11.5px; color: var(--wbm-muted); white-space: nowrap; }
.wbm-icon-btn { width: 34px; height: 34px; display: inline-grid; place-items: center; border: 1px solid var(--wbm-border); border-radius: 9px; background: transparent; color: var(--wbm-muted); cursor: pointer; flex-shrink: 0; padding: 0; transition: background .15s, color .15s; }
.wbm-icon-btn svg { width: 15px; height: 15px; }
.wbm-icon-btn:hover { background: var(--wbm-panel-strong); color: inherit; }
.wbm-quick-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
.wbm-chip { font: inherit; font-size: 11.5px; font-weight: 500; color: var(--wbm-muted); background: transparent; border: 1px solid var(--wbm-border); border-radius: 999px; height: 26px; padding: 0 10px; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s, border-color .15s; }
.wbm-chip:hover { background: var(--wbm-panel-strong); color: var(--wbm-text); border-color: transparent; }

/* ---------- list ---------- */
.wbm-list { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); }
.wbm-list::-webkit-scrollbar { width: 6px; height: 6px; }
.wbm-list::-webkit-scrollbar-thumb { background: rgba(128, 140, 150, .32); border-radius: 6px; }
.wbm-list::-webkit-scrollbar-track { background: transparent; }
.wbm-empty { padding: 34px 16px; text-align: center; color: var(--wbm-muted); font-size: 12.5px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.wbm-empty svg { width: 26px; height: 26px; opacity: .5; }
.wbm-empty .wbm-btn { margin-top: 2px; }
.wbm-vpad { width: 100%; pointer-events: none; flex-shrink: 0; }
.wbm-spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--wbm-border); border-top-color: var(--wbm-accent); animation: wbm-spin .8s linear infinite; display: inline-block; }
@keyframes wbm-spin { to { transform: rotate(360deg); } }
.wbm-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

/* ---------- entry rows ---------- */
.wbm-entry { border-bottom: 1px solid var(--wbm-border); }
.wbm-entry:last-child { border-bottom: 0; }
.wbm-row { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; cursor: pointer; transition: background .12s; }
.wbm-row:hover { background: var(--wbm-panel-strong); }
.wbm-row:focus { outline: none; }
.wbm-row:focus-visible { outline: 2px solid var(--wbm-accent); outline-offset: -2px; border-radius: 6px; }
.wbm-entry.is-selected > .wbm-row { background: var(--wbm-accent-soft); }
.wbm-app input[type="checkbox"].wbm-check { appearance: none !important; -webkit-appearance: none !important; width: 17px !important; height: 17px !important; border-radius: 5px; border: 1.5px solid var(--wbm-border); background: transparent; box-shadow: none; filter: none; transform: none; margin: 2px 0 0; cursor: pointer; flex-shrink: 0; position: relative; transition: background .15s, border-color .15s; padding: 0; overflow: visible; display: inline-block; }
.wbm-app input[type="checkbox"].wbm-check::before { content: none !important; display: none !important; }
.wbm-app input[type="checkbox"].wbm-check:checked { background: var(--wbm-accent); border-color: var(--wbm-accent); }
.wbm-app input[type="checkbox"].wbm-check:checked::after { content: ''; position: absolute; left: 4.5px; top: 1px; width: 5px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.wbm-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.wbm-row-title { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.wbm-row-name { font-weight: 600; font-size: 13px; word-break: break-word; }
.wbm-row-meta { font-size: 11px; color: var(--wbm-muted); white-space: nowrap; }
.wbm-row-badges { display: flex; gap: 5px; flex-wrap: wrap; }
.wbm-badge { display: inline-flex; align-items: center; font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: var(--wbm-panel-strong); color: var(--wbm-muted); line-height: 1.5; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.wbm-badge-type { background: var(--wbm-accent-soft); color: var(--wbm-accent); }
.wbm-badge-on { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-badge-off { background: var(--wbm-danger-soft); color: var(--wbm-danger); }
.wbm-badge-warn { background: var(--wbm-warn-soft); color: var(--wbm-warn); }
.wbm-row-keys { font-size: 11.5px; color: var(--wbm-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbm-row-preview { font-size: 12px; color: var(--wbm-muted); opacity: .92; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; white-space: pre-wrap; }
.wbm-expand { border: 0; background: transparent; color: var(--wbm-muted); padding: 4px; border-radius: 7px; cursor: pointer; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; margin-top: -2px; }
.wbm-expand:hover { background: var(--wbm-panel-strong); color: var(--wbm-text); }
.wbm-expand svg { width: 14px; height: 14px; transition: transform .18s; }
.wbm-entry.is-open .wbm-expand svg { transform: rotate(180deg); }

/* ---------- entry detail ---------- */
.wbm-detail { padding: 2px 12px 12px 39px; display: flex; flex-direction: column; gap: 8px; cursor: default; }
.wbm-kv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 14px; font-size: 11.5px; }
.wbm-kv { display: flex; gap: 6px; min-width: 0; }
.wbm-kv span { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-kv b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbm-detail-line { font-size: 11.5px; display: flex; gap: 6px; align-items: baseline; }
.wbm-detail-line span { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-detail-line b { font-weight: 500; word-break: break-word; }
.wbm-detail-label { font-size: 11px; color: var(--wbm-muted); margin-bottom: 4px; font-weight: 600; letter-spacing: .3px; }
.wbm-pre { margin: 0; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-family: inherit; font-size: 12px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); border-radius: 8px; padding: 8px 10px; line-height: 1.55; }
.wbm-empty-inline { margin: 0; font-size: 12px; color: var(--wbm-muted); font-style: italic; }

/* ---------- footer ---------- */
.wbm-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); flex-shrink: 0; }
.wbm-sel-info { font-size: 12px; color: var(--wbm-muted); }
.wbm-sel-info.is-active { color: var(--wbm-accent); font-weight: 600; }
.wbm-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.wbm-btn { font: inherit; font-size: 12px; font-weight: 600; height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--wbm-border); background: transparent; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; transition: background .15s, border-color .15s, opacity .15s; white-space: nowrap; }
.wbm-btn:hover:not(:disabled) { background: var(--wbm-panel-strong); }
.wbm-btn:disabled { opacity: .4; cursor: not-allowed; }
.wbm-btn svg { width: 13px; height: 13px; flex-shrink: 0; }
.wbm-btn-primary { background: var(--wbm-accent); border-color: var(--wbm-accent); color: #fff; }
.wbm-btn-primary:hover:not(:disabled) { background: var(--wbm-accent); filter: brightness(1.08); }
.wbm-btn-danger { color: var(--wbm-danger); border-color: rgba(224, 96, 96, .35); }
.wbm-btn-danger:hover:not(:disabled) { background: var(--wbm-danger-soft); }
.wbm-btn-block { width: 100%; height: 36px; }
.wbm-btn-active { background: var(--wbm-accent-soft); border-color: var(--wbm-accent); color: var(--wbm-accent); }
.wbm-msg { font-size: 11.5px; color: var(--wbm-muted); }
.wbm-msg.is-ok { color: var(--wbm-ok); }
.wbm-msg.is-warn { color: var(--wbm-warn); }
.wbm-msg.is-err { color: var(--wbm-danger); }
.wbm-hint { font-size: 11.5px; color: var(--wbm-muted); }
.wbm-hint b { color: var(--wbm-text); }

/* ---------- drawer ---------- */
.wbm-drawer { border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; animation: wbm-slide .16s ease; }
@keyframes wbm-slide { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.wbm-drawer-head { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; }
.wbm-drawer-head .wbm-icon-btn { width: 26px; height: 26px; border-radius: 7px; }
.wbm-drawer-head .wbm-icon-btn svg { width: 13px; height: 13px; }
.wbm-drawer-foot { display: flex; align-items: center; gap: 8px; justify-content: space-between; flex-wrap: wrap; }
.wbm-field { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.wbm-field .wbm-input { flex: 1 1 110px; }
.wbm-field .wbm-select { flex: 0 1 auto; }
.wbm-arrow { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-check-label { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--wbm-muted); cursor: pointer; white-space: nowrap; user-select: none; }
.wbm-check-label input { accent-color: var(--wbm-accent); margin: 0; }

/* ---------- dialogs ---------- */
.wbm-dialog { display: flex; flex-direction: column; gap: 10px; max-width: 520px; margin: 0 auto; text-align: left; padding: 4px 0; }
.wbm-dialog-icon { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--wbm-danger-soft); color: var(--wbm-danger); margin: 0 auto; }
.wbm-dialog-icon svg { width: 20px; height: 20px; }
.wbm-dialog-icon.wbm-ok { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-dialog-icon.wbm-warn { background: var(--wbm-warn-soft); color: var(--wbm-warn); }
.wbm-dialog-title { margin: 0; text-align: center; font-size: 16px; font-weight: 700; }
.wbm-dialog-desc { margin: 0; text-align: center; color: var(--wbm-muted); font-size: 12.5px; line-height: 1.55; }
.wbm-dialog-desc b { color: var(--wbm-text); }
.wbm-info-box { border: 1px solid rgba(208, 144, 47, .32); background: var(--wbm-warn-soft); border-radius: 10px; padding: 8px 11px; font-size: 12px; display: flex; flex-direction: column; gap: 6px; }
.wbm-info-ok { border-color: rgba(63, 157, 99, .3); background: var(--wbm-ok-soft); flex-direction: row; align-items: center; gap: 6px; color: var(--wbm-ok); }
.wbm-info-ok svg, .wbm-info-title svg { width: 14px; height: 14px; flex-shrink: 0; }
.wbm-info-title { display: flex; align-items: center; gap: 6px; color: var(--wbm-warn); font-weight: 600; }
.wbm-info-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.wbm-info-list li { display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; }
.wbm-info-list b { font-weight: 600; }
.wbm-info-list span { color: var(--wbm-muted); font-size: 11.5px; }
.wbm-info-note { margin: 0; color: var(--wbm-warn); font-size: 11.5px; }
.wbm-choice-group { display: flex; flex-direction: column; gap: 7px; }
.wbm-choice { display: flex; gap: 10px; align-items: flex-start; padding: 9px 11px; border: 1px solid var(--wbm-border); border-radius: 10px; cursor: pointer; background: var(--wbm-panel); transition: border-color .15s, background .15s; }
.wbm-choice:hover { background: var(--wbm-panel-strong); }
.wbm-choice:has(input:checked) { border-color: var(--wbm-accent); background: var(--wbm-accent-soft); }
.wbm-choice input { accent-color: var(--wbm-accent); margin: 2px 0 0; flex-shrink: 0; }
.wbm-choice strong { display: block; font-size: 12.5px; font-weight: 600; }
.wbm-choice span { display: block; font-size: 11.5px; color: var(--wbm-muted); }
.wbm-field-block { display: flex; flex-direction: column; gap: 4px; }
.wbm-label { font-size: 11.5px; color: var(--wbm-muted); font-weight: 600; }
.wbm-dialog .wbm-input { width: 100%; height: 36px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.wbm-backup-status { margin: 0; min-height: 17px; font-size: 12px; color: var(--wbm-muted); text-align: center; }
.wbm-backup-status.is-ok { color: var(--wbm-ok); }
.wbm-backup-status.is-warn { color: var(--wbm-warn); }
.wbm-backup-status.is-err { color: var(--wbm-danger); }
.wbm-warn-line { margin: 0; display: flex; align-items: center; justify-content: center; gap: 5px; font-size: 11.5px; color: var(--wbm-danger); }
.wbm-warn-line svg { width: 13px; height: 13px; flex-shrink: 0; }
.wbm-tip-box { padding: 7px 9px; border-radius: 8px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); font-size: 11.5px; color: var(--wbm-muted); margin: 0; text-align: center; }


/* ---------- cloud update dialog ---------- */
.wbm-update-icon { width: 44px; height: 44px; }
.wbm-update-versions { margin: 0; text-align: center; font-size: 13px; color: var(--wbm-muted); display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.wbm-update-versions b { color: var(--wbm-accent); font-size: 15px; }
.wbm-update-notes { margin: 0; padding: 8px 10px; border: 1px solid var(--wbm-border); border-radius: 10px; background: var(--wbm-panel); font-size: 12px; line-height: 1.6; max-height: 170px; overflow-y: auto; text-align: left; word-break: break-word; }
.wbm-sec-grid { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; }
.wbm-sec-pill { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: var(--wbm-panel-strong); color: var(--wbm-muted); }
.wbm-sec-pill.is-ok { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-sec-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; text-align: left; }
.wbm-sec-list li { display: flex; gap: 6px; align-items: baseline; }
.wbm-sec-list li::before { content: '\\2713'; color: var(--wbm-ok); font-weight: 700; flex-shrink: 0; }
.wbm-sec-list li.is-info::before { content: '\\2022'; color: var(--wbm-muted); }
.wbm-update-link { text-align: center; font-size: 12px; color: var(--wbm-accent); text-decoration: underline; word-break: break-all; }
.wbm-hash { margin: 0; text-align: center; font-size: 10.5px; color: var(--wbm-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }

@media (max-width: 600px) {
  .wbm-app { height: min(74vh, 760px); min-height: 380px; gap: 7px; }
  .wbm-title { font-size: 15px; }
  .wbm-sub { display: none; }
  .wbm-tab { padding: 6px 13px; }
  .wbm-row { padding: 9px 10px; gap: 8px; }
  .wbm-detail { padding-left: 12px; }
  .wbm-footer { padding: 7px 8px; }
  .wbm-btn { height: 29px; padding: 0 9px; }
  .wbm-kv-grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }

  /* 手机端抽屉改为底部弹出面板 */
  .wbm-app.wbm-sheet-open::after {
    content: ''; position: fixed; inset: 0; z-index: 9;
    background: rgba(0, 0, 0, .45);
  }
  .wbm-app .wbm-drawer {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 10;
    border-radius: 16px 16px 0 0; border-left: 0; border-right: 0; border-bottom: 0;
    background: var(--SmartThemeBlurTintColor, #1b2028);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    padding: 14px 14px calc(14px + env(safe-area-inset-bottom, 0px));
    max-height: 72vh; overflow-y: auto;
    box-shadow: 0 -10px 34px rgba(0, 0, 0, .36);
    animation: wbm-sheet-up .18s ease;
  }
  @keyframes wbm-sheet-up { from { opacity: .6; transform: translateY(24px); } to { opacity: 1; transform: none; } }
}
</style>`;

  let hostStyleInjected = false;
  function ensureHostStyle() {
    try {
      // 若脚本 iframe 无法访问宿主文档（跨域受限），样式的注入没有意义，改走弹窗内联样式
      try {
        if (window.parent && window.parent !== window) { void window.parent.document; }
      } catch (e) {
        hostStyleInjected = false;
        return false;
      }
      const doc = getHostDocument();
      if (doc.getElementById('wbm-style')) {
        hostStyleInjected = true;
        return true;
      }
      const holder = doc.createElement('div');
      holder.innerHTML = STYLE;
      const styleEl = holder.firstElementChild;
      if (styleEl) doc.head.appendChild(styleEl);
      hostStyleInjected = !!doc.getElementById('wbm-style');
      return hostStyleInjected;
    } catch (e) {
      console.warn('[WBM] 注入样式失败', e);
      hostStyleInjected = false;
      return false;
    }
  }
  // 万一无法向宿主页面注入样式，则将样式随弹窗内容一起渲染
  function withStyle(html) {
    return hostStyleInjected ? html : STYLE + html;
  }

  // ============================================================
  // 备份文件保存 / 剪贴板 / JSZip
  // ============================================================

  function makeBlob(text, mime) {
    const hw = getHostWindow();
    const B = hw.Blob || Blob;
    return new B([text], { type: mime || 'application/json' });
  }

  function triggerAnchorDownload(blob, filename, doc, win) {
    const U = (win && win.URL) || URL;
    if (!U || typeof U.createObjectURL !== 'function') throw new Error('createObjectURL 不可用');
    const url = U.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.setAttribute('download', filename);
    a.style.display = 'none';
    (doc.body || doc.documentElement).appendChild(a);
    try {
      a.click();
    } catch (e) {
      try { a.remove(); } catch (x) {}
      try { U.revokeObjectURL(url); } catch (x) {}
      throw e;
    }
    setTimeout(() => {
      try { a.remove(); } catch (e) {}
      try { U.revokeObjectURL(url); } catch (e) {}
    }, 4000);
  }

  function downloadBlobInHost(blob, filename) {
    triggerAnchorDownload(blob, filename, getHostDocument(), getHostWindow());
  }

  function isMobileDevice(hw) {
    try {
      const nav = hw.navigator || {};
      const ua = String(nav.userAgent || '');
      if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony/i.test(ua)) return true;
      if (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function isIOSDevice(hw) {
    try {
      const nav = hw.navigator || {};
      return /iPad|iPhone|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    } catch (e) {
      return false;
    }
  }

  async function tryShareFile(blob, filename, mime) {
    const hw = getHostWindow();
    const nav = hw.navigator || {};
    if (typeof nav.share !== 'function') return false;
    try {
      const Ctor = hw.File || File;
      const file = new Ctor([blob], filename, { type: mime, lastModified: Date.now() });
      if (typeof nav.canShare === 'function' && !nav.canShare({ files: [file] })) return false;
      await nav.share({ title: '世界书备份', files: [file] });
      return true;
    } catch (e) {
      console.warn('[WBM] 系统分享保存未完成', e);
      return false;
    }
  }

  async function saveBackupFile(backup, filename) {
    const hw = getHostWindow();
    const mobile = isMobileDevice(hw);
    const ios = isIOSDevice(hw);
    const fname = (filename || backup.filename || 'backup').trim() || 'backup';

    if (backup.kind === 'multi') {
      let allOk = true;
      const files = asArray(backup.files);
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (!f) continue;
        let ok = false;
        try {
          downloadBlobInHost(makeBlob(f.text, 'application/json'), f.filename);
          ok = true;
        } catch (e) {
          console.warn('[WBM] 多文件下载失败，尝试 iframe 下载', e);
          try {
            triggerAnchorDownload(makeBlob(f.text, 'application/json'), f.filename, document, window);
            ok = true;
          } catch (e2) {
            console.warn('[WBM] iframe 内下载失败', e2);
          }
        }
        if (!ok) allOk = false;
        await sleep(350);
      }
      return allOk;
    }

    const isZip = backup.kind === 'zip';
    const mime = isZip ? 'application/zip' : 'application/json';
    const blob = backup.blob || makeBlob(backup.text, mime);

    // 1) 桌面端：优先使用系统保存对话框。但无论失败还是用户取消，都继续走后续方式，绝不直接判失败
    if (!mobile && typeof hw.showSaveFilePicker === 'function') {
      try {
        const handle = await hw.showSaveFilePicker({
          suggestedName: fname,
          types: [{
            description: isZip ? 'ZIP 压缩包' : 'JSON 文件',
            accept: isZip ? { 'application/zip': ['.zip'] } : { 'application/json': ['.json'] },
          }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (e) {
        console.warn('[WBM] 系统保存对话框未完成，改用下载方式', e);
      }
    }

    // 2) iOS：优先系统分享面板保存到「文件」
    if (ios) {
      if (await tryShareFile(blob, fname, mime)) return true;
    }

    // 3) 浏览器下载（在宿主页面触发 <a download>）
    try {
      downloadBlobInHost(blob, fname);
      return true;
    } catch (e) {
      console.warn('[WBM] 宿主页面下载失败，尝试 iframe 内下载', e);
    }

    // 4) 兜底：脚本 iframe 内触发下载
    try {
      triggerAnchorDownload(blob, fname, document, window);
      return true;
    } catch (e) {
      console.warn('[WBM] iframe 内下载失败', e);
    }

    // 5) 最后再尝试系统分享（Android 等支持分享文件的浏览器）
    if (!ios) {
      if (await tryShareFile(blob, fname, mime)) return true;
    }

    return false;
  }

  async function copyTextToClipboard(text) {
    const hw = getHostWindow();
    try {
      if (hw.navigator && hw.navigator.clipboard && hw.navigator.clipboard.writeText) {
        await hw.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      console.warn('[WBM] clipboard.writeText 失败，降级', e);
    }
    try {
      const doc = getHostDocument();
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  let jsZipPromise = null;
  function loadSingleScript(doc, src, timeoutMs, sri) {
    return new Promise((resolve, reject) => {
      const s = doc.createElement('script');
      let done = false;
      const finish = (ok, err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        s.onload = null;
        s.onerror = null;
        if (ok) resolve();
        else {
          try { s.remove(); } catch (e) {}
          reject(err || new Error('加载失败'));
        }
      };
      const timer = setTimeout(() => finish(false, new Error('加载超时')), timeoutMs || 5000);
      s.src = src;
      s.async = true;
      if (sri) {
        s.integrity = sri;
        s.crossOrigin = 'anonymous';
      }
      s.onload = () => finish(true);
      s.onerror = () => finish(false, new Error('加载失败或完整性校验失败'));
      try { (doc.head || doc.documentElement).appendChild(s); } catch (e) { finish(false, e); }
    });
  }

  function loadJSZip() {
    const hw = getHostWindow();
    if (hw.JSZip) return Promise.resolve(hw.JSZip);
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (jsZipPromise) return jsZipPromise;
    try {
      if (hw.navigator && hw.navigator.onLine === false) {
        return Promise.reject(new Error('设备离线，无法加载 JSZip'));
      }
    } catch (e) { /* ignore */ }
    const doc = getHostDocument();
    const cdns = [
      'https://cdn.staticfile.net/jszip/3.10.1/jszip.min.js',
      'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
      'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js',
    ];
    // 并行尝试所有 CDN：任一成功即用；全部失败/超时才降级（总耗时 ≤ 5s，而不是逐源累计 15s）
    jsZipPromise = new Promise((resolve, reject) => {
      let pending = cdns.length;
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        pending--;
        if (pending > 0) return;
        settled = true;
        jsZipPromise = null;
        reject(err || new Error('JSZip 加载失败（网络不可用）'));
      };
      cdns.forEach((src) => {
        loadSingleScript(doc, src, 5000, JSZIP_SRI).then(() => {
          if (settled) return;
          const lib = hw.JSZip || window.JSZip;
          if (lib) {
            settled = true;
            resolve(lib);
            return;
          }
          finish(new Error('JSZip 加载后未就绪'));
        }).catch((e) => {
          console.warn('[WBM] JSZip 源加载失败:', src, e && e.message ? e.message : e);
          finish(e);
        });
      });
    });
    return jsZipPromise;
  }


  // ============================================================
  // 绑定信息 & 备份打包
  // ============================================================

  // 角色卡绑定结构：book -> { global, chat, chars: Map<charKey, { name, current }> }
  // 酒馆助手目前只允许修改「当前角色卡」的绑定（rebindCharWorldbooks 仅支持 'current'），
  // 因此只有 current 的角色卡可以自动解除绑定，其余仅提示。
  async function collectBindings() {
    const map = new Map();
    const ensure = (name) => {
      let b = map.get(name);
      if (!b) {
        b = { global: false, chat: false, chars: new Map() };
        map.set(name, b);
      }
      return b;
    };

    try {
      WB.globalNames().forEach((n) => { if (n) ensure(n).global = true; });
    } catch (e) { console.warn('[WBM] 读取全局世界书失败', e); }
    try {
      const c = WB.chatName();
      if (c) ensure(c).chat = true;
    } catch (e) { console.warn('[WBM] 读取当前聊天世界书失败', e); }

    let chars = [];
    let currentCharKey = '';
    try {
      const ctx = getSTContext();
      const st = getST();
      chars = asArray(ctx.characters || st.characters);
      const inGroup = !!ctx.groupId;
      const cid = ctx.characterId;
      if (!inGroup && cid !== undefined && cid !== null && cid !== '' && cid !== -1) {
        const cur = chars[Number(cid)];
        if (cur) {
          currentCharKey = (typeof cur.avatar === 'string' && cur.avatar) ? cur.avatar : (cur.name || cur.avatar || '');
        }
      }
    } catch (e) { /* ignore */ }

    await Promise.all(chars.map(async (ch) => {
      if (!ch) return;
      const display = ch.name || ch.avatar || '未知角色';
      const charKey = (typeof ch.avatar === 'string' && ch.avatar) ? ch.avatar : (ch.name || display);
      const lookupIds = [];
      if (typeof ch.avatar === 'string' && ch.avatar) lookupIds.push(ch.avatar);
      if (ch.name && ch.name !== ch.avatar) lookupIds.push(ch.name);
      let wb = null;
      for (const id of lookupIds) {
        try {
          wb = await WB.charNames(id);
          if (wb) break;
        } catch (e) { /* try next */ }
      }
      if (!wb) {
        const legacy = (ch.data && ch.data.extensions && (ch.data.extensions.world || ch.data.extensions.worldbook)) ||
          (ch.data && ch.data.world) || ch.worldbook || '';
        if (legacy) wb = { primary: legacy, additional: [] };
      }
      if (!wb) return;
      const names = [];
      if (wb.primary) names.push(wb.primary);
      if (Array.isArray(wb.additional)) names.push(...wb.additional);
      const isCurrent = !!currentCharKey && charKey === currentCharKey;
      for (const n of names) {
        if (n) ensure(n).chars.set(charKey, { name: display, current: isCurrent });
      }
    }));
    return map;
  }

  async function prepareBooksBackup(names) {
    const ts = timestamp();
    const files = [];
    const usedNames = new Set();
    for (const name of names) {
      let entries;
      try {
        entries = await WB.get(name);
      } catch (e) {
        throw new Error(`读取世界书「${name}」失败：${e && e.message ? e.message : e}`);
      }
      const base = sanitizeFilename(name);
      let fileName = base + '.json';
      let seq = 2;
      while (usedNames.has(fileName.toLowerCase())) {
        fileName = base + '_' + (seq++) + '.json';
      }
      usedNames.add(fileName.toLowerCase());
      files.push({
        name: fileName,
        text: JSON.stringify(exportWorldbookFile(entries), null, 2),
      });
    }
    if (files.length === 1) {
      const text = files[0].text;
      return {
        kind: 'json',
        filename: `backup_${sanitizeFilename(names[0])}_${ts}.json`,
        text,
        blob: makeBlob(text, 'application/json'),
      };
    }
    try {
      const JSZip = await loadJSZip();
      const hw = getHostWindow();
      const zip = new JSZip();
      files.forEach((f) => zip.file(f.name, f.text));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      const hostBlob = hw.Blob ? new hw.Blob([blob], { type: 'application/zip' }) : blob;
      return { kind: 'zip', filename: `backup_worldbooks_${ts}.zip`, blob: hostBlob };
    } catch (e) {
      console.warn('[WBM] JSZip 不可用，降级为多文件下载', e);
      return { kind: 'multi', filename: `backup_worldbooks_${ts}`, files };
    }
  }

  // 解除全局启用 + 当前角色卡 + 当前聊天的绑定（其他角色卡酒馆助手暂不支持修改）
  async function cleanupBindings(deletedNames) {
    const set = new Set(deletedNames);
    let cleaned = 0;

    try {
      const globals = WB.globalNames();
      const next = globals.filter((n) => !set.has(n));
      if (next.length !== globals.length) {
        await WB.rebindGlobals(next);
        cleaned++;
      }
    } catch (e) {
      console.warn('[WBM] 解除全局绑定失败', e);
    }

    try {
      const cur = await WB.charNames('current');
      if (cur) {
        const primary = cur.primary && set.has(cur.primary) ? null : (cur.primary || null);
        const additional = asArray(cur.additional).filter((n) => !set.has(n));
        const changed = primary !== (cur.primary || null) || additional.length !== asArray(cur.additional).length;
        if (changed) {
          await WB.rebindChar('current', { primary, additional });
          cleaned++;
        }
      }
    } catch (e) {
      console.warn('[WBM] 解除当前角色卡绑定失败', e);
    }

    try {
      const chatBook = WB.chatName();
      if (chatBook && set.has(chatBook) && WB.canUnbindChat()) {
        if (await WB.unbindChat()) cleaned++;
      }
    } catch (e) {
      console.warn('[WBM] 解除当前聊天绑定失败', e);
    }
    return cleaned;
  }

  async function currentCharBindingAffected(names) {
    const set = new Set(names);
    try {
      const cur = await WB.charNames('current');
      if (!cur) return false;
      if (cur.primary && set.has(cur.primary)) return true;
      return asArray(cur.additional).some((n) => set.has(n));
    } catch (e) {
      return false;
    }
  }

  function formatCharBindings(charsMap) {
    if (!charsMap || !charsMap.size) return '';
    return Array.from(charsMap.values()).map((c) => {
      const name = typeof c === 'string' ? c : (c && c.name) || '未知角色';
      const current = typeof c === 'object' && c && c.current;
      return name + (current ? '（当前）' : '');
    }).join('、');
  }

  function hasNonCurrentCharBindings(charsMap) {
    if (!charsMap || !charsMap.size) return false;
    for (const c of charsMap.values()) {
      if (typeof c === 'object' && c && !c.current) return true;
    }
    return false;
  }

  function buildBindingsInfoHtml(names, bindings, chatDangling) {
    const rows = [];
    let hasOtherChars = false;
    for (const name of names) {
      const b = bindings.get(name);
      if (!b) continue;
      const tags = [];
      if (b.global) tags.push('全局启用');
      if (b.chat) tags.push('当前聊天绑定');
      const charText = formatCharBindings(b.chars);
      if (charText) tags.push('角色卡：' + charText);
      if (hasNonCurrentCharBindings(b.chars)) hasOtherChars = true;
      if (tags.length) {
        rows.push(`<li><b>${escapeHtml(name)}</b><span>${escapeHtml(tags.join(' · '))}</span></li>`);
      }
    }
    if (!rows.length) {
      return `<div class="wbm-info-box wbm-info-ok">${ICONS.check}<span>所选世界书未绑定到全局、角色卡或当前聊天</span></div>`;
    }
    const notes = [];
    if (hasOtherChars) notes.push('其他角色卡的绑定暂不支持自动解除，删除后请到对应角色卡中手动移除。');
    if (chatDangling.length) notes.push('当前版本酒馆助手不支持自动解除当前聊天绑定，删除后请在聊天设置中切换世界书。');
    return `<div class="wbm-info-box">
      <div class="wbm-info-title">${ICONS.alert}<span>这些世界书仍被引用</span></div>
      <ul class="wbm-info-list">${rows.join('')}</ul>
      ${notes.map((n) => `<p class="wbm-info-note">${escapeHtml(n)}</p>`).join('')}
    </div>`;
  }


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

  // ============================================================
  // HTML 构建
  // ============================================================

  function buildManagerHTML() {
    return `<div class="wbm-app">
  <header class="wbm-head">
    <div class="wbm-brand">
      <div class="wbm-logo">${ICONS.book}</div>
      <div>
        <h2 class="wbm-title">世界书管理<span class="wbm-ver" title="点击检查更新">v${VERSION}</span></h2>
        <p class="wbm-sub">批量筛选、编辑与删除世界书和条目</p>
      </div>
    </div>
    <div class="wbm-tabs" role="tablist">
      <button type="button" class="wbm-tab is-active" data-tab="entries" role="tab">条目</button>
      <button type="button" class="wbm-tab" data-tab="books" role="tab">世界书</button>
    </div>
  </header>

  <section class="wbm-panel is-active" data-panel="entries">
    <div class="wbm-toolbar">
      <select class="wbm-select wbm-book-select" id="wbm-book-select" aria-label="选择世界书"></select>
      <span class="wbm-stat" id="wbm-entry-stat"></span>
    </div>
    <div class="wbm-toolbar">
      <div class="wbm-search">${ICONS.search}<input id="wbm-search" type="search" placeholder="搜索标题、关键词、内容或 UID" autocomplete="off" spellcheck="false"></div>
      <select class="wbm-select wbm-select-sm" id="wbm-quick-filter" aria-label="筛选条目">
        <option value="all">全部条目</option>
        <option value="enabled">仅启用</option>
        <option value="disabled">仅禁用</option>
        <option value="constant">仅常驻</option>
        <option value="empty-content">空内容</option>
        <option value="empty-keys">空关键词</option>
        <option value="duplicate">重复内容</option>
      </select>
      <button type="button" class="wbm-icon-btn" id="wbm-undo" title="撤销上一步" hidden>${ICONS.undo}</button>
    </div>
    <div class="wbm-quick-row">
      <button type="button" class="wbm-chip" data-quick="all">全选筛选结果</button>
      <button type="button" class="wbm-chip" data-quick="invert">反选</button>
      <button type="button" class="wbm-chip" data-quick="none">清空选择</button>
    </div>
    <div class="wbm-list" id="wbm-entry-list"></div>
    <div class="wbm-drawer" id="wbm-op-drawer" hidden></div>
    <footer class="wbm-footer">
      <span class="wbm-sel-info" id="wbm-sel-info"></span>
      <div class="wbm-actions">
        <button type="button" class="wbm-btn" data-entry-act="enable">启用</button>
        <button type="button" class="wbm-btn" data-entry-act="disable">禁用</button>
        <button type="button" class="wbm-btn" data-entry-act="keywords">关键词</button>
        <button type="button" class="wbm-btn" data-entry-act="group">分组</button>
        <button type="button" class="wbm-btn" data-entry-act="replace">替换</button>
        <button type="button" class="wbm-btn wbm-btn-danger" data-entry-act="delete">删除</button>
      </div>
    </footer>
  </section>

  <section class="wbm-panel" data-panel="books">
    <div class="wbm-toolbar">
      <div class="wbm-search">${ICONS.search}<input id="wbm-book-search" type="search" placeholder="搜索世界书名称" autocomplete="off" spellcheck="false"></div>
      <select class="wbm-select wbm-select-sm" id="wbm-book-filter" aria-label="按绑定筛选">
        <option value="all">全部</option>
        <option value="bound">已绑定</option>
        <option value="unbound">未绑定</option>
        <option value="global">全局启用</option>
        <option value="chat">当前聊天</option>
        <option value="char">角色卡绑定</option>
      </select>
    </div>
    <div class="wbm-quick-row">
      <button type="button" class="wbm-chip" data-bquick="all">全选筛选结果</button>
      <button type="button" class="wbm-chip" data-bquick="invert">反选</button>
      <button type="button" class="wbm-chip" data-bquick="none">清空选择</button>
      <span class="wbm-stat" id="wbm-book-stat"></span>
    </div>
    <div class="wbm-list" id="wbm-book-list"></div>
    <footer class="wbm-footer">
      <span class="wbm-sel-info" id="wbm-book-sel-info"></span>
      <div class="wbm-actions">
        <button type="button" class="wbm-btn wbm-btn-danger" data-book-act="delete">删除选中世界书</button>
      </div>
    </footer>
  </section>
  <div class="wbm-sr-only" id="wbm-live" aria-live="polite" aria-atomic="true"></div>
</div>`;
  }

  function emptyListHtml(text, opts) {
    const o = (opts && typeof opts === 'object') ? opts : { showIcon: opts !== false };
    const showIcon = o.showIcon !== false;
    const caption = escapeHtml(text);
    const action = o.actionLabel
      ? `<button type="button" class="wbm-btn" ${o.actionAttrs || ''}>${escapeHtml(o.actionLabel)}</button>`
      : '';
    return `<div class="wbm-empty">${showIcon ? ICONS.book : ''}<span>${caption}</span>${action}</div>`;
  }

  function loadingListHtml(text) {
    return `<div class="wbm-empty wbm-loading"><span class="wbm-spinner"></span><span>${escapeHtml(text || '加载中…')}</span></div>`;
  }

  function entryRowHtml(v) {
    const name = v.name || '（未命名）';
    const badges = [];
    badges.push(v.type === 'selective'
      ? `<span class="wbm-badge">${TYPE_LABELS[v.type]}</span>`
      : `<span class="wbm-badge wbm-badge-type">${TYPE_LABELS[v.type] || v.type}</span>`);
    badges.push(v.enabled
      ? '<span class="wbm-badge wbm-badge-on">启用</span>'
      : '<span class="wbm-badge wbm-badge-off">禁用</span>');
    if (v.group) badges.push(`<span class="wbm-badge">组 ${escapeHtml(v.group)}</span>`);

    let keysLine = '';
    if (v.keys.length) {
      keysLine = '关键词：' + v.keys.join('、');
      if (v.keysSecondary.length) keysLine += ' ｜ 次要：' + v.keysSecondary.join('、');
    } else if (v.keysSecondary.length) {
      keysLine = '次要关键词：' + v.keysSecondary.join('、');
    } else if (v.type === 'selective') {
      keysLine = '关键词：无';
    }
    const preview = v.content.trim() ? truncate(v.content.trim(), 180).replace(/\s+/g, ' ') : '（无内容）';
    const more = v.content.trim().length > 180 ? '…' : '';

    return `<div class="wbm-row" tabindex="0" role="option" aria-selected="${S.selected.has(v.uid) ? 'true' : 'false'}">
      <input class="wbm-check" type="checkbox" data-check ${S.selected.has(v.uid) ? 'checked' : ''} aria-label="选择条目" tabindex="-1">
      <div class="wbm-row-main">
        <div class="wbm-row-title">
          <span class="wbm-row-name">${escapeHtml(name)}</span>
          ${badges.join('')}
          <span class="wbm-row-meta">#${v.uid} · 顺序 ${v.order}</span>
        </div>
        ${keysLine ? `<div class="wbm-row-keys">${escapeHtml(keysLine)}</div>` : ''}
        <div class="wbm-row-preview">${escapeHtml(preview)}${more}</div>
      </div>
      <button type="button" class="wbm-expand" data-expand aria-label="展开详情">${ICONS.chevron}</button>
    </div>`;
  }

  function positionText(v) {
    if (v.positionType === 'at_depth') {
      return `深度 ${v.depth} · ${ROLE_LABELS[v.role] || v.role}`;
    }
    return POSITION_LABELS[v.positionType] || v.positionType || '未知';
  }

  function detailHtml(v) {
    const kvs = [];
    const add = (k, val) => {
      if (val !== '' && val != null) {
        kvs.push(`<div class="wbm-kv"><span>${escapeHtml(k)}</span><b>${escapeHtml(String(val))}</b></div>`);
      }
    };
    add('UID', v.uid);
    add('类型', TYPE_LABELS[v.type] + (v.type === 'selective' ? ' · ' + (LOGIC_LABELS[v.logic] || v.logic) : ''));
    add('状态', v.enabled ? '启用' : '禁用');
    add('顺序', v.order);
    add('概率', v.probability + '%');
    add('位置', positionText(v));
    add('扫描深度', v.scanDepth === 'same_as_global' || v.scanDepth == null ? '跟随全局' : String(v.scanDepth));
    if (v.group) add('分组', `${v.group} · 权重 ${v.groupWeight}${v.groupOverride ? ' · 覆盖' : ''}`);

    const rec = [];
    if (v.recursion.preventIncoming) rec.push('禁止其它条目递归激活本条目');
    if (v.recursion.preventOutgoing) rec.push('本条目不递归激活其它条目');
    if (v.recursion.delayUntil != null) rec.push(`延迟至第 ${v.recursion.delayUntil} 级`);
    if (rec.length) add('递归', rec.join('；'));

    const eff = [];
    if (v.effect.sticky != null) eff.push(`黏性 ${v.effect.sticky}`);
    if (v.effect.cooldown != null) eff.push(`冷却 ${v.effect.cooldown}`);
    if (v.effect.delay != null) eff.push(`延迟 ${v.effect.delay}`);
    if (eff.length) add('效果', eff.join(' · '));

    const lines = [];
    if (v.keys.length) lines.push(`<div class="wbm-detail-line"><span>主关键词</span><b>${escapeHtml(v.keys.join('、'))}</b></div>`);
    if (v.keysSecondary.length) lines.push(`<div class="wbm-detail-line"><span>次要关键词</span><b>${escapeHtml(v.keysSecondary.join('、'))}</b></div>`);

    return `<div class="wbm-kv-grid">${kvs.join('')}</div>
      ${lines.join('')}
      <div>
        <div class="wbm-detail-label">内容</div>
        ${v.content ? `<pre class="wbm-pre">${escapeHtml(v.content)}</pre>` : '<p class="wbm-empty-inline">（无内容）</p>'}
      </div>`;
  }

  function entryBlockHtml(v) {
    const open = S.expanded.has(v.uid);
    return `<div class="wbm-entry${S.selected.has(v.uid) ? ' is-selected' : ''}${open ? ' is-open' : ''}" data-uid="${v.uid}">` +
      entryRowHtml(v) +
      (open ? `<div class="wbm-detail">${detailHtml(v)}</div>` : '') +
      `</div>`;
  }

  function bookRowHtml(name) {
    const b = S.bindings.get(name) || { global: false, chat: false, chars: new Map() };
    const count = countsCache.get(name);
    const badges = [];
    if (b.global) badges.push('<span class="wbm-badge wbm-badge-type">全局启用</span>');
    if (b.chat) badges.push('<span class="wbm-badge wbm-badge-type">当前聊天</span>');
    if (b.chars.size) {
      const charText = formatCharBindings(b.chars);
      badges.push(`<span class="wbm-badge wbm-badge-warn">角色卡：${escapeHtml(charText)}</span>`);
    }
    if (!badges.length) badges.push('<span class="wbm-badge">未绑定</span>');
    return `<div class="wbm-entry wbm-book${S.bookSelected.has(name) ? ' is-selected' : ''}" data-book="${escapeHtml(name)}">
      <div class="wbm-row" tabindex="0" role="option" aria-selected="${S.bookSelected.has(name) ? 'true' : 'false'}">
        <input class="wbm-check" type="checkbox" data-book-check ${S.bookSelected.has(name) ? 'checked' : ''} aria-label="选择世界书" tabindex="-1">
        <div class="wbm-row-main">
          <div class="wbm-row-title">
            <span class="wbm-row-name">${escapeHtml(name)}</span>
            <span class="wbm-row-meta" data-book-count>${count == null ? '' : count + ' 条'}</span>
          </div>
          <div class="wbm-row-badges">${badges.join('')}</div>
        </div>
      </div>
    </div>`;
  }

  function keywordDrawerHtml() {
    return `<div class="wbm-drawer-head">
      <span>批量修改关键词</span>
      <button type="button" class="wbm-icon-btn" data-drawer-close aria-label="关闭">${ICONS.x}</button>
    </div>
    <div class="wbm-field">
      <select class="wbm-select" id="wbm-kw-target">
        <option value="primary">主关键词</option>
        <option value="secondary">次要关键词</option>
      </select>
      <select class="wbm-select" id="wbm-kw-mode">
        <option value="add">添加</option>
        <option value="remove">删除</option>
        <option value="replace">替换</option>
      </select>
    </div>
    <div class="wbm-field" data-kw-row="add">
      <input class="wbm-input" id="wbm-kw-add" type="text" placeholder="关键词，用逗号分隔" autocomplete="off" spellcheck="false">
    </div>
    <div class="wbm-field" data-kw-row="remove" hidden>
      <input class="wbm-input" id="wbm-kw-remove" type="text" placeholder="要移除的关键词，用逗号分隔" autocomplete="off" spellcheck="false">
    </div>
    <div class="wbm-field" data-kw-row="replace" hidden>
      <input class="wbm-input" id="wbm-kw-find" type="text" placeholder="查找" autocomplete="off" spellcheck="false">
      <span class="wbm-arrow">→</span>
      <input class="wbm-input" id="wbm-kw-rep" type="text" placeholder="替换为（可留空）" autocomplete="off" spellcheck="false">
      <label class="wbm-check-label"><input type="checkbox" id="wbm-kw-regex">正则</label>
    </div>
    <div class="wbm-drawer-foot">
      <span class="wbm-hint">作用于已选的 <b data-sel-count>0</b> 个条目</span>
      <span class="wbm-msg" id="wbm-kw-msg"></span>
      <button type="button" class="wbm-btn wbm-btn-primary" data-kw-run>执行</button>
    </div>`;
  }

  function groupDrawerHtml() {
    return `<div class="wbm-drawer-head">
      <span>批量修改分组</span>
      <button type="button" class="wbm-icon-btn" data-drawer-close aria-label="关闭">${ICONS.x}</button>
    </div>
    <div class="wbm-field">
      <span class="wbm-hint">组名</span>
      <input class="wbm-input" id="wbm-grp-name" type="text" placeholder="输入组名（留空则清除）" autocomplete="off" spellcheck="false">
      <button type="button" class="wbm-btn" data-grp-run="name">应用</button>
    </div>
    <div class="wbm-field">
      <span class="wbm-hint">权重</span>
      <input class="wbm-input" id="wbm-grp-weight" type="number" value="100" min="0" step="1" style="flex:0 1 100px;">
      <button type="button" class="wbm-btn" data-grp-run="weight">应用</button>
      <span class="wbm-hint" style="margin-left:4px;">覆盖</span>
      <select class="wbm-select" id="wbm-grp-override">
        <option value="1">开启</option>
        <option value="0">关闭</option>
      </select>
      <button type="button" class="wbm-btn" data-grp-run="override">应用</button>
    </div>
    <div class="wbm-drawer-foot">
      <span class="wbm-hint">作用于已选的 <b data-sel-count>0</b> 个条目</span>
      <span class="wbm-msg" id="wbm-grp-msg"></span>
    </div>`;
  }

  function replaceDrawerHtml() {
    return `<div class="wbm-drawer-head">
      <span>批量替换文本</span>
      <button type="button" class="wbm-icon-btn" data-drawer-close aria-label="关闭">${ICONS.x}</button>
    </div>
    <div class="wbm-field">
      <select class="wbm-select" id="wbm-rpl-target">
        <option value="content">内容</option>
        <option value="name">标题</option>
        <option value="key">主关键词</option>
        <option value="keysecondary">次要关键词</option>
      </select>
      <label class="wbm-check-label"><input type="checkbox" id="wbm-rpl-regex">正则</label>
      <label class="wbm-check-label"><input type="checkbox" id="wbm-rpl-case">区分大小写</label>
    </div>
    <div class="wbm-field">
      <input class="wbm-input" id="wbm-rpl-find" type="text" placeholder="查找内容" autocomplete="off" spellcheck="false">
      <span class="wbm-arrow">→</span>
      <input class="wbm-input" id="wbm-rpl-with" type="text" placeholder="替换为（留空 = 删除）" autocomplete="off" spellcheck="false">
    </div>
    <div class="wbm-drawer-foot">
      <span class="wbm-hint">作用于已选的 <b data-sel-count>0</b> 个条目</span>
      <span class="wbm-msg" id="wbm-rpl-result"></span>
      <span style="display:inline-flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="wbm-btn" data-rpl-preview>预览匹配</button>
        <button type="button" class="wbm-btn wbm-btn-primary" data-rpl-run>执行替换</button>
      </span>
    </div>`;
  }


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

  // ============================================================
  // 批量操作
  // ============================================================

  function selectedViewEntries() {
    if (!S.selected.size) return [];
    return S.viewEntries.filter((v) => S.selected.has(v.uid));
  }

  async function runBatch(label, uids, mutate, opts) {
    if (S.busy) return null;
    const book = S.currentBook;
    if (!book) {
      notify('warning', '请先选择世界书');
      return null;
    }
    const targets = new Set(Array.from(uids).map(Number));
    if (!targets.size) {
      notify('warning', '请先选择条目');
      return null;
    }
    const quiet = !!(opts && opts.quiet);
    setBusy(true, label + '中…');
    let snapshot = null;
    let checked = 0;
    let changed = 0;
    try {
      await WB.updateWith(book, (all) => {
        const list = asArray(all);
        if (!snapshot) snapshot = cloneEntries(list);
        for (const raw of list) {
          const uid = Number(raw.uid);
          if (!targets.has(uid)) continue;
          checked++;
          const before = fingerprint(raw);
          try { mutate(raw); } catch (err) { console.warn('[WBM] 修改条目出错', uid, err); }
          if (fingerprint(raw) !== before) changed++;
        }
        return list;
      }, { render: 'debounced' });
      if (changed > 0 && snapshot) pushUndo(book, snapshot, label);
    } catch (e) {
      console.error('[WBM] 批量操作失败', e);
      notify('error', label + '失败：' + (e && e.message ? e.message : e));
      setBusy(false);
      return null;
    }
    setBusy(false);
    if (!quiet) {
      if (changed === 0) notify('info', `已检查 ${checked} 个条目，没有需要修改的内容`);
      else notify('success', `${label}完成：修改 ${changed} / ${checked} 个条目`);
    }
    await reloadBook({ preserveScroll: true });
    return { changed, checked };
  }

  async function toggleSelectedEnabled(enabled) {
    if (S.busy || !S.currentBook) return;
    if (!S.selected.size) {
      notify('warning', '请先选择条目');
      return;
    }
    const targets = S.viewEntries.filter((v) => S.selected.has(v.uid) && v.enabled !== enabled);
    if (!targets.length) {
      notify('info', enabled ? '已选条目均已启用' : '已选条目均已禁用');
      return;
    }
    await runBatch(enabled ? '启用条目' : '禁用条目', new Set(targets.map((v) => v.uid)), (raw) => {
      raw.enabled = enabled;
    });
  }

  function openDrawer(type) {
    if (S.busy || !S.currentBook) return;
    if (!S.selected.size) {
      notify('warning', '请先选择条目');
      return;
    }
    if (S.drawer === type) {
      closeDrawer();
      return;
    }
    S.drawer = type;
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    drawer.hidden = false;
    if (S.root) S.root.classList.add('wbm-sheet-open');
    if (type === 'keywords') {
      drawer.innerHTML = keywordDrawerHtml();
      syncKeywordRows();
    } else if (type === 'group') {
      drawer.innerHTML = groupDrawerHtml();
    } else if (type === 'replace') {
      drawer.innerHTML = replaceDrawerHtml();
    }
    updateEntryUI();
  }

  function closeDrawer() {
    S.drawer = null;
    const drawer = q('#wbm-op-drawer');
    if (drawer) {
      drawer.hidden = true;
      drawer.innerHTML = '';
    }
    if (S.root) S.root.classList.remove('wbm-sheet-open');
    updateEntryUI();
  }

  function syncKeywordRows() {
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    const modeSel = drawer.querySelector('#wbm-kw-mode');
    if (!modeSel) return;
    const mode = modeSel.value;
    drawer.querySelectorAll('[data-kw-row]').forEach((row) => {
      row.hidden = row.dataset.kwRow !== mode;
    });
  }

  async function runKeywordOp() {
    if (S.busy || !S.currentBook) return;
    if (!S.selected.size) {
      notify('warning', '请先选择条目');
      return;
    }
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    const target = drawer.querySelector('#wbm-kw-target').value === 'secondary' ? 'secondary' : 'primary';
    const mode = drawer.querySelector('#wbm-kw-mode').value;
    const msgEl = drawer.querySelector('#wbm-kw-msg');
    const setMsg = (text, cls) => {
      if (msgEl) {
        msgEl.textContent = text || '';
        msgEl.className = 'wbm-msg' + (cls ? ' ' + cls : '');
      }
    };
    setMsg('');
    const uids = new Set(S.selected);

    if (mode === 'add') {
      const list = parseKeywordList(drawer.querySelector('#wbm-kw-add').value);
      if (!list.length) {
        notify('warning', '请输入要添加的关键词');
        return;
      }
      const res = await runBatch('添加关键词', uids, (raw) => {
        const arr = keywordArray(raw, target);
        const exists = new Set(arr.map(keywordText));
        let changed = false;
        for (const kw of list) {
          if (!exists.has(kw)) {
            exists.add(kw);
            arr.push(kw);
            changed = true;
          }
        }
        if (changed) setKeywordArray(raw, target, dedupeKeywords(arr));
      }, { quiet: true });
      if (res && res.changed) {
        const input = q('#wbm-kw-add');
        if (input) input.value = '';
        setMsg(`已修改 ${res.changed} 个条目`, 'is-ok');
      } else if (res) {
        setMsg('没有新增关键词', 'is-warn');
      }
    } else if (mode === 'remove') {
      const list = parseKeywordList(drawer.querySelector('#wbm-kw-remove').value);
      if (!list.length) {
        notify('warning', '请输入要移除的关键词');
        return;
      }
      const lower = new Set(list.map((k) => k.toLowerCase()));
      const res = await runBatch('移除关键词', uids, (raw) => {
        const arr = keywordArray(raw, target);
        const next = arr.filter((k) => !lower.has(keywordText(k).trim().toLowerCase()));
        if (next.length !== arr.length) setKeywordArray(raw, target, dedupeKeywords(next));
      }, { quiet: true });
      if (res && res.changed) {
        const input = q('#wbm-kw-remove');
        if (input) input.value = '';
        setMsg(`已修改 ${res.changed} 个条目`, 'is-ok');
      } else if (res) {
        setMsg('没有匹配的关键词', 'is-warn');
      }
    } else {
      const findStr = drawer.querySelector('#wbm-kw-find').value;
      const replStr = drawer.querySelector('#wbm-kw-rep').value || '';
      const useRegex = drawer.querySelector('#wbm-kw-regex').checked;
      if (!findStr) {
        notify('warning', '请输入查找内容');
        return;
      }
      let regex;
      try {
        regex = new RegExp(useRegex ? findStr : escapeRegExp(findStr), 'g');
      } catch (e) {
        notify('error', '正则表达式语法错误：' + e.message);
        return;
      }
      const safeRepl = useRegex ? replStr : replStr.replace(/\$/g, '$$$$');
      const res = await runBatch('替换关键词', uids, (raw) => {
        const arr = keywordArray(raw, target);
        const t = transformKeywordTexts(arr, regex, safeRepl);
        if (t.changed) setKeywordArray(raw, target, t.next);
      }, { quiet: true });
      if (res && res.changed) setMsg(`已修改 ${res.changed} 个条目`, 'is-ok');
      else if (res) setMsg('没有匹配的关键词', 'is-warn');
    }
  }

  async function runGroupOp(field) {
    if (S.busy || !S.currentBook) return;
    if (!S.selected.size) {
      notify('warning', '请先选择条目');
      return;
    }
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    const msgEl = drawer.querySelector('#wbm-grp-msg');
    const setMsg = (text, cls) => {
      if (msgEl) {
        msgEl.textContent = text || '';
        msgEl.className = 'wbm-msg' + (cls ? ' ' + cls : '');
      }
    };
    setMsg('');
    const uids = new Set(S.selected);
    let res = null;
    const quiet = { quiet: true };
    if (field === 'name') {
      const val = (drawer.querySelector('#wbm-grp-name').value || '').trim();
      res = await runBatch(val ? '设置分组名' : '清除分组名', uids, (raw) => {
        setGroupField(raw, 'group', val);
      }, quiet);
    } else if (field === 'weight') {
      const rawVal = drawer.querySelector('#wbm-grp-weight').value;
      const val = Number(rawVal);
      if (rawVal === '' || !Number.isFinite(val) || val < 0) {
        notify('warning', '请输入有效的权重数值（≥ 0）');
        return;
      }
      res = await runBatch('设置分组权重', uids, (raw) => {
        setGroupField(raw, 'groupWeight', Math.floor(val));
      }, quiet);
    } else if (field === 'override') {
      const val = drawer.querySelector('#wbm-grp-override').value === '1';
      res = await runBatch(val ? '开启分组覆盖' : '关闭分组覆盖', uids, (raw) => {
        setGroupField(raw, 'groupOverride', val);
      }, quiet);
    }
    if (res && res.changed) setMsg(`已修改 ${res.changed} 个条目`, 'is-ok');
    else if (res) setMsg('没有需要修改的内容', 'is-warn');
  }

  function buildReplaceRegex() {
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return { error: '操作面板已关闭' };
    const findStr = drawer.querySelector('#wbm-rpl-find').value;
    if (!findStr) return { error: '请输入查找内容' };
    const useRegex = drawer.querySelector('#wbm-rpl-regex').checked;
    const caseSensitive = drawer.querySelector('#wbm-rpl-case').checked;
    try {
      const regex = new RegExp(useRegex ? findStr : escapeRegExp(findStr), caseSensitive ? 'g' : 'gi');
      return { regex, useRegex };
    } catch (e) {
      return { error: '正则语法错误：' + e.message };
    }
  }

  function viewFieldStrings(v, field) {
    if (field === 'content') return [v.content || ''];
    if (field === 'name') return [v.name || ''];
    if (field === 'key') return v.keys;
    return v.keysSecondary;
  }

  function matchesFieldReplace(v, field, regex) {
    return viewFieldStrings(v, field).some((s) => testRegex(regex, s));
  }

  function previewReplace() {
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    const resultEl = drawer.querySelector('#wbm-rpl-result');
    const setResult = (text, cls) => {
      if (resultEl) {
        resultEl.textContent = text || '';
        resultEl.className = 'wbm-msg' + (cls ? ' ' + cls : '');
      }
    };
    const built = buildReplaceRegex();
    if (built.error) {
      setResult(built.error, 'is-err');
      return;
    }
    const entries = selectedViewEntries();
    if (!entries.length) {
      notify('warning', '请先选择条目');
      return;
    }
    const field = drawer.querySelector('#wbm-rpl-target').value;
    const matched = entries.filter((v) => matchesFieldReplace(v, field, built.regex));
    setResult(`在 ${entries.length} 个已选条目中，${matched.length} 个包含匹配`, matched.length ? 'is-ok' : 'is-warn');
    if (!matched.length) notify('info', '没有找到匹配');
  }

  async function runReplace() {
    if (S.busy || !S.currentBook) return;
    if (!S.selected.size) {
      notify('warning', '请先选择条目');
      return;
    }
    const drawer = q('#wbm-op-drawer');
    if (!drawer) return;
    const resultEl = drawer.querySelector('#wbm-rpl-result');
    const setResult = (text, cls) => {
      if (resultEl) {
        resultEl.textContent = text || '';
        resultEl.className = 'wbm-msg' + (cls ? ' ' + cls : '');
      }
    };
    const built = buildReplaceRegex();
    if (built.error) {
      notify('warning', built.error);
      return;
    }
    const { regex, useRegex } = built;
    const field = drawer.querySelector('#wbm-rpl-target').value;
    const findStr = drawer.querySelector('#wbm-rpl-find').value;
    const replStr = drawer.querySelector('#wbm-rpl-with').value || '';
    const targets = selectedViewEntries().filter((v) => matchesFieldReplace(v, field, regex));
    if (!targets.length) {
      notify('info', '没有找到匹配的条目');
      setResult('没有匹配', 'is-warn');
      return;
    }
    const fieldLabel = FIELD_LABELS[field] || field;
    const ok = await confirmDialog(
      '确认批量替换',
      `将在 <b>${targets.length}</b> 个已选条目的<b>${escapeHtml(fieldLabel)}</b>中，把「${escapeHtml(findStr)}」替换为「${escapeHtml(replStr || '（空）')}」。<br>执行后可使用「撤销」恢复。`,
      { okButton: '确认替换' }
    );
    if (!ok) return;
    const safeRepl = useRegex ? replStr : replStr.replace(/\$/g, '$$$$');
    const uids = new Set(targets.map((v) => v.uid));
    const res = await runBatch('批量替换', uids, (raw) => {
      if (field === 'content') {
        const before = raw.content || '';
        const after = replaceWithRegex(before, regex, safeRepl);
        if (after !== before) raw.content = after;
      } else if (field === 'name') {
        const before = raw.name || '';
        const after = replaceWithRegex(before, regex, safeRepl);
        if (after !== before) raw.name = after;
      } else {
        const which = field === 'key' ? 'primary' : 'secondary';
        const arr = keywordArray(raw, which);
        const t = transformKeywordTexts(arr, regex, safeRepl);
        if (t.changed) setKeywordArray(raw, which, t.next);
      }
    }, { quiet: true });
    if (res) setResult(res.changed ? `已修改 ${res.changed} 个条目` : '没有需要修改的内容', res.changed ? 'is-ok' : 'is-warn');
  }

  async function undoLast() {
    if (S.busy || !S.currentBook) return;
    const book = S.currentBook;
    const stack = undoStacks.get(book);
    if (!stack || !stack.length) return;
    const item = stack[stack.length - 1];
    setBusy(true, '正在撤销…');
    try {
      await WB.replace(book, item.entries, { render: 'debounced' });
      stack.pop();
      notify('success', '已撤销：' + item.label);
    } catch (e) {
      console.error('[WBM] 撤销失败', e);
      notify('error', '撤销失败：' + (e && e.message ? e.message : e));
    }
    setBusy(false);
    await reloadBook({ preserveScroll: true });
  }


  // ============================================================
  // 确认弹窗 / 删除流程
  // ============================================================

  async function confirmDialog(title, descHtml, opts) {
    const STg = getST();
    const o = opts || {};
    const danger = o.danger !== false;
    ensureHostStyle();
    const html = withStyle(`<div class="wbm-dialog">
      <div class="wbm-dialog-icon${danger ? '' : ' wbm-ok'}">${danger ? ICONS.alert : ICONS.check}</div>
      <h3 class="wbm-dialog-title">${escapeHtml(title)}</h3>
      <p class="wbm-dialog-desc">${descHtml || ''}</p>
    </div>`);
    const res = await STg.callGenericPopup(html, STg.POPUP_TYPE.CONFIRM, '', {
      okButton: o.okButton || '确认',
      cancelButton: o.cancelButton || '取消',
      allowVerticalScrolling: true,
    });
    return res === STg.POPUP_RESULT.AFFIRMATIVE;
  }

  function backupTipText(backup) {
    const hw = getHostWindow();
    if (backup.kind === 'multi') return '当前无法打包 ZIP，将依次下载每个世界书的 JSON 文件。';
    if (isIOSDevice(hw)) return '点击保存后会弹出系统分享面板，选择「存储到文件」即可。';
    if (typeof hw.showSaveFilePicker === 'function') return '点击保存后可选择保存位置和文件名。';
    return '点击保存后浏览器会下载文件；如文件名乱码，可先复制文件名再手动重命名。';
  }

  async function showBackupDialog(backup, opts) {
    const STg = getST();
    let saved = false;
    const kindLabel = backup.kind === 'zip' ? 'ZIP 压缩包' : backup.kind === 'multi' ? '多个 JSON 文件' : 'JSON 世界书文件';
    const showName = backup.kind !== 'multi';
    const allowCopy = backup.kind === 'json';
    const unit = escapeHtml(opts.unit || '');
    ensureHostStyle();
    const html = withStyle(`<div class="wbm-dialog">
      <div class="wbm-dialog-icon wbm-ok">${ICONS.check}</div>
      <h3 class="wbm-dialog-title">备份已就绪</h3>
      <p class="wbm-dialog-desc">${escapeHtml(kindLabel)} · ${opts.count} ${unit}</p>
      ${showName ? `<div class="wbm-field-block">
        <label class="wbm-label" for="wbm-backup-name">文件名</label>
        <input class="wbm-input" id="wbm-backup-name" type="text" value="${escapeHtml(backup.filename)}" autocomplete="off" spellcheck="false">
      </div>` : ''}
      <button type="button" class="wbm-btn wbm-btn-primary wbm-btn-block" id="wbm-backup-save">${ICONS.download}<span>保存备份文件</span></button>
      ${allowCopy ? `<button type="button" class="wbm-btn wbm-btn-block" id="wbm-backup-copy">${ICONS.copy}<span>复制 JSON 到剪贴板</span></button>` : ''}
      <p class="wbm-backup-status" id="wbm-backup-status" aria-live="polite"></p>
      <p class="wbm-tip-box">${escapeHtml(backupTipText(backup))}</p>
      <p class="wbm-warn-line">${ICONS.alert}<span>请确认备份已保存，再点击「确认删除」</span></p>
    </div>`);

    const res = await STg.callGenericPopup(html, STg.POPUP_TYPE.CONFIRM, '', {
      okButton: '确认删除',
      cancelButton: '取消',
      allowVerticalScrolling: true,
      onOpen: async (pi) => {
        const dlg = pi && pi.dlg;
        if (!dlg) return;
        const qq = (s) => dlg.querySelector(s);
        const okBtn = dlg.querySelector('.popup-button-ok, .popup-button-okay, #dialogue_popup_ok');
        if (okBtn) {
          okBtn.disabled = true;
          okBtn.title = '请先保存备份文件';
        }
        const setSaved = (v) => {
          if (v) saved = true;
          if (okBtn && saved) {
            okBtn.disabled = false;
            okBtn.title = '';
          }
        };
        const statusEl = qq('#wbm-backup-status');
        const setStatus = (text, cls) => {
          if (!statusEl) return;
          statusEl.textContent = text || '';
          statusEl.className = 'wbm-backup-status' + (cls ? ' ' + cls : '');
        };
        const fnameInput = qq('#wbm-backup-name');
        if (fnameInput) fnameInput.addEventListener('focus', () => fnameInput.select());
        const saveBtn = qq('#wbm-backup-save');
        if (saveBtn) {
          saveBtn.addEventListener('click', async () => {
            const fname = ((fnameInput && fnameInput.value) || '').trim() || backup.filename;
            const oldHtml = saveBtn.innerHTML;
            saveBtn.disabled = true;
            saveBtn.textContent = '保存中…';
            try {
              const ok = await saveBackupFile(backup, fname);
              if (ok) {
                setSaved(true);
                setStatus('已保存：' + fname, 'is-ok');
                notify('success', '备份文件已保存');
              } else {
                setStatus('保存失败：请重试，或检查浏览器是否允许下载', 'is-err');
              }
            } catch (e) {
              console.warn('[WBM] 保存备份失败', e);
              setStatus('保存失败：' + (e && e.message ? e.message : e), 'is-err');
            }
            saveBtn.disabled = false;
            saveBtn.innerHTML = oldHtml;
          });
        }
        const copyBtn = qq('#wbm-backup-copy');
        if (copyBtn) {
          copyBtn.addEventListener('click', async () => {
            try {
              const ok = await copyTextToClipboard(backup.text || '');
              if (ok) {
                setSaved(true);
                setStatus('已复制到剪贴板，可粘贴保存为 .json 文件', 'is-ok');
                notify('success', 'JSON 已复制到剪贴板');
              } else {
                setStatus('复制失败，请改用保存备份文件', 'is-err');
              }
            } catch (e) {
              setStatus('复制失败：' + (e && e.message ? e.message : e), 'is-err');
            }
          });
        }
      },
    });
    if (res !== STg.POPUP_RESULT.AFFIRMATIVE) return false;
    if (!saved) {
      notify('warning', '还没有保存备份文件，已取消删除');
      return false;
    }
    return true;
  }

  // 返回 true 表示用户已确认（含备份已保存或无备份确认）
  async function askDeleteFlow(opts) {
    const STg = getST();
    let picked = 'backup';
    let extraInitDone = false;
    ensureHostStyle();
    const html = withStyle(`<div class="wbm-dialog">
      <div class="wbm-dialog-icon">${ICONS.alert}</div>
      <h3 class="wbm-dialog-title">${escapeHtml(opts.title)}</h3>
      <p class="wbm-dialog-desc">${escapeHtml(opts.desc || '')}</p>
      ${opts.extraHtml || ''}
      ${opts.checkboxHtml || ''}
      <div class="wbm-choice-group">
        <label class="wbm-choice"><input type="radio" name="wbm-backup-choice" value="backup" checked><div><strong>先导出备份（推荐）</strong><span>导出为可直接重新导入酒馆的 JSON 文件</span></div></label>
        <label class="wbm-choice"><input type="radio" name="wbm-backup-choice" value="none"><div><strong>不备份，直接删除</strong><span>删除后数据无法恢复</span></div></label>
      </div>
    </div>`);
    const res = await STg.callGenericPopup(html, STg.POPUP_TYPE.CONFIRM, '', {
      okButton: '下一步',
      cancelButton: '取消',
      allowVerticalScrolling: true,
      onOpen: async (pi) => {
        const dlg = pi && pi.dlg;
        if (!dlg || extraInitDone) return;
        extraInitDone = true;
        dlg.querySelectorAll('input[name="wbm-backup-choice"]').forEach((radio) => {
          radio.addEventListener('change', () => {
            if (radio.checked) picked = radio.value;
          });
        });
        if (typeof opts.onOpenExtra === 'function') opts.onOpenExtra(dlg);
      },
    });
    if (res !== STg.POPUP_RESULT.AFFIRMATIVE) return false;

    if (picked === 'none') {
      return await confirmDialog(
        '确认不备份并删除？',
        `将永久删除 <b>${opts.count}</b> ${escapeHtml(opts.unit || '')}，删除后无法恢复。`,
        { okButton: '仍要删除', danger: true }
      );
    }

    notify('info', '正在生成备份…');
    let backup;
    try {
      backup = await opts.prepareBackup();
    } catch (e) {
      console.error('[WBM] 生成备份失败', e);
      notify('error', '备份生成失败：' + (e && e.message ? e.message : e));
      return false;
    }
    return await showBackupDialog(backup, opts);
  }

  async function deleteSelectedEntries() {
    if (S.busy) return;
    if (!S.selected.size) {
      notify('warning', '请先选择要删除的条目');
      return;
    }
    const book = S.currentBook;
    if (!book) return;
    const uids = new Set(S.selected);
    let fresh;
    try {
      fresh = asArray(await WB.get(book));
    } catch (e) {
      notify('error', '读取世界书失败：' + (e && e.message ? e.message : e));
      return;
    }
    const targets = fresh.filter((raw) => !isBindingRaw(raw) && uids.has(Number(raw.uid)));
    if (!targets.length) {
      notify('warning', '选中的条目已不存在');
      await reloadBook();
      return;
    }
    const snapshot = cloneEntries(fresh);
    const ok = await askDeleteFlow({
      title: `删除 ${targets.length} 个条目`,
      desc: `来自世界书「${book}」的 ${targets.length} 个条目将被删除。`,
      count: targets.length,
      unit: '个条目',
      prepareBackup: async () => {
        const text = JSON.stringify(exportWorldbookFile(targets), null, 2);
        return {
          kind: 'json',
          filename: `backup_entries_${sanitizeFilename(book)}_${timestamp()}.json`,
          text,
          blob: makeBlob(text, 'application/json'),
        };
      },
    });
    if (!ok) return;

    setBusy(true, '删除中…');
    try {
      const result = await WB.deleteEntries(book, (entry) => !isBindingRaw(entry) && uids.has(Number(entry.uid)));
      const deleted = result && Array.isArray(result.deleted_entries) ? result.deleted_entries.length : targets.length;
      pushUndo(book, snapshot, `删除 ${deleted} 个条目`);
      for (const u of uids) S.selected.delete(u);
      closeDrawer();
      notify('success', `已删除 ${deleted} 个条目`);
    } catch (e) {
      console.error('[WBM] 删除条目失败', e);
      notify('error', '删除失败：' + (e && e.message ? e.message : e));
    }
    setBusy(false);
    await reloadBook({ preserveScroll: true });
  }

  async function deleteSelectedBooks() {
    if (S.busy) return;
    const names = S.bookNames.filter((n) => S.bookSelected.has(n));
    if (!names.length) {
      notify('warning', '请先选择要删除的世界书');
      return;
    }
    let bindings;
    try {
      bindings = await collectBindings();
    } catch (e) {
      bindings = new Map();
    }
    S.bindings = bindings;
    const chatAffectedNames = names.filter((n) => {
      const b = bindings.get(n);
      return b && b.chat;
    });
    const chatUnbindable = chatAffectedNames.length > 0 && WB.canUnbindChat();
    const chatDangling = chatUnbindable ? [] : chatAffectedNames;
    const hasGlobal = names.some((n) => {
      const b = bindings.get(n);
      return b && b.global;
    });
    const currentCharAffected = await currentCharBindingAffected(names);
    const hasUnbindable = hasGlobal || currentCharAffected || chatUnbindable;
    const unbindParts = [];
    if (hasGlobal) unbindParts.push('全局启用');
    if (currentCharAffected) unbindParts.push('当前角色卡');
    if (chatUnbindable) unbindParts.push('当前聊天');
    const unbindDesc = unbindParts.length
      ? '自动从' + unbindParts.join('、') + '中移除这些世界书'
      : '';
    let unbind = hasUnbindable;
    const ok = await askDeleteFlow({
      title: `删除 ${names.length} 本世界书`,
      desc: `${names.length} 本世界书及其全部条目将被删除。`,
      count: names.length,
      unit: '本世界书',
      extraHtml: buildBindingsInfoHtml(names, bindings, chatDangling),
      checkboxHtml: hasUnbindable
        ? `<label class="wbm-choice"><input type="checkbox" id="wbm-unbind-check" ${unbind ? 'checked' : ''}><div><strong>同时解除绑定</strong><span>${unbindDesc}</span></div></label>`
        : '',
      onOpenExtra: (dlg) => {
        const cb = dlg.querySelector('#wbm-unbind-check');
        if (cb) cb.addEventListener('change', () => { unbind = cb.checked; });
      },
      prepareBackup: () => prepareBooksBackup(names),
    });
    if (!ok) return;

    setBusy(true, '删除中…');
    let okCount = 0;
    let fail = 0;
    const deletedNames = [];
    for (let i = 0; i < names.length; i++) {
      const n = names[i];
      setBusyText(`删除中… ${i + 1}/${names.length}`);
      try {
        if (await WB.deleteBook(n)) {
          okCount++;
          deletedNames.push(n);
        } else {
          fail++;
        }
      } catch (e) {
        console.error('[WBM] 删除世界书失败', n, e);
        fail++;
      }
    }

    let cleaned = 0;
    if (unbind && deletedNames.length) {
      try { cleaned = await cleanupBindings(deletedNames); }
      catch (e) { console.warn('[WBM] 清理绑定失败', e); }
    }

    const deletedSet = new Set(deletedNames);
    S.bookNames = S.bookNames.filter((n) => !deletedSet.has(n));
    for (const n of Array.from(S.bookSelected)) if (deletedSet.has(n)) S.bookSelected.delete(n);
    deletedNames.forEach((n) => {
      countsCache.delete(n);
      undoStacks.delete(n);
    });
    saveCountsCache();

    if (deletedSet.has(S.currentBook)) {
      S.currentBook = '';
      S.rawEntries = [];
      S.viewEntries = [];
      S.viewMap = new Map();
      S.filtered = [];
      S.selected.clear();
      S.expanded.clear();
      S.dupUids = new Set();
      closeDrawer();
      savePrefs({ book: '', tab: S.tab });
    }

    setBusy(false);
    renderBookOptions();
    renderBookList();
    if (S.currentBook) await reloadBook();
    else { renderEntryList(); updateEntryUI(); }
    refreshBindings();

    let msg = `已删除 ${okCount} 本世界书`;
    if (fail) msg += `，${fail} 本删除失败`;
    if (cleaned) msg += `，已解除 ${cleaned} 处绑定`;
    if (okCount) notify('success', msg);
    if (fail && !okCount) notify('error', msg);
  }


  // ============================================================
  // 事件绑定
  // ============================================================

  function isTextField(el) {
    if (!el || !el.matches) return false;
    return !!el.closest('input, textarea, select, [contenteditable="true"]');
  }

  function bindManagerEvents(root) {
    root.addEventListener('click', async (ev) => {
      const t = ev.target;
      if (!t || !t.closest) return;

      // 点击遮罩关闭手机端底部抽屉
      if (t === root && S.drawer) {
        closeDrawer();
        return;
      }

      const tabBtn = t.closest('[data-tab]');
      if (tabBtn) {
        switchTab(tabBtn.dataset.tab);
        return;
      }

      if (t.closest('[data-retry-load]')) {
        S.loadError = '';
        reloadBook();
        return;
      }

      if (t.closest('.wbm-ver')) {
        checkForUpdate({ manual: true });
        return;
      }

      if (t.closest('#wbm-undo')) {
        undoLast();
        return;
      }

      const entryEl = t.closest('#wbm-entry-list .wbm-entry');
      if (entryEl) {
        const uid = Number(entryEl.dataset.uid);
        if (t.closest('[data-expand]')) {
          toggleExpand(uid);
          return;
        }
        if (t.closest('.wbm-detail')) return;
        if (t.closest('[data-check]')) return;
        if (t.closest('.wbm-row')) toggleEntrySelection(uid);
        return;
      }

      const bookEl = t.closest('#wbm-book-list .wbm-book');
      if (bookEl) {
        if (t.closest('[data-book-check]')) return;
        if (t.closest('.wbm-row')) toggleBookSelection(bookEl.dataset.book);
        return;
      }

      const actBtn = t.closest('[data-entry-act]');
      if (actBtn) {
        const act = actBtn.dataset.entryAct;
        if (act === 'enable') toggleSelectedEnabled(true);
        else if (act === 'disable') toggleSelectedEnabled(false);
        else if (act === 'keywords' || act === 'group' || act === 'replace') openDrawer(act);
        else if (act === 'delete') deleteSelectedEntries();
        return;
      }

      const quickBtn = t.closest('[data-quick]');
      if (quickBtn) {
        applyQuickSelect(quickBtn.dataset.quick);
        return;
      }
      const bQuickBtn = t.closest('[data-bquick]');
      if (bQuickBtn) {
        applyBookQuick(bQuickBtn.dataset.bquick);
        return;
      }

      if (t.closest('[data-drawer-close]')) {
        closeDrawer();
        return;
      }
      if (t.closest('[data-kw-run]')) {
        runKeywordOp();
        return;
      }
      const grpBtn = t.closest('[data-grp-run]');
      if (grpBtn) {
        runGroupOp(grpBtn.dataset.grpRun);
        return;
      }
      if (t.closest('[data-rpl-preview]')) {
        previewReplace();
        return;
      }
      if (t.closest('[data-rpl-run]')) {
        runReplace();
        return;
      }

      if (t.closest('[data-book-act="delete"]')) {
        deleteSelectedBooks();
      }
    });

    root.addEventListener('change', async (ev) => {
      const t = ev.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-check]')) {
        const entryEl = t.closest('.wbm-entry');
        if (!entryEl) return;
        const uid = Number(entryEl.dataset.uid);
        if (t.checked) S.selected.add(uid);
        else S.selected.delete(uid);
        entryEl.classList.toggle('is-selected', t.checked);
        const row = entryEl.querySelector('.wbm-row');
        if (row) row.setAttribute('aria-selected', t.checked ? 'true' : 'false');
        updateEntryUI();
        return;
      }
      if (t.matches('[data-book-check]')) {
        const bookEl = t.closest('.wbm-book');
        if (!bookEl) return;
        if (t.checked) S.bookSelected.add(bookEl.dataset.book);
        else S.bookSelected.delete(bookEl.dataset.book);
        bookEl.classList.toggle('is-selected', t.checked);
        const row = bookEl.querySelector('.wbm-row');
        if (row) row.setAttribute('aria-selected', t.checked ? 'true' : 'false');
        updateBookUI();
        return;
      }
      if (t.id === 'wbm-book-select') {
        await selectBook(t.value);
        return;
      }
      if (t.id === 'wbm-quick-filter') {
        S.quickFilter = t.value;
        applyFilters();
        return;
      }
      if (t.id === 'wbm-kw-mode') {
        syncKeywordRows();
        return;
      }
      if (t.id === 'wbm-book-filter') {
        S.bookFilter = t.value;
        renderBookList();
      }
    });

    root.addEventListener('input', (ev) => {
      const t = ev.target;
      if (!t || !t.id) return;
      if (t.id === 'wbm-search') {
        S.search = t.value;
        clearTimeout(S.searchTimer);
        S.searchTimer = setTimeout(() => {
          if (!S.root) return;
          applyFilters();
        }, 160);
      } else if (t.id === 'wbm-book-search') {
        S.bookSearch = t.value;
        renderBookList();
      }
    });

    // 键盘操作
    root.addEventListener('keydown', (ev) => {
      const t = ev.target;
      if (!t) return;
      const key = ev.key;

      if (key === 'Escape') {
        if (S.drawer) {
          ev.preventDefault();
          ev.stopPropagation();
          closeDrawer();
          announce('已关闭操作面板');
        }
        return;
      }

      if ((key === '/' && !isTextField(t)) || ((ev.ctrlKey || ev.metaKey) && !ev.altKey && key.toLowerCase() === 'f')) {
        const inp = S.tab === 'entries' ? q('#wbm-search') : q('#wbm-book-search');
        if (inp) {
          ev.preventDefault();
          inp.focus();
          try { inp.select(); } catch (e) {}
        }
        return;
      }

      if (isTextField(t)) return;

      const entryRow = t.closest ? t.closest('#wbm-entry-list .wbm-row') : null;
      if (entryRow) {
        const entryEl = entryRow.closest('.wbm-entry');
        if (!entryEl) return;
        const uid = Number(entryEl.dataset.uid);
        if (key === ' ' || key === 'Spacebar') {
          ev.preventDefault();
          ev.stopPropagation();
          toggleEntrySelection(uid);
          announce(S.selected.has(uid) ? '已选中条目' : '已取消选中');
          return;
        }
        if (key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          toggleExpand(uid);
          return;
        }
        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
          ev.preventDefault();
          ev.stopPropagation();
          const idx = S.filtered.findIndex((v) => v.uid === uid);
          if (idx < 0) return;
          let next = idx;
          if (key === 'ArrowDown') next = idx + 1;
          else if (key === 'ArrowUp') next = idx - 1;
          else if (key === 'Home') next = 0;
          else next = S.filtered.length - 1;
          focusEntryByIndex(next);
          return;
        }
        return;
      }

      const bookRow = t.closest ? t.closest('#wbm-book-list .wbm-row') : null;
      if (bookRow) {
        const bookEl = bookRow.closest('.wbm-book');
        if (!bookEl) return;
        if (key === ' ' || key === 'Spacebar') {
          ev.preventDefault();
          ev.stopPropagation();
          toggleBookSelection(bookEl.dataset.book);
          announce(S.bookSelected.has(bookEl.dataset.book) ? '已选中世界书' : '已取消选中');
          return;
        }
        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
          ev.preventDefault();
          ev.stopPropagation();
          const rows = qa('#wbm-book-list .wbm-book .wbm-row');
          const idx = rows.indexOf(bookRow);
          if (idx < 0) return;
          let next = idx;
          if (key === 'ArrowDown') next = idx + 1;
          else if (key === 'ArrowUp') next = idx - 1;
          else if (key === 'Home') next = 0;
          else next = rows.length - 1;
          const target = rows[Math.max(0, Math.min(rows.length - 1, next))];
          if (target) {
            try { target.focus(); } catch (e) {}
          }
        }
      }
    });

    const listEl = root.querySelector('#wbm-entry-list');
    if (listEl) {
      listEl.addEventListener('scroll', onEntryListScroll, { passive: true });
    }
  }

  // ============================================================
  // 主入口
  // ============================================================

  async function initManager(root) {
    S.root = root;
    S.mounted = true;
    bindManagerEvents(root);
    setupListObservers(root);
    loadCountsCache();

    const prefs = loadPrefs();
    if (prefs.tab === 'books') {
      S.tab = 'books';
      qa('.wbm-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === 'books'));
      qa('.wbm-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === 'books'));
    }

    renderBookOptions();
    renderBookList();

    let initial = '';
    if (prefs.book && S.bookNames.includes(prefs.book)) initial = prefs.book;
    else if (S.bookNames.length === 1) initial = S.bookNames[0];

    if (initial) {
      S.currentBook = initial;
      const sel = q('#wbm-book-select');
      if (sel) sel.value = initial;
      savePrefs({ book: initial, tab: S.tab });
      await reloadBook();
    } else {
      renderEntryList();
      updateEntryUI();
    }
    updateBookUI();
    refreshBindings();
    loadCountsInBackground(root);
  }

  async function openManager() {
    const names = sortNames(WB.names());
    if (!names.length) {
      notify('warning', '当前没有任何世界书');
      return;
    }
    ensureHostStyle();
    resetState();
    S.bookNames = names;
    const STg = getST();
    let popup;
    popup = new STg.Popup(withStyle(buildManagerHTML()), STg.POPUP_TYPE.TEXT, '', {
      large: true,
      wider: true,
      okButton: '关闭',
      allowVerticalScrolling: true,
      onClose: async () => {
        if (S.scrollRaf) { cancelRaf(S.scrollRaf); S.scrollRaf = 0; }
        S.scrollPending = false;
        if (S.resizeObs) { try { S.resizeObs.disconnect(); } catch (e) {} S.resizeObs = null; }
        if (S.winResizeHandler) { try { window.removeEventListener('resize', S.winResizeHandler); } catch (e) {} S.winResizeHandler = null; }
        S.root = null;
        S.busy = false;
        S.loadToken++;
      },
      onOpen: async (pi) => {
        const dlg = (pi && pi.dlg) || (popup && popup.dlg);
        const root = dlg && dlg.querySelector ? dlg.querySelector('.wbm-app') : null;
        if (!root) {
          console.error('[WBM] 未找到管理器根节点');
          return;
        }
        try {
          await initManager(root);
        } catch (e) {
          console.error('[WBM] 初始化管理器失败', e);
        }
      },
    });
    await popup.show();
  }

  // ============================================================
  // 魔法棒入口
  // ============================================================

  let magicReadyNotified = false;
  let magicTimer = null;
  let magicBtnEl = null;

  function initMagicMenu() {
    try {
      const doc = getHostDocument();
      const menu = doc.getElementById('extensionsMenu');
      if (!menu) return false;
      try {
        const legacy = doc.getElementById(LEGACY_BTN_ID);
        if (legacy) legacy.remove();
      } catch (e) {}
      const existing = doc.getElementById(BTN_ID);
      if (existing) {
        // 本实例创建的按钮仍然有效；否则是旧脚本实例残留（其事件回调可能已失效），替换掉
        if (magicBtnEl === existing) return true;
        try { existing.remove(); } catch (e) {}
      }
      const btn = doc.createElement('div');
      btn.id = BTN_ID;
      btn.className = 'list-group-item flex-container flexGap5 interactable';
      btn.title = '打开世界书批量管理';
      btn.tabIndex = 0;
      btn.innerHTML = '<i class="fa-solid fa-book-open"></i><span>世界书管理</span>';
      const onActivate = async (e) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        try {
          await openManager();
        } catch (err) {
          console.error('[WBM] 打开管理器失败', err);
          notify('error', '打开失败：' + (err && err.message ? err.message : err));
        }
      };
      btn.addEventListener('click', onActivate);
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') onActivate(e);
      });
      menu.appendChild(btn);
      magicBtnEl = btn;
      if (!magicReadyNotified) {
        magicReadyNotified = true;
        notify('success', '世界书管理 v' + VERSION + ' 已就绪');
      }
      console.log('[WBM] 魔法棒入口已创建');
      return true;
    } catch (e) {
      console.error('[WBM] 初始化魔法棒入口失败', e);
      return false;
    }
  }

  function scheduleMagicMenu() {
    if (initMagicMenu()) return;
    if (magicTimer) return;
    let tries = 0;
    magicTimer = setInterval(() => {
      tries++;
      if (initMagicMenu() || tries >= 30) {
        clearInterval(magicTimer);
        magicTimer = null;
      }
    }, 500);
  }

  function bindUnloadCleanup() {
    try {
      const cleanup = () => {
        try {
          if (magicTimer) { clearInterval(magicTimer); magicTimer = null; }
          if (magicBtnEl && magicBtnEl.parentNode) magicBtnEl.remove();
          magicBtnEl = null;
        } catch (e) {}
      };
      window.addEventListener('pagehide', cleanup);
      window.addEventListener('unload', cleanup);
    } catch (e) {}
  }

  function launch() {
    bindUnloadCleanup();
    try {
      if (typeof eventOn === 'function' && typeof tavern_events !== 'undefined') {
        eventOn(tavern_events.APP_READY, () => { scheduleMagicMenu(); });
      }
    } catch (e) {
      console.warn('[WBM] 监听 APP_READY 失败', e);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scheduleMagicMenu);
    } else {
      scheduleMagicMenu();
    }
    setTimeout(scheduleMagicMenu, 1200);
    try { scheduleCloudUpdateCheck(); } catch (e) { console.debug('[WBM] 云端更新初始化失败', e); }
  }


  // ============================================================
  // 云端更新（GitHub 清单 + SHA-256 校验 + 安全扫描结果展示）
  // ============================================================

  const CLOUD = (typeof CLOUD_CONFIG !== 'undefined' && CLOUD_CONFIG)
    ? CLOUD_CONFIG
    : { baseUrls: [], manifest: 'manifest.json', repoUrl: '' };
  const UPDATE_SKIP_KEY = 'wbm_skip_update';

  function callGlobalFn(name) {
    try {
      if (typeof window[name] === 'function') return window[name];
    } catch (e) { /* ignore */ }
    try {
      const th = getTavern();
      if (th && typeof th[name] === 'function') return th[name];
    } catch (e) { /* ignore */ }
    return null;
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
    const n = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < n; i++) {
      const x = pa[i] || 0;
      const y = pb[i] || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }

  async function fetchCloudText(fileName, timeoutMs) {
    const bases = Array.isArray(CLOUD.baseUrls) ? CLOUD.baseUrls : [];
    if (!bases.length) throw new Error('未配置云端地址');
    if (typeof fetch !== 'function') throw new Error('当前环境不支持网络请求');
    const errors = [];
    for (const base of bases) {
      const url = String(base).replace(/\/+$/, '') + '/' + fileName + '?t=' + Date.now();
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => {
        try { if (ctrl) ctrl.abort(); } catch (e) { /* ignore */ }
      }, timeoutMs || 9000);
      try {
        const res = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'omit',
          signal: ctrl ? ctrl.signal : undefined,
        });
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '无响应'));
        const text = await res.text();
        if (!text || text.length > 4 * 1024 * 1024) throw new Error('内容为空或过大');
        return text;
      } catch (e) {
        errors.push(String(base).replace(/^https?:\/\//, '').split('/')[0] + ': ' + (e && e.message ? e.message : e));
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('云端连接失败（' + errors.join('；') + '）');
  }

  async function fetchCloudManifest() {
    const text = await fetchCloudText(CLOUD.manifest || 'manifest.json', 9000);
    let m;
    try { m = JSON.parse(text); } catch (e) { throw new Error('更新清单格式错误'); }
    if (!m || typeof m !== 'object') throw new Error('更新清单格式错误');
    if (typeof m.version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(m.version)) throw new Error('更新清单缺少版本号');
    if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error('更新清单缺少有效的 SHA-256');
    if (typeof m.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.js$/.test(m.file) || m.file.includes('..')) throw new Error('更新清单文件名非法');
    return m;
  }

  async function downloadCloudScript(manifest) {
    const text = await fetchCloudText(manifest.file, 15000);
    const actual = sha256Hex(text);
    if (actual !== manifest.sha256) {
      throw new Error('文件校验失败：SHA-256 与清单不一致');
    }
    return text;
  }

  function findScriptInTrees(nodes, id) {
    for (const node of asArray(nodes)) {
      if (!node || typeof node !== 'object') continue;
      if (node.type === 'folder') {
        const found = findScriptInTrees(node.scripts, id);
        if (found) return found;
      } else if (node.id === id) {
        return node;
      }
    }
    return null;
  }

  function locateOwnScript() {
    const getScriptIdFn = callGlobalFn('getScriptId');
    if (!getScriptIdFn) return null;
    let id = '';
    try { id = String(getScriptIdFn() || ''); } catch (e) { return null; }
    if (!id) return null;
    const getTrees = callGlobalFn('getScriptTrees');
    if (!getTrees) return null;
    for (const type of ['global', 'preset', 'character']) {
      try {
        const trees = getTrees({ type });
        if (findScriptInTrees(trees, id)) return { type, id };
      } catch (e) { /* try next */ }
    }
    return null;
  }

  function mapScriptTrees(nodes, id, content) {
    return asArray(nodes).map((node) => {
      if (!node || typeof node !== 'object') return node;
      if (node.type === 'folder') {
        return Object.assign({}, node, { scripts: mapScriptTrees(node.scripts, id, content) });
      }
      if (node.id === id) {
        return Object.assign({}, node, { content });
      }
      return node;
    });
  }

  async function applyScriptContent(location, content) {
    const updater = callGlobalFn('updateScriptTreesWith');
    if (!updater) throw new Error('当前酒馆助手版本不支持自动更新本地脚本');
    const result = updater((trees) => mapScriptTrees(trees, location.id, content), { type: location.type });
    if (result && typeof result.then === 'function') await result;
  }

  function scheduleReloadAfterUpdate() {
    // 酒馆助手会在脚本内容变化后自动重建 iframe；若 1.2s 后本 iframe 还活着，手动触发一次刷新兜底
    setTimeout(() => {
      try {
        const rf = callGlobalFn('reloadIframe');
        if (rf) { rf(); return; }
      } catch (e) { /* ignore */ }
      try { window.location.reload(); } catch (e) { /* ignore */ }
    }, 1200);
  }

  function updateSkipped(version) {
    try { return sessionStorage.getItem(UPDATE_SKIP_KEY) === String(version); } catch (e) { return false; }
  }
  function markUpdateSkipped(version) {
    try { sessionStorage.setItem(UPDATE_SKIP_KEY, String(version)); } catch (e) { /* ignore */ }
  }

  function renderUpdateNotes(text) {
    const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return '<div>本次更新未附带说明。</div>';
    const shown = lines.slice(0, 80);
    const html = shown.map((line) => {
      let s = line.replace(/^[-*]\s*/, '').replace(/^#+\s*/, '');
      if (s.length > 500) s = s.slice(0, 500) + '…';
      return '<div>· ' + escapeHtml(s) + '</div>';
    }).join('');
    return lines.length > shown.length ? html + '<div>…（其余说明已省略）</div>' : html;
  }

  function safeCount(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function cloudDialogParts(manifest) {
    const sec = manifest.security && typeof manifest.security === 'object' ? manifest.security : {};
    const sum = sec.summary && typeof sec.summary === 'object' ? sec.summary : {};
    const level = sec.level || 'unknown';
    const levelText = level === 'pass' ? '通过' : level === 'warn' ? '有提示项' : level === 'fail' ? '未通过' : '未提供';
    const checks = Array.isArray(sec.checks) ? sec.checks.slice(0, 10) : [];
    const checksHtml = checks.map((c) => {
      const ok = c && c.status === 'pass';
      const title = escapeHtml((c && (c.title || c.id)) || '');
      const detail = c && c.detail ? '：' + escapeHtml(c.detail) : '';
      return `<li class="${ok ? '' : 'is-info'}">${title}${detail}</li>`;
    }).join('');
    // 清单里的统计值按数字强制转换后再拼入 HTML，避免远端清单注入标记
    const pills = [
      ['严重', safeCount(sum.critical)],
      ['高危', safeCount(sum.high)],
      ['中危', safeCount(sum.medium)],
      ['低危', safeCount(sum.low)],
      ['提示', safeCount(sum.info)],
    ].map(([k, v]) => `<span class="wbm-sec-pill${v === 0 && k !== '提示' ? ' is-ok' : ''}">${k} ${v}</span>`).join('');
    const reportUrl = typeof sec.reportUrl === 'string' && /^https?:\/\//i.test(sec.reportUrl) ? sec.reportUrl : '';
    const repoUrl = typeof manifest.repo === 'string' && /^https?:\/\//i.test(manifest.repo) ? manifest.repo : (CLOUD.repoUrl || '');
    const hash = String(manifest.sha256 || '');
    const boxHtml = `<div class="wbm-info-box ${level === 'pass' ? 'wbm-info-ok' : ''}">
        <div class="wbm-info-title" style="color:${level === 'pass' ? 'var(--wbm-ok)' : 'var(--wbm-warn)'}">${ICONS.check}<span>安全扫描：${escapeHtml(levelText)}</span></div>
        <div class="wbm-sec-grid">${pills}</div>
        ${checksHtml ? `<ul class="wbm-sec-list">${checksHtml}</ul>` : ''}
        ${reportUrl ? `<a class="wbm-update-link" href="${escapeHtml(reportUrl)}" target="_blank" rel="noopener noreferrer">查看完整安全扫描报告</a>` : ''}
      </div>`;
    return { sec, sum, level, levelText, checks, checksHtml, pills, reportUrl, repoUrl, hash, boxHtml };
  }

  function buildUpdateDialogHtml(manifest, opts) {
    const same = !!(opts && opts.sameVersion);
    const localSha = opts && opts.localSha ? String(opts.localSha) : '';
    const p = cloudDialogParts(manifest);
    const title = same
      ? `发现 v${escapeHtml(manifest.version)} 的云端更新`
      : `发现新版本 v${escapeHtml(manifest.version)}`;
    const versions = same
      ? `<p class="wbm-update-versions"><span>版本 v${escapeHtml(VERSION)}</span><span>·</span><b>内容有变化</b></p>`
      : `<p class="wbm-update-versions"><span>当前 v${escapeHtml(VERSION)}</span><span>→</span><b>v${escapeHtml(manifest.version)}</b></p>`;
    const desc = same
      ? '云端脚本版本号与本地相同，但 SHA-256 不同（同版本重新发布）。下载后校验 SHA-256，校验通过才会覆盖本地脚本。'
      : '更新文件将在下载后校验 SHA-256，校验通过才会覆盖本地脚本。';
    return `<div class="wbm-dialog wbm-update-dialog">
      <div class="wbm-dialog-icon wbm-ok wbm-update-icon">${ICONS.download}</div>
      <h3 class="wbm-dialog-title">${title}</h3>
      ${versions}
      <div class="wbm-update-notes">${renderUpdateNotes(manifest.changelog)}</div>
      ${p.boxHtml}
      ${same && localSha ? `<p class="wbm-hash">本地 SHA-256：${escapeHtml(localSha)}</p>` : ''}
      <p class="wbm-hash">${same ? '云端 ' : ''}SHA-256：${escapeHtml(p.hash)}</p>
      <p class="wbm-dialog-desc">${desc}<br>${p.repoUrl ? `来源：${escapeHtml(p.repoUrl)}` : ''}</p>
    </div>`;
  }

  function ownScriptSha256() {
    try {
      const loc = locateOwnScript();
      if (!loc) return '';
      const getTrees = callGlobalFn('getScriptTrees');
      if (!getTrees) return '';
      const node = findScriptInTrees(getTrees({ type: loc.type }), loc.id);
      if (!node || typeof node.content !== 'string') return '';
      return sha256Hex(node.content);
    } catch (e) {
      return '';
    }
  }

  function buildDowngradeDialogHtml(manifest) {
    const p = cloudDialogParts(manifest);
    return `<div class="wbm-dialog wbm-update-dialog">
      <div class="wbm-dialog-icon wbm-warn wbm-update-icon">${ICONS.alert}</div>
      <h3 class="wbm-dialog-title">回退到 v${escapeHtml(manifest.version)}？</h3>
      <p class="wbm-update-versions"><span>当前 v${escapeHtml(VERSION)}</span><span>→</span><b>v${escapeHtml(manifest.version)}</b></p>
      <div class="wbm-update-notes">${renderUpdateNotes(manifest.changelog)}</div>
      <div class="wbm-info-box">
        <div class="wbm-info-title" style="color:var(--wbm-warn)">${ICONS.alert}<span>云端版本低于当前版本</span></div>
        <div>确认后会下载云端 v${escapeHtml(manifest.version)} 并覆盖本地脚本，回退后旧版本没有的新功能将不可用；下载后仍会校验 SHA-256，写入成功会自动重新加载。</div>
      </div>
      ${p.boxHtml}
      <p class="wbm-hash">SHA-256：${escapeHtml(p.hash)}</p>
      <p class="wbm-dialog-desc">仅在你手动点击版本号检查更新时才会提示回退，启动时不会自动降级。<br>${p.repoUrl ? `来源：${escapeHtml(p.repoUrl)}` : ''}</p>
    </div>`;
  }

  let updateChecking = false;

  async function performCloudUpdate(manifest, opts) {
    const downgrade = !!(opts && opts.downgrade);
    notify('info', (downgrade ? '正在下载 v' : '正在下载更新 v') + manifest.version + '…');
    let text;
    try {
      text = await downloadCloudScript(manifest);
    } catch (e) {
      notify('error', (downgrade ? '回退失败：' : '更新失败：') + (e && e.message ? e.message : e));
      return false;
    }
    const loc = locateOwnScript();
    if (!loc) {
      notify('error', '未能定位当前脚本，无法自动' + (downgrade ? '回退' : '更新') + '；请从 GitHub 手动下载对应版本导入');
      return false;
    }
    try {
      await applyScriptContent(loc, text);
      notify('success', (downgrade ? '已回退到 v' : '已更新到 v') + manifest.version + '，即将重新加载…');
      scheduleReloadAfterUpdate();
      return true;
    } catch (e) {
      notify('error', '写入本地脚本失败：' + (e && e.message ? e.message : e));
      return false;
    }
  }

  async function checkForUpdate(opts) {
    const manual = !!(opts && opts.manual);
    if (!CLOUD || !Array.isArray(CLOUD.baseUrls) || !CLOUD.baseUrls.length) {
      if (manual) notify('warning', '未配置云端更新地址');
      return;
    }
    if (updateChecking) return;
    updateChecking = true;
    try {
      let manifest;
      try {
        manifest = await fetchCloudManifest();
      } catch (e) {
        if (manual) notify('warning', '检查更新失败：' + (e && e.message ? e.message : e));
        else console.debug('[WBM] 检查更新失败', e);
        return;
      }
      const cmp = compareVersions(manifest.version, VERSION);
      const downgrade = cmp < 0;
      let sameChange = false;
      let localSha = '';
      if (cmp === 0) {
        localSha = ownScriptSha256();
        if (!localSha || localSha === manifest.sha256) {
          if (manual) notify('info', '当前已是最新版本 v' + VERSION);
          return;
        }
        sameChange = true;
      }
      // 启动自动检查只升级（含同版本内容变化）；回退只在手动点击版本号时提供
      if (downgrade && !manual) return;
      const skipKey = sameChange ? (manifest.version + '#' + manifest.sha256.slice(0, 12)) : String(manifest.version);
      if (!downgrade && !manual && updateSkipped(skipKey)) return;

      ensureHostStyle();
      const STg = getST();
      if (typeof STg.callGenericPopup !== 'function') {
        if (manual) notify('warning', downgrade ? '当前环境无法弹出回退公告' : '当前环境无法弹出更新公告');
        return;
      }
      const dialogHtml = downgrade
        ? buildDowngradeDialogHtml(manifest)
        : buildUpdateDialogHtml(manifest, { sameVersion: sameChange, localSha });
      const dialogOpts = downgrade
        ? { okButton: '回退到此版本', cancelButton: '取消', allowVerticalScrolling: true }
        : { okButton: '立即更新', cancelButton: '暂不更新', allowVerticalScrolling: true };
      const res = await STg.callGenericPopup(withStyle(dialogHtml), STg.POPUP_TYPE.CONFIRM, '', dialogOpts);
      if (res !== STg.POPUP_RESULT.AFFIRMATIVE) {
        if (downgrade) {
          if (manual) notify('info', '已取消回退，当前仍为 v' + VERSION);
          return;
        }
        markUpdateSkipped(skipKey);
        if (manual) notify('info', '已暂不更新，可随时点击版本号再次检查');
        return;
      }
      await performCloudUpdate(manifest, { downgrade, sameVersion: sameChange });
    } finally {
      updateChecking = false;
    }
  }

  function scheduleCloudUpdateCheck() {
    if (!CLOUD || !Array.isArray(CLOUD.baseUrls) || !CLOUD.baseUrls.length) return;
    setTimeout(() => {
      checkForUpdate({ manual: false }).catch((e) => console.debug('[WBM] 更新检查异常', e));
    }, 1800);
  }


  // ============================================================
  // SHA-256（纯 JS 实现，兼容非 HTTPS 环境；不依赖 Web Crypto）
  // ============================================================

  function sha256Hex(input) {
    const str = String(input == null ? '' : input);
    let bytes;
    try {
      bytes = new TextEncoder().encode(str);
    } catch (e) {
      bytes = [];
      for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) bytes.push(c);
        else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
          const c2 = str.charCodeAt(++i);
          const cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
          bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
        } else {
          bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
      }
    }
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const len = bytes.length;
    const bitLen = len * 8;
    const padded = new Uint8Array((((len + 9 + 63) >> 6) << 6));
    padded.set(bytes);
    padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(padded.length - 4, bitLen >>> 0);
    const w = new Uint32Array(64);
    for (let off = 0; off < padded.length; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  }


  // 启动（放在所有模块之后，确保所有常量已初始化）
  launch();
})();
