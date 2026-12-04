# ClaudeCheck 商店发布手册

适用版本：v0.1.0。本文档给出 Chrome 应用商店与 Firefox 附加组件（AMO）的全部素材、逐项文案和发布步骤；Edge 可直接复用 Chrome 包。

## 一、素材清单

用 `npm run store-assets` 一条命令生成（Chrome Canary 加载真实插件、灌入演示数据截图，IP 全部取自文档保留网段）：

| 文件 | 尺寸 | Chrome | Firefox | Edge |
|---|---|---|---|---|
| `browser/icons/icon-128.png` | 128×128 | 商店图标（必填） | 包内自带 | 商店图标（需 300×300 时另出） |
| `docs/store/images/screenshot-1-real-exit.png` | 1280×800 | 截图 1（至少 1 张） | 截图 | 截图 |
| `docs/store/images/screenshot-2-vs-web.png` | 1280×800 | 截图 2 | 截图 | 截图 |
| `docs/store/images/screenshot-3-monitor.png` | 1280×800 | 截图 3 | 截图 | 截图 |
| `docs/store/images/screenshot-4-fixes.png` | 1280×800 | 截图 4 | 截图 | 截图 |
| `docs/store/images/screenshot-5-privacy.png` | 1280×800 | 截图 5 | 截图 | 截图 |
| `docs/store/images/promo-small-440x280.png` | 440×280 | 小宣传图（必填） | — | 小宣传图 |
| `docs/store/images/promo-marquee-1400x560.png` | 1400×560 | 横幅宣传图（选填） | — | 大宣传图 |
| `dist/claudecheck-demo.mp4` | 1280×800 · 17 秒 | 宣传视频（选填，须先传 YouTube） | — | 宣传视频（选填，YouTube） |
| `dist/claudecheck-chromium-v0.1.0.zip` | — | 上传包 | — | 上传包 |
| `dist/claudecheck-firefox-v0.1.0.zip` | — | — | 上传包 | — |

`dist/` 不进 git，发布前运行 `npm test && npm run package && npm run store-assets` 重新生成。

## 二、Chrome 应用商店

### 商品详情（Store listing）

- **名称**：`ClaudeCheck - Claude 环境与 IP 风险自检`（来自 manifest，改名需改 `browser/manifest.json`）
- **摘要**：来自 manifest `description`：直接读取 claude.ai 真实出口，检测地区、IP 类型、WebRTC 与 DNS 泄露及本机指纹，节点切换时角标提醒。
- **类别**：隐私与安全（Privacy & Security）
- **语言**：中文（简体）
- **官方网址 / Homepage**：`https://shuita.xyz/check`
- **支持网址**：`https://github.com/gm365/claudecheck-extensions/issues`
- **详细说明**（直接粘贴）：

```
ClaudeCheck 直接读取 claude.ai 的真实出口，帮你在登录或使用 Claude 之前排查网络与浏览器环境。

网页版检测受浏览器同源限制，只能靠分流规则「猜」Claude 走哪个节点。插件的请求和你访问 claude.ai 走同一条代理路由（包括 PAC、SwitchyOmega），测到的就是 Claude 实际使用的出口。

【检测什么】
· Claude 出口：国家、节点机房（colo）、是否位于受限地区
· IP 类型：云机房、骨干网 / 商宽、住宅宽带，公开代理与滥用标记
· WebRTC：区分真实宽带 IP 泄露和「UDP 走了另一个代理节点」
· DNS：识别递归解析器所在地区
· Anthropic 域名：claude.ai、api.anthropic.com、www.anthropic.com 的真实状态码与延迟
· 本机指纹：时区与出口是否错位、浏览器语言、Intl 区域、字体、浏览器与设备特征

网络与本地两项风险分独立计算，0–100 分，越低越安全；命中项按严重程度给出可照做的处理步骤。

【后台巡检】
默认每 30 分钟读一次 claude.ai 出口（可改 15 / 60 分钟或关闭）。出口进入受限地区时工具栏图标显示红色国家代码，国家变化时显示琥珀色，打开弹窗即清除；系统通知需手动开启。

【一键修复 WebRTC】
把浏览器 WebRTC 策略设为「只走代理」，随时可恢复默认。仅在你点击时申请所需权限。

【隐私】
· 只在你点击「开始检测」时检测，结果只存本机
· 不申请 proxy、tabs、cookies 权限，不向任何网页注入脚本，请求 Anthropic 时不带 Cookie
· 无账号、无统计、无埋点；开源（MIT）

检测时会把出口 IP 发给 ipapi.is 等服务查询归属地，详见隐私政策。
完整网页版检测：https://shuita.xyz/check
开源代码：https://github.com/gm365/claudecheck-extensions

ClaudeCheck 为独立开源工具，与 Anthropic 无关联；检测只反映当前网络与浏览器的技术特征，不代表账号风控结果。
```

