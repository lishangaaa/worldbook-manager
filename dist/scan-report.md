# 安全扫描报告（全部文件）

- 扫描器：wbm-security-scan v1.0.0
- 生成时间：2026-12-19T12:48:53.304Z
- 总体结论：**通过**
- 统计：严重 0 · 高危 0 · 中危 0 · 低危 0 · 提示 3

## worldbook-manager.js（main，v3.1.0）

- SHA-256：`c9c831b9b47c8a9f7b9c033a89913850e42aabc6ceb031f48df25e17707ee04e`
- 大小：166971 字节 / 4113 行
- 结论：通过

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| 代码无混淆 | 通过 | 源码可读，未发现压缩/编码混淆 |
| 无动态代码执行 | 通过 | 未使用 eval / new Function / document.write |
| 网络访问白名单 | 通过 | cdn.jsdelivr.net、cdn.staticfile.net、fastly.jsdelivr.net、github.com、raw.githubusercontent.com、unpkg.com |
| 不上传用户数据 | 通过 | 仅 GET 请求（更新清单/脚本、CDN 库） |
| 本地存储仅已知键 | 通过 | wbm_counts_v3、wbm_prefs_v3、wbm_skip_update |
| DOM 注入防护 | 通过 | 动态文本经 escapeHtml 转义（含 XSS 注入测试） |
| 外部库完整性校验 | 通过 | JSZip 使用 SHA-384 SRI + crossorigin 加载 |
| 无敏感凭证 | 通过 | 未发现 API Key / Token / 私钥 |
| 权限说明 | 通过 | 剪贴板复制（用户点击时）；备份文件下载/保存（用户点击时）；访问宿主页面菜单与样式（酒馆助手脚本常规能力） |
| 自动化测试 | 通过 | 构建时通过 6 套测试（含 XSS 注入用例） |

### 发现项

- [info] 使用 innerHTML 渲染界面：共 19 处；动态文本统一经 escapeHtml 转义，且构建测试包含 XSS 注入用例（行 871, 1806, 1991, 2083, 2087, 2091, 2099, 2103, …）
- [info] 动态创建 script 标签（带 SRI 校验）：仅用于按 SRI 完整性校验加载 JSZip（备份打包），不加载其它代码（行 1062）

### 网络域名

- cdn.jsdelivr.net
- cdn.staticfile.net
- fastly.jsdelivr.net
- github.com
- raw.githubusercontent.com
- unpkg.com

## loader.js（loader，v3.1.0）

- SHA-256：`973b99bd357695f97f5c3cbbf8578f1d3482bcb490537919385dd2cdc8069793`
- 大小：21329 字节 / 432 行
- 结论：通过

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| 代码无混淆 | 通过 | 源码可读，未发现压缩/编码混淆 |
| 无动态代码执行 | 通过 | 未使用 eval / new Function / document.write |
| 网络访问白名单 | 通过 | cdn.jsdelivr.net、fastly.jsdelivr.net、github.com、raw.githubusercontent.com |
| 不上传用户数据 | 通过 | 仅 GET 请求（更新清单/脚本、CDN 库） |
| 本地存储仅已知键 | 通过 | wbm_skip_update |
| DOM 注入防护 | 通过 | 动态文本经 escapeHtml 转义（含 XSS 注入测试） |
| 外部库完整性校验 | 提示 | 未使用外部库或未校验 |
| 无敏感凭证 | 通过 | 未发现 API Key / Token / 私钥 |
| 权限说明 | 通过 | 访问宿主页面菜单与样式（酒馆助手脚本常规能力） |
| 自动化测试 | 通过 | 构建时通过 6 套测试（含 XSS 注入用例） |

### 发现项

- [info] 使用 innerHTML 渲染界面：共 1 处；动态文本统一经 escapeHtml 转义，且构建测试包含 XSS 注入用例（行 178）

### 网络域名

- cdn.jsdelivr.net
- fastly.jsdelivr.net
- github.com
- raw.githubusercontent.com

> 说明：本报告为静态扫描 + 构建测试结果，用于辅助判断脚本行为，不构成绝对安全保证。
