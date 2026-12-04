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
const dot = (tone) => h("i", { class: `dot ${tone}`, "aria-hidden": "true" });

async function scan() {
  if (scanning) return;
  scanning = true;
  $("rescan").disabled = true;
  $("rescan").textContent = "检测中…";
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
    $("rescan").textContent = "重新检测";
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

function exitCard() {
  const { trace, claudeTrace, result } = last;
  const region = result.network.items.find((x) => x.id === "overseas_region");
  if (!claudeTrace) {
    return h(
      "section",
      { class: "card exit err" },
      h("div", { class: "label" }, "Claude 真实出口", h("span", { class: "chip" }, "未获取")),
      h("p", { class: "detail" }, TRACE_ERROR[trace.error] || `claude.ai 返回异常（${trace.error}）。`),
      result.activeNet ? h("p", { class: "hint" }, `下方评分暂用${result.exitModeLabel}估算，不代表 Claude 实际出口。`) : null,
    );
  }
  const ip = claudeTrace.ip || "";
  const meta = [
    claudeTrace.org || (claudeTrace.asn ? `AS${claudeTrace.asn}` : ""),
    claudeTrace.warp === "on" && "WARP 开启",
  ].filter(Boolean);
  return h(
    "section",
    { class: `card exit ${region?.status || "info"}` },
    h("div", { class: "label" }, "Claude 真实出口", h("span", { class: "chip" }, result.exitModeLabel)),
    h(
      "div",
      { class: "exit-main" },
      h("strong", {}, countryLabel(claudeTrace.country, claudeTrace.countryName) || "未知地区"),
      claudeTrace.colo ? h("span", { class: "code" }, claudeTrace.colo) : null,
    ),
    h(
      "div",
      { class: "ip" },
      h("code", {}, masked ? maskIp(ip) : ip),
      h("button", { class: "link", type: "button", onclick: () => ((masked = !masked), render()) }, masked ? "显示" : "隐藏"),
    ),
    meta.length ? h("p", { class: "hint" }, meta.join(" · ")) : null,
    region ? h("p", { class: "detail" }, safe(region.detail)) : null,
  );
}

function scoreTile(title, part) {
  const tone = part.riskLevel === "high" ? "err" : part.riskLevel === "medium" ? "warn" : "ok";
  return h(
    "div",
    { class: `score ${tone}` },
    h("span", {}, title),
    h("strong", {}, String(part.riskScore), h("small", {}, " /100")),
    h("em", {}, LEVEL_LABEL[part.riskLevel] || ""),
  );
}

function fixesCard() {
  const order = { err: 0, warn: 1, info: 2 };
  const fixes = [...last.result.fixes].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3)).slice(0, 3);
  if (!fixes.length) return null;
  return h(
    "section",
    { class: "card" },
    h("div", { class: "label" }, "优先处理"),
    h(
      "ol",
      { class: "fixes" },
      fixes.map((f) => h("li", {}, dot(f.severity), h("div", {}, h("b", {}, f.title), h("p", {}, safe(f.body))))),
    ),
  );
}

function hostsCard() {
  if (!last.targets.length) return null;
  return h(
    "section",
    { class: "card" },
    h("div", { class: "label" }, "Anthropic 域名真实状态"),
    h(
      "ul",
      { class: "hosts" },
      last.targets.map((t) =>
        h(
          "li",
          {},
          dot(VERDICT_TONE[t.verdict] || "info"),
          h("span", { class: "host" }, t.host),
          h("span", { class: "status" }, t.status != null ? String(t.status) : "—"),
          h("span", { class: "rtt" }, t.rttMs != null ? `${t.rttMs} ms` : ""),
          h("span", { class: "verdict" }, VERDICT_LABEL[t.verdict] || ""),
        ),
      ),
    ),
    last.targets.some((t) => t.verdict === "suspect")
      ? h("p", { class: "hint" }, "403 也可能是 Cloudflare 人机校验，请结合上方出口地区判断。")
      : null,
  );
}

function webrtcCard() {
  const item = last.result.network.items.find((x) => x.id === "webrtc_leak");
  const policy = last.policy;
  const fixedByUs = policy?.value === "disable_non_proxied_udp" && policy.levelOfControl === "controlled_by_this_extension";
  if (fixedByUs) {
    return h(
      "section",
      { class: "card row-card" },
      h("p", {}, dot("ok"), "已由本插件限制 WebRTC 只走代理"),
      h("button", { class: "btn", type: "button", onclick: restoreWebRTC }, "恢复默认"),
    );
  }
  if (!item || (item.status !== "err" && item.status !== "warn")) return null;
  const locked = policy?.levelOfControl === "controlled_by_other_extensions";
  return h(
    "section",
    { class: "card row-card" },
    h("p", {}, dot(item.status), locked ? "WebRTC 策略被其他扩展接管，无法修改" : "限制 WebRTC 只走代理，阻断真实 IP 泄露"),
    locked ? null : h("button", { class: "btn btn-primary", type: "button", onclick: fixWebRTC }, "一键修复"),
  );
}

function itemsBlock(title, items) {
  return h(
    "details",
    { class: "card items" },
    h("summary", {}, title, h("span", { class: "count" }, `${items.filter((x) => x.score > 0).length}/${items.length} 项命中`)),
    h(
      "ul",
      {},
      items.map((it) =>
        h(
          "li",
          {},
          dot(it.status),
          h(
            "div",
            {},
            h("div", { class: "item-head" }, h("b", {}, it.title), h("span", {}, safe(it.value))),
            h("p", {}, safe(it.detail)),
          ),
        ),
      ),
    ),
  );
}

function render() {
  const { result, at } = last;
  $("app").replaceChildren(
    exitCard(),
    h(
      "section",
      { class: "scores" },
      scoreTile("网络与代理", result.network),
      scoreTile("本地指纹", result.local),
    ),
    fixesCard(),
    hostsCard(),
    webrtcCard(),
    itemsBlock("网络检测项", result.network.items),
    itemsBlock("本地指纹项", result.local.items),
    h("p", { class: "hint stamp" }, `检测于 ${at.toLocaleTimeString("zh-CN", { hour12: false })}`),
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
