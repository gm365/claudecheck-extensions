# ClaudeCheck for VS Code

按 Claude Code 的代理规则，读取 **Claude Code 实际使用的出口**，并检测 IP 类型、DNS、Anthropic 域名状态码、代理配置和本机时区。

浏览器测出来安全，不代表 Claude Code 也安全：终端默认不走系统代理，Claude Code 只认 `HTTPS_PROXY` / `HTTP_PROXY`，不支持 SOCKS，也不读 `ALL_PROXY`。ClaudeCheck 还原 Claude Code 的代理配置，沿同一条路径发出探测请求，测到的就是它真正走的线路。

![ClaudeCheck 报告（深色主题）](https://raw.githubusercontent.com/gm365/claudecheck-extensions/main/vscode/images/report-dark.png)

## 检测什么

- **Claude Code 代理**：依次读取 `~/.claude/settings.json`、项目 `.claude/settings.json`、`.claude/settings.local.json` 的 `env`，以及终端环境变量，按 Claude Code 的优先级还原实际使用的代理；识别 SOCKS 写法、只设了 `ALL_PROXY`、`NO_PROXY` 绕过 Anthropic、代理端口连不上等问题。
- **真实出口**：经同一条路径读取 `claude.ai/cdn-cgi/trace`，显示国家、节点机房，判断是否位于受限地区。
- **IP 类型**：云机房、骨干网 / 商宽、住宅宽带，公开代理与滥用标记。
- **DNS**：识别递归解析器所在地区；Claude 已独立分流时，区分「普通域名走国内 DNS」与真实泄露。
- **Anthropic 域名**：`claude.ai`、`api.anthropic.com`、`www.anthropic.com` 的真实状态码与延迟。
- **本机环境**：Claude Code 看到的时区（含 settings.json 里的 `TZ`）与出口是否错位，终端语言环境。
- **自定义 API 地址**：检测到 `ANTHROPIC_BASE_URL` 指向非官方地址时给出提示（不评估第三方地址）。

命中项按严重程度排序，并给出能照做的修改方法，例如在 `~/.claude/settings.json` 的 `env` 里写 `HTTPS_PROXY` 或 `TZ`。

![ClaudeCheck 报告（浅色主题）](https://raw.githubusercontent.com/gm365/claudecheck-extensions/main/vscode/images/report-light.png)

## 使用

- 命令面板运行 **ClaudeCheck: 运行 Claude Code 环境检测**，或点击状态栏右下角的 **Claude** 图标。
- 状态栏显示最近一次的出口国家与节点；出口在受限地区时变红，国家发生变化时变黄。
- 可选后台巡检：设置 `claudecheck.monitor.interval`（15 / 30 / 60 分钟，默认关闭）。巡检只请求 `claude.ai/cdn-cgi/trace`。

支持 Remote - SSH / WSL / Dev Containers：插件运行在 Claude Code 所在的那一端。

## 隐私

- 只在你运行命令时检测，启动时不发任何请求；结果保存在本机。
- 读取 settings.json 时只取代理、时区、语言、`ANTHROPIC_BASE_URL` 等白名单键，**不读取、不展示、不传输任何 API Key 或 Token**。代理地址里的账号密码不会显示。
- 检测会访问 `claude.ai`、`anthropic.com`、`get.geojs.io`、`edns.ip-api.com`，并把出口 IP 发给 `api.ipapi.is` 等服务查询归属地。没有统计，没有埋点。

浏览器环境（WebRTC、浏览器指纹）请用网页版：<https://shuita.xyz/check>，或浏览器插件。

## 开源

MIT 协议，源码：<https://github.com/gm365/claudecheck-extensions>

ClaudeCheck 是独立开源工具，与 Anthropic 无关联；检测结果只反映当前网络与终端的技术特征，不代表账号风控结论。
