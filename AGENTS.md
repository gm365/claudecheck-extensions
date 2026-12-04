# AGENTS.md

ClaudeCheck 浏览器插件（`browser/`，MV3 零构建）与后续 VS Code 插件（`vscode/`，规划中）。方案与进度：`~/Documents/GitHub/tgAICrawl/docs/plans/claude-check-extensions.md`。

## 必须遵守

- **账号**：仓库绑定 GitHub `gm365`（本地 `user.name`/`user.email` 与凭据助手已配置，勿改）。不推送，除非站长明确要求。
- **引擎单一上游**：`browser/src/vendor/env-check.js` 只能通过 `npm run sync-engine` 从 `../ClaudeCheck` 同步，禁止就地修改（`tests/engine-sync.test.mjs` 校验哈希）。规则改动先在 ClaudeCheck 提交并通过其 `npm test`（含开源隔离审计）。
- **品牌中立**：插件 UI 与代码不出现「水獭」/ tgaicrawl；与主站关联只有 `homepage_url` 和弹窗里的「完整网页报告」，均为不带参数的 `https://shuita.xyz/check`（`tests/manifest.test.mjs` 守卫）。
- **权限红线**：不申请 `proxy`、`tabs`、`cookies`、`webRequest`、`<all_urls>`、`content_scripts`；`privacy`、`notifications` 只能是 `optional_permissions`，在用户点击时申请（Firefox 要求 `permissions.request` 前不能有 `await`）。
- **不自动检测**：打开弹窗只展示 `storage.local` 里的上次报告，检测必须由用户点击触发；后台巡检只读 trace。
- **双引擎 manifest**：源 `browser/manifest.json` 同时保留 `background.service_worker` 与 `background.scripts`，商店包由 `scripts/package-browser.mjs` 各自裁剪。
- **安全**：弹窗渲染第三方返回的文本只用 `textContent`，禁止 `innerHTML`。
- 新增依赖须选发布满 7 天的版本。

## 验证

```bash
npm test
npm run package
npx -y web-ext@10.8.0 lint --source-dir <解压后的 firefox zip 目录>   # 须 0 error / 0 warning
```

真浏览器走查：Chrome Canary 已不认 `--load-extension`，改用 `--enable-unsafe-extension-debugging --remote-debugging-port=<port>` 启动临时 profile，再通过 CDP `Extensions.loadUnpacked` 加载 `browser/`。
