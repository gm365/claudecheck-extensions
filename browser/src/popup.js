import { applyBadge, ext, getSettings } from "./lib/ext.js";
import { acknowledge, badgeFor, DEFAULT_SETTINGS, MONITOR_CHOICES, nextMonitorState } from "./lib/monitor.js";
import { fetchTrace, HOST_ORIGINS, mergeTraceMeta, probeTargets } from "./lib/probes.js";
import {
  collectLocalSignals,
  countryLabel,
  evaluateCheck,
  lookupIpMetadata,
  maskIp,
  maskIpsInText,
  probeDnsLeak,
  probeOverseasIp,
  probeWebRTC,
} from "./vendor/env-check.js";

const $ = (id) => document.getElementById(id);
const LEVEL_LABEL = { low: "低风险", medium: "中风险", high: "高风险" };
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
  permission: "尚未授权访问 claude.ai。",
  timeout: "请求 claude.ai 超时：代理可能没有覆盖 claude.ai，或节点不可用。",
  network: "无法连接 claude.ai：代理可能没有覆盖 claude.ai，或节点不可用。",
  parse: "claude.ai 返回的 trace 无法解析。",
};

let masked = true;
let scanning = false;
let last = null;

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

const safe = (s) => (masked ? maskIpsInText(String(s ?? "")) : String(s ?? ""));

async function scan() {
  if (scanning) return;
  scanning = true;
  $("rescan").disabled = true;
  document.body.classList.add("scanning");
  try {
    const granted = await ext.permissions.contains({ origins: HOST_ORIGINS });
    $("perm").hidden = granted;
    const [trace, targets, overseas, webrtc, dns, local, policy] = await Promise.all([
      granted ? fetchTrace() : { ok: false, error: "permission" },
      granted ? probeTargets() : [],
      probeOverseasIp(),
      probeWebRTC(),
      probeDnsLeak(),
      collectLocalSignals(),
      webrtcPolicy(),
    ]);
    const meta = trace.ok && trace.ip ? await lookupIpMetadata(trace.ip, 3500) : null;
    const claudeTrace = trace.ok ? mergeTraceMeta(trace, meta) : null;
    const result = evaluateCheck({ overseas, claudeTrace, webrtc, dns, claude: targets, local });
    last = { trace, claudeTrace, targets, result, policy, at: new Date() };
    render();
    if (granted) await syncMonitor(trace);
  } finally {
    scanning = false;
    $("rescan").disabled = false;
    document.body.classList.remove("scanning");
  }
}

async function syncMonitor(trace) {
  const { monitor: prev } = await ext.storage.local.get("monitor");
  const state = acknowledge(nextMonitorState(prev, trace).state);
  await ext.storage.local.set({ monitor: state });
  await applyBadge(badgeFor(state));
}

async function webrtcPolicy() {
  if (!(await ext.permissions.contains({ permissions: ["privacy"] }))) return null;
  return ext.privacy?.network?.webRTCIPHandlingPolicy?.get({}) ?? null;
}

async function fixWebRTC() {
  // Firefox 要求 permissions.request 直接处在用户手势里，前面不能有 await
  const ok = await ext.permissions.request({ permissions: ["privacy"] });
  if (!ok) return;
  await ext.privacy.network.webRTCIPHandlingPolicy.set({ value: "disable_non_proxied_udp" });
  await scan();
}

async function restoreWebRTC() {
  await ext.privacy.network.webRTCIPHandlingPolicy.clear({});
  await scan();
}

const TONE_RANK = { err: 3, warn: 2, info: 1, ok: 0 };
const SVG_NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

function verdictOf(result, region) {
  if (region?.status === "err") return { tone: "err", text: "出口位于受限地区" };
  const worst = result.network.riskLevel === "high" || result.local.riskLevel === "high" ? "high" : result.network.riskLevel === "medium" || result.local.riskLevel === "medium" ? "medium" : "low";
  if (worst === "high") return { tone: "err", text: "风险较高，建议先处理" };
  if (worst === "medium") return { tone: "warn", text: "可以使用，存在隐患" };
  return { tone: "ok", text: "环境干净，可放心使用" };
}

function routeLine(tone, node) {
  return h(
    "div",
    { class: `route ${tone}` },
    h("span", { class: "hop" }, h("i", {}), h("em", {}, "本机")),
    h("span", { class: "wire" }),
    h("span", { class: "hop mid" }, h("i", {}), h("em", {}, node)),
    h("span", { class: "wire" }),
    h("span", { class: "hop" }, h("i", {}), h("em", {}, "claude.ai")),
  );
}

