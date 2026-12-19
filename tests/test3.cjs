const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const scriptPath = process.argv[2] || '../dist/worldbook-manager.js';
const src = fs.readFileSync(scriptPath, 'utf8');

const dom = new JSDOM(`<!doctype html><html><head></head><body><div id="extensionsMenu"></div></body></html>`, {
  url: 'http://localhost/',
  userAgent: process.env.TEST_UA || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
if (process.env.TEST_UA) { Object.defineProperty(window.navigator, 'userAgent', { get: () => process.env.TEST_UA, configurable: true }); }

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
let pickerCalled = 0;
let downloadCalls = 0;
const origCreate = window.URL.createObjectURL;
window.URL.createObjectURL = (blob) => { downloadCalls++; return origCreate ? origCreate(blob) : 'blob:mock'; };
if (process.env.TEST_PICKER === 'abort') {
  window.showSaveFilePicker = async () => { pickerCalled++; const e = new Error('aborted'); e.name = 'AbortError'; throw e; };
} else if (process.env.TEST_PICKER === 'ok') {
  window.showSaveFilePicker = async ({ suggestedName }) => {
    pickerCalled++;
    return {
      createWritable: async () => ({
        write: async (blob) => { savedFiles.push({ name: suggestedName, blob }); },
        close: async () => {},
      }),
    };
  };
} else if (process.env.TEST_PICKER === 'none') {
  window.showSaveFilePicker = undefined;
}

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
  await sleep(40);
  const app = activePopup().dlg.querySelector('.wbm-app');
  const sel = app.querySelector('#wbm-book-select');
  sel.value = '世界书A'; fire(sel, 'change');
  await waitFor(() => app.querySelectorAll('#wbm-entry-list .wbm-entry').length >= 5);
  await sleep(30);
  app.querySelector('#wbm-entry-list .wbm-entry .wbm-row').click();
  await waitFor(() => !app.querySelector('[data-entry-act="delete"]').disabled);
  app.querySelector('[data-entry-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog'));
  let cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('#wbm-backup-save'));
  cp = activePopup(); await cp.ready;
  const status = cp.dlg.querySelector('#wbm-backup-status');
  const okBtn = cp.dlg.querySelector('.popup-button-ok');
  assert(okBtn.disabled === true, 'ok disabled before save');
  cp.dlg.querySelector('#wbm-backup-save').click();
  await waitFor(() => !status.textContent.includes('保存中') && (okBtn.disabled === false || status.className.includes('is-err') || status.className.includes('is-warn')));
  const info = { status: status.textContent, statusClass: status.className, okDisabled: okBtn.disabled, pickerCalled, downloadCalls };
  console.log('   info:', JSON.stringify(info));
  assert(okBtn.disabled === false, 'save succeeded (ok btn enabled)');
  assert(status.textContent.includes('已保存'), 'status shows saved: ' + status.textContent);
  assert(!status.textContent.includes('已取消'), 'not canceled');
  if (process.env.EXPECT_PICKER === '0') assert(pickerCalled === 0, 'picker not called on mobile, got ' + pickerCalled);
  if (process.env.EXPECT_PICKER === '1') assert(pickerCalled === 1, 'picker tried once, got ' + pickerCalled);
  if (process.env.EXPECT_DOWNLOAD === '1') assert(downloadCalls >= 1, 'download fallback called, got ' + downloadCalls);
  console.log('\n=== FAILURES:', failures, '===');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST ERROR', e); process.exit(2); });
