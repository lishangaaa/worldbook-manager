#!/usr/bin/env node
// 世界书批量管理 · 构建 / 测试 / 安全扫描 / 发布
// 用法：
//   node scripts/build.mjs                # 完整构建（语法检查 + 测试 + 安全扫描 + 生成 dist）
//   node scripts/build.mjs --no-test      # 跳过测试（仍会扫描）
//   node scripts/build.mjs --bundle-only  # 只拼接代码（不测试不扫描）
// 环境变量：
//   WBM_CLOUD_BASE=https://a,https://b  覆盖云端更新地址（本地测试用）
//   WBM_PUBLIC_BASE=https://...         覆盖扫描报告等公开链接前缀
//   WBM_NO_MIRROR=1                     不写入本地 /var/minis 镜像
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanScript, renderMarkdown, DEFAULT_POLICY } from './security-scan.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const TESTS_DIR = path.join(ROOT, 'tests');
const DIST_DIR = path.join(ROOT, 'dist');
const DOCS_DIR = path.join(ROOT, 'docs');

const args = new Set(process.argv.slice(2));
const skipTests = args.has('--no-test') || args.has('--bundle-only');
const bundleOnly = args.has('--bundle-only');
const noMirror = process.env.WBM_NO_MIRROR === '1' || bundleOnly;

function fail(msg) {
  console.error('[build] 失败：' + msg);
  process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'cloud.config.json'), 'utf8'));
const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
const srcTexts = Object.fromEntries(srcFiles.map((f) => [f, fs.readFileSync(path.join(SRC_DIR, f), 'utf8')]));
const constants = srcTexts['01_constants.js'] || '';
const versionMatch = constants.match(/const VERSION = '([^']+)'/);
const VERSION = versionMatch ? versionMatch[1] : fail('未找到 VERSION');
const sha256 = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

// 云端地址
let baseUrls;
if (process.env.WBM_CLOUD_BASE) {
  baseUrls = process.env.WBM_CLOUD_BASE.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
} else {
  const { owner, repo, branch } = cfg;
  if (!owner || owner === 'YOUR_GITHUB_NAME') {
    console.warn('[build] 警告：cloud.config.json 里 owner 还是占位符，云端地址将不可用；请填写 GitHub 用户名/仓库');
  }
  baseUrls = [
    `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/dist`,
    `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/dist`,
    `https://fastly.jsdelivr.net/gh/${owner}/${repo}@${branch}/dist`,
  ];
}
const repoUrl = process.env.WBM_REPO_URL || `https://github.com/${cfg.owner}/${cfg.repo}`;
const publicBase = (process.env.WBM_PUBLIC_BASE || baseUrls[0]).replace(/\/+$/, '');
const cloudConfig = {
  baseUrls,
  manifest: cfg.manifest || 'manifest.json',
  repoUrl,
  loaderVersion: '1.0.0',
};
const allowLocalhost = baseUrls.some((u) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(u));

// ---------- 1) 拼接主脚本 ----------
const body = srcFiles.map((f) => srcTexts[f].replace(/\s+$/, '')).join('\n\n');
const header = [
  `// 世界书批量管理 v${VERSION} —— 酒馆助手脚本`,
  '// 作者：离殇',
  '// 完全重构版：原生 DOM、虚拟滚动、无 jQuery 依赖、内置云端更新',
  '// 本文件由 src/ 自动生成，请修改 src/ 后执行 node scripts/build.mjs',
].join('\n');
const bundle = `${header}\n(() => {\n  'use strict';\n\n  const CLOUD_CONFIG = ${JSON.stringify(cloudConfig, null, 2)};\n\n${body}\n})();\n`;

// ---------- 2) 拼接加载器 ----------
const loaderTemplate = fs.readFileSync(path.join(ROOT, 'loader', 'loader.template.js'), 'utf8');
const sha256Source = (srcTexts['15_sha256.js'] || '').trim();
const loader = loaderTemplate
  .replace('__CLOUD_CONFIG__', JSON.stringify(cloudConfig, null, 2))
  .replace('/*__SHA256__*/', sha256Source);
