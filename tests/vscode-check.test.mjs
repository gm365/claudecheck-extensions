import assert from "node:assert/strict";
import test from "node:test";

import { GENERIC_EXIT_URL, runCheck } from "../vscode/src/check.js";
import { fetchTraceVia } from "../vscode/src/monitor-trace.js";
import { renderReport } from "../vscode/src/report.js";

const TRACE = "h=claude.ai\nip=198.51.100.77\ncolo=LAX\nloc=US\nwarp=off\nhttp=http/2\ntls=TLSv1.3";

function fakeGet(overrides = {}) {
  const calls = [];
  const get = async (url, opts) => {
    calls.push({ url, mode: opts.proxy?.mode });
    const host = new URL(url).hostname;
    if (overrides[host]) return overrides[host](url, opts);
    if (url.includes("cdn-cgi/trace")) return { ok: true, status: 200, location: "", body: TRACE, ms: 120 };
    if (url === GENERIC_EXIT_URL) return { ok: true, status: 200, location: "", body: JSON.stringify({ ip: "203.0.113.9", country_code: "HK", timezone: "Asia/Hong_Kong" }), ms: 90 };
    if (host.endsWith("edns.ip-api.com")) return { ok: true, status: 200, location: "", body: JSON.stringify({ dns: { ip: "198.51.100.53", geo: "United States - Cloudflare" } }), ms: 80 };
    if (host === "api.anthropic.com") return { ok: true, status: 404, location: "", body: "", ms: 300 };
    return { ok: true, status: 200, location: "", body: "", ms: 200 };
  };
  return { get, calls };
}
const lookup = async () => ({ country: "US", timezone: "America/Los_Angeles", asn: 7922, org: "Comcast Cable Communications", asnType: "isp", isDatacenter: false, isVpn: false, isProxy: false, isTor: false, isAbuser: false });

test("all probes follow the Claude Code route (proxy) and the report scores like the browser engine", async () => {
  const { get, calls } = fakeGet();
  const r = await runCheck({ env: { HTTPS_PROXY: "http://127.0.0.1:7890", LANG: "en_US.UTF-8" }, envSource: { HTTPS_PROXY: "user" }, get, lookup, systemTz: "America/Los_Angeles", now: () => 1 });
  assert.ok(calls.length >= 6 && calls.every((c) => c.mode === "proxy"));
  assert.equal(r.claudeTrace.country, "US");
  assert.equal(r.exitMode, "claude_trace");
  assert.equal(r.network.items.some((x) => x.id === "webrtc_leak"), false, "WebRTC 不适用于终端");
  const proxyItem = r.network.items.find((x) => x.id === "code_proxy");
  assert.equal(proxyItem.status, "ok");
  assert.match(proxyItem.detail, /~\/\.claude\/settings\.json/);
  assert.equal(r.network.riskLevel, "low");
  assert.equal(r.local.riskScore, 0);
  assert.deepEqual(r.targets.map((t) => t.status), [200, 404, 200]);
});

test("SOCKS proxy: flagged as Claude Code failure, probes fall back to direct", async () => {
  const { get, calls } = fakeGet();
  const r = await runCheck({ env: { HTTPS_PROXY: "socks5://127.0.0.1:1080" }, get, lookup, systemTz: "America/Los_Angeles" });
  assert.ok(calls.every((c) => c.mode === "direct"));
  const item = r.network.items.find((x) => x.id === "code_proxy");
  assert.equal(item.status, "err");
  assert.ok(r.fixes[0].title.includes("HTTP 代理"));
});

test("trace unreachable without proxy: asks to configure HTTPS_PROXY; timezone fix targets Claude Code only", async () => {
  const { get } = fakeGet({ "claude.ai": async (url) => (url.includes("trace") ? { ok: false, error: "timeout", detail: "", ms: 6000 } : { ok: true, status: 200, location: "", body: "", ms: 1 }) });
  const r = await runCheck({ env: {}, get, lookup, systemTz: "Asia/Shanghai" });
  assert.equal(r.claudeTrace, null);
  assert.ok(r.fixes.some((f) => f.title === "给 Claude Code 配置 HTTP 代理"));
  const html = renderReport(r, { nonce: "n" });
  assert.match(html, /读不到 Claude 出口/);
});

test("timezone mismatch suggests TZ in settings.json env; settings TZ wins over system tz", async () => {
  const { get } = fakeGet();
  const bad = await runCheck({ env: {}, get, lookup, systemTz: "Asia/Shanghai" });
  assert.ok(bad.fixes.some((f) => /"TZ": "America\/Los_Angeles"/.test(f.body)));
  const fixed = await runCheck({ env: { TZ: "America/Los_Angeles" }, get, lookup, systemTz: "Asia/Shanghai" });
  assert.equal(fixed.local.items.find((x) => x.id === "system_timezone").score, 0);
});

test("region block redirect is classified as blocked", async () => {
  const { get } = fakeGet({ "claude.ai": async (url) => (url.includes("trace") ? { ok: true, status: 200, location: "", body: TRACE, ms: 1 } : { ok: true, status: 302, location: "https://claude.ai/app-unavailable-in-region", body: "", ms: 1 }) });
  const r = await runCheck({ env: {}, get, lookup, systemTz: "America/Los_Angeles" });
  assert.equal(r.targets.find((t) => t.host === "claude.ai").verdict, "blocked");
});

test("monitor trace uses the same proxy route", async () => {
  const { get, calls } = fakeGet();
  const t = await fetchTraceVia({ HTTPS_PROXY: "http://127.0.0.1:7890" }, { get });
  assert.equal(t.country, "US");
  assert.equal(calls[0].mode, "proxy");
});

test("proxy configured but unreachable: Claude Code proxy item is an error, no browser-only advice", async () => {
  const dead = async () => ({ ok: false, error: "proxy", detail: "ECONNREFUSED", ms: 2 });
  const r = await runCheck({ env: { HTTPS_PROXY: "http://127.0.0.1:1" }, get: dead, lookup, systemTz: "America/Los_Angeles" });
  const item = r.network.items.find((x) => x.id === "code_proxy");
  assert.equal(item.status, "err");
  assert.match(item.value, /无法连接/);
  assert.equal(r.fixes[0].title, "确认代理客户端在运行、端口正确");
  assert.equal(r.fixes.some((f) => /浏览器/.test(f.title + f.body)), false);
});
