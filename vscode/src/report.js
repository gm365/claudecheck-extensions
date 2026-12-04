// 报告页 HTML（Webview）。纯函数：输入检测结果，输出完整 HTML；所有动态文本都经 esc() 转义。
// 配色只用 VS Code 主题变量，跟随用户主题；脚本仅限带 nonce 的内联段。
import { countryLabel, maskIp, maskIpsInText } from "../shared/vendor/env-check.js";

export const WEB_CHECK_URL = "https://shuita.xyz/check";
export const REPO_URL = "https://github.com/gm365/claudecheck-extensions";
const LEVEL_LABEL = { low: "低风险", medium: "中风险", high: "高风险" };
const LEVEL_TONE = { low: "ok", medium: "warn", high: "err" };
const VERDICT_LABEL = { reachable: "正常", suspect: "疑似封锁或人机校验", blocked: "地区封锁", server_error: "服务异常", timeout: "超时", network: "无法连接" };
const VERDICT_TONE = { reachable: "ok", suspect: "warn", blocked: "err", server_error: "warn", timeout: "err", network: "err" };
const RANK = { err: 3, warn: 2, info: 1, ok: 0 };

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** IP 默认打码：同时输出打码版与原文，由页面开关切换，原文不进入任何链接或属性 */
function maskKeepLoopback(text) {
  // 127.0.0.1 是本机代理端口示例，不敏感；打码反而让人看不懂配置写法
  return maskIpsInText(text.replaceAll("127.0.0.1", "\u0000LOOPBACK\u0000")).replaceAll("\u0000LOOPBACK\u0000", "127.0.0.1");
}

function ipText(text) {
  const raw = String(text ?? "");
  const masked = maskKeepLoopback(raw);
  return masked === raw ? esc(raw) : `<span class="m">${esc(masked)}</span><span class="r">${esc(raw)}</span>`;
}

export function verdictOf(r) {
  const region = r.network.items.find((x) => x.id === "overseas_region");
  if (!r.claudeTrace) return { tone: "err", text: "读不到 Claude 出口" };
  if (region?.status === "err") return { tone: "err", text: "出口位于受限地区" };
  const levels = [r.network.riskLevel, r.local.riskLevel];
  if (levels.includes("high")) return { tone: "err", text: "风险较高，建议先处理" };
  if (levels.includes("medium")) return { tone: "warn", text: "可以使用，存在隐患" };
  return { tone: "ok", text: "环境干净，可放心使用" };
}

const TRACE_ERROR = {
  timeout: "请求 claude.ai 超时：Claude Code 的路径可能没有经过代理，或节点不可用。",
  network: "无法连接 claude.ai：Claude Code 的路径可能没有经过代理，或节点不可用。",
  proxy: "代理拒绝了连接：检查代理客户端是否在运行、端口是否正确。",
  parse: "claude.ai 返回的 trace 无法解析。",
};

function hero(r) {
  const v = verdictOf(r);
  const t = r.claudeTrace;
  const via = r.proxy.mode === "proxy" ? `代理 ${r.proxy.display}` : "直连 / TUN";
  const node = t?.colo || "?";
  const route = `<div class="route ${v.tone}">
      <span class="hop"><i></i><em>Claude Code</em></span><span class="wire"></span>
      <span class="hop"><i></i><em>${esc(via)}</em></span><span class="wire"></span>
      <span class="hop mid"><i></i><em>${esc(node)}</em></span><span class="wire"></span>
      <span class="hop"><i></i><em>api.anthropic.com</em></span></div>`;
  if (!t) {
    return `<section class="hero err"><div class="eyebrow">Claude Code 真实出口</div>
      <h1 class="verdict"><i class="dot"></i>${esc(v.text)}</h1>${route}
      <p class="note">${esc(TRACE_ERROR[r.trace?.error] || `claude.ai 返回异常（${r.trace?.error || "未知"}）。`)}</p></section>`;
  }
  const name = (countryLabel(t.country, t.countryName) || "未知地区").replace(/\s*\([A-Z]{2}\)$/, "");
  const org = t.org || (t.asn ? `AS${t.asn}` : "");
  return `<section class="hero ${v.tone}">
    <div class="hero-top"><span class="eyebrow">Claude Code 真实出口</span><span class="chip">${esc(r.exitModeLabel)}</span></div>
    <div class="where"><strong>${esc(name)}</strong><span class="tag">${esc(t.country)}</span>${t.warp === "on" ? '<span class="tag">WARP</span>' : ""}</div>
    <div class="verdict"><i class="dot"></i>${esc(v.text)}</div>
    ${route}
    <div class="ipline"><code><span class="m">${esc(maskIp(t.ip))}</span><span class="r">${esc(t.ip)}</span></code>
      <button class="link" id="toggle-ip" type="button">显示 IP</button><span class="org">${esc(org)}</span></div>
  </section>`;
}

