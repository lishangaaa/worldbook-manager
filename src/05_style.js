  // ============================================================
  // 样式（注入宿主页面，全部以 .wbm- 前缀隔离）
  // ============================================================

  const STYLE = `
<style id="wbm-style">
.wbm-app, .wbm-dialog {
  --wbm-accent: #2b9fbe;
  --wbm-accent-soft: rgba(43, 159, 190, .14);
  --wbm-danger: #e06060;
  --wbm-danger-soft: rgba(224, 96, 96, .12);
  --wbm-ok: #3f9d63;
  --wbm-ok-soft: rgba(63, 157, 99, .13);
  --wbm-warn: #d0902f;
  --wbm-warn-soft: rgba(208, 144, 47, .12);
  --wbm-border: rgba(128, 140, 150, .24);
  --wbm-panel: rgba(128, 140, 150, .075);
  --wbm-panel-strong: rgba(128, 140, 150, .14);
  --wbm-muted: var(--SmartThemeQuoteColor, #98a2ad);
  --wbm-text: var(--SmartThemeBodyColor, #e6e8eb);
  font-family: var(--mainFontFamily, -apple-system, "Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--wbm-text);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.wbm-app *, .wbm-dialog * { box-sizing: border-box; }
.wbm-app [hidden], .wbm-dialog [hidden] { display: none !important; }

.wbm-app {
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 100%;
  height: min(70vh, 760px);
  min-height: 420px;
  text-align: left;
  margin: 0 auto;
}
.wbm-app.is-busy .wbm-actions .wbm-btn,
.wbm-app.is-busy .wbm-chip { opacity: .55; }

/* ---------- header ---------- */
.wbm-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; flex-shrink: 0; }
.wbm-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.wbm-logo { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--wbm-accent-soft); color: var(--wbm-accent); flex-shrink: 0; }
.wbm-logo svg { width: 18px; height: 18px; }
.wbm-title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: .2px; display: flex; align-items: center; gap: 6px; line-height: 1.2; }
.wbm-ver { font-size: 10px; font-weight: 600; color: var(--wbm-accent); background: var(--wbm-accent-soft); padding: 1px 6px; border-radius: 999px; letter-spacing: .3px; cursor: pointer; }
.wbm-sub { margin: 2px 0 0; font-size: 11px; color: var(--wbm-muted); }
.wbm-tabs { display: inline-flex; padding: 3px; gap: 2px; border-radius: 11px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); flex-shrink: 0; }
.wbm-tab { font: inherit; border: 0; background: transparent; color: var(--wbm-muted); font-weight: 600; font-size: 12.5px; padding: 6px 16px; border-radius: 8px; cursor: pointer; transition: background .16s, color .16s; }
.wbm-tab:hover { color: var(--wbm-text); }
.wbm-tab.is-active { background: var(--wbm-accent); color: #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, .16); }

/* ---------- panels ---------- */
.wbm-panel { display: none; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; }
.wbm-panel.is-active { display: flex; }

/* ---------- controls ---------- */
.wbm-toolbar { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
.wbm-select, .wbm-input {
  font: inherit; color: inherit; background: var(--wbm-panel); border: 1px solid var(--wbm-border);
  border-radius: 9px; outline: none; height: 34px; padding: 0 10px; min-width: 0;
  transition: border-color .15s, box-shadow .15s;
}
.wbm-book-select { flex: 1 1 200px; max-width: 100%; font-weight: 600; }
.wbm-select-sm { flex: 0 1 auto; max-width: 140px; color: var(--wbm-muted); }
.wbm-select:focus, .wbm-input:focus, .wbm-search:focus-within { border-color: var(--wbm-accent); box-shadow: 0 0 0 2px var(--wbm-accent-soft); }
.wbm-search { display: flex; align-items: center; gap: 6px; flex: 1 1 160px; min-width: 140px; height: 34px; padding: 0 10px; border: 1px solid var(--wbm-border); border-radius: 9px; background: var(--wbm-panel); transition: border-color .15s, box-shadow .15s; }
.wbm-search svg { width: 14px; height: 14px; color: var(--wbm-muted); flex-shrink: 0; }
.wbm-search input { flex: 1; min-width: 0; border: 0; background: transparent; color: inherit; outline: none; font: inherit; height: 100%; padding: 0; }
.wbm-search input::placeholder, .wbm-input::placeholder { color: var(--wbm-muted); opacity: .75; }
.wbm-stat { font-size: 11.5px; color: var(--wbm-muted); white-space: nowrap; }
.wbm-icon-btn { width: 34px; height: 34px; display: inline-grid; place-items: center; border: 1px solid var(--wbm-border); border-radius: 9px; background: transparent; color: var(--wbm-muted); cursor: pointer; flex-shrink: 0; padding: 0; transition: background .15s, color .15s; }
.wbm-icon-btn svg { width: 15px; height: 15px; }
.wbm-icon-btn:hover { background: var(--wbm-panel-strong); color: inherit; }
.wbm-quick-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
.wbm-chip { font: inherit; font-size: 11.5px; font-weight: 500; color: var(--wbm-muted); background: transparent; border: 1px solid var(--wbm-border); border-radius: 999px; height: 26px; padding: 0 10px; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s, border-color .15s; }
.wbm-chip:hover { background: var(--wbm-panel-strong); color: var(--wbm-text); border-color: transparent; }

/* ---------- list ---------- */
.wbm-list { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); }
.wbm-list::-webkit-scrollbar { width: 6px; height: 6px; }
.wbm-list::-webkit-scrollbar-thumb { background: rgba(128, 140, 150, .32); border-radius: 6px; }
.wbm-list::-webkit-scrollbar-track { background: transparent; }
.wbm-empty { padding: 34px 16px; text-align: center; color: var(--wbm-muted); font-size: 12.5px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.wbm-empty svg { width: 26px; height: 26px; opacity: .5; }
.wbm-empty .wbm-btn { margin-top: 2px; }
.wbm-vpad { width: 100%; pointer-events: none; flex-shrink: 0; }
.wbm-spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--wbm-border); border-top-color: var(--wbm-accent); animation: wbm-spin .8s linear infinite; display: inline-block; }
@keyframes wbm-spin { to { transform: rotate(360deg); } }
.wbm-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

/* ---------- entry rows ---------- */
.wbm-entry { border-bottom: 1px solid var(--wbm-border); }
.wbm-entry:last-child { border-bottom: 0; }
.wbm-row { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; cursor: pointer; transition: background .12s; }
.wbm-row:hover { background: var(--wbm-panel-strong); }
.wbm-row:focus { outline: none; }
.wbm-row:focus-visible { outline: 2px solid var(--wbm-accent); outline-offset: -2px; border-radius: 6px; }
.wbm-entry.is-selected > .wbm-row { background: var(--wbm-accent-soft); }
.wbm-app input[type="checkbox"].wbm-check { appearance: none !important; -webkit-appearance: none !important; width: 17px !important; height: 17px !important; border-radius: 5px; border: 1.5px solid var(--wbm-border); background: transparent; box-shadow: none; filter: none; transform: none; margin: 2px 0 0; cursor: pointer; flex-shrink: 0; position: relative; transition: background .15s, border-color .15s; padding: 0; overflow: visible; display: inline-block; }
.wbm-app input[type="checkbox"].wbm-check::before { content: none !important; display: none !important; }
.wbm-app input[type="checkbox"].wbm-check:checked { background: var(--wbm-accent); border-color: var(--wbm-accent); }
.wbm-app input[type="checkbox"].wbm-check:checked::after { content: ''; position: absolute; left: 4.5px; top: 1px; width: 5px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.wbm-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.wbm-row-title { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.wbm-row-name { font-weight: 600; font-size: 13px; word-break: break-word; }
.wbm-row-meta { font-size: 11px; color: var(--wbm-muted); white-space: nowrap; }
.wbm-row-badges { display: flex; gap: 5px; flex-wrap: wrap; }
.wbm-badge { display: inline-flex; align-items: center; font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: var(--wbm-panel-strong); color: var(--wbm-muted); line-height: 1.5; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.wbm-badge-type { background: var(--wbm-accent-soft); color: var(--wbm-accent); }
.wbm-badge-on { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-badge-off { background: var(--wbm-danger-soft); color: var(--wbm-danger); }
.wbm-badge-warn { background: var(--wbm-warn-soft); color: var(--wbm-warn); }
.wbm-row-keys { font-size: 11.5px; color: var(--wbm-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbm-row-preview { font-size: 12px; color: var(--wbm-muted); opacity: .92; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; white-space: pre-wrap; }
.wbm-expand { border: 0; background: transparent; color: var(--wbm-muted); padding: 4px; border-radius: 7px; cursor: pointer; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; margin-top: -2px; }
.wbm-expand:hover { background: var(--wbm-panel-strong); color: var(--wbm-text); }
.wbm-expand svg { width: 14px; height: 14px; transition: transform .18s; }
.wbm-entry.is-open .wbm-expand svg { transform: rotate(180deg); }

/* ---------- entry detail ---------- */
.wbm-detail { padding: 2px 12px 12px 39px; display: flex; flex-direction: column; gap: 8px; cursor: default; }
.wbm-kv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 14px; font-size: 11.5px; }
.wbm-kv { display: flex; gap: 6px; min-width: 0; }
.wbm-kv span { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-kv b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbm-detail-line { font-size: 11.5px; display: flex; gap: 6px; align-items: baseline; }
.wbm-detail-line span { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-detail-line b { font-weight: 500; word-break: break-word; }
.wbm-detail-label { font-size: 11px; color: var(--wbm-muted); margin-bottom: 4px; font-weight: 600; letter-spacing: .3px; }
.wbm-pre { margin: 0; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-family: inherit; font-size: 12px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); border-radius: 8px; padding: 8px 10px; line-height: 1.55; }
.wbm-empty-inline { margin: 0; font-size: 12px; color: var(--wbm-muted); font-style: italic; }

/* ---------- footer ---------- */
.wbm-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); flex-shrink: 0; }
.wbm-sel-info { font-size: 12px; color: var(--wbm-muted); }
.wbm-sel-info.is-active { color: var(--wbm-accent); font-weight: 600; }
.wbm-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.wbm-btn { font: inherit; font-size: 12px; font-weight: 600; height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--wbm-border); background: transparent; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; transition: background .15s, border-color .15s, opacity .15s; white-space: nowrap; }
.wbm-btn:hover:not(:disabled) { background: var(--wbm-panel-strong); }
.wbm-btn:disabled { opacity: .4; cursor: not-allowed; }
.wbm-btn svg { width: 13px; height: 13px; flex-shrink: 0; }
.wbm-btn-primary { background: var(--wbm-accent); border-color: var(--wbm-accent); color: #fff; }
.wbm-btn-primary:hover:not(:disabled) { background: var(--wbm-accent); filter: brightness(1.08); }
.wbm-btn-danger { color: var(--wbm-danger); border-color: rgba(224, 96, 96, .35); }
.wbm-btn-danger:hover:not(:disabled) { background: var(--wbm-danger-soft); }
.wbm-btn-block { width: 100%; height: 36px; }
.wbm-btn-active { background: var(--wbm-accent-soft); border-color: var(--wbm-accent); color: var(--wbm-accent); }
.wbm-msg { font-size: 11.5px; color: var(--wbm-muted); }
.wbm-msg.is-ok { color: var(--wbm-ok); }
.wbm-msg.is-warn { color: var(--wbm-warn); }
.wbm-msg.is-err { color: var(--wbm-danger); }
.wbm-hint { font-size: 11.5px; color: var(--wbm-muted); }
.wbm-hint b { color: var(--wbm-text); }

/* ---------- drawer ---------- */
.wbm-drawer { border: 1px solid var(--wbm-border); border-radius: 12px; background: var(--wbm-panel); padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; animation: wbm-slide .16s ease; }
@keyframes wbm-slide { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.wbm-drawer-head { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; }
.wbm-drawer-head .wbm-icon-btn { width: 26px; height: 26px; border-radius: 7px; }
.wbm-drawer-head .wbm-icon-btn svg { width: 13px; height: 13px; }
.wbm-drawer-foot { display: flex; align-items: center; gap: 8px; justify-content: space-between; flex-wrap: wrap; }
.wbm-field { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.wbm-field .wbm-input { flex: 1 1 110px; }
.wbm-field .wbm-select { flex: 0 1 auto; }
.wbm-arrow { color: var(--wbm-muted); flex-shrink: 0; }
.wbm-check-label { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--wbm-muted); cursor: pointer; white-space: nowrap; user-select: none; }
.wbm-check-label input { accent-color: var(--wbm-accent); margin: 0; }

/* ---------- dialogs ---------- */
.wbm-dialog { display: flex; flex-direction: column; gap: 10px; max-width: 520px; margin: 0 auto; text-align: left; padding: 4px 0; }
.wbm-dialog-icon { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--wbm-danger-soft); color: var(--wbm-danger); margin: 0 auto; }
.wbm-dialog-icon svg { width: 20px; height: 20px; }
.wbm-dialog-icon.wbm-ok { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-dialog-icon.wbm-warn { background: var(--wbm-warn-soft); color: var(--wbm-warn); }
.wbm-dialog-title { margin: 0; text-align: center; font-size: 16px; font-weight: 700; }
.wbm-dialog-desc { margin: 0; text-align: center; color: var(--wbm-muted); font-size: 12.5px; line-height: 1.55; }
.wbm-dialog-desc b { color: var(--wbm-text); }
.wbm-info-box { border: 1px solid rgba(208, 144, 47, .32); background: var(--wbm-warn-soft); border-radius: 10px; padding: 8px 11px; font-size: 12px; display: flex; flex-direction: column; gap: 6px; }
.wbm-info-ok { border-color: rgba(63, 157, 99, .3); background: var(--wbm-ok-soft); flex-direction: row; align-items: center; gap: 6px; color: var(--wbm-ok); }
.wbm-info-ok svg, .wbm-info-title svg { width: 14px; height: 14px; flex-shrink: 0; }
.wbm-info-title { display: flex; align-items: center; gap: 6px; color: var(--wbm-warn); font-weight: 600; }
.wbm-info-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.wbm-info-list li { display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; }
.wbm-info-list b { font-weight: 600; }
.wbm-info-list span { color: var(--wbm-muted); font-size: 11.5px; }
.wbm-info-note { margin: 0; color: var(--wbm-warn); font-size: 11.5px; }
.wbm-choice-group { display: flex; flex-direction: column; gap: 7px; }
.wbm-choice { display: flex; gap: 10px; align-items: flex-start; padding: 9px 11px; border: 1px solid var(--wbm-border); border-radius: 10px; cursor: pointer; background: var(--wbm-panel); transition: border-color .15s, background .15s; }
.wbm-choice:hover { background: var(--wbm-panel-strong); }
.wbm-choice:has(input:checked) { border-color: var(--wbm-accent); background: var(--wbm-accent-soft); }
.wbm-choice input { accent-color: var(--wbm-accent); margin: 2px 0 0; flex-shrink: 0; }
.wbm-choice strong { display: block; font-size: 12.5px; font-weight: 600; }
.wbm-choice span { display: block; font-size: 11.5px; color: var(--wbm-muted); }
.wbm-field-block { display: flex; flex-direction: column; gap: 4px; }
.wbm-label { font-size: 11.5px; color: var(--wbm-muted); font-weight: 600; }
.wbm-dialog .wbm-input { width: 100%; height: 36px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.wbm-backup-status { margin: 0; min-height: 17px; font-size: 12px; color: var(--wbm-muted); text-align: center; }
.wbm-backup-status.is-ok { color: var(--wbm-ok); }
.wbm-backup-status.is-warn { color: var(--wbm-warn); }
.wbm-backup-status.is-err { color: var(--wbm-danger); }
.wbm-warn-line { margin: 0; display: flex; align-items: center; justify-content: center; gap: 5px; font-size: 11.5px; color: var(--wbm-danger); }
.wbm-warn-line svg { width: 13px; height: 13px; flex-shrink: 0; }
.wbm-tip-box { padding: 7px 9px; border-radius: 8px; background: var(--wbm-panel); border: 1px solid var(--wbm-border); font-size: 11.5px; color: var(--wbm-muted); margin: 0; text-align: center; }


/* ---------- cloud update dialog ---------- */
.wbm-update-icon { width: 44px; height: 44px; }
.wbm-update-versions { margin: 0; text-align: center; font-size: 13px; color: var(--wbm-muted); display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.wbm-update-versions b { color: var(--wbm-accent); font-size: 15px; }
.wbm-update-notes { margin: 0; padding: 8px 10px; border: 1px solid var(--wbm-border); border-radius: 10px; background: var(--wbm-panel); font-size: 12px; line-height: 1.6; max-height: 170px; overflow-y: auto; text-align: left; word-break: break-word; }
.wbm-sec-grid { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; }
.wbm-sec-pill { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: var(--wbm-panel-strong); color: var(--wbm-muted); }
.wbm-sec-pill.is-ok { background: var(--wbm-ok-soft); color: var(--wbm-ok); }
.wbm-sec-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; text-align: left; }
.wbm-sec-list li { display: flex; gap: 6px; align-items: baseline; }
.wbm-sec-list li::before { content: '\\2713'; color: var(--wbm-ok); font-weight: 700; flex-shrink: 0; }
.wbm-sec-list li.is-info::before { content: '\\2022'; color: var(--wbm-muted); }
.wbm-update-link { text-align: center; font-size: 12px; color: var(--wbm-accent); text-decoration: underline; word-break: break-all; }
.wbm-hash { margin: 0; text-align: center; font-size: 10.5px; color: var(--wbm-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }

@media (max-width: 600px) {
  .wbm-app { height: min(74vh, 760px); min-height: 380px; gap: 7px; }
  .wbm-title { font-size: 15px; }
  .wbm-sub { display: none; }
  .wbm-tab { padding: 6px 13px; }
  .wbm-row { padding: 9px 10px; gap: 8px; }
  .wbm-detail { padding-left: 12px; }
  .wbm-footer { padding: 7px 8px; }
  .wbm-btn { height: 29px; padding: 0 9px; }
  .wbm-kv-grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }

  /* 手机端抽屉改为底部弹出面板 */
  .wbm-app.wbm-sheet-open::after {
    content: ''; position: fixed; inset: 0; z-index: 9;
    background: rgba(0, 0, 0, .45);
  }
  .wbm-app .wbm-drawer {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 10;
    border-radius: 16px 16px 0 0; border-left: 0; border-right: 0; border-bottom: 0;
    background: var(--SmartThemeBlurTintColor, #1b2028);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    padding: 14px 14px calc(14px + env(safe-area-inset-bottom, 0px));
    max-height: 72vh; overflow-y: auto;
    box-shadow: 0 -10px 34px rgba(0, 0, 0, .36);
    animation: wbm-sheet-up .18s ease;
  }
  @keyframes wbm-sheet-up { from { opacity: .6; transform: translateY(24px); } to { opacity: 1; transform: none; } }
}
</style>`;

  let hostStyleInjected = false;
  function ensureHostStyle() {
    try {
      // 若脚本 iframe 无法访问宿主文档（跨域受限），样式的注入没有意义，改走弹窗内联样式
      try {
        if (window.parent && window.parent !== window) { void window.parent.document; }
      } catch (e) {
        hostStyleInjected = false;
        return false;
      }
      const doc = getHostDocument();
      if (doc.getElementById('wbm-style')) {
        hostStyleInjected = true;
        return true;
      }
      const holder = doc.createElement('div');
      holder.innerHTML = STYLE;
      const styleEl = holder.firstElementChild;
      if (styleEl) doc.head.appendChild(styleEl);
      hostStyleInjected = !!doc.getElementById('wbm-style');
      return hostStyleInjected;
    } catch (e) {
      console.warn('[WBM] 注入样式失败', e);
      hostStyleInjected = false;
      return false;
    }
  }
  // 万一无法向宿主页面注入样式，则将样式随弹窗内容一起渲染
  function withStyle(html) {
    return hostStyleInjected ? html : STYLE + html;
  }