### 隐私权规范（Privacy practices）

- **单一用途说明**：
  > 自检访问 Claude 时的网络出口与浏览器环境：读取 claude.ai 实际出口，评估出口地区、IP 类型、WebRTC 与 DNS 泄露和本机指纹风险，并在出口变化时提醒。
- **权限理由**：

| 权限 | 理由（直接粘贴） |
|---|---|
| `storage` | 在本机保存最近一次检测报告、巡检结果和用户设置。 |
| `alarms` | 按用户设定的间隔（默认 30 分钟，可关闭）读取 claude.ai 出口，出口进入受限地区或国家变化时更新工具栏角标。 |
| 主机权限 `https://claude.ai/*` | 读取 `https://claude.ai/cdn-cgi/trace`，获得用户访问 Claude 时的真实出口国家与节点；网页受同源限制无法读取，这是插件的核心功能。 |
| 主机权限 `https://api.anthropic.com/*`、`https://www.anthropic.com/*` | 测量 Anthropic 域名的真实 HTTP 状态码与延迟，判断连通性与是否被拦截。请求不带 Cookie，不读取任何页面内容。 |
| 可选 `privacy` | 仅在用户点击「一键修复 WebRTC」时申请，用于把 WebRTC IP 处理策略设为 disable_non_proxied_udp，防止 WebRTC 绕过代理；用户可一键恢复默认。 |
| 可选 `notifications` | 仅在用户开启「异常时通知」时申请，出口进入受限地区或国家变化时发送系统通知。 |

- **是否使用远程代码**：否。所有脚本都在包内，没有 eval、远程脚本或 WebAssembly。
- **数据使用**：勾选 **位置信息（Location）**：检测时出口 IP 会发给 IP 归属查询服务。其余类别都不勾。
- **三项承诺**：全部勾选（不出售或转让给第三方；不用于与单一用途无关的目的；不用于信用评估）。
- **隐私政策网址**：`https://github.com/gm365/claudecheck-extensions/blob/main/PRIVACY.md`

### 分发

- 公开，所有地区。
- 首次提交含 `claude.ai` 等主机权限，大概率进入人工深审，通常几天到两周。

## 三、Firefox 附加组件（AMO）

- **上传包**：`dist/claudecheck-firefox-v0.1.0.zip`，选「在本站发布（On this site）」。
- **源代码**：问到「是否使用代码生成器、压缩或打包工具」选**否**（包内即源码，无构建步骤），无需上传源码包。
- **数据收集**：已写在 manifest：`required: ["locationInfo"]`。安装时 Firefox 会向用户展示「位置」数据说明，与隐私政策一致。
- **名称**：`ClaudeCheck - Claude 环境与 IP 风险自检`
- **附加组件 URL 别名（slug）**：`claudecheck`
- **摘要**（≤250 字符）：
  > 直接读取 claude.ai 真实出口，检测出口地区、IP 类型、WebRTC 与 DNS 泄露及本机指纹，节点切换时角标提醒。只在你点击时检测，结果只存本机，开源无统计。
