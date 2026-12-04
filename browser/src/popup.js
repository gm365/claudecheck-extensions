import { applyBadge, ext, getSettings } from "./lib/ext.js";
import { acknowledge, badgeFor, DEFAULT_SETTINGS, MONITOR_CHOICES, nextMonitorState } from "./lib/monitor.js";
import { fetchTrace, HOST_ORIGINS, mergeTraceMeta, probeTargets } from "./lib/probes.js";
import {
  collectLocalSignals,
  countryLabel,
  enrichWebRTC,
  evaluateCheck,
  lookupIpMetadata,
  maskIp,
  maskIpsInText,
  probeDnsLeak,
  probeOverseasIp,
  probeWebRTC,
} from "./vendor/env-check.js";

const $ = (id) => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";
const LEVEL_LABEL = { low: "低风险", medium: "中风险", high: "高风险" };
const TONE_OF_LEVEL = { low: "ok", medium: "warn", high: "err" };
const TONE_RANK = { err: 3, warn: 2, info: 1, ok: 0 };
const VERDICT_LABEL = {
  reachable: "正常",
  suspect: "疑似封锁或人机校验",
  blocked: "地区封锁",
  server_error: "服务异常",
  timeout: "超时",
  network: "无法连接",
};
const VERDICT_TONE = { reachable: "ok", suspect: "warn", blocked: "err", server_error: "warn", timeout: "err", network: "err" };
const TRACE_ERROR = {
  permission: "未授权访问 claude.ai，无法读取真实出口。",
  timeout: "请求 claude.ai 超时：代理可能没有覆盖 claude.ai，或节点不可用。",
  network: "无法连接 claude.ai：代理可能没有覆盖 claude.ai，或节点不可用。",
  parse: "claude.ai 返回的 trace 无法解析。",
};

let masked = true;
let scanning = false;
/** 最近一次检测报告（存 storage.local，打开弹窗时只展示、不自动检测） */
let report = null;
/** 后台巡检的最近状态，用于待机页提示 */
let monitor = null;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

const safe = (s) => (masked ? maskIpsInText(String(s ?? "")) : String(s ?? ""));
const clock = (ts) => new Date(ts).toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });

function ago(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.round(min / 60);
  return hr < 24 ? `${hr} 小时前` : `${Math.round(hr / 24)} 天前`;
}

// ---------------- 检测 ----------------

/** 只能直接挂在用户点击上：Firefox 要求 permissions.request 前没有任何 await，否则抛错。 */
async function startScan() {
  if (scanning) return;
  // 已授权时立即返回 true、不弹窗；万一不在手势内抛错，退回查询现有授权，不能误判为未授权
  const granted = await ext.permissions
    .request({ origins: HOST_ORIGINS })
    .catch(() => ext.permissions.contains({ origins: HOST_ORIGINS }));
  await scan(granted);
}

/** 非点击触发的重测（如 WebRTC 修复之后）：只查询授权，不申请。 */
async function rescan() {
  await scan(await ext.permissions.contains({ origins: HOST_ORIGINS }));
}

async function scan(granted) {
  if (scanning) return;
  scanning = true;
  document.body.classList.add("scanning");
  render();
  try {
    const [trace, targets, overseas, webrtc, dns, local, policy] = await Promise.all([
      granted ? fetchTrace() : { ok: false, error: "permission" },
      granted ? probeTargets() : [],
      probeOverseasIp(),
      probeWebRTC(),
      probeDnsLeak(),
      collectLocalSignals(),
      webrtcPolicy(),
    ]);
    const [meta, webrtcInfo] = await Promise.all([
      trace.ok && trace.ip ? lookupIpMetadata(trace.ip, 3500) : null,
      enrichWebRTC(webrtc, { exitIp: trace.ok ? trace.ip : overseas?.ip || "" }),
    ]);
    const claudeTrace = trace.ok ? mergeTraceMeta(trace, meta) : null;
    const result = evaluateCheck({ overseas, claudeTrace, webrtc: webrtcInfo, dns, claude: targets, local });
    report = { trace, claudeTrace, targets, result, policy, at: Date.now() };
    await ext.storage.local.set({ report });
    if (granted) await syncMonitor(trace);
  } finally {
    scanning = false;
    document.body.classList.remove("scanning");
    render();
  }
}

