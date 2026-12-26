// 世界书批量管理 · 云更新加载器
// 作者：离殇
// 说明：本脚本只保存云端更新地址。每次启动会从 GitHub 读取更新清单，
// 展示更新公告与安全扫描结果；确认后下载新版本、校验 SHA-256，并覆盖本地脚本后自动运行。
// 脚本本身不包含 eval / 动态执行代码，也不会读取或上传任何世界书、角色卡、聊天数据。
(() => {
  'use strict';

  const LOADER_VERSION = '1.0.0';
  const CLOUD = {
  "baseUrls": [
    "https://raw.githubusercontent.com/lishangaaa/worldbook-manager/main/dist",
    "https://cdn.jsdelivr.net/gh/lishangaaa/worldbook-manager@main/dist",
    "https://fastly.jsdelivr.net/gh/lishangaaa/worldbook-manager@main/dist"
  ],
  "manifest": "manifest.json",
  "repoUrl": "https://github.com/lishangaaa/worldbook-manager",
  "loaderVersion": "1.0.0"
};
  const SKIP_KEY = 'wbm_skip_update';

  // ---------- 基础工具 ----------
  function escapeHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function asArray(v) {
    return Array.isArray(v) ? v : [];
  }
  function notify(type, msg) {
    try {
      const t = (typeof toastr !== 'undefined' && toastr) || (window.parent && window.parent.toastr);
      if (t && typeof t[type] === 'function') { t[type](msg); return; }
    } catch (e) { /* ignore */ }
    try { console.log('[WBM Loader][' + type + ']', msg); } catch (e) {}
  }
  function getST() {
    try {
      if (typeof SillyTavern !== 'undefined' && SillyTavern) return SillyTavern;
    } catch (e) {}
    try { return (window.parent && window.parent.SillyTavern) || {}; } catch (e) { return {}; }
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
  function callGlobalFn(name) {
    try {
      if (typeof window[name] === 'function') return window[name];
    } catch (e) {}
    try {
      const th = (typeof TavernHelper !== 'undefined' && TavernHelper) || (window.parent && window.parent.TavernHelper);
      if (th && typeof th[name] === 'function') return th[name];
    } catch (e) {}
    return null;
  }

  // ---------- SHA-256 ----------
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

  // ---------- 样式 ----------
  const STYLE = `<style id="wbm-loader-style">
.wbm-dialog { --wbm-accent: #2b9fbe; --wbm-accent-soft: rgba(43, 159, 190, .14); --wbm-danger: #e06060; --wbm-danger-soft: rgba(224, 96, 96, .12); --wbm-ok: #3f9d63; --wbm-ok-soft: rgba(63, 157, 99, .13); --wbm-warn: #d0902f; --wbm-warn-soft: rgba(208, 144, 47, .12); --wbm-border: rgba(128, 140, 150, .24); --wbm-panel: rgba(128, 140, 150, .075); --wbm-panel-strong: rgba(128, 140, 150, .14); --wbm-muted: var(--SmartThemeQuoteColor, #98a2ad); --wbm-text: var(--SmartThemeBodyColor, #e6e8eb); font-family: var(--mainFontFamily, -apple-system, "Segoe UI", "Noto Sans SC", sans-serif); color: var(--wbm-text); font-size: 13px; line-height: 1.5; text-align: left; display: flex; flex-direction: column; gap: 10px; max-width: 520px; margin: 0 auto; padding: 4px 0; }
.wbm-dialog * { box-sizing: border-box; }
.wbm-dialog-icon { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; background: var(--wbm-ok-soft); color: var(--wbm-ok); margin: 0 auto; }
.wbm-dialog-icon svg { width: 22px; height: 22px; }
.wbm-dialog-title { margin: 0; text-align: center; font-size: 16px; font-weight: 700; }
.wbm-dialog-desc { margin: 0; text-align: center; color: var(--wbm-muted); font-size: 12.5px; line-height: 1.55; }
.wbm-update-versions { margin: 0; text-align: center; font-size: 13px; color: var(--wbm-muted); display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.wbm-update-versions b { color: var(--wbm-accent); font-size: 15px; }
.wbm-update-notes { margin: 0; padding: 8px 10px; border: 1px solid var(--wbm-border); border-radius: 10px; background: var(--wbm-panel); font-size: 12px; line-height: 1.6; max-height: 170px; overflow-y: auto; word-break: break-word; }
.wbm-info-box { border: 1px solid var(--wbm-border); border-radius: 10px; padding: 8px 11px; font-size: 12px; display: flex; flex-direction: column; gap: 6px; background: var(--wbm-panel); }
.wbm-info-box.wbm-info-ok { border-color: rgba(63, 157, 99, .3); background: var(--wbm-ok-soft); }
.wbm-info-title { display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 600; }
.wbm-info-title svg { width: 14px; height: 14px; flex-shrink: 0; }
.wbm-sec-grid { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; }
.wbm-sec-pill { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: var(--wbm-panel-strong); color: var(--wbm-muted); }
.wbm-sec-pill.is-ok { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-sec-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; }
.wbm-sec-list li { display: flex; gap: 6px; align-items: baseline; }
.wbm-sec-list li::before { content: '\\2713'; color: var(--wbm-ok); font-weight: 700; flex-shrink: 0; }
.wbm-sec-list li.is-info::before { content: '\\2022'; color: var(--wbm-muted); }
.wbm-update-link { text-align: center; font-size: 12px; color: var(--wbm-accent); text-decoration: underline; word-break: break-all; }
.wbm-hash { margin: 0; text-align: center; font-size: 10.5px; color: var(--wbm-muted); font-family: ui-monospace, Menlo, monospace; word-break: break-all; }
</style>`;

  function ensureStyle() {
    try {
      try {
        if (window.parent && window.parent !== window) { void window.parent.document; }
      } catch (e) {
        return false;
      }
      const doc = getHostDocument();
      if (!doc.getElementById('wbm-loader-style')) {
        const holder = doc.createElement('div');
        holder.innerHTML = STYLE;
        if (holder.firstElementChild) doc.head.appendChild(holder.firstElementChild);
      }
      return true;
    } catch (e) {
      return false;
    }
  }
  function withStyle(html) {
    return ensureStyle() ? html : STYLE + html;
  }

  // ---------- 网络 ----------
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
      const timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (e) {} }, timeoutMs || 9000);
      try {
        const res = await fetch(url, { method: 'GET', cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined });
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

  async function fetchManifest() {
    const text = await fetchCloudText(CLOUD.manifest || 'manifest.json', 9000);
    let m;
    try { m = JSON.parse(text); } catch (e) { throw new Error('更新清单格式错误'); }
    if (!m || typeof m !== 'object') throw new Error('更新清单格式错误');
    if (typeof m.version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(m.version)) throw new Error('更新清单缺少版本号');
    if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error('更新清单缺少有效的 SHA-256');
    if (typeof m.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.js$/.test(m.file) || m.file.includes('..')) throw new Error('更新清单文件名非法');
    return m;
  }

  async function downloadScript(manifest) {
    const text = await fetchCloudText(manifest.file, 15000);
    if (sha256Hex(text) !== manifest.sha256) throw new Error('文件校验失败：SHA-256 与清单不一致');
    return text;
  }

  // ---------- 本地脚本定位与覆盖 ----------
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
      if (node.type === 'folder') return Object.assign({}, node, { scripts: mapScriptTrees(node.scripts, id, content) });
      if (node.id === id) return Object.assign({}, node, { content });
      return node;
    });
  }

  async function applyScriptContent(location, content) {
    const updater = callGlobalFn('updateScriptTreesWith');
    if (!updater) throw new Error('当前酒馆助手版本不支持自动更新本地脚本');
    const result = updater((trees) => mapScriptTrees(trees, location.id, content), { type: location.type });
    if (result && typeof result.then === 'function') await result;
  }

  function scheduleReload() {
    setTimeout(() => {
      try {
        const rf = callGlobalFn('reloadIframe');
        if (rf) { rf(); return; }
      } catch (e) {}
      try { window.location.reload(); } catch (e) {}
    }, 1200);
  }

  // ---------- 弹窗 ----------
  function renderNotes(text) {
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

  function buildDialog(manifest) {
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
    const pills = [['严重', safeCount(sum.critical)], ['高危', safeCount(sum.high)], ['中危', safeCount(sum.medium)], ['低危', safeCount(sum.low)], ['提示', safeCount(sum.info)]]
      .map(([k, v]) => `<span class="wbm-sec-pill${v === 0 && k !== '提示' ? ' is-ok' : ''}">${k} ${v}</span>`).join('');
    const reportUrl = typeof sec.reportUrl === 'string' && /^https?:\/\//i.test(sec.reportUrl) ? sec.reportUrl : '';
    const repoUrl = typeof manifest.repo === 'string' && /^https?:\/\//i.test(manifest.repo) ? manifest.repo : (CLOUD.repoUrl || '');
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
    const checkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    return `<div class="wbm-dialog">
      <div class="wbm-dialog-icon">${icon}</div>
      <h3 class="wbm-dialog-title">发现新版本 v${escapeHtml(manifest.version)}</h3>
      <p class="wbm-update-versions"><span>当前：云更新加载器 v${escapeHtml(LOADER_VERSION)}</span><span>→</span><b>v${escapeHtml(manifest.version)}</b></p>
      <div class="wbm-update-notes">${renderNotes(manifest.changelog)}</div>
      <div class="wbm-info-box ${level === 'pass' ? 'wbm-info-ok' : ''}">
        <div class="wbm-info-title" style="color:${level === 'pass' ? 'var(--wbm-ok)' : 'var(--wbm-warn)'}">${checkIcon}<span>安全扫描：${escapeHtml(levelText)}</span></div>
        <div class="wbm-sec-grid">${pills}</div>
        ${checksHtml ? `<ul class="wbm-sec-list">${checksHtml}</ul>` : ''}
        ${reportUrl ? `<a class="wbm-update-link" href="${escapeHtml(reportUrl)}" target="_blank" rel="noopener noreferrer">查看完整安全扫描报告</a>` : ''}
      </div>
      <p class="wbm-hash">SHA-256：${escapeHtml(String(manifest.sha256 || ''))}</p>
      <p class="wbm-dialog-desc">确认后将下载新版本并校验 SHA-256，校验通过才写入本地脚本并自动运行。<br>${repoUrl ? `来源：${escapeHtml(repoUrl)}` : ''}</p>
    </div>`;
  }

  async function askConfirm(html, okButton, cancelButton) {
    const STg = getST();
    if (typeof STg.callGenericPopup !== 'function') {
      throw new Error('当前环境无法弹出确认窗口');
    }
    const res = await STg.callGenericPopup(withStyle(html), STg.POPUP_TYPE.CONFIRM, '', {
      okButton,
      cancelButton,
      allowVerticalScrolling: true,
    });
    return res === STg.POPUP_RESULT.AFFIRMATIVE;
  }

  async function showError(message) {
    const STg = getST();
    const html = `<div class="wbm-dialog">
      <div class="wbm-dialog-icon" style="background:var(--wbm-danger-soft);color:var(--wbm-danger)">!</div>
      <h3 class="wbm-dialog-title">云端加载失败</h3>
      <p class="wbm-dialog-desc">${escapeHtml(message)}</p>
      <p class="wbm-dialog-desc">请检查网络后重试；若持续失败，可到 GitHub 手动下载脚本导入。</p>
    </div>`;
    let retry = false;
    try {
      if (typeof STg.callGenericPopup === 'function') {
        const res = await STg.callGenericPopup(withStyle(html), STg.POPUP_TYPE.CONFIRM, '', {
          okButton: '重试',
          cancelButton: '关闭',
          allowVerticalScrolling: true,
        });
        retry = res === STg.POPUP_RESULT.AFFIRMATIVE;
      }
    } catch (e) { /* ignore */ }
    if (retry) return load();
    return false;
  }

  async function load() {
    let manifest;
    try {
      manifest = await fetchManifest();
    } catch (e) {
      notify('error', '云端加载失败：' + (e && e.message ? e.message : e));
      await showError(e && e.message ? e.message : String(e));
      return;
    }
    let accepted = false;
    try {
      accepted = await askConfirm(buildDialog(manifest), '立即更新', '暂不更新');
    } catch (e) {
      notify('error', '无法显示更新公告：' + (e && e.message ? e.message : e));
      return;
    }
    if (!accepted) {
      try { sessionStorage.setItem(SKIP_KEY, String(manifest.version)); } catch (e) {}
      notify('info', '已暂不更新，下次打开会再次提示');
      return;
    }
    notify('info', '正在下载 v' + manifest.version + '…');
    let text;
    try {
      text = await downloadScript(manifest);
    } catch (e) {
      notify('error', '下载或校验失败：' + (e && e.message ? e.message : e));
      await showError(e && e.message ? e.message : String(e));
      return;
    }
    const loc = locateOwnScript();
    if (!loc) {
      await showError('未能定位当前脚本（仅支持全局 / 预设 / 角色卡脚本），请从 GitHub 手动下载新版导入。');
      return;
    }
    try {
      await applyScriptContent(loc, text);
      notify('success', '已安装 v' + manifest.version + '，即将重新加载…');
      scheduleReload();
    } catch (e) {
      notify('error', '写入本地脚本失败：' + (e && e.message ? e.message : e));
      await showError(e && e.message ? e.message : String(e));
    }
  }

  try {
    if (window.__WBM_LOADER_STARTED__) return;
    window.__WBM_LOADER_STARTED__ = true;
    load().catch((e) => console.error('[WBM Loader]', e));
  } catch (e) {
    console.error('[WBM Loader]', e);
  }
})();
