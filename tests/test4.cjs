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
  characterId: '0',
  getContext: () => ({ characters: window.SillyTavern.characters, characterId: window.SillyTavern.characterId, groupId: '' }),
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
  extra: i === 2 ? { group: '旧组', group_weight: 50 } : {},
}));
// 酒馆助手最新实现把 group / groupWeight / groupOverride 等字段放在条目顶层
WB_A[2].group = '根组';
WB_A[2].groupWeight = 55;
WB_A[2].groupOverride = true;
WB_A[2].caseSensitive = true;
WB_A[2].addMemo = true;
WB_A[2].extra = { group: '旧组', group_weight: 50 };
const BINDING_ENTRY = {
  uid: 1000001,
  name: '酒馆助手绑定数据（勿删）',
  enabled: false,
  strategy: { type: 'vectorized', keys: [], keys_secondary: { logic: 'and_any', keys: [] }, scan_depth: 'same_as_global' },
  position: { type: 'before_character_definition', role: 'system', depth: 4, order: 1000000 },
  content: '绑定数据',
  probability: 0,
  recursion: { prevent_incoming: true, prevent_outgoing: true, delay_until: null },
  effect: { sticky: null, cooldown: null, delay: null },
  extra: { tavern_helper: { scripts: [{ id: 'bind-script-1' }] } },
};
const WB_B = [mkEntry(1, 'B1', { content: 'book b one' }), mkEntry(2, 'B2', { content: 'book b two' })];
function clone(x) { return JSON.parse(JSON.stringify(x)); }
const books = new Map([['世界书A', [...WB_A, clone(BINDING_ENTRY)]], ['世界书B', WB_B]]);
let failGetOnce = null;
const globalBooks = ['世界书A', '世界书B'];
const charBindings = {
  'alice.png': { primary: '世界书A', additional: [] },
  'bob.png': { primary: '世界书A', additional: [] },
};
let lastReplaced = null;
let rebindGlobalCalls = [];
let rebindCharCalls = [];
window.TavernHelper = {
  getWorldbookNames: () => Array.from(books.keys()),
  getWorldbook: async (name) => {
    if (failGetOnce === name) { failGetOnce = null; throw new Error('模拟读取失败'); }
    if (!books.has(name)) throw new Error('no book ' + name);
    return clone(books.get(name));
  },
  deleteLorebook: async (name) => books.delete(name),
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
  getCharWorldbookNames: (id) => {
    if (id === 'current') return charBindings['alice.png'] ? clone(charBindings['alice.png']) : null;
    if (id === 'alice.png' || id === 'Alice') return charBindings['alice.png'] ? clone(charBindings['alice.png']) : null;
    if (id === 'bob.png' || id === 'Bob') return charBindings['bob.png'] ? clone(charBindings['bob.png']) : null;
    return null;
  },
  rebindCharWorldbooks: async (id, wbs) => {
    if (id !== 'current') throw new Error('目前不支持对非当前角色卡调用 bindCharWorldbooks');
    rebindCharCalls.push([id, wbs]);
    charBindings['alice.png'] = clone(wbs);
  },
};
window.SillyTavern.characters = [{ name: 'Alice', avatar: 'alice.png' }, { name: 'Bob', avatar: 'bob.png' }];

// ---------- mock events ----------
window.tavern_events = { APP_READY: 'app_ready' };
const eventHandlers = {};
window.eventOn = (ev, fn) => { (eventHandlers[ev] = eventHandlers[ev] || []).push(fn); return { stop() {} }; };

if (process.env.TEST_FALLBACK === '1') {
  // 模拟旧版酒馆助手：没有 updateWorldbookWith / deleteWorldbookEntries / deleteWorldbook
  delete window.TavernHelper.updateWorldbookWith;
  delete window.TavernHelper.deleteWorldbookEntries;
  delete window.TavernHelper.deleteWorldbook;
}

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

function key(el, k, opts) {
  const ev = new window.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, opts || {}));
  el.dispatchEvent(ev);
  return ev;
}

async function openManagerApp() {
  await waitFor(() => document.getElementById('wbm-magic-btn'));
  document.getElementById('wbm-magic-btn').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-app'));
  await sleep(40);
  return activePopup().dlg.querySelector('.wbm-app');
}

