# 世界书批量管理 v3.0（重构版）

成品：`酒馆助手脚本-世界书批量管理-v3.0.json`（酒馆助手脚本，导入后禁用/删除旧版 v2.5.1 即可）
源码：`/var/minis/workspace/wbm_new/script.js`

## 修复的 Bug（原 v2.5.1）
1. **滚动加载失效**：原版把 scroll 监听挂在 `#wb-scroll-list`，但实际滚动容器是 `.wb-manager-container`，导致条目超过 50 条后永远只显示前 50 条。新版在真正的列表容器上监听，并在列表未撑满屏幕时自动补块。
2. **筛选后选择丢失**：原版 `applyFilter` 会把不在筛选结果里的已选项从 `selectedUids` 删除。新版完整保留跨筛选的选择，操作作用于全部已选条目。
3. **HTML 转义漏掉双引号**：原 `escapeHtml` 写的是 `/\\"/g`（匹配反斜杠+引号），含 `"` 的标题/关键词会破坏属性。新版正确转义 `& < > " '`。
4. **导出函数副作用**：原 `worldbookEntriesToStImportableFile` 会 `ensureEntryShape` 直接修改世界书原始条目；新版是纯函数，不改原始数据。
5. **常驻/禁用状态显示错误**：原版常驻条目即使禁用仍显示「⚡ 常驻」。新版类型（常驻/绿灯/向量）与启用状态分开展示。
6. **入口按钮重复/残留**：旧脚本禁用后按钮残留；新版清理旧版按钮、监听 `APP_READY` 并重试挂载，卸载时移除按钮。
7. **删除确认少校验**：无备份保存时若直接点确认删除只在关闭后提示；新版在备份弹窗中禁用「确认删除」直至备份确实保存（保存/复制成功），并保留关闭后二次校验。
8. 弹窗跨页下载/复制改用宿主 window/document；JSZip 增加多 CDN + 5s 超时 + 离线直接降级为多 JSON 文件下载。

## 新增 / 改进功能
- **撤销上一步**：每本世界书独立撤销栈（最多 8 步），支持关键词/分组/替换/启停/删除条目后的恢复（`replaceWorldbook`）。
- **批量启停**：一键启用/禁用已选条目。
- **详情展开**：完整展示类型/逻辑、位置深度角色、顺序、概率、扫描深度、分组权重覆盖、递归、粘性/冷却/延迟、主次关键词与全文。
- **筛选**：仅启用/仅禁用/仅常驻/空内容/空关键词（仅绿灯）/重复内容 + 全文搜索（懒计算索引）。重复内容筛选只在有实际重复时命中。
- **世界书管理**：绑定徽章（全局/当前聊天/角色卡）、按绑定筛选、条目数后台统计；删除时可勾选自动解除全局与角色卡绑定（当前聊天绑定仅提示，API 不支持置空）。
- **备份导出**：单本/单条目 → ST 可导入 JSON（可编辑文件名、复制到剪贴板）。多本 → ZIP（JSZip，失败自动降级为逐文件下载）。
- **UI 重做**：原生 DOM（去掉 jQuery 依赖）、`.wbm-` 前缀样式隔离、自动适配酒馆明暗主题变量、移动端响应式；分段标签、胶囊快捷选择、底部操作栏 + 抽屉式操作面板、极简确认弹窗。
- **记忆**：记住上次选择的世界书与标签页（localStorage，异常时静默降级）。
- **原生键盘/无障碍**：真实 checkbox、aria-label、按钮 type=button。

## 验证
- jsdom 模拟酒馆助手环境，两套测试共 60+ 断言全部通过（`/var/minis/workspace/wbm_test/test.cjs`、`test2.cjs`）。
  覆盖：入口挂载、130 条分块渲染、跨筛选选择、详情、关键词增删替换、分组、替换、启停、撤销、条目删除（备份/不备份）、世界书删除（单本 JSON、多本 ZIP、解绑）、XSS 注入。
- 浏览器 demo 截图核对（`/var/minis/workspace/wbm_new/demo.html`，412×914 移动视口）。


## v3.1.0 优化（功能不变）

**架构**：源码拆为 `wbm_new/src/01~13` 分层文件，`node build.mjs` 一键完成拼接 → 语法检查 → 5 套测试 → 打包两个 JSON；`VERSION` 自动写入脚本与 info。

**性能**
- 条目列表改为虚拟滚动（只渲染可视区 ± 若干行，上下占位块），分块用 HTML 字符串一次插入；2000 条实测首屏渲染 12 行、滚动定位正常，DOM 行数恒定。
- 条目数缓存写入 localStorage（30 分钟 TTL）；筛选用懒计算搜索文本缓存；批量操作后保留滚动位置（preserveScroll）。
- 滚动更新 rAF + 定时器双保险（页面被节流时也能刷新窗口）；ResizeObserver 自适应容器尺寸。

**兼容性（对照 SillyTavern 1.19.1 + 最新 JS-Slash-Runner 源码实机验证）**
- 隐藏酒馆助手「绑定数据」条目（uid 1000001 / extra.tavern_helper）：列表、计数、导出、选择全部均排除，任何批量操作都碰不到它，撤销快照仍完整保留它。
- group / groupWeight / groupOverride / addMemo / caseSensitive 等字段改为按最新酒馆助手的位置（条目顶层）读写，读取时兼容旧版 extra 字段；导出 ST JSON 同步修正。
- 角色卡解绑：酒馆助手 `rebindCharWorldbooks` 仅支持 `'current'`，因此只自动解除当前角色卡绑定；其他角色卡的绑定在弹窗里明确提示需手动移除（不再假装修复）。
- API 降级：`updateWorldbookWith` / `deleteWorldbookEntries` / `deleteWorldbook` / `deleteLorebook` / `getLorebooks` 等缺失时自动回退到 `replaceWorldbook` 等旧接口。
- 加载失败显示「重试」按钮；JSZip 增加 SRI 完整性校验（sha384）与 crossorigin。

