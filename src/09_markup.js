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
