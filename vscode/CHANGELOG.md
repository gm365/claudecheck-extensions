# Changelog

## 0.1.1

- 修复插件详情页截图无法显示（README 图片改为完整地址）。

## 0.1.0

- 首个版本：按 Claude Code 的代理规则（settings.json env、HTTPS_PROXY、NO_PROXY）读取 claude.ai 真实出口。
- 检测 IP 类型、DNS 解析器、Anthropic 域名状态码与延迟、代理写法（SOCKS / ALL_PROXY / NO_PROXY）、本机时区与语言。
- 状态栏显示出口国家；可选后台巡检，出口进入受限地区或国家变化时提醒。
