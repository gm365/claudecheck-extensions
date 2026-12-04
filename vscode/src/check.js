// 检测编排：按 Claude Code 的实际路由（代理 / 直连）发探测请求，复用浏览器插件同一套引擎计分。
// 网络与 IP 归属查询都可注入，便于单测；不读取、不传输任何 API Key。
import { CLAUDE_TARGETS, countryLabel, evaluateCheck, lookupIpMetadata, parseEdnsGeo, timezoneOffsetMinutes } from "../shared/vendor/env-check.js";
import { classifyResponse, mergeTraceMeta, parseTrace, TRACE_URL } from "../shared/lib/probes.js";
import { httpsGet } from "./net.js";
import { baseUrlInfo, resolveProxy } from "./proxy.js";

export const GENERIC_EXIT_URL = "https://get.geojs.io/v1/ip/geo.json";
const LOCAL_IDS = new Set(["system_timezone", "timezone_offset"]);
const LEVEL = (score, mid, high) => (score >= high ? "high" : score >= mid ? "medium" : "low");

function randomHex(n) {
  let s = "";
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

function parseJson(res) {
  if (!res?.ok || res.status !== 200) return null;
  try {
    return JSON.parse(res.body);
  } catch {
    return null;
  }
}

export function parseGenericExit(res) {
  const d = parseJson(res);
  if (!d?.ip) return null;
  return {
    ok: true,
    ip: String(d.ip),
    country: String(d.country_code || "").toUpperCase(),
    countryName: String(d.country || ""),
    city: String(d.city || ""),
    timezone: String(d.timezone || ""),
    asn: typeof d.asn === "number" ? d.asn : null,
    org: String(d.organization_name || ""),
  };
}

export function parseDnsProbe(res) {
  const d = parseJson(res);
  if (!d?.dns?.ip) return { ok: false, servers: [] };
  const geo = parseEdnsGeo(d.dns.geo);
  return { ok: true, source: "edns.ip-api.com", servers: [{ ip: String(d.dns.ip), country: geo.country, countryName: geo.countryName, asn: "", org: geo.org }] };
}

export function mapTarget(target, res) {
  if (res.ok) {
    return { ...target, ok: true, rttMs: res.ms, status: res.status, finalUrl: res.location || target.url, verdict: classifyResponse({ status: res.status, url: res.location }) };
  }
  const verdict = res.error === "timeout" ? "timeout" : "network";
  return { ...target, ok: false, rttMs: null, status: null, finalUrl: "", verdict, error: verdict === "timeout" ? "超时" : res.error === "proxy" ? "代理拒绝连接" : "无法连接" };
}

/** 引擎文案面向网页 / 浏览器，终端场景换成对应说法 */
function terminalWording(item) {
  if (item.id === "split_routing") return "对比 Claude 出口与普通海外出口：两者不同说明 Claude 走了独立分流。";
  return String(item.detail).replace("接管浏览器流量", "接管 Claude Code 的流量");
}

/** Claude Code 进程看到的本机时区：settings.json 里设了 TZ 就以它为准 */
export function localSignals(env, systemTz = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const timezone = env.TZ || systemTz || "";
  const offset = timezoneOffsetMinutes(timezone);
  const lang = (env.LC_ALL || env.LANG || "").split(".")[0].replace("_", "-");
  return {
    timezone,
    timezoneOffset: offset == null ? new Date().getTimezoneOffset() : -offset,
    intlLocale: lang,
    languages: lang ? [lang] : [],
    ua: "",
    brands: [],
    model: "",
    platform: process.platform,
    isMac: process.platform === "darwin",
    vendorFonts: [],
    commonCnFonts: [],
  };
}

const LAYER_LABEL = { shell: "终端环境变量", user: "~/.claude/settings.json", project: ".claude/settings.json", local: ".claude/settings.local.json" };

/** Claude Code 专属配置项：代理写法、NO_PROXY、ALL_PROXY、自定义 API 地址 */
export function claudeCodeItems({ proxy, envSource = {}, base, trace, vscodeProxy = "" }) {
  const items = [];
  const fixes = [];
  const where = proxy.key ? LAYER_LABEL[envSource[proxy.key]] || "环境变量" : "";
  {
    let score = 0;
    let status = "ok";
    let value;
    let detail;
    if (!proxy.raw) {
      status = "info";
      value = proxy.allProxyIgnored ? "只设置了 ALL_PROXY" : "未设置代理 · 直连";
      detail = proxy.allProxyIgnored
        ? "Claude Code 不读取 ALL_PROXY，只认 HTTPS_PROXY / HTTP_PROXY，它的请求会直连出去。"
        : "Claude Code 没有配置 HTTPS_PROXY，请求直连出去；只有代理客户端开启 TUN / 增强模式接管时才会经过代理。";
      if (proxy.allProxyIgnored) {
        score = 10;
        status = "warn";
        fixes.push({ severity: "warn", title: "改用 HTTPS_PROXY 配置代理", body: "Claude Code 不读取 ALL_PROXY。在 ~/.claude/settings.json 的 env 里写 HTTPS_PROXY=http://127.0.0.1:<端口>（必须是 HTTP 代理端口，不能是 SOCKS）。" });
      } else if (!trace?.ok) {
        fixes.push({ severity: "err", title: "给 Claude Code 配置 HTTP 代理", body: "直连读不到 claude.ai 出口。在 ~/.claude/settings.json 的 env 里写 HTTPS_PROXY=http://127.0.0.1:<端口>，或开启代理客户端的 TUN / 增强模式。" });
      }
    } else if (!proxy.supported) {
      score = 20;
      status = "err";
      value = `${proxy.key}=${proxy.display}（不支持）`;
      detail = `Claude Code 不支持 ${proxy.scheme === "invalid" ? "这个代理写法" : `${proxy.scheme.toUpperCase()} 代理`}，请求会一直失败重试。配置来源：${where}。`;
      fixes.push({ severity: "err", title: "把代理改成 HTTP 代理端口", body: `Claude Code 只支持 http:// 或 https:// 代理。把 ${proxy.key} 改为代理客户端的 HTTP 端口，例如 http://127.0.0.1:7890（配置位置：${where}）。` });
    } else if (proxy.bypassed) {
      score = 15;
      status = "err";
      value = `NO_PROXY 绕过了 api.anthropic.com`;
      detail = `已设置 ${proxy.key}=${proxy.display}，但 NO_PROXY（${proxy.noProxy}）命中了 Anthropic 域名，这部分请求会直连。`;
      fixes.push({ severity: "err", title: "从 NO_PROXY 移除 Anthropic 域名", body: "从 NO_PROXY / no_proxy 中删掉 anthropic.com、claude.ai 或 *，让 Claude Code 的请求经过代理。" });
    } else if (!trace?.ok && ["proxy", "network", "timeout"].includes(trace?.error)) {
      score = 20;
      status = "err";
      value = `${proxy.key}=${proxy.display}（无法连接）`;
      detail = `经这个代理访问 claude.ai ${trace.error === "timeout" ? "超时" : "失败"}，Claude Code 的请求同样发不出去。配置来源：${where}。`;
      fixes.push({ severity: "err", title: "确认代理客户端在运行、端口正确", body: `${proxy.key} 指向 ${proxy.display}，但连接失败。打开代理客户端确认 HTTP 代理端口；端口变了就同步修改 ${where} 里的 ${proxy.key}。` });
    } else {
      value = `${proxy.key}=${proxy.display}`;
      detail = `Claude Code 的请求经这个代理发出，本次检测走的是同一条路径。配置来源：${where}。`;
    }
    items.push({ id: "code_proxy", title: "Claude Code 代理", weight: 20, score, status, value, detail });
  }
  if (vscodeProxy && proxy.raw && !vscodeProxy.includes(proxy.host)) {
    items.push({ id: "code_vscode_proxy", title: "VS Code 代理设置", weight: 0, score: 0, status: "info", value: vscodeProxy.replace(/\/\/[^@/]*@/, "//"), detail: "VS Code 的 http.proxy 与 Claude Code 使用的代理不同。Claude Code 不读这个设置，以上方的代理为准。" });
  }
  if (base.set && !base.official) {
    items.push({ id: "code_base_url", title: "自定义 API 地址", weight: 0, score: 0, status: "info", value: base.host, detail: "ANTHROPIC_BASE_URL 指向非官方地址。本检测只针对官方 api.anthropic.com 链路，不评估这个地址。" });
  }
  return { items, fixes };
}

function languageItem(env) {
  const raw = env.LC_ALL || env.LANG || "";
  const cn = /zh[_-]CN/i.test(raw);
  return {
    id: "code_lang",
    title: "终端语言环境",
    weight: 5,
    score: cn ? 5 : 0,
    status: !raw ? "info" : cn ? "warn" : "ok",
    value: raw || "未设置",
    detail: cn ? "LANG / LC_ALL 带有 zh_CN 标识，部分命令行工具会把它带进请求或日志。" : "终端语言环境未带中国大陆标识。",
  };
}

/**
 * @param {{ env: Record<string,string>, envSource?: Record<string,string>, vscodeProxy?: string,
 *           get?: typeof httpsGet, lookup?: typeof lookupIpMetadata, systemTz?: string, now?: () => number }} opts
 */
export async function runCheck({ env, envSource = {}, vscodeProxy = "", get = httpsGet, lookup = lookupIpMetadata, systemTz, now = Date.now }) {
  const proxy = resolveProxy(env);
  // 不支持的代理写法下 Claude Code 会直接失败；仍按直连测一次，给出「修好之后」的参考
  const opts = { proxy: proxy.supported ? proxy : { ...proxy, mode: "direct" } };
  const [traceRes, genericRes, dnsRes, ...targetRes] = await Promise.all([
    get(TRACE_URL, opts),
    get(GENERIC_EXIT_URL, opts),
    get(`https://${randomHex(32)}.edns.ip-api.com/json`, opts),
    ...CLAUDE_TARGETS.map((t) => get(t.url, opts)),
  ]);
  const parsed = traceRes.ok && traceRes.status === 200 ? parseTrace(traceRes.body) : null;
  const trace = parsed || { ok: false, error: traceRes.ok ? `http_${traceRes.status}` : traceRes.error };
  const meta = parsed?.ip ? await lookup(parsed.ip, 3500).catch(() => null) : null;
  const claudeTrace = parsed ? mergeTraceMeta(parsed, meta) : null;
  const overseas = parseGenericExit(genericRes);
  const dns = parseDnsProbe(dnsRes);
  const targets = CLAUDE_TARGETS.map((t, i) => mapTarget(t, targetRes[i]));
  const local = localSignals(env, systemTz);

  const signals = { overseas, claudeTrace, webrtc: null, dns, claude: targets };
  const net = evaluateCheck({ ...signals, local: null });
  const full = evaluateCheck({ ...signals, local });
  const code = claudeCodeItems({ proxy, envSource, base: baseUrlInfo(env), trace, vscodeProxy });

  // WebRTC 只存在于浏览器，终端链路不适用
  const networkItems = [
    ...code.items,
    ...net.network.items.filter((x) => x.id !== "webrtc_leak").map((x) => ({ ...x, detail: terminalWording(x) })),
  ];
  const localItems = [...full.local.items.filter((x) => LOCAL_IDS.has(x.id)), languageItem(env)];
  const tzItem = localItems.find((x) => x.id === "system_timezone");
  const localFixes =
    tzItem && tzItem.score > 0 && full.activeNet?.timezone
      ? [{ severity: tzItem.status === "err" ? "err" : "warn", title: "让 Claude Code 使用出口时区", body: `本机时区 ${local.timezone} 与出口 ${countryLabel(full.activeNet.country)}（${full.activeNet.timezone}）不一致。可在 ~/.claude/settings.json 的 env 里写 "TZ": "${full.activeNet.timezone}"，只影响 Claude Code。` }]
      : [];

  const networkScore = Math.min(100, networkItems.reduce((s, x) => s + x.score, 0));
  const localScore = Math.min(100, localItems.reduce((s, x) => s + x.score, 0));
  const order = { err: 0, warn: 1, info: 2 };
  return {
    at: now(),
    proxy: { key: proxy.key, display: proxy.display, mode: opts.proxy.mode, supported: proxy.supported, bypassed: proxy.bypassed },
    trace,
    claudeTrace,
    activeNet: full.activeNet,
    exitMode: full.exitMode,
    exitModeLabel: full.exitModeLabel,
    targets,
    network: { riskScore: networkScore, riskLevel: LEVEL(networkScore, 18, 50), items: networkItems },
    local: { riskScore: localScore, riskLevel: LEVEL(localScore, 20, 50), items: localItems },
    // 引擎在读不到出口时给的是浏览器场景的建议，终端场景已由 Claude Code 配置项给出对应建议
    fixes: [...code.fixes, ...net.fixes.filter((f) => !/浏览器/.test(`${f.title}${f.body}`)), ...localFixes].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3)),
  };
}
