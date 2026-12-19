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
  extra: i === 2 ? { group: '组1', group_weight: 50 } : {},
}));
const WB_B = [mkEntry(1, 'B1', { content: 'book b one' }), mkEntry(2, 'B2', { content: 'book b two' })];
function clone(x) { return JSON.parse(JSON.stringify(x)); }
const books = new Map([['世界书A', WB_A], ['世界书B', WB_B]]);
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
  console.log('1) magic menu button');
  await waitFor(() => document.getElementById('wbm-magic-btn'));
  const btn = document.getElementById('wbm-magic-btn');
  assert(!!btn, 'magic button created');
  assert(document.getElementById('extensionsMenu').contains(btn), 'button in extensionsMenu');

  btn.click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.wbm-app'));
  let main = activePopup();
  const app = main.dlg.querySelector('.wbm-app');
  assert(!!app, 'manager popup opened');
  await sleep(50);
  const sel = app.querySelector('#wbm-book-select');
  assert(sel.options.length === 3, 'select has placeholder + 2 books, got ' + sel.options.length);

  console.log('2) select book A, virtualized rendering + scroll');
  sel.value = '世界书A';
  fire(sel, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('130'), 2000);
  await sleep(60);
  const listEl = app.querySelector('#wbm-entry-list');
  const rows0 = app.querySelectorAll('#wbm-entry-list .wbm-entry');
  assert(rows0.length > 0 && rows0.length < 130, 'virtual window rendered only ' + rows0.length + ' rows');
  assert(app.querySelector('#wbm-entry-stat').textContent.includes('130'), 'stat shows 130: ' + app.querySelector('#wbm-entry-stat').textContent);
  assert(app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"]'), 'first row rendered');
  // 滚动到中部：窗口切换到后面的条目
  listEl.scrollTop = 88 * 100;
  fire(listEl, 'scroll');
  await sleep(80);
  const uidsMid = Array.from(listEl.querySelectorAll('.wbm-entry')).map((e) => Number(e.dataset.uid));
  assert(uidsMid.length > 0 && uidsMid.length < 130, 'window still windowed after scroll: ' + uidsMid.length);
  assert(uidsMid.some((u) => u >= 90 && u <= 120), 'scrolled window includes uids around 100: ' + uidsMid.slice(0, 5).join(',') + '...');
  assert(parseInt(app.querySelector('#wbm-vpad-top').style.height || '0', 10) > 0, 'top spacer height > 0');
  // 滚回顶部
  listEl.scrollTop = 0;
  fire(listEl, 'scroll');
  await sleep(80);
  const rows = app.querySelectorAll('#wbm-entry-list .wbm-entry');
  assert(!!app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"]'), 'back at top shows uid1');

  console.log('3) selection survives filter');
  rows[0].querySelector('.wbm-row').click();
  assert(app.querySelector('#wbm-sel-info').textContent.includes('1'), 'one selected');
  const search = app.querySelector('#wbm-search');
  search.value = '条目2';
  fire(search, 'input');
  await sleep(260);
  assert(app.querySelector('#wbm-sel-info').textContent.includes('1'), 'selection kept after filter');
  search.value = '';
  fire(search, 'input');
  await sleep(260);
  assert(app.querySelector('#wbm-entry-list .wbm-entry[data-uid="1"]').classList.contains('is-selected'), 'uid1 still selected after clearing filter');
  assert(app.querySelector('#wbm-sel-info').textContent.includes('1'), 'selected count still 1');

  console.log('4) detail expand');
  const pumpBtn = app.querySelector('#wbm-entry-list .wbm-entry[data-uid="2"] [data-expand]');
  pumpBtn.click();
  assert(!!app.querySelector('#wbm-entry-list .wbm-entry[data-uid="2"] .wbm-detail'), 'detail opened');

  console.log('5) keyword add + undo');
  // select uid 2 as well
  app.querySelector('#wbm-entry-list .wbm-entry[data-uid="2"] .wbm-row').click();
  assert(app.querySelector('#wbm-sel-info').textContent.includes('2'), 'two selected');
  app.querySelector('[data-entry-act="keywords"]').click();
  assert(!!app.querySelector('#wbm-op-drawer #wbm-kw-add'), 'keyword drawer opened');
  app.querySelector('#wbm-kw-add').value = '新词, 关键词A';
  app.querySelector('[data-kw-run]').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('新词'));
  assert(books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('新词'), 'keyword added to uid1');
  assert(books.get('世界书A').find((e) => e.uid === 1).strategy.keys.filter((k) => k === '新词').length === 1, 'no duplicate keyword');
  await waitFor(() => !app.querySelector('#wbm-undo').hidden);
  assert(!app.querySelector('#wbm-undo').hidden, 'undo button visible');
  app.querySelector('#wbm-undo').click();
  await waitFor(() => !books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('新词'));
  assert(Boolean(lastReplaced && lastReplaced.name === '世界书A'), 'replaceWorldbook called on undo');
  assert(!books.get('世界书A').find((e) => e.uid === 1).strategy.keys.includes('新词'), 'undo restored keywords');

  console.log('6) disable selected');
  await waitFor(() => app.querySelectorAll('#wbm-entry-list .wbm-entry').length > 0 && !app.querySelector('[data-entry-act="disable"]').disabled);
  app.querySelector('[data-entry-act="disable"]').click();
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).enabled === false);
  assert(books.get('世界书A').find((e) => e.uid === 1).enabled === false, 'uid1 disabled');
  assert(books.get('世界书A').find((e) => e.uid === 2).enabled === false, 'uid2 disabled');

  console.log('7) batch replace (content)');
  await waitFor(() => app.querySelectorAll('#wbm-entry-list .wbm-entry').length > 0 && !app.querySelector('#wbm-op-drawer').classList.contains('x') && !app.querySelector('[data-entry-act="replace"]').disabled);
  app.querySelector('[data-entry-act="replace"]').click();
  app.querySelector('#wbm-rpl-target').value = 'content';
  app.querySelector('#wbm-rpl-find').value = 'foo';
  app.querySelector('#wbm-rpl-with').value = 'FOO';
  app.querySelector('[data-rpl-preview]').click();
  assert(app.querySelector('#wbm-rpl-result').textContent.includes('2 个包含匹配'), 'preview says 2 matched: ' + app.querySelector('#wbm-rpl-result').textContent);
  app.querySelector('[data-rpl-run]').click();
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('.popup-button-ok') && activePopup().dlg.textContent.includes('确认批量替换'));
  let cp = activePopup();
  await cp.ready;
  await clickOk(cp);
  await waitFor(() => books.get('世界书A').find((e) => e.uid === 1).content.includes('FOO'));
  assert(books.get('世界书A').find((e) => e.uid === 1).content === 'content-1 FOO bar', 'content replaced uid1: ' + books.get('世界书A').find((e) => e.uid === 1).content);
  assert(books.get('世界书A').find((e) => e.uid === 3).content === 'content-3 foo bar', 'uid3 untouched');

  console.log('8) delete selected entries with backup flow');
  await waitFor(() => app.querySelectorAll('#wbm-entry-list .wbm-entry').length > 0 && !app.querySelector('#wbm-op-drawer').classList.contains('x') && !app.querySelector('[data-entry-act="replace"]').disabled);
  // current selection: uid 1,2
  app.querySelector('[data-entry-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.textContent.includes('删除 2 个条目'));
  cp = activePopup();
  await cp.ready;
  await clickOk(cp); // next ->
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('#wbm-backup-save'));
  cp = activePopup();
  await cp.ready;
  const okBtn = cp.dlg.querySelector('.popup-button-ok');
  assert(okBtn.disabled === true, 'confirm delete disabled before saving backup');
  cp.dlg.querySelector('#wbm-backup-save').click();
  await waitFor(() => okBtn.disabled === false);
  assert(okBtn.disabled === false, 'confirm delete enabled after saving backup');
  const saved = savedFiles[savedFiles.length - 1];
  assert(saved && /^backup_entries_/.test(saved.name), 'backup filename: ' + (saved && saved.name));
  const savedText = await readBlob(saved.blob);
  const savedJson = JSON.parse(savedText);
  assert(savedJson.entries && savedJson.entries['1'] && savedJson.entries['1'].comment === '条目1', 'backup ST format entry present');
  assert(savedJson.entries['2'].key.includes('关键词A'), 'backup includes keywords');
  assert(savedJson.entries['1'].disable === true, 'backup disable flag true');
  await clickOk(cp);
  await waitFor(() => !books.get('世界书A').some((e) => e.uid === 1));
  assert(!books.get('世界书A').some((e) => e.uid === 1), 'uid1 deleted');
  assert(!books.get('世界书A').some((e) => e.uid === 2), 'uid2 deleted');
  assert(books.get('世界书A').length === 128, 'book A left 128 entries, got ' + books.get('世界书A').length);

  console.log('9) books tab + delete worldbook with unbind');
  await waitFor(() => app.querySelector('#wbm-entry-stat').textContent.includes('128'));
  app.querySelector('[data-tab="books"]').click();
  await sleep(80);
  assert(app.querySelectorAll('#wbm-book-list .wbm-book').length === 2, 'book list has 2');
  const bookRowA = app.querySelector('#wbm-book-list .wbm-book[data-book="世界书A"]');
  assert(bookRowA.textContent.includes('全局启用'), 'book A badge global');
  assert(bookRowA.textContent.includes('Alice（当前）'), 'book A badge character Alice current');
  assert(bookRowA.textContent.includes('Bob'), 'book A badge character Bob');
  bookRowA.querySelector('.wbm-row').click();
  assert(app.querySelector('#wbm-book-sel-info').textContent.includes('1'), 'book selected');
  app.querySelector('[data-book-act="delete"]').click();
  await waitFor(() => activePopup() && activePopup().dlg.textContent.includes('删除 1 本世界书'));
  cp = activePopup();
  await cp.ready;
  assert(!!cp.dlg.querySelector('#wbm-unbind-check'), 'unbind checkbox present');
  assert(cp.dlg.textContent.includes('当前角色卡'), 'dialog mentions current char card');
  assert(cp.dlg.textContent.includes('暂不支持自动解除'), 'dialog warns other characters need manual unbind');
  await clickOk(cp);
  await waitFor(() => activePopup() && activePopup().dlg.querySelector('#wbm-backup-save'));
  cp = activePopup();
  await cp.ready;
  cp.dlg.querySelector('#wbm-backup-save').click();
  await waitFor(() => cp.dlg.querySelector('.popup-button-ok').disabled === false);
  const saved2 = savedFiles[savedFiles.length - 1];
  assert(saved2 && saved2.name.startsWith('backup_世界书A'), 'single book backup name: ' + (saved2 && saved2.name));
  const j2 = JSON.parse(await readBlob(saved2.blob));
  assert(j2.entries && Object.keys(j2.entries).length === 128, 'backup has 128 entries, got ' + Object.keys(j2.entries || {}).length);
  await clickOk(cp);
  await waitFor(() => !books.has('世界书A'));
  assert(!books.has('世界书A'), 'book A deleted');
  assert(!globalBooks.includes('世界书A'), 'global binding cleaned: ' + JSON.stringify(globalBooks));
  assert(charBindings['alice.png'] && charBindings['alice.png'].primary === null, 'current char primary unbound: ' + JSON.stringify(charBindings['alice.png']));
  assert(rebindGlobalCalls.length === 1, 'rebindGlobalWorldbooks called');
  assert(rebindCharCalls.length === 1 && rebindCharCalls[0][0] === 'current', 'rebindCharWorldbooks called with current: ' + JSON.stringify(rebindCharCalls));
  assert(charBindings['bob.png'] && charBindings['bob.png'].primary === '世界书A', 'non-current char binding left untouched (API limitation)');

  console.log('10) switch remaining book loads entries');
  await sleep(50);
  app.querySelector('[data-tab="entries"]').click();
  const sel2 = app.querySelector('#wbm-book-select');
  assert(sel2.options.length === 2, 'select now has placeholder + 1 book');
  sel2.value = '世界书B';
  fire(sel2, 'change');
  await waitFor(() => app.querySelectorAll('#wbm-entry-list .wbm-entry').length === 2);
  assert(app.querySelectorAll('#wbm-entry-list .wbm-entry').length === 2, 'book B shows 2 entries');

  console.log('11) escape / XSS check');
  books.set('世界书B', [mkEntry(1, '"><img src=x onerror=alert(1)>', { content: '<script>x</script>' })]);
  await waitFor(() => true);
  sel2.value = '世界书A';
  fire(sel2, 'change');
  await sleep(30);
  sel2.value = '世界书B';
  fire(sel2, 'change');
  await waitFor(() => app.querySelector('#wbm-entry-list .wbm-entry'));
  await sleep(50);
  assert(!app.querySelector('#wbm-entry-list img'), 'no injected img element');
  const nameEl = app.querySelector('.wbm-row-name');
  assert(nameEl && nameEl.textContent.includes('<img'), 'malicious name shown as text: ' + (nameEl && nameEl.textContent));
  assert(!app.querySelector('#wbm-entry-list script'), 'no injected script element');

  console.log('\n=== FAILURES:', failures, '===');
  console.log('toasts tail:', toasts.slice(-8));
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error('TEST ERROR', e);
  process.exit(2);
});