if (loader.includes('__CLOUD_CONFIG__') || loader.includes('/*__SHA256__*/')) fail('加载器模板占位符未替换');

fs.mkdirSync(DIST_DIR, { recursive: true });
const mainOut = path.join(DIST_DIR, cfg.scriptFile || 'worldbook-manager.js');
const loaderOut = path.join(DIST_DIR, 'loader.js');
fs.writeFileSync(mainOut, bundle, 'utf8');
fs.writeFileSync(loaderOut, loader, 'utf8');
// 兼容本地 demo / 旧路径
try { fs.writeFileSync(path.join(ROOT, 'script.js'), bundle, 'utf8'); } catch (e) { /* ignore */ }

for (const f of [mainOut, loaderOut]) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) fail(`${path.basename(f)} 语法检查失败：\n${r.stderr || r.stdout}`);
}
console.log(`[build] v${VERSION} 主脚本 ${srcFiles.length} 个源码文件 → ${path.relative(ROOT, mainOut)} (${bundle.split('\n').length} 行, ${Buffer.byteLength(bundle)} 字节)`);
console.log(`[build] 加载器 → ${path.relative(ROOT, loaderOut)} (${Buffer.byteLength(loader)} 字节)`);

if (bundleOnly) {
  console.log('[build] --bundle-only：已跳过测试与扫描');
  process.exit(0);
}

// ---------- 3) 测试 ----------
let testsPassed = 0;
if (!skipTests) {
  const suites = [
    { file: 'test.cjs' },
    { file: 'test2.cjs' },
    { file: 'test3.cjs' },
    { file: 'test4.cjs' },
    { file: 'test4.cjs', label: 'test4.cjs [fallback API]', env: { TEST_FALLBACK: '1' } },
    { file: 'test5.cjs', label: 'test5.cjs [cloud update]', args: [mainOut, loaderOut, VERSION] },
  ];
  for (const suite of suites) {
    const file = path.join(TESTS_DIR, suite.file);
    if (!fs.existsSync(file)) continue;
    const label = suite.label || suite.file;
    const runArgs = [file, ...(suite.args || [mainOut, loaderOut])];
    const r = spawnSync(process.execPath, runArgs, {
      cwd: TESTS_DIR,
      encoding: 'utf8',
      timeout: 120000,
      env: Object.assign({}, process.env, suite.env || {}),
    });
    const out = (r.stdout || '') + (r.stderr || '');
    if (r.status !== 0) {
      console.error(`[test] ${label} 失败 (exit ${r.status}):\n${out.slice(-3500)}`);
      process.exit(1);
    }
    testsPassed++;
    const m = out.match(/=== FAILURES: (\d+)/);
    console.log(`[test] ${label} 通过${m ? `（FAILURES: ${m[1]}）` : ''}`);
  }
  // 扫描器自测
  const st = spawnSync(process.execPath, [path.join(__dirname, 'security-scan.mjs'), '--self-test'], { encoding: 'utf8' });
  if (st.status !== 0) fail('扫描器自测失败：\n' + (st.stdout || '') + (st.stderr || ''));
  console.log('[test] security-scan.mjs --self-test 通过');
} else {
  console.log('[build] 已跳过测试');
}

