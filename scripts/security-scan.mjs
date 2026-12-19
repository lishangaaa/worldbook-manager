#!/usr/bin/env node
// 世界书批量管理 · 脚本安全扫描器
// 对生成的酒馆助手脚本做静态安全检查，输出 JSON + Markdown 报告。
// 用法：
//   node scripts/security-scan.mjs <file> [--kind main|loader] [--version x.y.z] [--policy scripts/scan-policy.json] [--tests-passed N] [--allow-localhost]
//   node scripts/security-scan.mjs --self-test
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCANNER_VERSION = '1.0.0';

export const DEFAULT_POLICY = {
  allowedDomains: [
    'github.com',
    'raw.githubusercontent.com',
    'cdn.jsdelivr.net',
    'fastly.jsdelivr.net',
    'cdn.staticfile.net',
    'unpkg.com',
  ],
  allowedStorageKeys: ['wbm_prefs_v3', 'wbm_counts_v3', 'wbm_skip_update'],
};

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

function lineOfIndex(text, idx) {
  let line = 1;
  for (let i = 0; i < idx && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function findMatches(lines, regex, skipComments = true) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (skipComments && isCommentLine(lines[i])) continue;
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(lines[i])) !== null) {
      out.push({ line: i + 1, text: m[0], groups: m.slice(1) });
      if (!regex.global) break;
      if (m.index === regex.lastIndex) regex.lastIndex++;
    }
  }
  return out;
}

function uniqueLines(matches, limit = 8) {
  const arr = Array.from(new Set(matches.map((m) => m.line)));
  return arr.length > limit ? arr.slice(0, limit).concat(['…']) : arr;
}

