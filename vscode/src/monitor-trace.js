// 巡检用的最小探测：按 Claude Code 的代理规则只读一次 claude.ai/cdn-cgi/trace。
import { parseTrace, TRACE_URL } from "../shared/lib/probes.js";
import { httpsGet } from "./net.js";
import { resolveProxy } from "./proxy.js";

export async function fetchTraceVia(env, { get = httpsGet } = {}) {
  const proxy = resolveProxy(env);
  const res = await get(TRACE_URL, { proxy: proxy.supported ? proxy : { ...proxy, mode: "direct" }, timeoutMs: 6000 });
  if (!res.ok) return { ok: false, error: res.error };
  if (res.status !== 200) return { ok: false, error: `http_${res.status}` };
  return parseTrace(res.body) || { ok: false, error: "parse" };
}
