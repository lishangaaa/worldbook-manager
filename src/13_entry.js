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
