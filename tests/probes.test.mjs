import assert from "node:assert/strict";
import test from "node:test";

import { classifyResponse, fetchTrace, mergeTraceMeta, parseTrace, probeTargets, TRACE_URL } from "../browser/src/lib/probes.js";

const TRACE = `fl=447f214
h=claude.ai
ip=203.0.113.7
ts=1796357249.000
colo=LAX
http=http/2
loc=US
tls=TLSv1.3
warp=off
gateway=off`;

test("parseTrace keeps engine fields and adds warp / http / tls", () => {
  const t = parseTrace(TRACE);
  assert.equal(t.ok, true);
  assert.equal(t.ip, "203.0.113.7");
  assert.equal(t.country, "US");
  assert.equal(t.colo, "LAX");
  assert.equal(t.warp, "off");
  assert.equal(t.http, "http/2");
  assert.equal(t.isClaudeVerified, true);
  assert.equal(parseTrace("garbage"), null);
});

test("fetchTrace hits claude.ai trace without cookies and maps failures", async () => {
  let seen;
  const ok = await fetchTrace({
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return new Response(TRACE, { status: 200 });
    },
  });
  assert.equal(seen.url, TRACE_URL);
  assert.equal(seen.init.credentials, "omit");
  assert.equal(seen.init.cache, "no-store");
  assert.equal(ok.country, "US");

  const http = await fetchTrace({ fetchImpl: async () => new Response("", { status: 403 }) });
  assert.deepEqual(http, { ok: false, error: "http_403" });

  const net = await fetchTrace({ fetchImpl: async () => Promise.reject(new TypeError("Failed to fetch")) });
  assert.deepEqual(net, { ok: false, error: "network" });

  const slow = await fetchTrace({
    timeoutMs: 20,
    fetchImpl: (_url, init) =>
      new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("x", "AbortError")))),
  });
  assert.deepEqual(slow, { ok: false, error: "timeout" });
});

test("classifyResponse only calls a block on explicit region redirect; 403 stays suspect", () => {
  assert.equal(classifyResponse({ status: 200, url: "https://claude.ai/app-unavailable-in-region" }), "blocked");
  assert.equal(classifyResponse({ status: 403, url: "https://api.anthropic.com/" }), "suspect");
  assert.equal(classifyResponse({ status: 404, url: "https://api.anthropic.com/" }), "reachable");
  assert.equal(classifyResponse({ status: 502 }), "server_error");
});

test("probeTargets reports real status codes and keeps engine-compatible ok flag", async () => {
  const byHost = {
    "claude.ai": () => Object.assign(new Response("", { status: 200 }), {}),
    "api.anthropic.com": () => new Response("", { status: 403 }),
    "www.anthropic.com": () => Promise.reject(new TypeError("Failed to fetch")),
  };
  const res = await probeTargets({
    fetchImpl: async (url, init) => {
      assert.equal(init.redirect, "follow");
      return byHost[new URL(url).hostname]();
    },
  });
  const map = Object.fromEntries(res.map((r) => [r.host, r]));
  assert.equal(map["claude.ai"].ok, true);
  assert.equal(map["claude.ai"].status, 200);
  assert.ok(Number.isInteger(map["claude.ai"].rttMs) && map["claude.ai"].rttMs >= 1);
  assert.equal(map["api.anthropic.com"].verdict, "suspect");
  assert.equal(map["www.anthropic.com"].ok, false);
  assert.equal(map["www.anthropic.com"].verdict, "network");
});

test("mergeTraceMeta keeps trace country and fills ASN / flags from IP metadata", () => {
  const merged = mergeTraceMeta(parseTrace(TRACE), { country: "CA", asn: 7922, org: "Comcast", asnType: "isp", isDatacenter: false });
  assert.equal(merged.country, "US");
  assert.equal(merged.asn, 7922);
  assert.equal(merged.isDatacenter, false);
  assert.equal(mergeTraceMeta(parseTrace(TRACE), null).asn, null);
});