// ---------- 4) 安全扫描 ----------
let policy = Object.assign({}, DEFAULT_POLICY);
const policyPath = path.join(__dirname, 'scan-policy.json');
if (fs.existsSync(policyPath)) {
  try { policy = Object.assign({}, DEFAULT_POLICY, JSON.parse(fs.readFileSync(policyPath, 'utf8'))); } catch (e) { console.warn('[scan] 读取 scan-policy.json 失败，使用默认策略'); }
}
const mainReport = scanScript(bundle, {
  file: path.basename(mainOut),
  kind: 'main',
  version: VERSION,
  testsPassed,
  policy,
  allowLocalhost,
});
const loaderReport = scanScript(loader, {
  file: path.basename(loaderOut),
  kind: 'loader',
  version: VERSION,
  testsPassed,
  policy,
  allowLocalhost,
});
const targets = [mainReport, loaderReport];
const sumSummary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
for (const t of targets) {
  for (const k of Object.keys(sumSummary)) sumSummary[k] += t.summary[k] || 0;
}
const overallLevel = targets.some((t) => t.level === 'fail') ? 'fail' : targets.some((t) => t.level === 'warn') ? 'warn' : 'pass';
const combinedReport = {
  scanner: mainReport.scanner,
  scannerVersion: mainReport.scannerVersion,
  generatedAt: new Date().toISOString(),
  overall: { level: overallLevel, summary: sumSummary },
  targets,
};
fs.writeFileSync(path.join(DIST_DIR, 'scan-report.json'), JSON.stringify(combinedReport, null, 2), 'utf8');
fs.writeFileSync(path.join(DIST_DIR, 'scan-report.md'), renderMarkdown(combinedReport), 'utf8');
console.log(`[scan] 主脚本：${mainReport.level}（严重 ${mainReport.summary.critical} · 高危 ${mainReport.summary.high} · 中危 ${mainReport.summary.medium} · 低危 ${mainReport.summary.low} · 提示 ${mainReport.summary.info}）`);
console.log(`[scan] 加载器：${loaderReport.level}（严重 ${loaderReport.summary.critical} · 高危 ${loaderReport.summary.high} · 中危 ${loaderReport.summary.medium} · 低危 ${loaderReport.summary.low} · 提示 ${loaderReport.summary.info}）`);
for (const t of targets) {
  for (const f of t.findings) {
    if (f.severity === 'critical' || f.severity === 'high' || f.severity === 'medium') {
      console.warn(`[scan] ${t.target.file} [${f.severity}] ${f.title}：${f.detail} 行 ${f.lines.join(',')}`);
    }
  }
}
if (overallLevel === 'fail') fail('安全扫描未通过（存在严重/高危项），已中止发布');

