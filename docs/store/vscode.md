# ClaudeCheck for VS Code 发布手册

> 状态（2026-12-04）：Open VSX 已上线 v0.1.0 <https://open-vsx.org/extension/gm365/claudecheck>；命名空间认领 issue：<https://github.com/EclipseFdn/open-vsx.org/issues/16728>（Option 3，待补 Claim evidence）。VS Code Marketplace 待建发布者。

适用版本：v0.1.0（`vscode/`）。同一个 `.vsix` 发布到 **VS Code Marketplace**（VS Code）和 **Open VSX**（Cursor、Windsurf、VSCodium、Kiro 等分支）。

## 一、发布前自检

```bash
npm test                 # 单测（代理还原、检测编排、报告转义、共享代码一致性）
npm run vscode:test      # 在本机 VS Code 里跑集成测试（VS Code 需未运行，会短暂弹窗）
npm run vscode:assets    # 重新渲染 vscode/images/ 详情页截图（演示数据）
npm run vscode:package   # 输出 dist/claudecheck-0.1.0.vsix
```

改了 `browser/src/vendor/env-check.js`、`lib/monitor.js`、`lib/probes.js` 后必须 `npm run sync-vscode`（`npm run sync-engine` 已自动带上），否则测试拦截。

## 二、详情页素材

| 项 | 来源 |
|---|---|
| 名称 | `vscode/package.json` `displayName`：ClaudeCheck - Claude Code 环境与 IP 风险自检 |
| 简介 | `description`（列表页摘要） |
| 详情页 | `vscode/README.md`，内含 `images/report-dark.png`、`images/report-light.png`（1280×800） |
| 图标 | `vscode/icon.png`（128×128） |
| 分类 / 关键词 | `AI`、`Other`；claude、claude code、anthropic、proxy、https_proxy、ip、dns leak、network |
| 主页 / 仓库 / 问题反馈 | `https://shuita.xyz/check` / GitHub 仓库 / GitHub Issues |
| 更新日志 | `vscode/CHANGELOG.md` |

所有字段都写在 `package.json` 和 README 里，上传 `.vsix` 后自动生成详情页，无需在后台另填。

## 三、VS Code Marketplace

1. **创建发布者**（站长）：用 Microsoft 账号打开 <https://marketplace.visualstudio.com/manage>，创建发布者，**ID 填 `gm365`**（必须与 `package.json` 的 `publisher` 一致；被占用就换一个 ID，并告诉 Devin 同步修改 `publisher`）。显示名称建议用中立的 `ClaudeCheck`。
2. **上传**（站长）：在发布者页面点 **New extension → Visual Studio Code**，上传 `dist/claudecheck-0.1.0.vsix`。网页上传不需要 Personal Access Token。
3. 审核通常几分钟到几小时，通过后地址为 `https://marketplace.visualstudio.com/items?itemName=gm365.claudecheck`。

以后发新版本可在同一页面点「Update」上传新的 `.vsix`。

## 四、Open VSX

1. **登录**（站长）：在 <https://open-vsx.org> 用 GitHub 账号 `gm365` 登录。
2. **签署发布协议**（站长）：在用户设置里关联 Eclipse 账号，并签署 Publisher Agreement（一次性）。
3. **生成令牌**（站长）：用户设置 → Access Tokens → 生成。**令牌不要贴进对话或提交进仓库**。
4. **把令牌写进本仓库的 `.env`**（站长）：仓库根目录已有 `.env`（权限 600，已被 `.gitignore` 忽略，不会进入 git、浏览器插件包或 vsix）。用编辑器打开，填 `OVSX_PAT=<令牌>`；`OVSX_NAMESPACE` 保持 `gm365`。发布脚本只从这个文件读令牌，经环境变量传给 ovsx，不会用到 `ovsx login` 里存的其他账号。
5. **校验、建命名空间、发布**：

```bash
npm run vscode:publish-ovsx -- --check   # 只校验：令牌能否发布到 gm365（用错账号会在这一步拦下）
npm run vscode:create-namespace          # 仅首次：命名空间 gm365 还不存在时
npm run vscode:package && npm run vscode:publish-ovsx
```

发布后地址为 `https://open-vsx.org/extension/gm365/claudecheck`。命名空间默认未验证，可在 Open VSX 申请认领 `gm365` 命名空间（提交 GitHub issue），获得「已验证」标识。表单里各选项下的子选项是说明文字，提交后不会保存，必须在 **Claim evidence** 里写明依据。

令牌只需「发布」权限即可；创建命名空间请在网页的 NAMESPACES「+」里完成（只有发布权限的令牌调用创建接口会返回 401 Invalid access token）。

## 五、上线后

- Devin：把两个商店链接加进主站 `/check` 的插件区块与 JSON-LD `sameAs`（`webapp/src/lib/check-extension.js`），等链接对访客可见后再推送主站。
- 在 `claudecheck-extensions` 仓库 README 补上安装链接。

## 六、已知限制

- 只支持 Claude Code 也支持的 HTTP(S) 代理；SOCKS 会被标为错误（Claude Code 本身也不支持）。
- 读取的是工作区第一个文件夹的 `.claude/settings*.json`；企业托管配置（managed settings）暂不读取。
- 受限地区封锁判定与浏览器插件一致：只有明确跳到 `app-unavailable-in-region` 才判封锁，403 只标「疑似」。
