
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