async function syncMonitor(trace) {
  const { monitor: prev } = await ext.storage.local.get("monitor");
  monitor = acknowledge(nextMonitorState(prev, trace).state);
  await ext.storage.local.set({ monitor });
  await applyBadge(badgeFor(monitor));
}

async function webrtcPolicy() {
  if (!(await ext.permissions.contains({ permissions: ["privacy"] }))) return null;
  return ext.privacy?.network?.webRTCIPHandlingPolicy?.get({}) ?? null;
}

async function fixWebRTC() {
  const ok = await ext.permissions.request({ permissions: ["privacy"] });
  if (!ok) return;
  await ext.privacy.network.webRTCIPHandlingPolicy.set({ value: "disable_non_proxied_udp" });
  await rescan();
}

async function restoreWebRTC() {
  await ext.privacy.network.webRTCIPHandlingPolicy.clear({});
  await rescan();
}

// ---------------- 视图 ----------------

function routeLine(tone, node, { broken = false } = {}) {
  return h(
    "div",
    { class: `route ${tone}${broken ? " broken" : ""}`, "aria-hidden": "true" },
    h("span", { class: "hop" }, h("i", {}), h("em", {}, "本机")),
    h("span", { class: "wire" }),
    h("span", { class: "hop mid" }, h("i", {}), h("em", {}, node)),
    h("span", { class: "wire" }),
    h("span", { class: "hop end" }, h("i", {}), h("em", {}, "claude.ai")),
  );
}

function idleHero() {
  const last = monitor?.country && !monitor.error ? monitor : null;
  return h(
    "section",
    { class: "hero idle", style: "--i:0" },
    h("span", { class: "eyebrow" }, "Claude 环境自检"),
    h("h1", { class: "idle-title" }, "检测 Claude 的真实出口"),
    h("p", { class: "idle-desc" }, "读取 claude.ai 实际出口、IP 类型、WebRTC 与 DNS 泄露和本机指纹。只在你点击后检测。"),
    routeLine("info", scanning ? "…" : "?"),
    h(
      "button",
      { class: "btn btn-primary btn-lg", type: "button", onclick: startScan, disabled: scanning },
      scanning ? "检测中…" : "开始检测",
    ),
    h(
      "p",
      { class: "muted center" },
      last ? `后台巡检：${last.country}${last.colo ? ` · ${last.colo}` : ""} · ${clock(last.checkedAt)}` : "约 5 秒，会访问 claude.ai 与 IP 归属查询服务",
    ),
  );
}

function verdictOf(result, region) {
  if (region?.status === "err") return { tone: "err", text: "出口位于受限地区" };
  const levels = [result.network.riskLevel, result.local.riskLevel];
  if (levels.includes("high")) return { tone: "err", text: "风险较高，建议先处理" };
  if (levels.includes("medium")) return { tone: "warn", text: "可以使用，存在隐患" };
  return { tone: "ok", text: "环境干净，可放心使用" };
}

function hero() {
  const { trace, claudeTrace, result } = report;
  const region = result.network.items.find((x) => x.id === "overseas_region");
  if (!claudeTrace) {
    return h(
      "section",
      { class: "hero err", style: "--i:0" },
      h("div", { class: "hero-top" }, h("span", { class: "eyebrow" }, "Claude 真实出口"), h("span", { class: "chip" }, "未获取")),
      h("div", { class: "verdict" }, h("i", { class: "pulse" }), "读不到 Claude 出口"),
      routeLine("err", "?", { broken: true }),
      h("p", { class: "note" }, TRACE_ERROR[trace.error] || `claude.ai 返回异常（${trace.error}）。`),
      trace.error === "permission"
        ? h("button", { class: "btn btn-primary", type: "button", onclick: startScan }, "授权并重新检测")
        : null,
      result.activeNet ? h("p", { class: "muted" }, `下方评分暂用${result.exitModeLabel}估算，不代表 Claude 的实际出口。`) : null,
    );
  }
  const v = verdictOf(result, region);
  const ip = claudeTrace.ip || "";
  const org = claudeTrace.org || (claudeTrace.asn ? `AS${claudeTrace.asn}` : "");
  const name = (countryLabel(claudeTrace.country, claudeTrace.countryName) || "未知地区").replace(/\s*\([A-Z]{2}\)$/, "");
  return h(
    "section",
    { class: `hero ${v.tone}`, style: "--i:0" },
    h("div", { class: "hero-top" }, h("span", { class: "eyebrow" }, "Claude 真实出口"), h("span", { class: "chip" }, result.exitModeLabel)),
    h(
      "div",
      { class: "where" },
      h("strong", {}, name),
      h("span", { class: "tag" }, claudeTrace.country || "--"),
      claudeTrace.warp === "on" ? h("span", { class: "tag" }, "WARP") : null,
    ),
    h("div", { class: "verdict" }, h("i", { class: "pulse" }), v.text),
    routeLine(v.tone, claudeTrace.colo || "节点"),
    h(
      "div",
      { class: "ipline" },
      h("code", {}, masked ? maskIp(ip) : ip),
      h("button", { class: "link", type: "button", onclick: () => ((masked = !masked), render()) }, masked ? "显示" : "隐藏"),
      org ? h("span", { class: "org", title: org }, org) : null,
    ),
  );
}

