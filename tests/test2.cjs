const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const scriptPath = process.argv[2] || '../dist/worldbook-manager.js';
const src = fs.readFileSync(scriptPath, 'utf8');

const dom = new JSDOM(`<!doctype html><html><head></head><body><div id="extensionsMenu"></div></body></html>`, {
  url: 'http://localhost/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function readBlob(blob) {
  return new Promise((resolve, reject) => {
    const fr = new window.FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsText(blob);
  });
}

// ---------- mock toastr ----------
const toasts = [];
window.toastr = {};
for (const t of ['success', 'info', 'warning', 'error']) {
  window.toastr[t] = (msg, title) => toasts.push({ type: t, msg: String(msg), title });
}

// ---------- mock SillyTavern ----------
const POPUP_TYPE = { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4 };
const POPUP_RESULT = { AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null };
const popups = [];
class Popup {
  constructor(content, type, inputValue, options) {
    this.content = content;
    this.type = type;
    this.options = options || {};
    this.result = undefined;
    this.closed = false;
    this.dlg = document.createElement('dialog');
    this.dlg.className = 'popup';
    this.dlg.innerHTML = `<div class="popup-body">${content}</div><div class="popup-controls"><button type="button" class="popup-button popup-button-ok">OK</button><button type="button" class="popup-button popup-button-cancel">Cancel</button></div>`;
    this._resolve = null;
    this._promise = null;
    const ok = this.dlg.querySelector('.popup-button-ok');
    const cancel = this.dlg.querySelector('.popup-button-cancel');
    if (this.options.okButton) ok.textContent = this.options.okButton;
    if (this.options.cancelButton) cancel.textContent = this.options.cancelButton;
    ok.addEventListener('click', () => { if (!ok.disabled) this.complete(POPUP_RESULT.AFFIRMATIVE); });
    cancel.addEventListener('click', () => this.complete(POPUP_RESULT.CANCELLED));
    popups.push(this);
  }
  show() {
    document.body.appendChild(this.dlg);
    this._promise = new Promise((resolve) => { this._resolve = resolve; });
    const start = async () => {
      try {
        if (typeof this.options.onOpen === 'function') await this.options.onOpen(this);
      } catch (e) {
        console.error('onOpen error', e);
      }
    };
    this.ready = start();
    return this._promise;
  }
  complete(result) {
    if (this.closed) return;
    this.closed = true;
    this.result = result;
    if (this._resolve) this._resolve(result);
    setTimeout(() => { try { this.dlg.remove(); } catch (e) {} }, 5);
  }
  async completeAffirmative() { this.complete(POPUP_RESULT.AFFIRMATIVE); }
  async completeNegative() { this.complete(POPUP_RESULT.NEGATIVE); }
  async completeCancelled() { this.complete(POPUP_RESULT.CANCELLED); }
}
async function callGenericPopup(content, type, inputValue, options) {
  const p = new Popup(content, type, inputValue, options);
  const pr = p.show();
  await p.ready;
  return pr;
}
window.SillyTavern = {
  POPUP_TYPE, POPUP_RESULT, Popup, callGenericPopup,
  characters: [],
  getContext: () => ({ characters: window.SillyTavern.characters }),
};

// ---------- mock TavernHelper ----------
function mkEntry(uid, name, opts = {}) {
  return {
    uid,
    name,
    enabled: opts.enabled !== false,
    strategy: {
      type: opts.type || 'selective',
      keys: opts.keys || ['k' + uid],
      keys_secondary: { logic: 'and_any', keys: [] },
      scan_depth: 'same_as_global',
    },
    position: { type: 'at_depth', role: 'system', depth: 4, order: 100 },
    content: opts.content || `content-${uid} foo bar`,
    probability: 100,
    recursion: { prevent_incoming: false, prevent_outgoing: false, delay_until: null },
    effect: { sticky: null, cooldown: null, delay: null },
    extra: opts.extra || {},
  };
}
const WB_A = Array.from({ length: 130 }, (_, i) => mkEntry(i + 1, `条目${i + 1}`, {
  content: i === 4 ? 'dup-content' : i === 5 ? 'dup-content' : `content-${i + 1} foo bar`,
  keys: i === 1 ? ['关键词A', '关键词B'] : undefined,
  enabled: (i + 1) % 7 !== 0,
  type: i % 11 === 0 ? 'constant' : 'selective',
  extra: i === 2 ? { group: '组1', group_weight: 50 } : {},
}));
const WB_B = [mkEntry(1, 'B1', { content: 'book b one' }), mkEntry(2, 'B2', { content: 'book b two' })];
function clone(x) { return JSON.parse(JSON.stringify(x)); }
const books = new Map([['世界书A', WB_A], ['世界书B', WB_B]]);
const globalBooks = ['世界书A', '世界书B'];
const charBindings = { 'alice.png': { primary: '世界书A', additional: [] } };
let lastReplaced = null;
let rebindGlobalCalls = [];
let rebindCharCalls = [];
window.TavernHelper = {
  getWorldbookNames: () => Array.from(books.keys()),
  getWorldbook: async (name) => { if (!books.has(name)) throw new Error('no book ' + name); return clone(books.get(name)); },
  deleteWorldbook: async (name) => books.delete(name),
  updateWorldbookWith: async (name, updater) => {
    if (!books.has(name)) throw new Error('no book');
    const list = clone(books.get(name));
    const next = await updater(list);
    books.set(name, clone(next));
    return clone(next);
  },
  replaceWorldbook: async (name, entries) => { lastReplaced = { name, entries: clone(entries) }; books.set(name, clone(entries)); },
  deleteWorldbookEntries: async (name, predicate) => {
    const list = books.get(name);
    const deleted = list.filter(predicate);
    const remain = list.filter((e) => !predicate(e));
    books.set(name, remain);
    return { worldbook: clone(remain), deleted_entries: clone(deleted) };
  },
  getGlobalWorldbookNames: () => globalBooks.slice(),
  rebindGlobalWorldbooks: async (names) => { rebindGlobalCalls.push(names.slice()); globalBooks.length = 0; globalBooks.push(...names); },
  getChatWorldbookName: () => null,
  getCharWorldbookNames: (id) => charBindings[id] ? clone(charBindings[id]) : null,
  rebindCharWorldbooks: async (id, wbs) => { rebindCharCalls.push([id, wbs]); charBindings[id] = clone(wbs); },
};
window.SillyTavern.characters = [{ name: 'Alice', avatar: 'alice.png' }];

// ---------- mock events ----------
window.tavern_events = { APP_READY: 'app_ready' };
const eventHandlers = {};
window.eventOn = (ev, fn) => { (eventHandlers[ev] = eventHandlers[ev] || []).push(fn); return { stop() {} }; };

// ---------- mock download / fs ----------
window.URL.createObjectURL = () => 'blob:mock';
window.URL.revokeObjectURL = () => {};
const savedFiles = [];
window.showSaveFilePicker = async ({ suggestedName }) => {
  return {
    createWritable: async () => ({
      write: async (blob) => { savedFiles.push({ name: suggestedName, blob }); },
      close: async () => {},
    }),
  };
};

// ---------- run script ----------
try {
  window.eval(src);
} catch (e) {
  console.error('SCRIPT EVAL ERROR', e);
  process.exit(1);
}

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok -', msg);
  else { failures++; console.log('  FAIL -', msg); }
}
async function waitFor(fn, timeout = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) {}
    await sleep(10);
  }
  return false;
}
const activePopup = () => popups.filter((p) => !p.closed).slice(-1)[0];
async function clickOk(p) {
  const ok = p.dlg.querySelector('.popup-button-ok');
  ok.click();
  await sleep(20);
}
function fire(el, type, init) {
  const ev = new window.Event(type, Object.assign({ bubbles: true, cancelable: true }, init || {}));
  el.dispatchEvent(ev);
}


