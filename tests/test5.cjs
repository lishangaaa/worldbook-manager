const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { JSDOM } = require('jsdom');

const mainPath = process.argv[2] || path.join(__dirname, '../dist/worldbook-manager.js');
const loaderPath = process.argv[3] || path.join(__dirname, '../dist/loader.js');
const version = process.argv[4] || '3.2.0';
const mainSrc = fs.readFileSync(mainPath, 'utf8');
const loaderSrc = fs.readFileSync(loaderPath, 'utf8');
let cloudCfg = { baseUrls: [] };
try {
  const m = mainSrc.match(/const CLOUD_CONFIG = (\{[\s\S]*?\n  \});/);
  if (m) cloudCfg = JSON.parse(m[1]);
} catch (e) { /* ignore */ }
const baseUrls = Array.isArray(cloudCfg.baseUrls) ? cloudCfg.baseUrls : [];
const hasMirrors = baseUrls.length >= 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok -', msg);
  else { failures++; console.log('  FAIL -', msg); }
}
async function waitFor(fn, timeout = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) {}
    await sleep(10);
  }
  return false;
}

function makeEnv(opts = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="extensionsMenu"></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const toasts = [];
  window.toastr = {};
  for (const t of ['success', 'info', 'warning', 'error']) {
    window.toastr[t] = (msg) => toasts.push({ type: t, msg: String(msg) });
  }
  window.tavern_events = { APP_READY: 'app_ready' };
  window.eventOn = () => ({ stop() {} });

  // 可控弹窗
  const popups = [];
  window.SillyTavern = {
    POPUP_TYPE: { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4 },
    POPUP_RESULT: { AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null },
    callGenericPopup: (html, type, input, options) => new Promise((resolve) => {
      popups.push({ html: String(html), options: options || {}, resolve });
    }),
    getContext: () => ({ characters: [] }),
    characters: [],
  };
  window.TavernHelper = {
    getWorldbookNames: () => [],
    getWorldbook: async () => [],
    getGlobalWorldbookNames: () => [],
    getChatWorldbookName: () => null,
  };

  // 脚本树
  const trees = {
    global: [
      {
        type: 'script', id: 'other-script', enabled: true, name: '其他脚本', content: '// other', info: '', data: {},
        button: { enabled: false, buttons: [] }, export_with: { data: true, button: true },
      },
      {
        type: 'folder', id: 'folder-1', enabled: true, name: '文件夹',
        scripts: [
          {
            type: 'script', id: 'wbm-id', enabled: true, name: '世界书批量管理（云更新版）', content: '// old', info: '', data: {},
            button: { enabled: false, buttons: [] }, export_with: { data: true, button: true },
          },
        ],
      },
    ],
    preset: [],
    character: [],
  };
  window.getScriptId = () => 'wbm-id';
  window.getScriptTrees = ({ type }) => JSON.parse(JSON.stringify(trees[type] || []));
  window.updateScriptTreesWith = (updater, { type }) => {
    const next = updater(JSON.parse(JSON.stringify(trees[type] || [])));
    trees[type] = JSON.parse(JSON.stringify(next));
    return JSON.parse(JSON.stringify(trees[type]));
  };
  window.reloadIframe = () => { reloadCount++; };
  let reloadCount = 0;

  // 网络 mock
  const fetchLog = [];
  const routes = opts.routes || {};
  window.fetch = async (url, init) => {
    fetchLog.push({ url: String(url), method: (init && init.method) || 'GET' });
    const u = new URL(String(url));
    const file = u.pathname.split('/').pop();
    let route = routes[file];
    if (typeof route === 'function') route = route(String(url));
    if (route === undefined) return { ok: false, status: 404, text: async () => '' };
    if (route instanceof Error) throw route;
    if (route && typeof route === 'object' && route.fail) throw new Error(route.fail);
    return { ok: true, status: 200, text: async () => String(route) };
  };

  // 加快主脚本 1800ms 的更新检查
  const origSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...rest) => {
    if (opts.speedUp && ms >= 1500 && ms <= 2500) return origSetTimeout(fn, 30, ...rest);
    return origSetTimeout(fn, ms, ...rest);
  };

  return {
    dom, window, toasts, popups, trees, fetchLog,
    get reloadCount() { return reloadCount; },
    resolvePopup(idx, result) {
      const p = popups[idx];
      if (!p) throw new Error('no popup ' + idx);
      p.resolve(result);
    },
    run(src) { window.eval(src); },
  };
}