function gauge(title, part) {
  const tone = TONE_OF_LEVEL[part.riskLevel] || "info";
  const r = 19;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0.015, Math.min(1, part.riskScore / 100)) * c;
  return h(
    "div",
    { class: `gauge ${tone}` },
    h(
      "div",
      { class: "ring" },
      svg(
        "svg",
        { viewBox: "0 0 48 48", width: "48", height: "48", "aria-hidden": "true" },
        svg("circle", { cx: "24", cy: "24", r: String(r), class: "track" }),
        svg("circle", { cx: "24", cy: "24", r: String(r), class: "bar", "stroke-dasharray": `${filled} ${c}`, transform: "rotate(-90 24 24)" }),
      ),
      h("b", {}, String(part.riskScore)),
    ),
    h("div", { class: "gauge-text" }, h("span", {}, title), h("em", {}, LEVEL_LABEL[part.riskLevel] || "")),
  );
}

function scores() {
  const { result } = report;
  return h(
    "section",
    { class: "panel scores", style: "--i:1" },
    gauge("网络与代理", result.network),
    h("i", { class: "vr", "aria-hidden": "true" }),
    gauge("本地指纹", result.local),
  );
}

function todoBlock() {
  const order = { err: 0, warn: 1, info: 2 };
  const fixes = [...report.result.fixes].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3)).slice(0, 4);
  const item = report.result.network.items.find((x) => x.id === "webrtc_leak");
  const policy = report.policy;
  const fixedByUs = policy?.value === "disable_non_proxied_udp" && policy.levelOfControl === "controlled_by_this_extension";
  const lockedByOther = policy?.levelOfControl === "controlled_by_other_extensions";
  const canFix = !fixedByUs && !lockedByOther && (item?.status === "err" || item?.status === "warn");

  const rows = fixes.map((f, idx) =>
    h(
      "li",
      { class: f.severity },
      h("span", { class: "idx" }, String(idx + 1).padStart(2, "0")),
      h(
        "div",
        { class: "todo-body" },
        h("b", {}, f.title),
        h("p", {}, safe(f.body)),
        canFix && /WebRTC/.test(f.title)
          ? h("button", { class: "btn btn-soft btn-sm", type: "button", onclick: fixWebRTC }, "一键修复 WebRTC")
          : null,
      ),
    ),
  );
  if (fixedByUs) {
    rows.push(
      h(
        "li",
        { class: "ok" },
        h("span", { class: "idx" }, "✓"),
        h(
          "div",
          { class: "todo-body" },
          h("b", {}, "WebRTC 已限制为只走代理"),
          h("p", {}, "由本插件设置，可随时恢复浏览器默认策略。"),
          h("button", { class: "btn btn-sm", type: "button", onclick: restoreWebRTC }, "恢复默认"),
        ),
      ),
    );
  }
  if (!rows.length) return null;
  return h(
    "section",
    { class: "block", style: "--i:2" },
    h("h2", {}, "待处理", h("span", { class: "badge" }, String(fixes.length))),
    h("ol", { class: "todo" }, rows),
  );
}

