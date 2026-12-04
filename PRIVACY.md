# ClaudeCheck 隐私政策

最后更新：2026-12-04

ClaudeCheck 是一个浏览器插件，用来自检访问 Claude 时的网络出口与浏览器环境。它没有账号体系，不设服务器，也不做任何统计或埋点。

## 插件在本机读取的信息

- 浏览器时区、语言、Intl 区域设置、User-Agent 与设备型号提示、若干字体是否存在。
- WebRTC 候选地址（用于判断是否暴露真实 IP）。
- 浏览器的 WebRTC 策略（仅在你授予可选的「隐私设置」权限后）。

这些信息只在本机计算风险分，不会发送给我们。

## 检测时会访问的第三方服务

只有你点击「开始检测」或「重新检测」时才会发出以下请求（后台巡检除外，见下文）：

| 服务 | 目的 | 对方能看到的信息 |
|---|---|---|
| claude.ai、api.anthropic.com、www.anthropic.com | 读取 Claude 实际出口，测状态码与延迟 | 你的出口 IP（请求不带 Cookie） |
| api.ipapi.is、ipinfo.io、get.geojs.io | 查询出口 IP 的国家、ASN 与类型 | 你的出口 IP，以及插件提交查询的 IP |
| bash.ws、edns.ip-api.com | 识别递归 DNS 解析器所在地区 | 你的 DNS 解析器 IP |
| stun.cloudflare.com、stun.l.google.com | WebRTC 公网地址探测 | 你的出口 IP |

出口 IP 属于各商店定义的「位置」类数据。插件只把它发给上表中的服务，用于完成检测本身；不出售、不用于广告，也不用于检测以外的任何用途。

## 后台巡检

默认每 30 分钟请求一次 `https://claude.ai/cdn-cgi/trace`，用来判断出口国家是否变化。这个请求只发给 claude.ai，结果保存在本机。可在弹窗底部改为 15 / 60 分钟或关闭。

## 本机存储

`chrome.storage.local` / `browser.storage.local` 中只保存：最近一次检测报告、最近一次巡检结果、你的设置。卸载插件即全部删除。

## 权限

- 必需：`storage`、`alarms`，以及 `claude.ai`、`api.anthropic.com`、`www.anthropic.com` 三个域名的访问权限。
- 可选：`privacy`（一键修复 WebRTC 时申请）、`notifications`（开启系统通知时申请）。
- 不申请 `proxy`、`tabs`、`cookies`、`webRequest`、`<all_urls>`，不向任何网页注入脚本。

## 联系

问题与反馈：<https://github.com/gm365/claudecheck-extensions/issues>

---

## Privacy Policy (English summary)

ClaudeCheck has no account, no server and no analytics. Environment signals (time zone, language, fonts, WebRTC candidates) are evaluated locally. When you click "Check", the extension contacts claude.ai / anthropic.com (exit and status codes, without cookies), IP lookup services (api.ipapi.is, ipinfo.io, get.geojs.io) with your exit IP, DNS-leak probes (bash.ws, edns.ip-api.com) and public STUN servers. The exit IP is "location" data under store policies; it is used only to perform the check, never sold or used for advertising. A background check requests only `claude.ai/cdn-cgi/trace` every 30 minutes by default and can be turned off. Results stay in local extension storage and are removed on uninstall.
