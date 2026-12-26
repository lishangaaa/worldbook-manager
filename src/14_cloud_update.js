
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