function hostsBlock() {
  if (!report.targets.length) return null;
  const max = Math.max(600, ...report.targets.map((t) => t.rttMs || 0));
  return h(
    "section",
    { class: "block", style: "--i:3" },
    h("h2", {}, "Anthropic 域名", h("small", {}, "状态码 / 延迟")),
    h(
      "ul",
      { class: "hosts" },
      report.targets.map((t) =>
        h(
          "li",
          { class: VERDICT_TONE[t.verdict] || "info", title: VERDICT_LABEL[t.verdict] || "" },
          h("span", { class: "host" }, t.host),
          h("span", { class: "meter" }, h("i", { style: `width:${t.rttMs ? Math.max(4, (t.rttMs / max) * 100) : 100}%` })),
          h("code", { class: "status" }, t.status != null ? String(t.status) : t.error || "—"),
          h("code", { class: "rtt" }, t.rttMs != null ? `${t.rttMs}` : "—"),
        ),
      ),
    ),
    report.targets.some((t) => t.verdict === "suspect")
      ? h("p", { class: "muted" }, "403 也可能是 Cloudflare 人机校验，请结合出口地区判断。")
      : null,
  );
}

function itemsBlock(title, items, i) {
  const hits = items.filter((x) => x.score > 0).length;
  return h(
    "details",
    { class: "block fold", style: `--i:${i}` },
    h(
      "summary",
      {},
      h("span", {}, title),
      h("span", { class: `count${hits ? " hit" : ""}` }, hits ? `${hits} 项命中` : "全部通过", h("i", { class: "chev" })),
    ),
    h(
      "ul",
      { class: "checks" },
      [...items]
        .sort((a, b) => (TONE_RANK[b.status] ?? 0) - (TONE_RANK[a.status] ?? 0))
        .map((it) =>
          h(
            "li",
            { class: it.status },
            h("div", { class: "check-head" }, h("b", {}, it.title), h("span", {}, safe(it.value))),
            h("p", {}, safe(it.detail)),
          ),
        ),
    ),
  );
}

function render() {
  const app = $("app");
  const rescan = $("rescan");
  rescan.hidden = !report;
  rescan.disabled = scanning;
  $("rescan-label").textContent = scanning ? "检测中" : "重新检测";
  $("stamp").textContent = report && !scanning ? `上次检测 ${ago(report.at)}` : "";
  app.classList.toggle("stale", Boolean(report && scanning));
  app.setAttribute("aria-busy", String(scanning));
  if (!report) {
    app.replaceChildren(idleHero());
    return;
  }
  // 无待处理项或未授权时部分区块为 null，replaceChildren 会把 null 渲染成文字，必须先过滤
  app.replaceChildren(
    ...[
      hero(),
      scores(),
      todoBlock(),
      hostsBlock(),
      itemsBlock("网络检测项", report.result.network.items, 4),
      itemsBlock("本地指纹项", report.result.local.items, 5),
    ].filter(Boolean),
  );
}

// ---------------- 设置 ----------------

async function initSettings() {
  const settings = await getSettings(DEFAULT_SETTINGS);
  const select = $("monitor");
  select.replaceChildren(
    ...MONITOR_CHOICES.map((m) => h("option", { value: String(m), selected: m === settings.monitorMinutes }, m ? `每 ${m} 分钟` : "关闭")),
  );
  select.addEventListener("change", async () => {
    const next = await getSettings(DEFAULT_SETTINGS);
    await ext.storage.local.set({ settings: { ...next, monitorMinutes: Number(select.value) } });
  });
  const box = $("notify");
  box.checked = settings.notify && (await ext.permissions.contains({ permissions: ["notifications"] }));
  box.addEventListener("change", async () => {
    const want = box.checked;
    const ok = want ? await ext.permissions.request({ permissions: ["notifications"] }) : true;
    box.checked = want && ok;
    const next = await getSettings(DEFAULT_SETTINGS);
    await ext.storage.local.set({ settings: { ...next, notify: box.checked } });
  });
}

async function init() {
  const stored = await ext.storage.local.get(["report", "monitor"]);
  report = stored.report || null;
  monitor = stored.monitor || null;
  if (monitor?.changedFrom) {
    monitor = acknowledge(monitor);
    await ext.storage.local.set({ monitor });
    await applyBadge(badgeFor(monitor));
  }
  render();
}

$("rescan").addEventListener("click", startScan);
initSettings();
init();