function score(title, part) {
  const tone = LEVEL_TONE[part.riskLevel] || "info";
  const c = 2 * Math.PI * 19;
  const filled = Math.max(0.015, Math.min(1, part.riskScore / 100)) * c;
  return `<div class="gauge ${tone}"><div class="ring"><svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
    <circle cx="24" cy="24" r="19" class="track"/><circle cx="24" cy="24" r="19" class="bar" stroke-dasharray="${filled.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 24 24)"/></svg>
    <b>${part.riskScore}</b></div><div class="gauge-text"><span>${esc(title)}</span><em>${esc(LEVEL_LABEL[part.riskLevel])}</em></div></div>`;
}

function fixes(r) {
  if (!r.fixes.length) return "";
  const rows = r.fixes
    .slice(0, 5)
    .map((f, i) => `<li class="${esc(f.severity)}"><span class="idx">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(f.title)}</b><p>${ipText(f.body)}</p></div></li>`)
    .join("");
  return `<section class="block"><h2>待处理 <span class="badge">${r.fixes.length}</span></h2><ol class="todo">${rows}</ol></section>`;
}

function hosts(r) {
  const max = Math.max(600, ...r.targets.map((t) => t.rttMs || 0));
  const rows = r.targets
    .map((t) => {
      const tone = VERDICT_TONE[t.verdict] || "info";
      const w = t.rttMs ? Math.max(4, (t.rttMs / max) * 100) : 100;
      return `<li class="${tone}" title="${esc(VERDICT_LABEL[t.verdict] || "")}"><span class="host">${esc(t.host)}</span>
        <span class="meter"><i style="width:${w.toFixed(0)}%"></i></span><code class="status">${esc(t.status ?? t.error ?? "—")}</code>
        <code class="rtt">${t.rttMs != null ? `${t.rttMs} ms` : "—"}</code></li>`;
    })
    .join("");
  return `<section class="block"><h2>Anthropic 域名 <small>状态码 / 延迟</small></h2><ul class="hosts">${rows}</ul></section>`;
}

function items(title, list, open = false) {
  const hits = list.filter((x) => x.score > 0).length;
  const rows = [...list]
    .sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0))
    .map((it) => `<li class="${esc(it.status)}"><div class="head"><b>${esc(it.title)}</b><span>${ipText(it.value)}</span></div><p>${ipText(it.detail)}</p></li>`)
    .join("");
  return `<details class="block fold"${open ? " open" : ""}><summary><span>${esc(title)}</span><span class="count${hits ? " hit" : ""}">${hits ? `${hits} 项命中` : "全部通过"}</span></summary><ul class="checks">${rows}</ul></details>`;
}