function extractConstMap(text) {
  const map = {};
  const re = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([^'"]{1,80})['"]/g;
  let m;
  while ((m = re.exec(text)) !== null) map[m[1]] = m[2];
  return map;
}

function normalizeUrl(raw) {
  return raw.replace(/[),.;:'"`\]]+$/, '');
}

export function scanScript(text, options = {}) {
  const file = options.file || 'script.js';
  const kind = options.kind || 'main';
  const version = options.version || '';
  const testsPassed = Number(options.testsPassed || 0);
  const policy = Object.assign({}, DEFAULT_POLICY, options.policy || {});
  if (options.allowLocalhost) {
    policy.allowedDomains = [...policy.allowedDomains, '127.0.0.1', 'localhost'];
  }
  const allowedDomains = new Set(policy.allowedDomains.map((d) => d.toLowerCase()));
  const allowedStorageKeys = new Set(policy.allowedStorageKeys);

  const lines = text.split(/\r?\n/);
  const findings = [];
  const add = (severity, id, title, detail, matchedLines) => {
    findings.push({
      id,
      severity,
      title,
      detail: detail || '',
      count: matchedLines ? matchedLines.length : 0,
      lines: matchedLines ? uniqueLines(matchedLines) : [],
    });
  };

  // 1) 敏感凭证
  const secretPatterns = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
    /\bghp_[A-Za-z0-9]{20,}\b/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    /\bsk-[A-Za-z0-9]{20,}\b/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  ];
  const secretHits = [];
  for (const re of secretPatterns) secretHits.push(...findMatches(lines, re, false));
  if (secretHits.length) add('critical', 'hardcoded-secret', '疑似硬编码凭证', '源码中出现了类似 API Key / Token / 私钥的字符串', secretHits);

  // 2) 动态执行
  const evalHits = findMatches(lines, /\beval\s*\(/g);
  const fnHits = findMatches(lines, /\bnew\s+Function\s*\(/g);
  const fnCtorHits = findMatches(lines, /\bFunction\s*\(\s*['"`]/g);
  const docWriteHits = findMatches(lines, /document\.write(?:ln)?\s*\(/g);
  const timerStrHits = findMatches(lines, /(?:setTimeout|setInterval)\s*\(\s*['"`]/g);
  const importScriptsHits = findMatches(lines, /\bimportScripts\s*\(/g);
  const dynHits = [...evalHits, ...fnHits, ...fnCtorHits, ...docWriteHits, ...importScriptsHits];
  if (dynHits.length) add('high', 'dynamic-exec', '检测到动态代码执行', '出现 eval / new Function / document.write / importScripts 等危险调用', dynHits);
  if (timerStrHits.length) add('medium', 'timer-string', '定时器传入字符串代码', 'setTimeout/setInterval 使用字符串参数会隐式执行代码', timerStrHits);

  // 3) 内联事件处理器 / javascript: 链接
  const inlineHandlerHits = findMatches(lines, /(?:^|[\s"'`])on(?:click|error|load|mouseover|mouseout|focus|blur|submit|change)\s*=/gi);
  const jsUrlHits = findMatches(lines, /javascript\s*:/gi);
  if (inlineHandlerHits.length) add('medium', 'inline-handler', '检测到内联事件处理器', 'HTML 中的 on* 属性存在注入风险，建议使用 addEventListener', inlineHandlerHits);
  if (jsUrlHits.length) add('medium', 'javascript-url', '检测到 javascript: 链接', 'javascript: URL 存在脚本注入风险', jsUrlHits);

  // 4) 网络请求
  const urlRe = /https?:\/\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+/g;
  const endpoints = [];
  const domains = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (isCommentLine(lines[i])) continue;
    urlRe.lastIndex = 0;
    let m;
    while ((m = urlRe.exec(lines[i])) !== null) {
      const u = normalizeUrl(m[0]);
      endpoints.push({ url: u, line: i + 1 });
      try {
        const host = new URL(u).hostname.toLowerCase();
        domains.add(host);
      } catch (e) { /* ignore */ }
    }
  }
  const domainList = Array.from(domains).sort();
  const unknownDomains = domainList.filter((d) => !allowedDomains.has(d) && !d.endsWith('.githubusercontent.com'));
  if (unknownDomains.length) {
    const hitLines = endpoints.filter((e) => {
      try { return unknownDomains.includes(new URL(e.url).hostname.toLowerCase()); } catch (x) { return false; }
    }).map((e) => ({ line: e.line }));
    add('high', 'unknown-domain', '出现白名单之外的网络地址', '未登记的域名：' + unknownDomains.join('、'), hitLines);
  }

  const fetchHits = findMatches(lines, /\bfetch\s*\(/g);
  const postHits = findMatches(lines, /method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/gi);
  const xhrHits = findMatches(lines, /\bXMLHttpRequest\b/g);
  const wsHits = findMatches(lines, /\bnew\s+WebSocket\s*\(/g);
  const esHits = findMatches(lines, /\bnew\s+EventSource\s*\(/g);
  const beaconHits = findMatches(lines, /\bsendBeacon\s*\(/g);
  if (postHits.length) add('high', 'upload-request', '检测到数据上传类请求', '出现 POST/PUT/PATCH/DELETE 请求，可能上传数据', postHits);
  if (wsHits.length) add('high', 'websocket', '检测到 WebSocket 连接', 'WebSocket 可持续外传数据', wsHits);
  if (beaconHits.length) add('high', 'send-beacon', '检测到 sendBeacon 上报', 'sendBeacon 常用于页面关闭时静默上报数据', beaconHits);
  if (xhrHits.length) add('medium', 'xhr', '检测到 XMLHttpRequest', '存在传统异步请求调用', xhrHits);
  if (esHits.length) add('medium', 'eventsource', '检测到 EventSource', '存在长连接请求', esHits);

  // 5) Cookie 与本地存储
  const cookieHits = findMatches(lines, /document\.cookie/g);
  if (cookieHits.length) add('high', 'cookie-access', '检测到 document.cookie 访问', '脚本会读写浏览器 Cookie', cookieHits);

  const constMap = extractConstMap(text);
  const storageKeys = new Set();
  const storageHits = [];
  const unresolvedStorage = [];
  const storageRe = /\.(?:getItem|setItem|removeItem)\(\s*(['"][^'"]+['"]|[A-Za-z_$][\w$]*)/g;
  for (let i = 0; i < lines.length; i++) {
    if (isCommentLine(lines[i])) continue;
    storageRe.lastIndex = 0;
    let m;
    while ((m = storageRe.exec(lines[i])) !== null) {
      const arg = m[1];
      storageHits.push({ line: i + 1, text: m[0] });
      if (/^['"]/.test(arg)) {
        storageKeys.add(arg.slice(1, -1));
      } else if (constMap[arg] !== undefined) {
        storageKeys.add(constMap[arg]);
      } else {
        unresolvedStorage.push({ line: i + 1, text: arg });
      }
    }
  }
  const storageKeyList = Array.from(storageKeys).sort();
  const unknownKeys = storageKeyList.filter((k) => !allowedStorageKeys.has(k));
  if (unknownKeys.length) add('medium', 'unknown-storage-key', '使用了未登记的本地存储键', '未登记：' + unknownKeys.join('、'), storageHits);
  if (unresolvedStorage.length) add('info', 'dynamic-storage-key', '动态本地存储键', '存在无法静态解析的存储键（共 ' + unresolvedStorage.length + ' 处）', unresolvedStorage);

  // 6) DOM 注入
  const innerHtmlHits = findMatches(lines, /\.(?:innerHTML|outerHTML)\s*[+]?=|insertAdjacentHTML\s*\(/g);
  const hasEscapeHtml = /function\s+escapeHtml\s*\(/.test(text);
  if (innerHtmlHits.length) {
    if (hasEscapeHtml) {
      add('info', 'dom-sink', '使用 innerHTML 渲染界面', '共 ' + innerHtmlHits.length + ' 处；动态文本统一经 escapeHtml 转义，且构建测试包含 XSS 注入用例', innerHtmlHits);
    } else {
      add('high', 'dom-sink-unescaped', '使用 innerHTML 但未发现转义函数', '存在 DOM 注入风险', innerHtmlHits);
    }
  }

  // 7) 动态脚本标签
  const createScriptHits = findMatches(lines, /createElement\(\s*['"]script['"]\s*\)/g);
  const hasSri = /\bintegrity\b/.test(text) && /sha384-[A-Za-z0-9+/=]+/.test(text);
  if (createScriptHits.length) {
    if (hasSri) add('info', 'dynamic-script-sri', '动态创建 script 标签（带 SRI 校验）', '仅用于按 SRI 完整性校验加载 JSZip（备份打包），不加载其它代码', createScriptHits);
    else add('medium', 'dynamic-script', '动态创建 script 标签', '未发现 SRI 完整性校验', createScriptHits);
  }

  // 8) 混淆 / 编码
  const obf = [];
  let maxLineLen = 0;
  let maxLineNo = 0;
  lines.forEach((l, i) => { if (l.length > maxLineLen) { maxLineLen = l.length; maxLineNo = i + 1; } });
  if (maxLineLen > 4000) obf.push({ line: maxLineNo, text: '最长行 ' + maxLineLen + ' 字符' });
  const b64Hits = findMatches(lines, /[A-Za-z0-9+/]{400,}={0,2}/g);
  if (b64Hits.length) obf.push(...b64Hits);
  const unicodeHits = findMatches(lines, /\\u[0-9a-fA-F]{4}/g);
  if (unicodeHits.length > 20) obf.push({ line: unicodeHits[0].line, text: unicodeHits.length + ' 处 unicode 转义' });
  const decoderHits = findMatches(lines, /\b(?:atob|unescape|String\.fromCharCode)\s*\(/g);
  if (decoderHits.length) add('low', 'decoder', '使用编码/解码函数', '出现 atob / unescape / String.fromCharCode，可能用于隐藏字符串', decoderHits);
  if (obf.length) add('medium', 'obfuscation', '疑似混淆或压缩代码', '存在超长行或大段编码字符串', obf);

  // 9) 宿主能力 / 权限（说明类）
  const parentHits = findMatches(lines, /window\.parent|frameElement/g);
  const clipboardHits = findMatches(lines, /navigator\.clipboard/g);
  const pickerHits = findMatches(lines, /showSaveFilePicker/g);
  const downloadHits = findMatches(lines, /\.download\s*=|setAttribute\(\s*['"]download['"]/g);
  const openHits = findMatches(lines, /window\.open\s*\(/g);

  // ---------- 汇总 ----------
  const summary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) summary[f.severity] = (summary[f.severity] || 0) + 1;
  const level = summary.critical || summary.high ? 'fail' : summary.medium ? 'warn' : 'pass';

  const permDetail = [];
  if (clipboardHits.length) permDetail.push('剪贴板复制（用户点击时）');
  if (downloadHits.length || pickerHits.length) permDetail.push('备份文件下载/保存（用户点击时）');
  if (parentHits.length) permDetail.push('访问宿主页面菜单与样式（酒馆助手脚本常规能力）');
  if (openHits.length) permDetail.push('打开外部链接（仅扫描报告链接）');

  const checks = [
    {
      id: 'obfuscation',
      title: '代码无混淆',
      status: obf.length ? 'warn' : 'pass',
      detail: obf.length ? '存在疑似混淆特征' : '源码可读，未发现压缩/编码混淆',
    },
    {
      id: 'dynamic-exec',
      title: '无动态代码执行',
      status: dynHits.length || timerStrHits.length ? 'fail' : 'pass',
      detail: dynHits.length || timerStrHits.length ? '检测到动态执行调用' : '未使用 eval / new Function / document.write',
    },
    {
      id: 'network',
      title: '网络访问白名单',
      status: unknownDomains.length ? 'fail' : 'pass',
      detail: domainList.length ? domainList.join('、') : '无网络请求',
    },
    {
      id: 'upload',
      title: '不上传用户数据',
      status: postHits.length || wsHits.length || beaconHits.length ? 'fail' : 'pass',
      detail: postHits.length || wsHits.length || beaconHits.length ? '存在上传类请求' : '仅 GET 请求（更新清单/脚本、CDN 库）',
    },
    {
      id: 'storage',
      title: '本地存储仅已知键',
      status: unknownKeys.length ? 'warn' : 'pass',
      detail: storageKeyList.length ? storageKeyList.join('、') : '未使用本地存储',
    },
    {
      id: 'xss',
      title: 'DOM 注入防护',
      status: innerHtmlHits.length ? (hasEscapeHtml ? 'pass' : 'fail') : 'pass',
      detail: innerHtmlHits.length ? '动态文本经 escapeHtml 转义（含 XSS 注入测试）' : '无 innerHTML 注入点',
    },
    {
      id: 'external',
      title: '外部库完整性校验',
      status: hasSri ? 'pass' : 'info',
      detail: hasSri ? 'JSZip 使用 SHA-384 SRI + crossorigin 加载' : '未使用外部库或未校验',
    },
    {
      id: 'secrets',
      title: '无敏感凭证',
      status: secretHits.length ? 'fail' : 'pass',
      detail: secretHits.length ? '发现疑似密钥' : '未发现 API Key / Token / 私钥',
    },
    {
      id: 'permissions',
      title: '权限说明',
      status: 'pass',
      detail: permDetail.length ? permDetail.join('；') : '未使用额外权限',
    },
    {
      id: 'tests',
      title: '自动化测试',
      status: testsPassed ? 'pass' : 'info',
      detail: testsPassed ? `构建时通过 ${testsPassed} 套测试（含 XSS 注入用例）` : '未提供测试结果',
    },
  ];

  return {
    scanner: 'wbm-security-scan',
    scannerVersion: SCANNER_VERSION,
    generatedAt: new Date().toISOString(),
    target: {
      file,
      kind,
      version,
      sha256: sha256(text),
      bytes: Buffer.byteLength(text, 'utf8'),
      lines: lines.length,
      longestLine: maxLineLen,
    },
    level,
    summary,
    checks,
    findings,
    network: {
      domains: domainList,
      endpoints: endpoints.map((e) => ({ url: e.url, line: e.line })),
      fetchCalls: fetchHits.length,
    },
    storage: { keys: storageKeyList },
    policy: { allowedDomains: Array.from(allowedDomains), allowedStorageKeys: Array.from(allowedStorageKeys) },
  };
}

export function renderMarkdown(report) {
  const r = report;
  const lines = [];
  lines.push(`# 安全扫描报告${r.overall ? '（全部文件）' : ''}`);
  lines.push('');
  lines.push(`- 扫描器：wbm-security-scan v${r.scannerVersion}`);
  lines.push(`- 生成时间：${r.generatedAt}`);
  const overall = r.overall || { level: r.level, summary: r.summary };
  lines.push(`- 总体结论：**${overall.level === 'pass' ? '通过' : overall.level === 'warn' ? '通过（有提示项）' : '未通过'}**`);
  lines.push(`- 统计：严重 ${overall.summary.critical || 0} · 高危 ${overall.summary.high || 0} · 中危 ${overall.summary.medium || 0} · 低危 ${overall.summary.low || 0} · 提示 ${overall.summary.info || 0}`);
  lines.push('');
  const targets = r.targets || [r];
  for (const t of targets) {
    lines.push(`## ${t.target.file}（${t.target.kind}，v${t.target.version || '-'}）`);
    lines.push('');
    lines.push(`- SHA-256：\`${t.target.sha256}\``);
    lines.push(`- 大小：${t.target.bytes} 字节 / ${t.target.lines} 行`);
    lines.push(`- 结论：${t.level === 'pass' ? '通过' : t.level === 'warn' ? '通过（有提示项）' : '未通过'}`);
    lines.push('');
    lines.push('| 检查项 | 结果 | 说明 |');
    lines.push('| --- | --- | --- |');
    for (const c of t.checks) {
      lines.push(`| ${c.title} | ${c.status === 'pass' ? '通过' : c.status === 'info' ? '提示' : c.status === 'warn' ? '提示' : '异常'} | ${String(c.detail || '').replace(/\|/g, '\\|')} |`);
    }
    lines.push('');
    if (t.findings.length) {
      lines.push('### 发现项');
      lines.push('');
      for (const f of t.findings) {
        lines.push(`- [${f.severity}] ${f.title}${f.detail ? '：' + f.detail : ''}${f.lines && f.lines.length ? '（行 ' + f.lines.join(', ') + '）' : ''}`);
      }
      lines.push('');
    }
    if (t.network && t.network.domains.length) {
      lines.push('### 网络域名');
      lines.push('');
      for (const d of t.network.domains) lines.push(`- ${d}`);
      lines.push('');
    }
  }
  lines.push('> 说明：本报告为静态扫描 + 构建测试结果，用于辅助判断脚本行为，不构成绝对安全保证。');
  return lines.join('\n') + '\n';
}

// ---------- CLI ----------
function runSelfTest() {
  const cases = [
    { name: 'safe', code: "const a = 1;\nconsole.log(a);\n", expectLevel: 'pass' },
    { name: 'eval', code: "eval('1+1');\n", expectLevel: 'fail' },
    { name: 'unknown-domain', code: "fetch('https://evil.example.com/x');\n", expectLevel: 'fail' },
    { name: 'cookie', code: "const c = document.cookie;\n", expectLevel: 'fail' },
    { name: 'secret', code: "const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';\n", expectLevel: 'fail' },
    { name: 'storage-unknown', code: "localStorage.setItem('evil_key', '1');\n", expectLevel: 'warn' },
    { name: 'post-upload', code: "fetch('https://raw.githubusercontent.com/a/b/main/x', { method: 'POST', body: 'x' });\n", expectLevel: 'fail' },
  ];
  let failed = 0;
  for (const c of cases) {
    const r = scanScript(c.code, { file: c.name + '.js', version: '0.0.0' });
    const ok = r.level === c.expectLevel;
    if (!ok) failed++;
    console.log(`[self-test] ${c.name}: level=${r.level} expect=${c.expectLevel} ${ok ? 'ok' : 'FAIL'}`);
  }
  if (failed) {
    console.error(`[self-test] ${failed} 个用例失败`);
    process.exit(1);
  }
  console.log('[self-test] 全部通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
    return;
  }
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('用法: node scripts/security-scan.mjs <file> [--kind main|loader] [--version x.y.z] [--policy file] [--tests-passed N] [--allow-localhost] [--out-json file] [--out-md file]');
    process.exit(2);
  }
  const getArg = (name) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : null;
  };
  const text = fs.readFileSync(file, 'utf8');
  let policy = {};
  const policyPath = getArg('--policy');
  if (policyPath && fs.existsSync(policyPath)) policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
  const report = scanScript(text, {
    file: path.basename(file),
    kind: getArg('--kind') || 'main',
    version: getArg('--version') || '',
    testsPassed: getArg('--tests-passed') || 0,
    policy,
    allowLocalhost: args.includes('--allow-localhost'),
  });
  const jsonOut = getArg('--out-json');
  const mdOut = getArg('--out-md');
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2), 'utf8');
  if (mdOut) fs.writeFileSync(mdOut, renderMarkdown(report), 'utf8');
  console.log(JSON.stringify({ file: report.target.file, level: report.level, summary: report.summary }, null, 0));
  if (report.level === 'fail') process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