**体验**
- 键盘：`/` 或 Ctrl+F 聚焦搜索，行上 Space 选择、Enter 展开、↑↓/Home/End 移动，Esc 先关抽屉不关弹窗；增加 aria-live 播报与 focus-visible 样式。
- 手机端操作面板改为底部弹出面板（带遮罩与模糊背景）；复选框样式抵抗酒馆全局 CSS 覆盖；加载态带旋转指示。

**验证**
- jsdom 测试 5 套全部通过（test/test2/test3/test4/test4 fallback，共 100+ 断言）。
- 真实 SillyTavern 1.19.1 + 最新 JS-Slash-Runner 实机测试：脚本自动加载、魔法棒入口、弹窗/表单、虚拟滚动、选择、禁用+撤销、分组权重写入后端文件、备份保存、删除确认/绑定提示、Esc 行为、底部面板均正常。


## v3.1.0 云端更新 + 安全扫描（版本号沿用 3.1.0）

**云端更新架构**
- `cloud.config.json` 保存 owner/repo/branch 与固定脚本 id；`scripts/build.mjs` 生成主脚本时注入 `const CLOUD_CONFIG = { baseUrls, manifest, repoUrl }`，并生成 `dist/loader.js`（模板 `loader/loader.template.js` + 注入同一份配置与 `src/15_sha256.js`）。
- 主脚本内置 `src/14_cloud_update.js`：启动 1.8s 后 GET `manifest.json`（raw.githubusercontent.com → jsDelivr → fastly.jsDelivr 依次回退，AbortController 超时 9s），比较版本；有新版本用 `SillyTavern.callGenericPopup` 弹公告（版本、更新说明、安全扫描摘要与报告链接、SHA-256）；确认后 GET 新脚本、`sha256Hex` 校验、`getScriptId()` + `getScriptTrees({type})` 定位当前脚本、`updateScriptTreesWith` 写回 content（保留 name/info/data 等字段），酒馆助手 Vue 端因 `content` 变化自动重建 iframe（兜底 1.2s 后 `reloadIframe()`）。暂不更新写入 `sessionStorage.wbm_skip_update`，本次会话不再提示。
- 加载器：不执行任何动态代码；只拉清单、弹公告、校验哈希、把本地脚本 content 替换成主脚本后自动重载。若用户拒绝则保留加载器，下次打开再提示。
- 不支持的脚本类型（世界书脚本）无法通过 `getScriptTrees` 写回，会提示手动导入。
- `sha256Hex` 为纯 JS 实现（不依赖 `crypto.subtle`，http 局域网环境也可校验）。

**安全扫描器（scripts/security-scan.mjs）**
- 纯 Node、无第三方依赖；扫描规则：硬编码凭证、eval/new Function/document.write/字符串定时器、内联事件/javascript: URL、URL 域名白名单、POST/WebSocket/sendBeacon、document.cookie、存储键白名单、innerHTML+escapeHtml、动态 script 标签（区分是否有 SRI）、混淆特征（超长行/base64/unicode 转义/atob）、宿主能力说明、测试数量。
- 输出 `scan-report.json` + `scan-report.md`；level = pass/warn/fail；critical/high 会让 build 失败中止发布。
- `scripts/build.mjs` 把主脚本扫描结果写入 `manifest.json.security`（level/summary/checks/reportUrl/reportMarkdownUrl/sha256/scannedAt），更新公告直接展示。
- CI：`.github/workflows/build.yml` 在 push main 时 `npm ci --prefix tests` → `node scripts/build.mjs`（含测试与扫描）→ 写 Step Summary → 提交 `dist/`（`[skip ci]`）→ 上传 artifact。
- 测试：`tests/test5.cjs` 覆盖主脚本自动检查/确认更新/拒绝/哈希篡改/镜像回退/已最新，以及加载器确认/拒绝/哈希失败/网络失败重试；本地真实 ST 1.19.1 已实测加载器安装 → 主脚本自动更新 → 拒绝跳过 → 确认更新全流程（本地 mock 云端 8124/8125）。

## v3.1.1（代码审查 + 安全审计）

- **数据完整性**：`exportWorldbookFile` 的正则关键词改用 `keywordStTexts()` 按 `/pattern/flags` 导出；`transformKeywordTexts()` 只对真正替换的关键词 trim/重建；`keywordArray()` 改为纯只读，避免 `ensureStrategy` 在只读路径注入默认字段。
- **虚拟滚动**：`renderEntryList()` 先 `renderVirtual(true)` 建立占位高度，再设置 `scrollTop` 并重渲染，修复保位滚动被浏览器钳回 0。
- **绑定解绑**：`WB.canUnbindChat()/unbindChat()` 通过仍导出的 `setChatLorebook(null)` 清理当前聊天绑定；`cleanupBindings()` 与删除弹窗同步纳入「当前聊天」。
- **其他**：删除世界书时清理 `undoStacks`；JSZip 三 CDN 并行加载（总超时 ≤5s）；多文件备份逐文件处理失败；`loadCountsInBackground` 防竞态；魔法棒入口以 `magicBtnEl` 标识实例并支持键盘激活；`cloneDeep` 使用 `defineProperty` 防原型污染。
- **云端更新安全加固**：清单 `version` 改为完整锚定 `/^\d+(\.\d+){1,3}$/`，文件名拒绝 `..` 且必须以字母数字开头；更新弹窗中安全扫描摘要计数经 `safeCount()` 强制为数字后再拼入 HTML；更新说明最多渲染 80 行、每行 500 字。