function findScript(trees, id) {
  for (const node of trees.global) {
    if (node.type === 'folder') {
      const f = node.scripts.find((s) => s.id === id);
      if (f) return f;
    } else if (node.id === id) return node;
  }
  return null;
}

(async () => {
  console.log('1) main script: auto update check → confirm → SHA-256 verified → local script updated');
  {
    const newCode = '// 新版脚本 v9.9.9 内容（含中文与 emoji 🎉）\nwindow.__NEW_VERSION__ = true;\n';
    const manifest = {
      schema: 1, name: '世界书批量管理', version: '9.9.9', file: 'worldbook-manager.js',
      sha256: sha256(newCode), size: newCode.length, repo: 'https://github.com/demo/repo',
      changelog: '- 修复了一些问题\n- 新增云端更新',
      security: {
        level: 'pass',
        summary: { critical: 0, high: 0, medium: 0, low: 0, info: 3 },
        checks: [
          { id: 'dynamic-exec', title: '无动态代码执行', status: 'pass', detail: '未使用 eval' },
          { id: 'network', title: '网络访问白名单', status: 'pass', detail: 'raw.githubusercontent.com' },
          { id: 'tests', title: '自动化测试', status: 'pass', detail: '通过 5 套测试' },
        ],
        reportUrl: 'https://raw.githubusercontent.com/demo/repo/main/dist/scan-report.json',
      },
    };
    const env = makeEnv({
      speedUp: true,
      routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': newCode },
    });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'update popup shown automatically');
    const html = env.popups[0].html;
    assert(html.includes('发现新版本 v9.9.9'), 'popup shows new version');
    assert(html.includes('v' + version), 'popup shows current version');
    assert(html.includes('安全扫描：通过'), 'popup shows security pass');
    assert(html.includes('无动态代码执行'), 'popup shows security checks');
    assert(html.includes('scan-report.json'), 'popup includes report link');
    assert(env.popups[0].options.okButton === '立即更新', 'ok button label');
    assert(env.popups[0].options.cancelButton === '暂不更新', 'cancel button label');
    assert(env.fetchLog.every((f) => f.method === 'GET'), 'all cloud requests are GET');
    env.resolvePopup(0, 1); // affirmative
    await waitFor(() => findScript(env.trees, 'wbm-id').content === newCode, 2000);
    const s = findScript(env.trees, 'wbm-id');
    assert(s.content === newCode, 'local script content replaced with new version');
    assert(s.name === '世界书批量管理（云更新版）', 'script name preserved');
    assert(findScript(env.trees, 'other-script').content === '// other', 'other scripts untouched');
    assert(env.toasts.some((t) => t.type === 'success' && t.msg.includes('9.9.9')), 'success toast shown');
  }

  console.log('2) main script: decline keeps old version and remembers for session');
  {
    const newCode = '// v9.9.9\n';
    const manifest = { version: '9.9.9', file: 'worldbook-manager.js', sha256: sha256(newCode), changelog: '- test', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': newCode } });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'popup shown');
    env.resolvePopup(0, null); // cancelled
    await sleep(80);
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'local script not modified on decline');
    assert(env.window.sessionStorage.getItem('wbm_skip_update') === '9.9.9', 'declined version remembered in sessionStorage');
  }

  console.log('3) main script: tampered hash rejected');
  {
    const newCode = '// tampered content\n';
    const manifest = { version: '9.9.9', file: 'worldbook-manager.js', sha256: sha256('// original content\n'), changelog: '- test', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': newCode } });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    env.resolvePopup(0, 1);
    await waitFor(() => env.toasts.some((t) => t.type === 'error'), 2000);
    assert(env.toasts.some((t) => t.type === 'error' && t.msg.includes('SHA-256')), 'hash mismatch error toast: ' + JSON.stringify(env.toasts.slice(-2)));
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'local script untouched on hash mismatch');
  }

  console.log('4) main script: mirror fallback when first CDN fails');
  if (!hasMirrors) {
    console.log('  skip - 当前构建只配置了一个云端地址');
  } else {
    const firstBase = baseUrls[0];
    const newCode = '// mirror ok\n';
    const manifest = { version: '9.9.9', file: 'worldbook-manager.js', sha256: sha256(newCode), changelog: '- mirror', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({
      speedUp: true,
      routes: {
        'manifest.json': (url) => (url.startsWith(firstBase) ? { fail: 'network error' } : JSON.stringify(manifest)),
        'worldbook-manager.js': (url) => (url.startsWith(firstBase) ? { fail: 'network error' } : newCode),
      },
    });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 3000);
    assert(env.popups.length === 1, 'popup shown via fallback mirror');
    env.resolvePopup(0, 1);
    await waitFor(() => findScript(env.trees, 'wbm-id').content === newCode, 2000);
    assert(findScript(env.trees, 'wbm-id').content === newCode, 'updated via fallback mirror');
    const secondHost = new URL(baseUrls[1]).host;
    assert(env.fetchLog.some((f) => f.url.includes(secondHost)), 'second mirror was tried: ' + secondHost);
  }

  console.log('5) main script: already latest (same version + same sha) → no popup');
  {
    const manifest = { version, file: 'worldbook-manager.js', sha256: sha256('// old'), changelog: '- same', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(manifest) } });
    env.run(mainSrc);
    await sleep(150);
    assert(env.popups.length === 0, 'no popup when already latest');
  }

  console.log('5a) main script: same version but sha differs → update popup → confirm → local script updated');
  {
    const newCode = '// same version republished content\n';
    const manifest = { version, file: 'worldbook-manager.js', sha256: sha256(newCode), changelog: '- 同版本重新发布', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': newCode } });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'popup shown for same-version content change');
    const html = env.popups[0].html;
    assert(html.includes('发现 v' + version + ' 的云端更新'), 'popup title mentions same-version update');
    assert(html.includes('内容有变化'), 'popup says content changed');
    assert(html.includes('本地 SHA-256'), 'popup shows local hash');
    assert(env.popups[0].options.okButton === '立即更新', 'ok button label');
    env.resolvePopup(0, 1);
    await waitFor(() => findScript(env.trees, 'wbm-id').content === newCode, 2000);
    assert(findScript(env.trees, 'wbm-id').content === newCode, 'local script updated on same-version change');
  }

  console.log('5b-2) main script: same version different sha → decline remembers version#hash skip key');
  {
    const newCode = '// same version republished content 2\n';
    const manifest = { version, file: 'worldbook-manager.js', sha256: sha256(newCode), changelog: '- x', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': newCode } });
    env.run(mainSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    env.resolvePopup(0, null);
    await sleep(60);
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'local script untouched on decline');
    assert(env.window.sessionStorage.getItem('wbm_skip_update') === version + '#' + manifest.sha256.slice(0, 12), 'decline stored as version#hash');
  }

  console.log('5b) main script: remote older than current → auto check ignores (no auto downgrade)');
  {
    const olderManifest = { version: '0.0.1', file: 'worldbook-manager.js', sha256: sha256('// older\n'), changelog: '- old', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ speedUp: true, routes: { 'manifest.json': JSON.stringify(olderManifest), 'worldbook-manager.js': '// older\n' } });
    env.run(mainSrc);
    await sleep(150);
    assert(env.popups.length === 0, 'no popup for older remote version on startup');
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'local script untouched');
  }

  console.log('6) loader: fetch manifest → confirm → download & verify → overwrite loader with main script');
  {
    const mainCode = '// main script from cloud ' + version + '\n';
    const manifest = {
      version, file: 'worldbook-manager.js', sha256: sha256(mainCode), repo: 'https://github.com/demo/repo',
      changelog: '- 新增云端更新\n- 新增安全扫描',
      security: {
        level: 'pass', summary: { critical: 0, high: 0, medium: 0, low: 0, info: 4 },
        checks: [{ id: 'dynamic-exec', title: '无动态代码执行', status: 'pass', detail: '未使用 eval' }],
        reportUrl: 'https://raw.githubusercontent.com/demo/repo/main/dist/scan-report.json',
      },
    };
    const env = makeEnv({ routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': mainCode } });
    env.run(loaderSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'loader shows install dialog');
    assert(env.popups[0].html.includes('发现新版本 v' + version), 'loader dialog shows version');
    assert(env.popups[0].html.includes('安全扫描：通过'), 'loader dialog shows scan result');
    assert(env.popups[0].html.includes('scan-report.json'), 'loader dialog has report link');
    env.resolvePopup(0, 1);
    await waitFor(() => findScript(env.trees, 'wbm-id').content === mainCode, 2000);
    assert(findScript(env.trees, 'wbm-id').content === mainCode, 'loader replaced by main script content');
    assert(findScript(env.trees, 'wbm-id').name === '世界书批量管理（云更新版）', 'script name kept');
  }

  console.log('7) loader: decline → local script stays loader');
  {
    const mainCode = '// main\n';
    const manifest = { version, file: 'worldbook-manager.js', sha256: sha256(mainCode), changelog: '- x', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': mainCode } });
    env.run(loaderSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    env.resolvePopup(0, null);
    await sleep(80);
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'loader decline keeps local content');
    assert(env.toasts.some((t) => t.msg.includes('暂不更新')), 'decline toast');
  }

  console.log('8) loader: hash mismatch → error dialog, no overwrite');
  {
    const mainCode = '// real\n';
    const manifest = { version, file: 'worldbook-manager.js', sha256: sha256('// other\n'), changelog: '- x', security: { level: 'pass', summary: {}, checks: [] } };
    const env = makeEnv({ routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': mainCode } });
    env.run(loaderSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    env.resolvePopup(0, 1);
    await waitFor(() => env.popups.length > 1, 2000);
    assert(env.popups.length > 1, 'error dialog shown');
    assert(env.popups[1].html.includes('SHA-256'), 'error dialog mentions hash mismatch');
    assert(findScript(env.trees, 'wbm-id').content === '// old', 'loader not overwritten');
  }

  console.log('9) loader: manifest fetch failure → error dialog with retry');
  {
    const env = makeEnv({ routes: {} });
    env.run(loaderSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'error dialog shown on network failure');
    assert(env.popups[0].html.includes('云端加载失败'), 'error dialog title');
    assert(env.popups[0].options.okButton === '重试', 'retry button present');
  }

  console.log('10) loader: malicious manifest summary escaped, strict version/file validation');
  {
    const mainCode = '// main\n';
    const manifest = {
      version: '9.9.9',
      file: 'worldbook-manager.js',
      sha256: sha256(mainCode),
      changelog: '- <img src=x onerror=alert(1)> 说明',
      repo: 'https://github.com/demo/repo"><img src=x onerror=alert(2)>',
      security: {
        level: 'pass',
        summary: { critical: '<img src=x onerror=alert(3)>', high: '"><script>alert(4)</script>' },
        checks: [{ id: 'x', title: '<img src=x onerror=alert(5)>', status: 'pass', detail: '<script>alert(6)</script>' }],
        reportUrl: 'https://github.com/demo/repo/scan.json"><img src=x onerror=alert(7)>',
      },
    };
    const env = makeEnv({ routes: { 'manifest.json': JSON.stringify(manifest), 'worldbook-manager.js': mainCode } });
    env.run(loaderSrc);
    await waitFor(() => env.popups.length > 0, 2000);
    assert(env.popups.length === 1, 'loader dialog shown');
    const html = env.popups[0].html;
    assert(!/<img|<script/i.test(html), 'loader dialog contains no injected img/script');
    assert(html.includes('严重 0') && html.includes('高危 0'), 'loader summary values coerced to numbers');
    env.resolvePopup(0, null);

    for (const [label, patch] of [
      ['trailing-html version', { version: '9.9.9<img src=x>' }],
      ['traversal file', { file: '../evil.js' }],
    ]) {
      const bad = Object.assign({}, manifest, patch);
      const e2 = makeEnv({ routes: { 'manifest.json': JSON.stringify(bad) } });
      e2.run(loaderSrc);
      await waitFor(() => e2.popups.length > 0, 2000);
      assert(e2.popups.length === 1 && e2.popups[0].html.includes('云端加载失败'), label + ' rejected by loader');
      assert(!e2.popups.some((p) => p.html.includes('立即更新')), label + ' shows no install dialog');
    }
  }

  console.log('\n=== FAILURES:', failures, '===');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error('TEST ERROR', e);
  process.exit(2);
});