function hero() {
  const { trace, claudeTrace, result } = last;
  const region = result.network.items.find((x) => x.id === "overseas_region");
  if (!claudeTrace) {
    return h(
      "section",
      { class: "hero err", style: "--i:0" },
      h("div", { class: "hero-top" }, h("span", { class: "eyebrow" }, "Claude 真实出口"), h("span", { class: "chip" }, "未获取")),
      h("h1", { class: "verdict" }, "读不到 Claude 出口"),
      routeLine("err", "?"),
      h("p", { class: "note" }, TRACE_ERROR[trace.error] || `claude.ai 返回异常（${trace.error}）。`),
      result.activeNet ? h("p", { class: "muted" }, `下方评分暂用${result.exitModeLabel}估算，不代表 Claude 的实际出口。`) : null,
    );
  }
  const v = verdictOf(result, region);
  const ip = claudeTrace.ip || "";
  const org = claudeTrace.org || (claudeTrace.asn ? `AS${claudeTrace.asn}` : "");
  const label = countryLabel(claudeTrace.country, claudeTrace.countryName) || "未知地区";
  return h(
    "section",
    { class: `hero ${v.tone}`, style: "--i:0" },
    h("div", { class: "hero-top" }, h("span", { class: "eyebrow" }, "Claude 真实出口"), h("span", { class: "chip" }, result.exitModeLabel)),
    h("h1", { class: "verdict" }, h("i", { class: "pulse", "aria-hidden": "true" }), v.text),
    h(
      "div",
      { class: "where" },
      h("strong", {}, label.replace(/\s*\([A-Z]{2}\)$/, "")),
      h("span", { class: "tag" }, claudeTrace.country || "--"),
      claudeTrace.warp === "on" ? h("span", { class: "tag" }, "WARP") : null,
    ),
    routeLine(v.tone, claudeTrace.colo || "节点"),
    h(
      "div",
      { class: "ipline" },
      h("code", {}, masked ? maskIp(ip) : ip),
      h("button", { class: "link", type: "button", onclick: () => ((masked = !masked), render()) }, masked ? "显示 IP" : "隐藏 IP"),
      org ? h("span", { class: "org", title: org }, org) : null,
    ),
  );
}

function gauge(title, part, i) {
  const tone = part.riskLevel === "high" ? "err" : part.riskLevel === "medium" ? "warn" : "ok";
  const r = 22;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0.02, Math.min(1, part.riskScore / 100)) * c;
  return h(
    "div",
    { class: `gauge ${tone}`, style: `--i:${i}`, title: part.summary || "" },
    svg(
      "svg",
      { viewBox: "0 0 56 56", width: "56", height: "56", "aria-hidden": "true" },
      svg("circle", { cx: "28", cy: "28", r: String(r), class: "track" }),
      svg("circle", { cx: "28", cy: "28", r: String(r), class: "bar", "stroke-dasharray": `${filled} ${c}`, transform: "rotate(-90 28 28)" }),
    ),
    h("b", { class: "num" }, String(part.riskScore)),
    h("div", { class: "gauge-text" }, h("span", {}, title), h("em", {}, LEVEL_LABEL[part.riskLevel] || "")),
  );
}

function todoBlock() {
  const order = { err: 0, warn: 1, info: 2 };
  const fixes = [...last.result.fixes].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3)).slice(0, 4);
  const item = last.result.network.items.find((x) => x.id === "webrtc_leak");
  const policy = last.policy;
  const fixedByUs = policy?.value === "disable_non_proxied_udp" && policy.levelOfControl === "controlled_by_this_extension";
  const lockedByOther = policy?.levelOfControl === "controlled_by_other_extensions";
  const canFix = !fixedByUs && !lockedByOther && (item?.status === "err" || item?.status === "warn");

  const rows = fixes.map((f, idx) =>
    h(
      "li",
      { class: f.severity },
      h("span", { class: "idx" }, String(idx + 1)),
      h(
        "div",
        {},
        h("b", {}, f.title),
        h("p", {}, safe(f.body)),
        canFix && /WebRTC/.test(f.title)
          ? h("button", { class: "btn btn-primary btn-sm", type: "button", onclick: fixWebRTC }, "一键修复 WebRTC")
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
          {},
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
    { class: "block", style: "--i:3" },
    h("h2", {}, fixes.length ? `待处理 ${fixes.length} 项` : "WebRTC"),
    h("ol", { class: "todo" }, rows),
  );
}

function hostsBlock() {
  if (!last.targets.length) return null;
  const max = Math.max(600, ...last.targets.map((t) => t.rttMs || 0));
  return h(
    "section",
    { class: "block", style: "--i:4" },
    h("h2", {}, "Anthropic 域名", h("span", {}, "状态码 · 延迟")),
    h(
      "ul",
      { class: "hosts" },
      last.targets.map((t) => {
        const tone = VERDICT_TONE[t.verdict] || "info";
        return h(
          "li",
          { class: tone, title: VERDICT_LABEL[t.verdict] || "" },
          h("span", { class: "host" }, t.host),
          h("span", { class: "meter" }, h("i", { style: `width:${t.rttMs ? Math.max(4, (t.rttMs / max) * 100) : 100}%` })),
          h("code", { class: "code" }, t.status != null ? String(t.status) : t.error || "—"),
          h("code", { class: "rtt" }, t.rttMs != null ? `${t.rttMs}ms` : ""),
        );
      }),
    ),
    last.targets.some((t) => t.verdict === "suspect")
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
      h("span", { class: `count ${hits ? "hit" : ""}` }, hits ? `${hits} 项命中` : "全部通过", h("i", { class: "chev", "aria-hidden": "true" })),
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
  const { result, at } = last;
  $("app").setAttribute("aria-busy", "false");
  $("app").replaceChildren(
    hero(),
    h("section", { class: "gauges" }, gauge("网络与代理", result.network, 1), gauge("本地指纹", result.local, 2)),
    todoBlock(),
    hostsBlock(),
    itemsBlock("网络检测项", result.network.items, 5),
    itemsBlock("本地指纹项", result.local.items, 6),
    h("p", { class: "stamp" }, `检测于 ${at.toLocaleTimeString("zh-CN", { hour12: false })}`),
  );
}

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

$("rescan").addEventListener("click", scan);
$("grant").addEventListener("click", async () => {
  if (await ext.permissions.request({ origins: HOST_ORIGINS })) scan();
});
initSettings();
scan();