export function renderReport(r, { cspSource = "", nonce = "", running = false } = {}) {
  const body = r
    ? `${hero(r)}<section class="scores">${score("网络与代理", r.network)}<i class="vr"></i>${score("本地环境", r.local)}</section>
       ${fixes(r)}${hosts(r)}${items("Claude Code 链路检测项", r.network.items, true)}${items("本地环境检测项", r.local.items)}`
    : `<section class="hero idle"><div class="eyebrow">Claude Code 环境自检</div><h1 class="idle-title">检测 Claude Code 的真实出口</h1>
       <p class="note">按 Claude Code 的规则还原代理（settings.json env、HTTPS_PROXY、NO_PROXY），沿同一条路径读取 claude.ai 出口、IP 类型、DNS、Anthropic 域名状态码与本机时区。只在你点击后检测。</p>
       <button class="btn primary" id="run" type="button"${running ? " disabled" : ""}>${running ? "检测中…" : "开始检测"}</button></section>`;
  const stamp = r ? new Date(r.at).toLocaleString("zh-CN", { hour12: false }) : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${esc(nonce)}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>ClaudeCheck</title><style>${CSS}</style></head>
<body class="${running ? "running" : ""}"><main>
<header class="top"><div class="brand"><strong>ClaudeCheck</strong><span>Claude Code 环境与 IP 风险自检</span></div>
<span class="stamp">${r ? `检测于 ${esc(stamp)}` : ""}</span>${r ? `<button class="btn" id="run" type="button"${running ? " disabled" : ""}>${running ? "检测中…" : "重新检测"}</button>` : ""}</header>
${body}
<footer class="foot"><a href="${WEB_CHECK_URL}">浏览器环境检测（网页版）</a><a href="${REPO_URL}">开源代码</a><span>结果只存本机，不上传</span></footer>
</main><script nonce="${esc(nonce)}">
const vscode = acquireVsCodeApi();
document.getElementById("run")?.addEventListener("click", () => vscode.postMessage({ type: "run" }));
document.getElementById("toggle-ip")?.addEventListener("click", (e) => {
  const on = document.body.classList.toggle("show-ip");
  e.target.textContent = on ? "隐藏 IP" : "显示 IP";
});
</script></body></html>`;
}

const CSS = `
:root{--ok:var(--vscode-testing-iconPassed,#3fb950);--warn:var(--vscode-editorWarning-foreground,#d29922);--err:var(--vscode-errorForeground,#f85149);
--info:var(--vscode-descriptionForeground,#8b949e);--line:var(--vscode-panel-border,rgba(128,128,128,.25));--card:var(--vscode-sideBar-background,rgba(128,128,128,.06));
--ink2:var(--vscode-descriptionForeground);--accent:var(--vscode-textLink-foreground);--mono:var(--vscode-editor-font-family,ui-monospace,Menlo,monospace)}
*{box-sizing:border-box}body{margin:0;padding:24px 20px 40px;color:var(--vscode-foreground);background:var(--vscode-editor-background);font:13px/1.55 var(--vscode-font-family)}
main{max-width:760px;margin:0 auto;display:grid;gap:16px}p,h1,h2{margin:0}ul,ol{list-style:none;margin:0;padding:0}code{font-family:var(--mono)}
.ok{--tone:var(--ok)}.warn{--tone:var(--warn)}.err{--tone:var(--err)}.info{--tone:var(--info)}
.r{display:none}.show-ip .r{display:inline}.show-ip .m{display:none}
.top{display:flex;align-items:center;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--line)}
.brand{display:grid}.brand strong{font-size:15px;font-weight:600}.brand span{color:var(--ink2);font-size:12px}.stamp{margin-left:auto;color:var(--ink2);font-size:12px}
.btn{height:28px;padding:0 12px;border:1px solid var(--vscode-button-border,var(--line));border-radius:6px;cursor:pointer;font:inherit;font-size:12px;
background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.btn.primary{height:34px;padding:0 18px;border-color:transparent;background:var(--vscode-button-background);color:var(--vscode-button-foreground);font-weight:600;justify-self:start}
.btn:disabled{opacity:.6;cursor:progress}.btn:focus-visible,.link:focus-visible,summary:focus-visible,a:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}
.link{border:0;background:none;padding:0;color:var(--accent);font:inherit;font-size:12px;cursor:pointer}
.hero{display:grid;gap:12px;padding:16px 18px;border:1px solid color-mix(in srgb,var(--tone,var(--info)) 45%,var(--line));border-radius:10px;
background:linear-gradient(160deg,color-mix(in srgb,var(--tone,var(--info)) 9%,transparent),transparent 55%),var(--card)}
.hero.idle{--tone:var(--info)}.hero-top{display:flex;justify-content:space-between;align-items:center}
.eyebrow{color:var(--ink2);font-size:11px;letter-spacing:.1em}.chip{padding:1px 8px;border:1px solid var(--line);border-radius:999px;font-size:11px;color:var(--ink2)}
.where{display:flex;align-items:center;gap:8px}.where strong{font-size:26px;font-weight:600;line-height:1.15}
.tag{padding:0 6px;border:1px solid var(--line);border-radius:4px;font:600 11px/18px var(--mono);color:var(--ink2)}
.verdict{justify-self:start;display:inline-flex;align-items:center;gap:8px;padding:2px 10px 2px 8px;border-radius:999px;color:var(--tone);font-weight:600;
background:color-mix(in srgb,var(--tone) 14%,transparent);font-size:13px}h1.verdict{font-size:14px}
.dot{width:7px;height:7px;border-radius:50%;background:var(--tone)}
.idle-title{font-size:19px;font-weight:600}.note{color:var(--ink2);font-size:12.5px;line-height:1.65}
.route{display:grid;grid-template-columns:auto 1fr auto 1fr auto 1fr auto;align-items:start;gap:4px;padding:2px 0}
.hop{display:grid;justify-items:center;gap:6px;min-width:54px}.hop i{width:8px;height:8px;margin-top:3px;border-radius:50%;border:1.5px solid var(--info)}
.hop.mid i{width:14px;height:14px;margin-top:0;border:0;background:var(--tone);box-shadow:0 0 0 4px color-mix(in srgb,var(--tone) 20%,transparent)}
.hop em{font:500 11px/1.2 var(--mono);font-style:normal;color:var(--ink2);text-align:center}.hop.mid em{color:var(--vscode-foreground);font-weight:700}
.wire{height:1.5px;margin-top:6.5px;background:linear-gradient(90deg,var(--line),var(--tone),var(--line))}
.ipline{display:flex;align-items:center;gap:10px;padding-top:10px;border-top:1px solid var(--line)}.org{margin-left:auto;color:var(--ink2);font-size:12px}
.scores{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:12px 16px;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.vr{width:1px;height:36px;background:var(--line);margin:0 16px}.gauge{display:flex;align-items:center;gap:12px}
.ring{position:relative;display:grid;place-items:center;width:48px;height:48px}.ring svg{position:absolute;inset:0}.ring circle{fill:none;stroke-width:4}
.ring .track{stroke:var(--line)}.ring .bar{stroke:var(--tone);stroke-linecap:round}.ring b{font:600 16px/1 var(--mono)}
.gauge-text{display:grid}.gauge-text span{color:var(--ink2);font-size:12px}.gauge-text em{font-style:normal;font-weight:600;color:var(--tone)}
.block h2{display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12px;font-weight:600;color:var(--ink2);letter-spacing:.05em}
.block h2::after{content:"";flex:1;height:1px;background:var(--line)}.block h2 small{order:2;font-weight:400}
.badge{padding:0 6px;border-radius:999px;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);font:600 11px/17px var(--mono)}
.todo,.checks{border:1px solid var(--line);border-radius:10px;background:var(--card);overflow:hidden}
.todo li{display:grid;grid-template-columns:28px 1fr;gap:10px;padding:11px 14px}.todo li+li,.checks li+li{border-top:1px solid var(--line)}
.idx{color:var(--tone);font:700 12px/20px var(--mono)}.todo b{display:block;line-height:20px}.todo p{color:var(--ink2);font-size:12.5px}
.hosts{display:grid;gap:8px}.hosts li{display:grid;grid-template-columns:150px 1fr 44px 64px;gap:12px;align-items:center}
.host{font-family:var(--mono)}.meter{height:3px;border-radius:3px;background:var(--line);overflow:hidden}.meter i{display:block;height:100%;background:var(--tone)}
.status{color:var(--tone);font-weight:600;text-align:right}.rtt{color:var(--ink2);text-align:right;font-size:12px}
.fold summary{display:flex;align-items:center;gap:8px;padding:4px 0 10px;cursor:pointer;list-style:none;font-size:12px;font-weight:600;color:var(--ink2);letter-spacing:.05em}
.fold summary::-webkit-details-marker{display:none}.fold summary::after{content:"";order:1;flex:1;height:1px;background:var(--line)}
.count{order:2;color:var(--ok);font-weight:500;letter-spacing:0}.count.hit{color:var(--warn)}
.checks li{position:relative;padding:10px 14px 10px 28px}.checks li::before{content:"";position:absolute;left:14px;top:16px;width:6px;height:6px;border-radius:50%;background:var(--tone)}
.checks .head{display:flex;justify-content:space-between;gap:12px}.checks .head span{color:var(--ink2);text-align:right;overflow-wrap:anywhere}.checks p{color:var(--ink2);font-size:12px;margin-top:2px}
.foot{display:flex;gap:16px;padding-top:12px;border-top:1px solid var(--line);font-size:12px}.foot a{color:var(--accent);text-decoration:none}.foot span{margin-left:auto;color:var(--ink2)}
.running main{opacity:.6}
`;
