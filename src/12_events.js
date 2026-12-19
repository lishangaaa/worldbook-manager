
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