// ---------- 5) 清单 manifest ----------
function extractReleaseNotes(version) {
  const p = path.join(DOCS_DIR, 'release-notes.md');
  if (!fs.existsSync(p)) return '';
  const text = fs.readFileSync(p, 'utf8');
  const lines = text.split(/\r?\n/);
  const norm = (v) => String(v).replace(/^v/i, '');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^##\s+v?([0-9][\w.-]*)/i);
    if (m && norm(m[1]) === norm(version)) { start = i + 1; break; }
  }
  if (start < 0) return '';
  const out = [];
  for (let i = start; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

const changelog = extractReleaseNotes(VERSION);
if (!changelog) console.warn(`[build] 警告：docs/release-notes.md 中没有找到 v${VERSION} 的更新说明`);
const manifest = {
  schema: 1,
  name: '世界书批量管理',
  version: VERSION,
  file: path.basename(mainOut),
  sha256: sha256(bundle),
  size: Buffer.byteLength(bundle, 'utf8'),
  publishedAt: new Date().toISOString(),
  repo: repoUrl,
  changelog,
  security: {
    level: mainReport.level,
    summary: mainReport.summary,
    checks: mainReport.checks,
    sha256: mainReport.target.sha256,
    scannedAt: mainReport.generatedAt,
    scannerVersion: mainReport.scannerVersion,
    reportUrl: `${publicBase}/scan-report.json`,
    reportMarkdownUrl: `${publicBase}/scan-report.md`,
  },
};
fs.writeFileSync(path.join(DIST_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

// ---------- 6) 打包酒馆助手脚本 JSON ----------
function makeScriptJson({ id, name, content, info }) {
  return {
    type: 'script',
    enabled: true,
    name,
    id,
    content,
    info,
    button: { enabled: false, buttons: [] },
    data: {},
  };
}
const mainInfo = [
  '作者：离殇',
  `版本：v${VERSION}（完全重构 + 性能优化 + 云更新版）`,
  '功能：世界书条目批量筛选/关键词/分组/替换/启停/删除（带备份导出与撤销）、世界书批量删除（含绑定检测与自动解绑）',
  `云端更新：启动时检查 ${repoUrl} 的新版本，展示更新公告与安全扫描结果，确认后校验 SHA-256 并覆盖本地脚本`,
  '谨慎使用，造成的一切问题后果自负，与作者无关',
].join('\n');
const loaderInfo = [
  '作者：离殇',
  `云更新加载器 v1.0.0`,
  '说明：本脚本只保存云端地址；每次启动会从 GitHub 读取更新清单，展示更新公告与安全扫描结果，',
  '确认后下载新版本、校验 SHA-256 并覆盖本地脚本，随后自动运行。不包含 eval 等动态执行代码。',
  `云端地址：${baseUrls[0]}`,
  `仓库：${repoUrl}`,
].join('\n');

const mainJson = makeScriptJson({
  id: cfg.mainScriptId,
  name: `世界书批量管理 v${VERSION.split('.')[0]}.${VERSION.split('.')[1]}`,
  content: bundle,
  info: mainInfo,
});
const loaderJson = makeScriptJson({
  id: cfg.loaderScriptId,
  name: cfg.loaderName || '世界书批量管理（云更新版）',
  content: loader,
  info: loaderInfo,
});
const mainJsonName = '酒馆助手脚本-世界书批量管理-v3.0.json';
const loaderJsonName = '酒馆助手脚本-世界书批量管理-云更新版.json';
fs.writeFileSync(path.join(DIST_DIR, mainJsonName), JSON.stringify(mainJson, null, 2), 'utf8');
fs.writeFileSync(path.join(DIST_DIR, loaderJsonName), JSON.stringify(loaderJson, null, 2), 'utf8');

// 文档副本（方便 GitHub 页面浏览）
for (const [src, dst] of [['changelog.md', 'changelog.md'], ['intro.md', 'intro.md']]) {
  const sp = path.join(DOCS_DIR, src);
  if (fs.existsSync(sp)) fs.writeFileSync(path.join(DIST_DIR, dst), fs.readFileSync(sp, 'utf8'), 'utf8');
}

// ---------- 7) 本地镜像（仅在有 /var/minis 的本机环境） ----------
if (!noMirror) {
  const mirrorDirs = ['/var/minis/mounts/minisapk', '/var/minis/workspace'];
  for (const dir of mirrorDirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      fs.writeFileSync(path.join(dir, mainJsonName), JSON.stringify(mainJson, null, 2), 'utf8');
      fs.writeFileSync(path.join(dir, loaderJsonName), JSON.stringify(loaderJson, null, 2), 'utf8');
      fs.writeFileSync(path.join(dir, '世界书批量管理-更新日志.md'), fs.readFileSync(path.join(DOCS_DIR, 'changelog.md'), 'utf8'), 'utf8');
      fs.writeFileSync(path.join(dir, '世界书批量管理-介绍文案.md'), fs.readFileSync(path.join(DOCS_DIR, 'intro.md'), 'utf8'), 'utf8');
      // 完整本地产物（脚本、加载器、manifest、安全扫描报告等）也落一份到本地 cloud-dist 目录
      const cloudDir = path.join(dir, 'cloud-dist');
      fs.mkdirSync(cloudDir, { recursive: true });
      for (const f of fs.readdirSync(DIST_DIR)) {
        const fp = path.join(DIST_DIR, f);
        if (fs.statSync(fp).isFile()) fs.copyFileSync(fp, path.join(cloudDir, f));
      }
      console.log(`[mirror] 已同步到 ${dir}（含 cloud-dist/ 完整产物）`);
    } catch (e) {
      console.warn(`[mirror] 跳过 ${dir}：${e.message}`);
    }
  }
}

console.log(`[build] 完成：v${VERSION}，主脚本 ${sha256(bundle).slice(0, 16)}…，扫描结论 ${overallLevel}`);
console.log(`[build] 产物目录：${path.relative(ROOT, DIST_DIR)}/（${fs.readdirSync(DIST_DIR).length} 个文件）`);
