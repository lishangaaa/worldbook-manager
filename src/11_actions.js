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
        let changed = false;
        const next = [];
        const seen = new Set();
        for (const k of arr) {
          const oldText = keywordText(k);
          const newText = replaceWithRegex(oldText, regex, safeRepl).trim();
          if (newText !== oldText) changed = true;
          if (!newText) continue;
          if (seen.has(newText)) { changed = true; continue; }
          seen.add(newText);
          next.push(newText === oldText ? k : rebuildKeywordValue(k, newText));
        }
        if (changed) setKeywordArray(raw, target, next);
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
        let changed = false;
        const next = [];
        const seen = new Set();
        for (const k of arr) {
          const oldText = keywordText(k);
          const newText = replaceWithRegex(oldText, regex, safeRepl).trim();
          if (newText !== oldText) changed = true;
          if (!newText) continue;
          if (seen.has(newText)) { changed = true; continue; }
          seen.add(newText);
          next.push(newText === oldText ? k : rebuildKeywordValue(k, newText));
        }
        if (changed) setKeywordArray(raw, which, next);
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
    const chatDangling = names.filter((n) => {
      const b = bindings.get(n);
      return b && b.chat;
    });
    const hasGlobal = names.some((n) => {
      const b = bindings.get(n);
      return b && b.global;
    });
    const currentCharAffected = await currentCharBindingAffected(names);
    const hasUnbindable = hasGlobal || currentCharAffected;
    const unbindDesc = hasGlobal && currentCharAffected
      ? '自动从全局启用与当前角色卡中移除这些世界书'
      : (hasGlobal ? '自动从全局启用中移除这些世界书' : '自动从当前角色卡中移除这些世界书');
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
    deletedNames.forEach((n) => countsCache.delete(n));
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