(async () => {
  await waitFor(() => document.getElementById('wbm-magic-btn'));
  document.getElementById('wbm-magic-btn').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-app'));
  await sleep(30);
  const app = activePopup().dlg.querySelector('.wbm-app');
  const sel = app.querySelector('#wbm-book-select');
  sel.value = '世界书A'; fire(sel, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('86'));
  await sleep(60);

  console.log('A) quick filters');
  const qf = app.querySelector('#wbm-quick-filter');
  qf.value = 'duplicate'; fire(qf, 'change');
  await sleep(20);
  const dupRows = app.querySelectorAll('#wbm-entry-list .wbm-entry');
  assert(dupRows.length === 2, 'duplicate filter shows 2 rows, got ' + dupRows.length);
  assert(app.querySelector('#wbm-entry-stat').textContent.includes('匹配 2'), 'stat matched 2: ' + app.querySelector('#wbm-entry-stat').textContent);
  qf.value = 'empty-content'; fire(qf, 'change');
  await sleep(20);
  const emptyRows = app.querySelectorAll('#wbm-entry-list .wbm-entry');
  assert(emptyRows.length === 0, 'no empty content entries');
  qf.value = 'all'; fire(qf, 'change');
  await sleep(20);

  console.log('B) group ops');
  app.querySelector('#wbm-entry-list .wbm-entry[data-uid="3"] .wbm-row').click();
  await waitFor(() => !app.querySelector('[data-entry-act="group"]').disabled);
  app.querySelector('[data-entry-act="group"]').click();
  assert(!!app.querySelector('#wbm-grp-name'), 'group drawer open');
  app.querySelector('#wbm-grp-name').value = '测试组';
  app.querySelector('[data-grp-run="name"]').click();
  await waitFor(() => books.get('世界书A').find(e => e.uid === 3).extra.group === '测试组');
  assert(books.get('世界书A').find(e => e.uid === 3).extra.group === '测试组', 'group name set');
  await waitFor(() => app.querySelector('#wbm-grp-weight') && !app.querySelector('[data-entry-act="group"]').disabled);
  app.querySelector('#wbm-grp-weight').value = '42';
  app.querySelector('[data-grp-run="weight"]').click();
  await waitFor(() => books.get('世界书A').find(e => e.uid === 3).extra.group_weight === 42);
  assert(books.get('世界书A').find(e => e.uid === 3).extra.group_weight === 42, 'group weight set');
  await waitFor(() => app.querySelector('#wbm-grp-override'));
  app.querySelector('#wbm-grp-override').value = '1';
  app.querySelector('[data-grp-run="override"]').click();
  await waitFor(() => books.get('世界书A').find(e => e.uid === 3).groupOverride === true || books.get('世界书A').find(e => e.uid === 3).extra.group_override === true);
  assert(books.get('世界书A').find(e => e.uid === 3).groupOverride === true, 'group override set (root)');

  console.log('C) keyword remove + replace');
  await waitFor(() => !app.querySelector('[data-entry-act="keywords"]').disabled);
  app.querySelector('[data-entry-act="keywords"]').click();
  assert(!!app.querySelector('#wbm-kw-remove'), 'keyword drawer reopened');
  // add a keyword first
  app.querySelector('#wbm-kw-add').value = 'alpha,beta';
  app.querySelector('[data-kw-run]').click();
  await waitFor(() => books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('alpha'));
  assert(books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('beta'), 'alpha,beta added');
  await waitFor(() => app.querySelector('#wbm-kw-mode'));
  const km = app.querySelector('#wbm-kw-mode');
  km.value = 'remove'; fire(km, 'change');
  assert(app.querySelector('#wbm-kw-remove') && app.querySelector('[data-kw-row="remove"]').hidden === false, 'remove row visible');
  assert(app.querySelector('[data-kw-row="add"]').hidden === true, 'add row hidden');
  app.querySelector('#wbm-kw-remove').value = 'ALPHA';
  app.querySelector('[data-kw-run]').click();
  await waitFor(() => !books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('alpha'));
  assert(books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('beta'), 'beta kept, alpha removed (case-insensitive)');
  await waitFor(() => app.querySelector('#wbm-kw-mode'));
  app.querySelector('#wbm-kw-mode').value = 'replace'; fire(app.querySelector('#wbm-kw-mode'), 'change');
  app.querySelector('#wbm-kw-find').value = 'bet';
  app.querySelector('#wbm-kw-rep').value = 'BET';
  app.querySelector('[data-kw-run]').click();
  await waitFor(() => books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('BETa'));
  assert(books.get('世界书A').find(e => e.uid === 3).strategy.keys.includes('BETa'), 'keyword replaced to BETa');

  console.log('D) no-backup delete path');
  await waitFor(() => !app.querySelector('[data-entry-act="delete"]').disabled);
  app.querySelector('[data-entry-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('下一步'));
  let cp = activePopup(); await cp.ready;
  const radios = cp.dlg.querySelectorAll('input[name="wbm-backup-choice"]');
  radios[1].checked = true; fire(radios[1], 'change');
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('确认不备份并删除'));
  cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => !books.get('世界书A').some(e => e.uid === 3));
  assert(!books.get('世界书A').some(e => e.uid === 3), 'uid3 deleted without backup');

  console.log('E) books tab multi delete with ZIP backup');
  let zipContent = null;
  window.JSZip = class {
    constructor() { this.files = {}; }
    file(n, c) { this.files[n] = c; }
    async generateAsync() {
      zipContent = Object.assign({}, this.files);
      return new window.Blob([JSON.stringify(Object.keys(this.files))], { type: 'application/zip' });
    }
  };
  app.querySelector('[data-tab="books"]').click();
  await sleep(60);
  app.querySelector('[data-bquick="all"]').click();
  assert(app.querySelector('#wbm-book-sel-info').textContent.includes('2'), 'two books selected');
  app.querySelector('[data-book-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('删除 2 本世界书'));
  cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('#wbm-backup-save'));
  cp = activePopup(); await cp.ready;
  assert(cp.dlg.textContent.includes('ZIP 压缩包'), 'dialog says ZIP');
  assert(!cp.dlg.querySelector('#wbm-backup-copy'), 'no copy button for zip');
  cp.dlg.querySelector('#wbm-backup-save').click();
  await waitFor(() => cp.dlg.querySelector('.popup-button-ok').disabled === false);
  await clickOk(cp);
  await waitFor(() => books.size === 0);
  assert(books.size === 0, 'all books deleted');
  assert(zipContent && Object.keys(zipContent).length === 2, 'zip got 2 files: ' + JSON.stringify(Object.keys(zipContent || {})));
  assert(Object.keys(zipContent).some(n => n.includes('世界书A') && n.endsWith('.json')), 'zip file name for book A');
  const zipped = JSON.parse(zipContent[Object.keys(zipContent).find(n => n.includes('世界书B'))]);
  assert(zipped.entries && zipped.entries['1'], 'zip JSON has entries');
  await sleep(50);
  assert(app.querySelector('#wbm-book-list').textContent.includes('还没有任何世界书'), 'empty book list message');
  assert(app.querySelector('#wbm-entry-list').textContent.includes('请先在上方选择'), 'entry list reset after deleting current book: ' + app.querySelector('#wbm-entry-list').textContent.trim());

  console.log('F) manual update check → cloud older → downgrade confirm flow');
  {
    const crypto = require('crypto');
    const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
    const oldCode = '// cloud old script v0.0.1\n';
    const olderManifest = {
      version: '0.0.1', file: 'worldbook-manager.js', sha256: sha(oldCode), repo: 'https://github.com/demo/repo',
      changelog: '- 旧版本说明',
      security: { level: 'pass', summary: { critical: 0, high: 0, medium: 0, low: 0, info: 1 }, checks: [{ id: 'dynamic-exec', title: '无动态代码执行', status: 'pass', detail: '未使用 eval' }] },
    };
    let trees = [{ type: 'script', id: 'wbm-id', enabled: true, name: '世界书批量管理', content: '// current', info: '', data: {}, button: { enabled: false, buttons: [] }, export_with: { data: true, button: true } }];
    window.getScriptId = () => 'wbm-id';
    window.getScriptTrees = () => JSON.parse(JSON.stringify(trees));
    window.updateScriptTreesWith = (updater, { type }) => { trees = JSON.parse(JSON.stringify(updater(JSON.parse(JSON.stringify(trees))))); };
    window.fetch = async (url) => {
      const file = new URL(String(url)).pathname.split('/').pop();
      if (file === 'manifest.json') return { ok: true, status: 200, text: async () => JSON.stringify(olderManifest) };
      if (file === 'worldbook-manager.js') return { ok: true, status: 200, text: async () => oldCode };
      return { ok: false, status: 404, text: async () => '' };
    };
    app.querySelector('.wbm-ver').click();
    await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-update-dialog'));
    let pop = activePopup();
    await pop.ready;
    assert(pop.dlg.textContent.includes('回退到 v0.0.1'), 'downgrade dialog title: ' + pop.dlg.textContent.slice(0, 60));
    assert(pop.options.okButton === '回退到此版本', 'downgrade ok button label');
    assert(pop.options.cancelButton === '取消', 'downgrade cancel button label');
    assert(pop.dlg.textContent.includes('云端版本低于当前版本'), 'downgrade warning shown');
    pop.complete(POPUP_RESULT.CANCELLED);
    await sleep(60);
    assert(trees[0].content === '// current', 'cancel downgrade keeps local script');
    app.querySelector('.wbm-ver').click();
    await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-update-dialog'));
    pop = activePopup();
    await pop.ready;
    await clickOk(pop);
    await waitFor(() => trees[0].content === oldCode);
    assert(trees[0].content === oldCode, 'downgrade replaced local script');
    assert(trees[0].name === '世界书批量管理', 'script name kept after downgrade');
    assert(toasts.some((t) => t.type === 'success' && t.msg.includes('已回退到 v0.0.1')), 'downgrade success toast');
  }

  console.log('G) malicious manifest: injection / validation hardening');
  {
    const crypto = require('crypto');
    const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
    const okCode = '// safe new script v9.9.9\n';
    const baseManifest = () => ({
      version: '9.9.9',
      file: 'worldbook-manager.js',
      sha256: sha(okCode),
      repo: 'https://github.com/demo/repo',
      changelog: '- 说明',
      security: { level: 'pass', summary: { critical: 0, high: 0, medium: 0, low: 0, info: 1 }, checks: [{ id: 'ok', title: 'ok', status: 'pass', detail: 'ok' }] },
    });
    let manifestObj = baseManifest();
    window.fetch = async (url) => {
      const file = new URL(String(url)).pathname.split('/').pop();
      if (file === 'manifest.json') return { ok: true, status: 200, text: async () => JSON.stringify(manifestObj) };
      if (file === 'worldbook-manager.js') return { ok: true, status: 200, text: async () => okCode };
      return { ok: false, status: 404, text: async () => '' };
    };
    window.getScriptId = () => 'wbm-id';
    window.getScriptTrees = () => [{ type: 'script', id: 'wbm-id', content: '// current' }];

    const evil = baseManifest();
    evil.version = '9.9.9';
    evil.repo = 'https://github.com/demo/repo"><img src=x onerror="window.__xss=1">';
    evil.changelog = '- <img src=x onerror="window.__xss=2"> 说明';
    evil.security.summary = {
      critical: '<img src=x onerror="window.__xss=3">',
      high: '"><script>window.__xss=4</script>',
      medium: { toString: () => '<img src=x onerror="window.__xss=5">' },
      low: 0,
      info: 0,
    };
    evil.security.checks = [{ id: 'x', title: '<img src=x onerror="window.__xss=6">', status: 'pass', detail: '<img src=x onerror="window.__xss=7">' }];
    evil.security.reportUrl = 'https://github.com/demo/repo/report"><img src=x onerror="window.__xss=8">';
    manifestObj = evil;

    app.querySelector('.wbm-ver').click();
    await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-update-dialog'));
    const pop = activePopup();
    await pop.ready;
    assert(!pop.dlg.querySelector('img'), 'no <img> injected from manifest fields');
    assert(!pop.dlg.querySelector('script'), 'no <script> injected from manifest fields');
    assert(!window.__xss, 'no xss handler executed');
    const pillsText = pop.dlg.querySelector('.wbm-sec-grid').textContent;
    assert(pillsText.includes('严重 0') && pillsText.includes('高危 0'), 'non-numeric summary coerced to 0: ' + pillsText);
    for (const a of pop.dlg.querySelectorAll('a')) {
      assert(/^https:\/\//.test(a.getAttribute('href') || ''), 'link href stays https: ' + a.getAttribute('href'));
    }
    pop.complete(POPUP_RESULT.CANCELLED);
    await sleep(30);

    for (const [label, patch] of [
      ['trailing-html version', { version: '9.9.9<img src=x onerror="window.__xss=9">' }],
      ['traversal file', { file: '../evil.js' }],
    ]) {
      manifestObj = Object.assign(baseManifest(), patch);
      const before = toasts.length;
      app.querySelector('.wbm-ver').click();
      await waitFor(() => toasts.length > before, 1200);
      const opened = activePopup() && activePopup().dlg && activePopup().dlg.querySelector('.wbm-update-dialog');
      assert(!opened, label + ' rejected (no update dialog)');
      assert(!window.__xss, label + ' no xss');
      await sleep(20);
    }
  }

  console.log('\n=== FAILURES:', failures, '===');
  console.log('toasts tail:', toasts.slice(-6));
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST ERROR', e); process.exit(2); });