- **描述**：与 Chrome 详细说明相同。
- **类别**：隐私与安全（Privacy & Security）；次类别可选「Other」。
- **标签**：`privacy`、`webrtc`、`dns-leak`、`ip`、`proxy`
- **主页**：`https://shuita.xyz/check`
- **支持网站**：`https://github.com/gm365/claudecheck-extensions/issues`
- **许可证**：MIT
- **隐私政策**：粘贴 `PRIVACY.md` 全文（AMO 要求填正文，不是链接）。
- **给审核员的说明**（直接粘贴）：

```
No build step, no minification: the package is the source tree of https://github.com/gm365/claudecheck-extensions (browser/).
src/vendor/env-check.js is vendored verbatim from https://github.com/gm365/ClaudeCheck (commit recorded in src/vendor/UPSTREAM.json, hash-checked by tests).

How to test:
1. Open the toolbar popup. Nothing is requested until you click "开始检测" (Start check).
2. Click it and grant the claude.ai / anthropic.com host permissions when asked.
3. The report shows the exit read from https://claude.ai/cdn-cgi/trace, real status codes for the three Anthropic hosts, and local risk signals.
4. "一键修复 WebRTC" requests the optional "privacy" permission and sets webRTCIPHandlingPolicy to disable_non_proxied_udp; "恢复默认" clears it.

Data: the exit IP is sent to IP lookup services (api.ipapi.is, ipinfo.io, get.geojs.io) to resolve country/ASN, declared as locationInfo. No analytics, no remote code.
```

AMO 审核一般 1–3 天；自动校验（`web-ext lint`）本地已为 0 错误 0 警告。

## 四、Edge 加载项（可选，建议）

微软域名对 Bing / Copilot 引用有利，与主站外链策略一致。Partner Center → Edge → 新建扩展，上传 `dist/claudecheck-chromium-v0.1.0.zip`，文案与 Chrome 相同；隐私政策网址同上。

## 五、发布流程

| 步骤 | 谁来做 | 说明 |
|---|---|---|
| 1. 创建 GitHub 公开仓库 `gm365/claudecheck-extensions` 并推送 | Devin（需站长确认） | 隐私政策链接、支持链接与弹窗「开源代码」都指向它，**必须先于提交** |
| 2. 推送 ClaudeCheck 的 3 个提交 | Devin（需站长确认） | `UPSTREAM.json` 记录的上游提交需公开可查 |
| 3. 主站修正上线 | 站长确认后 `gh workflow run site-build.yml` | 商店主页指向 `/check`，避免审核员看到旧的误报逻辑 |
| 4. `npm test && npm run package && npm run store-assets` | Devin | 生成上传包与素材 |
| 5. 注册 Chrome 开发者账号 | **站长** | 一次性 5 美元，需开启两步验证；建议用 gm365 对应的 Google 账号 |
| 6. 注册 AMO 开发者账号 | **站长** | 免费，Firefox 账号 |
| 7. 上传 YouTube 演示视频（可选） | **站长** | 上传 `dist/claudecheck-demo.mp4`，可设为「不公开」，把链接填到 Chrome「宣传视频」 |
| 8. 在两个后台按第二、三节逐项填写并提交 | **站长**（Devin 可在浏览器里协助填写，提交按钮由站长点） | 账号登录、付款和最终提交需本人操作 |
| 9. 审核反馈 | 站长转给 Devin | 被拒时按理由修改后重新打包 |
| 10. 上线后 | Devin | 主站 `/check` 增加插件区块与 JSON-LD `sameAs`，登记外链复盘（方案 S1、S2） |

## 六、已知风险

- **名称含「Claude」**：可能触发商店的商标 / 冒充审查。说明里已声明「与 Anthropic 无关联」；若被要求改名，备选「ClaudeCheck 出口自检」或「AI 代理出口自检（Claude）」。
- **中国大陆用户访问 Chrome 应用商店需要代理**：目标用户本身有代理，影响不大；可在主站提供 Firefox / Edge 入口作为补充。
- **受限地区封锁判定**：目前只有明确跳转到 `app-unavailable-in-region` 才判定封锁，403 只标「疑似」。待用受限出口实测后再收紧（方案 T1）。