async function runFallback() {
  console.log('=== FALLBACK MODE (旧版酒馆助手 API) ===');
  const app = await openManagerApp();
  const sel = app.querySelector('#wbm-book-select');
  sel.value = '世界书A'; fire(sel, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('130'));
  await sleep(60);

  console.log('F1) keyword add via replaceWorldbook fallback');
  app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"] .wbm-row').click();
  await waitFor(() => !app.querySelector('[data-entry-act="keywords"]').disabled);
  app.querySelector('[data-entry-act="keywords"]').click();
  app.querySelector('#wbm-kw-add').value = '回退词';
  app.querySelector('[data-kw-run]').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('回退词'));
  assert(books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('回退词'), 'keyword added via fallback');
  assert(books.get('世界书A').some((e) => e.uid === 1000001 && e.extra.tavern_helper), 'binding entry kept via fallback update');

  console.log('F2) delete entry via fallback (no backup)');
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
  await waitFor(() => !books.get('世界书A').some((e) => e.uid === 1));
  assert(!books.get('世界书A').some((e) => e.uid === 1), 'entry deleted via fallback');
  assert(books.get('世界书A').some((e) => e.uid === 1000001), 'binding entry kept via fallback delete');

  console.log('F3) delete worldbook via deleteLorebook fallback');
  app.querySelector('[data-tab="books"]').click();
  await sleep(80);
  app.querySelector('.wbm-book[data-book="世界书B"] .wbm-row').click();
  await waitFor(() => !app.querySelector('[data-book-act="delete"]').disabled);
  app.querySelector('[data-book-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('删除 1 本世界书'));
  cp = activePopup(); await cp.ready;
  const r2 = cp.dlg.querySelectorAll('input[name="wbm-backup-choice"]');
  r2[1].checked = true; fire(r2[1], 'change');
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('确认不备份并删除'));
  cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => !books.has('世界书B'));
  assert(!books.has('世界书B'), 'book deleted via deleteLorebook fallback');
  console.log('\n=== FAILURES:', failures, '===');
  process.exit(failures ? 1 : 0);
}

