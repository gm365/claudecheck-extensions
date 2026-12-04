#!/usr/bin/env node
// VS Code 插件详情页截图：演示数据（文档保留网段）→ 真实 runCheck + renderReport → 套 VS Code 默认主题变量 → 截图。
// 用法：node scripts/store-assets/vscode-preview.mjs（需 Chrome Canary 或 CHROME=...）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runCheck } from "../../vscode/src/check.js";
import { renderReport } from "../../vscode/src/report.js";
import { launch, openPage, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(root, "vscode/images");
fs.mkdirSync(OUT, { recursive: true });

const THEMES = {
  dark: {
    "editor-background": "#1f1f1f", foreground: "#cccccc", descriptionForeground: "#9d9d9d", "panel-border": "#2b2b2b", "sideBar-background": "#181818",
    "button-background": "#0078d4", "button-foreground": "#ffffff", "button-secondaryBackground": "#313131", "button-secondaryForeground": "#cccccc",
    "textLink-foreground": "#4daafc", "testing-iconPassed": "#73c991", "editorWarning-foreground": "#cca700", errorForeground: "#f85149",
    "badge-background": "#616161", "badge-foreground": "#f8f8f8", focusBorder: "#0078d4", chrome: "#181818", tab: "#1f1f1f", status: "#181818", statusFg: "#cccccc",
  },
  light: {
    "editor-background": "#ffffff", foreground: "#3b3b3b", descriptionForeground: "#6e6e6e", "panel-border": "#e5e5e5", "sideBar-background": "#f8f8f8",
    "button-background": "#005fb8", "button-foreground": "#ffffff", "button-secondaryBackground": "#e5e5e5", "button-secondaryForeground": "#3b3b3b",
    "textLink-foreground": "#005fb8", "testing-iconPassed": "#388a34", "editorWarning-foreground": "#bf8803", errorForeground: "#cd3131",
    "badge-background": "#cccccc", "badge-foreground": "#3b3b3b", focusBorder: "#005fb8", chrome: "#f8f8f8", tab: "#ffffff", status: "#f8f8f8", statusFg: "#3b3b3b",
  },
};

const TRACE = (ip, loc, colo) => `h=claude.ai\nip=${ip}\ncolo=${colo}\nloc=${loc}\nwarp=off\nhttp=http/2\ntls=TLSv1.3`;
function fakeGet({ trace, generic, dns, status = [200, 404, 200] }) {
  let i = 0;
  return async (url) => {
    const host = new URL(url).hostname;
    if (url.includes("cdn-cgi/trace")) return { ok: true, status: 200, location: "", body: trace, ms: 142 };
    if (host === "get.geojs.io") return { ok: true, status: 200, location: "", body: JSON.stringify(generic), ms: 96 };
    if (host.endsWith("edns.ip-api.com")) return { ok: true, status: 200, location: "", body: JSON.stringify({ dns }), ms: 88 };
    const s = status[i++ % 3];
    return { ok: true, status: s, location: "", body: "", ms: [212, 268, 301][i % 3] };
  };
}

const SCENES = {
  healthy: () =>
    runCheck({
      env: { HTTPS_PROXY: "http://127.0.0.1:7890", LANG: "en_US.UTF-8", TZ: "America/Los_Angeles" },
      envSource: { HTTPS_PROXY: "user", TZ: "user" },
      get: fakeGet({ trace: TRACE("203.0.113.24", "US", "SJC"), generic: { ip: "203.0.113.24", country_code: "US", timezone: "America/Los_Angeles" }, dns: { ip: "198.51.100.53", geo: "United States - Cloudflare" } }),
      lookup: async () => ({ country: "US", city: "San Jose", timezone: "America/Los_Angeles", asn: 7922, org: "Comcast Cable Communications", asnType: "isp", isDatacenter: false, isVpn: false, isProxy: false, isTor: false, isAbuser: false }),
      systemTz: "Asia/Shanghai",
    }),
  issues: () =>
    runCheck({
      env: { ALL_PROXY: "socks5://127.0.0.1:7891", LANG: "zh_CN.UTF-8" },
      envSource: { ALL_PROXY: "shell" },
      get: fakeGet({ trace: TRACE("198.51.100.77", "US", "LAX"), generic: { ip: "203.0.113.90", country_code: "HK", timezone: "Asia/Hong_Kong" }, dns: { ip: "198.51.100.10", geo: "China - Tencent" } }),
      lookup: async () => ({ country: "US", city: "Los Angeles", timezone: "America/Los_Angeles", asn: 2914, org: "NTT America, Inc.", asnType: "isp", isDatacenter: false, isVpn: false, isProxy: false, isTor: false, isAbuser: false }),
      systemTz: "Asia/Shanghai",
    }),
};

function frame(html, theme, statusText) {
  const t = THEMES[theme];
  const vars = Object.entries(t).filter(([k]) => !["chrome", "tab", "status", "statusFg"].includes(k)).map(([k, v]) => `--vscode-${k}:${v}`).join(";");
  const inner = html.replace("<body", `<body style="${vars};--vscode-font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;--vscode-editor-font-family:'SF Mono',Menlo,monospace"`);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0}body{width:1280px;height:800px;overflow:hidden;background:${t.chrome};font:12px -apple-system,'PingFang SC',sans-serif;color:${t.statusFg}}
    .title{height:34px;display:flex;align-items:center;justify-content:center;border-bottom:1px solid ${t["panel-border"]};color:${t.descriptionForeground}}
    .dots{position:absolute;left:14px;top:11px;display:flex;gap:8px}.dots i{width:12px;height:12px;border-radius:50%;background:${t["panel-border"]}}
    .tabs{height:35px;display:flex;align-items:flex-end;border-bottom:1px solid ${t["panel-border"]}}
    .tab{height:35px;padding:0 16px;display:flex;align-items:center;gap:8px;background:${t.tab};border-right:1px solid ${t["panel-border"]};border-top:1px solid ${t["button-background"]};color:${t.foreground}}
    .tab.off{background:transparent;border-top-color:transparent;color:${t.descriptionForeground}}
    iframe{display:block;width:1280px;height:709px;border:0}
    .status{height:22px;display:flex;align-items:center;justify-content:flex-end;gap:16px;padding:0 12px;background:${t.status};border-top:1px solid ${t["panel-border"]};color:${t.statusFg}}
    .status b{font-weight:500;padding:0 6px}</style></head><body>
    <div class="dots"><i></i><i></i><i></i></div><div class="title">my-project — Visual Studio Code</div>
    <div class="tabs"><span class="tab off">main.ts</span><span class="tab">ClaudeCheck</span></div>
    <iframe srcdoc="${inner.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></iframe>
    <div class="status"><span>UTF-8</span><span>LF</span><b>${statusText}</b></div></body></html>`;
  return doc;
}

const cdp = await launch({ port: 9335 });
try {
  for (const [name, theme, scene, statusText] of [
    ["report-dark", "dark", "issues", "⚠ Claude US · LAX"],
    ["report-light", "light", "healthy", "✓ Claude US · SJC"],
  ]) {
    const report = await SCENES[scene]();
    const html = renderReport(report, { nonce: "preview", cspSource: "" }).replace(/<script nonce="preview">[\s\S]*?<\/script>/, "");
    const file = path.join(root, "dist", `${name}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, frame(html, theme, statusText));
    const page = await openPage(cdp, `file://${file}`, { width: 1280, height: 800, scale: 1 });
    await sleep(800);
    await page.shot(path.join(OUT, `${name}.png`), { x: 0, y: 0, width: 1280, height: 800 });
    await page.close();
    console.log(`✓ vscode/images/${name}.png`);
  }
} finally {
  cdp.close();
}
