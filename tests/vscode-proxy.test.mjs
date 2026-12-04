import assert from "node:assert/strict";
import test from "node:test";

import { baseUrlInfo, ENV_WHITELIST, mergeClaudeEnv, noProxyMatches, resolveProxy } from "../vscode/src/proxy.js";

test("proxy key order follows Claude Code: https_proxy, HTTPS_PROXY, http_proxy, HTTP_PROXY", () => {
  assert.equal(resolveProxy({ HTTP_PROXY: "http://a:1", https_proxy: "http://b:2" }).key, "https_proxy");
  assert.equal(resolveProxy({ HTTP_PROXY: "http://a:1", http_proxy: "http://c:3" }).key, "http_proxy");
  const p = resolveProxy({ HTTPS_PROXY: "127.0.0.1:7890" });
  assert.equal(p.scheme, "http");
  assert.equal(p.port, 7890);
  assert.equal(p.mode, "proxy");
});

test("settings.json env overrides shell, local > project > user; secrets never leave the whitelist", () => {
  const { env, source } = mergeClaudeEnv(
    { HTTPS_PROXY: "http://shell:1", ANTHROPIC_API_KEY: "sk-ant-secret", PATH: "/bin" },
    [
      { name: "user", env: { HTTPS_PROXY: "http://user:2", ANTHROPIC_AUTH_TOKEN: "tok" } },
      { name: "project", env: {} },
      { name: "local", env: { NO_PROXY: "localhost" } },
    ],
  );
  assert.equal(env.HTTPS_PROXY, "http://user:2");
  assert.equal(source.HTTPS_PROXY, "user");
  assert.equal(source.NO_PROXY, "local");
  assert.equal("ANTHROPIC_API_KEY" in env, false);
  assert.equal("ANTHROPIC_AUTH_TOKEN" in env, false);
  assert.equal("PATH" in env, false);
  assert.ok(ENV_WHITELIST.every((k) => !/KEY|TOKEN|SECRET/i.test(k)));
});

test("SOCKS is unsupported, ALL_PROXY alone is ignored, NO_PROXY bypass is detected", () => {
  const socks = resolveProxy({ HTTPS_PROXY: "socks5://127.0.0.1:1080" });
  assert.equal(socks.supported, false);
  assert.equal(socks.mode, "direct");
  const all = resolveProxy({ ALL_PROXY: "socks5://127.0.0.1:1080" });
  assert.equal(all.allProxyIgnored, true);
  assert.equal(all.mode, "direct");
  const bypass = resolveProxy({ HTTPS_PROXY: "http://127.0.0.1:7890", NO_PROXY: "localhost .anthropic.com" });
  assert.equal(bypass.bypassed, true);
  assert.equal(bypass.mode, "direct");
  assert.equal(noProxyMatches("*", "api.anthropic.com"), true);
  assert.equal(noProxyMatches("localhost,127.0.0.1", "api.anthropic.com"), false);
  assert.equal(noProxyMatches("anthropic.com", "api.anthropic.com"), true);
});

test("display strips embedded credentials", () => {
  const p = resolveProxy({ HTTPS_PROXY: "http://alice:p%40ss@proxy.corp:8080" });
  assert.equal(p.display, "http://proxy.corp:8080");
  assert.equal(p.auth, "alice:p@ss");
});

test("ANTHROPIC_BASE_URL: official vs custom", () => {
  assert.equal(baseUrlInfo({}).set, false);
  assert.equal(baseUrlInfo({ ANTHROPIC_BASE_URL: "https://api.anthropic.com" }).official, true);
  const custom = baseUrlInfo({ ANTHROPIC_BASE_URL: "https://relay.example.com/v1" });
  assert.deepEqual([custom.official, custom.host], [false, "relay.example.com"]);
});