async function runMain() {
  const app = await openManagerApp();
  const sel = app.querySelector('#wbm-book-select');
  sel.value = '世界书A'; fire(sel, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('130'));
  await sleep(60);

  console.log('1) binding entry hidden');
  const optA = Array.from(sel.options).find((o) => o.value === '世界书A');
  assert(optA && optA.textContent.includes('130 条'), 'select count excludes binding entry: ' + (optA && optA.textContent));
  assert(!app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1000001"]'), 'binding entry not rendered');
  app.querySelector('[data-quick="all"]').click();
  assert(app.querySelector('#wbm-sel-info').textContent.includes('130'), 'select all = 130 normal entries: ' + app.querySelector('#wbm-sel-info').textContent);
  app.querySelector('[data-quick="none"]').click();

  console.log('2) root-level implicit fields shown + edited');
  const row3 = app.querySelector('#wbm-entry-list .wbm-entry[data-uid="3"]');
  assert(row3 && row3.textContent.includes('根组'), 'row shows root-level group name');
  row3.querySelector('.wbm-row').click();
  await waitFor(() => !app.querySelector('[data-entry-act="group"]').disabled);
  app.querySelector('[data-entry-act="group"]').click();
  app.querySelector('#wbm-grp-weight').value = '77';
  app.querySelector('[data-grp-run="weight"]').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 3).groupWeight === 77);
  const e3 = books.get('世界书A').find((e) => e.uid === 3);
  assert(e3.groupWeight === 77 && e3.extra.group_weight === 77, 'groupWeight written to root and legacy extra');
  assert(e3.group === '根组', 'group preserved');
  app.querySelector('[data-drawer-close]').click();

  console.log('3) export uses root-level implicit fields and skips binding entry');
  await waitFor(() => !app.querySelector('[data-entry-act="delete"]').disabled);
  app.querySelector('[data-entry-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('下一步'));
  let cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('#wbm-backup-save'));
  cp = activePopup(); await cp.ready;
  cp.dlg.querySelector('#wbm-backup-save').click();
  await waitFor(() => cp.dlg.querySelector('.popup-button-ok').disabled === false);
  const saved = savedFiles[savedFiles.length - 1];
  const j = JSON.parse(await readBlob(saved.blob));
  assert(j.entries['3'] && j.entries['3'].group === '根组', 'export group: ' + (j.entries['3'] && j.entries['3'].group));
  assert(j.entries['3'].groupWeight === 77, 'export groupWeight: ' + (j.entries['3'] && j.entries['3'].groupWeight));
  assert(j.entries['3'].groupOverride === true, 'export groupOverride');
  assert(j.entries['3'].caseSensitive === true, 'export caseSensitive root');
  assert(j.entries['3'].addMemo === true, 'export addMemo root');
  assert(!j.entries['1000001'], 'export excludes binding entry');
  cp.dlg.querySelector('.popup-button-cancel').click();
  await sleep(30);

  console.log('4) binding entry preserved across batch / undo / delete');
  await sleep(60);
  app.querySelector('[data-quick="none"]').click();
  app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"] .wbm-row').click();
  await waitFor(() => !app.querySelector('[data-entry-act="disable"]').disabled);
  app.querySelector('[data-entry-act="disable"]').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).enabled === false);
  assert(books.get('世界书A').some((e) => e.uid === 1000001 && e.extra.tavern_helper), 'binding kept after batch op');
  await waitFor(() => !app.querySelector('#wbm-undo').hidden);
  app.querySelector('#wbm-undo').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).enabled === true);
  assert(books.get('世界书A').some((e) => e.uid === 1000001 && e.extra.tavern_helper), 'binding kept after undo');
  await waitFor(() => app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"]') && !app.querySelector('[data-entry-act="delete"]').disabled);
  app.querySelector('[data-entry-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('下一步'));
  cp = activePopup(); await cp.ready;
  const radios = cp.dlg.querySelectorAll('input[name="wbm-backup-choice"]');
  radios[1].checked = true; fire(radios[1], 'change');
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-dialog') && activePopup().dlg.textContent.includes('确认不备份并删除'));
  cp = activePopup(); await cp.ready;
  await clickOk(cp);
  await waitFor(() => !books.get('世界书A').some((e) => e.uid === 1));
  assert(books.get('世界书A').some((e) => e.uid === 1000001 && e.extra.tavern_helper), 'binding kept after entry delete');

  console.log('5) keyboard');
  await sleep(80);
  key(app, '/');
  assert(document.activeElement === app.querySelector('#wbm-search'), '/ focuses search');
  app.querySelector('#wbm-search').blur();
  const row2 = app.querySelector('#wbm-entry-list .wbm-entry[data-uid="2"] .wbm-row');
  row2.focus();
  key(row2, ' ');
  await sleep(20);
  assert(app.querySelector('#wbm-sel-info').textContent.includes('1'), 'space selects focused row');
  key(row2, 'ArrowDown');
  await sleep(50);
  const activeUid = document.activeElement && document.activeElement.closest && document.activeElement.closest('.wbm-entry') ? document.activeElement.closest('.wbm-entry').dataset.uid : '';
  assert(activeUid === '3', 'ArrowDown moves focus to uid 3, got ' + activeUid);
  key(document.activeElement, 'Enter');
  await sleep(50);
  assert(!!app.querySelector('#wbm-entry-list .wbm-entry[data-uid="3"] .wbm-detail'), 'Enter expands detail');
  await waitFor(() => !app.querySelector('[data-entry-act="group"]').disabled);
  app.querySelector('[data-entry-act="group"]').click();
  assert(!app.querySelector('#wbm-op-drawer').hidden, 'drawer open');
  key(app.querySelector('#wbm-op-drawer'), 'Escape');
  assert(app.querySelector('#wbm-op-drawer').hidden, 'Escape closes drawer');
  assert(!app.classList.contains('wbm-sheet-open'), 'sheet class removed');
  key(app, '/');
  assert(document.activeElement === app.querySelector('#wbm-search'), '/ focuses search again');
  app.querySelector('#wbm-search').blur();
  await sleep(30);

  console.log('6) load error + retry');
  failGetOnce = '世界书B';
  sel.value = '世界书B'; fire(sel, 'change');
  await waitFor(() => !!app.querySelector('[data-retry-load]'));
  assert(app.querySelector('#wbm-entry-list').textContent.includes('加载失败'), 'error message shows');
  app.querySelector('[data-retry-load]').click();
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('2'));
  assert(app.querySelector('#wbm-entry-stat').textContent.includes('2'), 'retry loaded book B');
  assert(app.querySelectorAll('#wbm-entry-list .wbm-entry').length === 2, 'book B rows visible after retry');

  console.log('7) counts cache');
  const cached = JSON.parse(window.localStorage.getItem('wbm_counts_v3') || '{}');
  assert(cached.counts && cached.counts['世界书A'] === 129, 'counts cache persisted after deletion: ' + JSON.stringify(cached.counts));
  assert(cached.counts && cached.counts['世界书B'] === 2, 'counts cache book B: ' + JSON.stringify(cached.counts));

  console.log('8) quick filter + virtual window reset');
  sel.value = '世界书A'; fire(sel, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('129'));
  await sleep(50);
  const qf = app.querySelector('#wbm-quick-filter');
  qf.value = 'disabled'; fire(qf, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('匹配'));
  await sleep(30);
  const list = app.querySelector('#wbm-entry-list');
  assert(list.scrollTop === 0, 'filter resets scrollTop to 0');
  const rendered = list.querySelectorAll('.wbm-entry').length;
  assert(rendered > 0 && rendered <= 30, 'filtered window rendered ' + rendered + ' rows');

  console.log('\n=== FAILURES:', failures, '===');
  console.log('toasts tail:', toasts.slice(-5).map((t) => t.type + ':' + t.msg));
  process.exit(failures ? 1 : 0);
}

(process.env.TEST_FALLBACK === '1' ? runFallback() : runMain()).catch((e) => { console.error('TEST ERROR', e); process.exit(2); });
