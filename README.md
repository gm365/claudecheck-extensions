# ClaudeCheck 插件

ClaudeCheck 的浏览器插件（Chrome / Edge / Firefox，Manifest V3）与 VS Code 插件（`vscode/`，同时发布到 Open VSX，覆盖 Cursor、Windsurf 等编辑器）。用来自检访问 Claude 时的真实出口、IP 类型、WebRTC / DNS 泄露和本机指纹。

检测引擎来自开源项目 [gm365/ClaudeCheck](https://github.com/gm365/ClaudeCheck)，评分口径与网页版一致：网络与本地两个维度，各 0–100 分，越低越安全。

## 比网页版多出的能力

网页受浏览器同源策略限制，有三件事做不到，插件可以：

- **直接读 `claude.ai/cdn-cgi/trace`**：插件的请求和你访问 claude.ai 走同一条代理路由（包括 PAC、SwitchyOmega），测到的就是 Claude 的真实出口，不依赖 `DOMAIN-KEYWORD,claude` 分流规则，也不用手动粘贴 trace。
- **拿到真实 HTTP 状态码**：分别显示 `claude.ai`、`api.anthropic.com`、`www.anthropic.com` 的状态码和延迟。
- **后台巡检**：默认每 30 分钟读一次 trace（可在弹窗底部关闭）。出口进入受限地区时，工具栏图标显示红色国家代码；国家发生变化时显示琥珀色，打开弹窗后清除。系统通知需要手动开启。

另外提供 WebRTC 一键修复：把浏览器的 WebRTC 策略设为「只走代理」（`disable_non_proxied_udp`），可随时恢复默认。

完整网页版检测：<https://shuita.xyz/check>

打开弹窗不会自动检测，只展示上次结果；点「开始检测」或「重新检测」才会发请求。

## VS Code 插件

浏览器测出来安全，不代表 Claude Code 也安全：终端默认不走系统代理，Claude Code 只认 `HTTPS_PROXY` / `HTTP_PROXY`。VS Code 插件按 Claude Code 的规则还原代理（`~/.claude/settings.json` 的 `env`、项目设置、环境变量），沿同一条路径读取 claude.ai 出口、IP 类型、DNS、Anthropic 域名状态码和本机时区，状态栏显示出口国家。详见 [vscode/README.md](./vscode/README.md)，发布流程见 [docs/store/vscode.md](./docs/store/vscode.md)。

## 权限说明

| 权限 | 用途 |
|---|---|
| `storage` | 本机保存最近一次巡检结果和设置 |
| `alarms` | 定时巡检出口 |
| `https://claude.ai/*`、`https://api.anthropic.com/*`、`https://www.anthropic.com/*` | 读取 trace，测真实状态码和延迟 |
| `privacy`（可选） | 只在你点「一键修复」时申请，用于修改 WebRTC 策略 |
| `notifications`（可选） | 只在你开启系统通知时申请 |

插件**不申请** `proxy`、`tabs`、`cookies`、`<all_urls>`，不向任何网页注入脚本。请求 Anthropic 域名时不带 Cookie。

## 隐私

检测结果只保存在本机，不上传，也没有统计或埋点。检测过程中会访问以下服务（和网页版相同）：

- 出口与连通性：`claude.ai`、`api.anthropic.com`、`www.anthropic.com`
- IP 归属与类型：`api.ipapi.is`、`ipinfo.io`、`get.geojs.io`（会把出口 IP 发给这些服务查询）
- DNS 泄露：`bash.ws`、`edns.ip-api.com`
- WebRTC：`stun.cloudflare.com`、`stun.l.google.com`

后台巡检只请求 `claude.ai/cdn-cgi/trace`。出口 IP 在两家商店的定义里属于「位置」类数据，已在 Firefox `data_collection_permissions` 与 Chrome 隐私表单中如实声明。完整说明见 [PRIVACY.md](./PRIVACY.md)。

## 本地加载

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启「开发者模式」。
2. 点「加载已解压的扩展程序」，选择本仓库的 `browser/` 目录。

Firefox：打开 `about:debugging`，点左侧 **This Firefox** → **Load Temporary Add-on…**，选择 `browser/manifest.json`。

源 manifest 同时写了 `background.service_worker`（Chromium）和 `background.scripts`（Firefox），两边都能直接载入；`npm run package` 打出的商店包只保留各自需要的字段。

## 开发

需要 Node.js 20.12+，没有第三方依赖。

```bash
npm test               # 单元测试（含引擎一致性、权限与品牌守卫）
npm run package        # 输出 dist/ 下的 Chromium 与 Firefox 两个 ZIP
npm run icons          # 重新生成图标
npm run sync-engine    # 从 ../ClaudeCheck 同步检测引擎
npm run store-assets   # 用演示数据渲染商店截图、宣传图和演示视频（需 Chrome Canary 与 ffmpeg）
npm run vscode:test    # 在本机 VS Code 里跑 VS Code 插件集成测试
npm run vscode:package # 输出 dist/claudecheck-<版本>.vsix
```

`browser/src/vendor/env-check.js` 是从 ClaudeCheck 同步过来的，**不要在本仓库直接修改**：先改上游并提交，再运行 `npm run sync-engine`。测试会校验文件哈希。

## 开源协议

[MIT](./LICENSE)
