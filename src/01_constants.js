  // ============================================================
  // 常量
  // ============================================================

  const VERSION = '3.2.0';
  const UNDO_LIMIT = 8;
  const LS_KEY = 'wbm_prefs_v3';
  const COUNT_CACHE_KEY = 'wbm_counts_v3';
  const COUNT_CACHE_TTL = 30 * 60 * 1000; // 条目数缓存 30 分钟
  const BTN_ID = 'wbm-magic-btn';
  const LEGACY_BTN_ID = 'wb-batch-manager-btn-magic';
  const BINDING_UID = 1000001; // 酒馆助手绑定数据条目的固定 uid
  const BINDING_FIELD = 'tavern_helper';

  // 虚拟滚动参数
  const DEFAULT_AVG_HEIGHT = 88;
  const VIRTUAL_OVERSCAN = 320;
  const MIN_WINDOW_ROWS = 12;

  // JSZip 3.10.1 的 SRI（三个 CDN 文件字节一致，已核对）
  const JSZIP_SRI = 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG';

  const TYPE_LABELS = { constant: '常驻', selective: '绿灯', vectorized: '向量' };
  const POSITION_LABELS = {
    before_character_definition: '角色定义前',
    after_character_definition: '角色定义后',
    before_example_messages: '示例对话前',
    after_example_messages: '示例对话后',
    before_author_note: '作者注释前',
    after_author_note: '作者注释后',
    at_depth: '@深度',
    outlet: 'Outlet',
  };
  const ROLE_LABELS = { system: '系统', user: '用户', assistant: '助手' };
  const LOGIC_LABELS = { and_any: '次要任一', and_all: '次要全部', not_all: '次要非全', not_any: '次要全非' };
  const FIELD_LABELS = { content: '内容', name: '标题', key: '主关键词', keysecondary: '次要关键词' };

  const ICONS = {
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.5A2.5 2.5 0 0 1 4.5 2H20v20H4.5A2.5 2.5 0 0 1 2 19.5z"/><path d="M2 17.5A2.5 2.5 0 0 1 4.5 15H20"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.2-9.4L3 10"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
  };
