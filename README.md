# 世界书批量管理（酒馆助手脚本）

SillyTavern 酒馆助手脚本：批量筛选、编辑、删除世界书与条目，带备份导出、撤销、虚拟滚动，以及**云端自动更新**与**安全扫描**。

- 作者：离殇
- 当前版本：v3.1.2
- 需要：酒馆助手（JS-Slash-Runner）
- 入口：输入框左边「魔法棒」→「世界书管理」

## 用户怎么用

| 方式 | 文件 | 说明 |
| --- | --- | --- |
| 完整版 | `dist/酒馆助手脚本-世界书批量管理-v3.0.json` | 直接导入，功能完整；启动时会自动检查 GitHub 新版本 |
| 云更新加载器 | `dist/酒馆助手脚本-世界书批量管理-云更新版.json` | 只有云端地址；导入后弹出更新公告（含安全扫描结果），确认后拉取最新版并覆盖自己，之后由脚本自己检查更新 |

导入方式：酒馆助手 →「脚本」→「导入」→「全局脚本库」→ 选择上面的 JSON 并开启。

### 更新流程

1. 脚本启动约 2 秒后检查 `manifest.json`（按顺序尝试 GitHub raw、jsDelivr 两个镜像）。
2. 如果远端版本更高，弹出更新公告：版本号、更新说明、安全扫描结论与检查项、完整报告链接、SHA-256。
3. 点「立即更新」：下载新脚本 → 校验 SHA-256 与清单一致 → 写入本地脚本（`getScriptId` + `getScriptTrees` + `updateScriptTreesWith`）→ 酒馆助手自动重建 iframe 运行新版本。
4. 点「暂不更新」：保持当前版本，本次会话不再提示（`sessionStorage`），下次打开页面再提示。
5. 管理器标题旁的版本号可点击，手动检查更新。

## 发版怎么操作

1. 修改代码（`src/`）并把 `src/01_constants.js` 里的 `VERSION` 加一。
2. 在 `docs/release-notes.md` 添加对应版本的更新说明（云更新公告会显示这段内容）。
3. 推送/合并到 `main` 分支。
4. GitHub Actions（`.github/workflows/build.yml`）自动执行：
   - 安装测试依赖（`npm ci --prefix tests`）
   - `node scripts/build.mjs`：拼接代码 → 语法检查 → 6 套 jsdom 测试 → 安全扫描 → 生成 `dist/`
   - 把安全报告写入 Actions Summary
   - 把 `dist/` 提交回 `main`（提交信息带 `[skip ci]`，不会循环触发）
5. 用户下次打开就会看到更新公告。

> 首次部署：把 `cloud.config.json` 的 `owner` / `repo` 改成自己的 GitHub 用户名与仓库名后推送即可；`mainScriptId`、`loaderScriptId` 已固定，重复导入不会产生新 id。

## 安全扫描器

`scripts/security-scan.mjs`：对生成的脚本做静态检查 + 构建测试汇总，输出 `dist/scan-report.json` 与 `dist/scan-report.md`。

检查项：

| 检查 | 说明 |
| --- | --- |
| 代码无混淆 | 超长行、大段 base64、大量 unicode 转义 |
| 无动态代码执行 | `eval` / `new Function` / `document.write` / `importScripts` / 字符串定时器 |
| 网络访问白名单 | 只允许 `scripts/scan-policy.json` 中的域名（GitHub、jsDelivr、staticfile、unpkg） |
| 不上传用户数据 | 出现 POST/PUT/PATCH/DELETE、WebSocket、sendBeacon 即判高危 |
| 本地存储仅已知键 | 只允许 `wbm_prefs_v3`、`wbm_counts_v3`、`wbm_skip_update` |
| DOM 注入防护 | `innerHTML` 存在时必须定义并使用 `escapeHtml`（测试含 XSS 注入用例） |
| 外部库完整性 | JSZip 以 SHA-384 SRI + crossorigin 加载 |
| 无敏感凭证 | 检测常见 API Key / Token / 私钥格式 |
| 权限说明 | 列出剪贴板、下载、宿主页面访问等能力 |
| 自动化测试 | 构建时通过的测试套数 |

- 严重 / 高危 / 中危任何一项都会写进报告并在更新公告里展示；严重/高危会导致构建失败、不发布。
- 扫描器自测：`node scripts/security-scan.mjs --self-test`
- 策略文件：`scripts/scan-policy.json`

## 本地开发

```bash
npm ci --prefix tests          # 安装 jsdom 测试依赖
node scripts/build.mjs         # 完整构建：语法检查 + 测试 + 安全扫描 + 打包 dist
node scripts/build.mjs --bundle-only   # 只拼接代码
node scripts/build.mjs --no-test       # 跳过测试（仍扫描）
node scripts/security-scan.mjs --self-test
```

本地模拟云端更新（真实 SillyTavern 测试用）：

```bash
# 构建时把云端地址指向本地 HTTP 服务（带 CORS）
WBM_CLOUD_BASE=http://127.0.0.1:8124,http://127.0.0.1:8125 node scripts/build.mjs
# 在 dist/ 起一个带 Access-Control-Allow-Origin:* 的静态服务，然后把 dist 里的云更新版 JSON 导入酒馆助手即可看到更新公告
```

## 目录结构

```
src/            主脚本源码（01 常量 … 13 入口、14 云更新、15 SHA-256、99 启动）
loader/         云更新加载器模板
scripts/        build.mjs（构建/测试/打包）、security-scan.mjs（安全扫描）、scan-policy.json
tests/          jsdom 回归测试（test.cjs ~ test5.cjs）
docs/           changelog.md、intro.md、release-notes.md、technical-notes.md
dist/           构建产物（脚本、加载器、manifest.json、扫描报告、两个酒馆助手 JSON）
cloud.config.json  仓库与脚本 id 配置
.github/workflows/build.yml  推送后自动构建、扫描并发布 dist
```

## 隐私说明

- 不会上传世界书、角色卡、聊天记录等任何用户数据。
- 网络访问仅用于：获取更新清单/新版本脚本（GET，来自本仓库 raw/jsDelivr）、按 SRI 校验加载 JSZip（备份打包，来自 staticfile/jsDelivr/unpkg）、打开安全扫描报告链接（用户点击时）。
- 本地存储仅使用 `wbm_prefs_v3`（上次选择的世界书/标签页）、`wbm_counts_v3`（条目数缓存 30 分钟）、`wbm_skip_update`（本次会话跳过的版本）。
