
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
