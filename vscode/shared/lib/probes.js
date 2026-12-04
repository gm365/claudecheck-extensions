import { CLAUDE_TARGETS, parseCloudflareTrace } from "../vendor/env-check.js";

export const TRACE_URL = "https://claude.ai/cdn-cgi/trace";
export const HOST_ORIGINS = ["https://claude.ai/*", "https://api.anthropic.com/*", "https://www.anthropic.com/*"];

function traceFields(text) {
  const map = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return map;
}

/** 在引擎 parseCloudflareTrace 基础上补出 warp / gateway / http / tls 等 trace 原始字段。 */
export function parseTrace(text) {
  const base = parseCloudflareTrace(text);
  if (!base) return null;
  const map = traceFields(text);
  return {
    ...base,
    warp: map.warp || "",
    gateway: map.gateway || "",
    http: map.http || "",
    tls: map.tls || "",
  };
}

async function timedFetch(fetchImpl, url, timeoutMs, init = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { cache: "no-store", credentials: "omit", ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function errorKind(err) {
  return err?.name === "AbortError" ? "timeout" : "network";
}

/**
 * 直接读取 claude.ai/cdn-cgi/trace。插件有 host 权限，不受 CORS 限制，
 * 且请求与用户访问 claude.ai 走同一条代理 / PAC 路由，测到的就是 Claude 的真实出口。
 */
export async function fetchTrace({ fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  try {
    const res = await timedFetch(fetchImpl, TRACE_URL, timeoutMs);
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const parsed = parseTrace(await res.text());
    return parsed || { ok: false, error: "parse" };
  } catch (err) {
    return { ok: false, error: errorKind(err) };
  }
}

/**
 * 按最终状态码 / 跳转地址归类。地区封锁的确切特征仍待受限出口实测（方案 T1），
 * 在此之前 403 只标「疑似」，不直接判定封锁。
 */
export function classifyResponse({ status, url = "" }) {
  if (/unavailable-in-region|app-unavailable/i.test(url)) return "blocked";
  if (status === 403 || status === 451) return "suspect";
  if (status >= 500) return "server_error";
  return "reachable";
}

/** 测 3 个 Anthropic 域名的真实状态码与延迟；ok 字段与网页版口径一致（收到响应即可达）。 */
export async function probeTargets({ fetchImpl = fetch, timeoutMs = 5500, now = () => performance.now() } = {}) {
  const bust = Date.now();
  return Promise.all(
    CLAUDE_TARGETS.map(async (target) => {
      const sep = target.url.includes("?") ? "&" : "?";
      const start = now();
      try {
        const res = await timedFetch(fetchImpl, `${target.url}${sep}_t=${bust}`, timeoutMs, { redirect: "follow" });
        const rttMs = Math.max(1, Math.round(now() - start));
        const finalUrl = String(res.url || "");
        return {
          ...target,
          ok: true,
          rttMs,
          status: res.status,
          finalUrl,
          verdict: classifyResponse({ status: res.status, url: finalUrl }),
        };
      } catch (err) {
        const kind = errorKind(err);
        return {
          ...target,
          ok: false,
          rttMs: null,
          status: null,
          finalUrl: "",
          verdict: kind,
          error: kind === "timeout" ? "超时" : "无法连接",
        };
      }
    }),
  );
}

/** trace 只有国家与 colo，用 IP 元数据补齐 ASN / 机房 / 代理标记（与网页版手动校准的合并口径一致）。 */
export function mergeTraceMeta(trace, meta) {
  if (!meta) return trace;
  return {
    ...trace,
    country: trace.country || meta.country,
    countryName: meta.countryName || trace.countryName,
    city: meta.city || trace.city,
    timezone: meta.timezone || trace.timezone,
    asn: meta.asn ?? trace.asn,
    org: meta.org || trace.org,
    asnType: meta.asnType || trace.asnType,
    isDatacenter: meta.isDatacenter,
    isVpn: meta.isVpn,
    isProxy: meta.isProxy,
    isTor: meta.isTor,
    isAbuser: meta.isAbuser,
  };
}
