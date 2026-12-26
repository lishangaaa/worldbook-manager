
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
