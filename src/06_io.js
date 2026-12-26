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
