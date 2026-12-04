import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { esc, renderReport } from "../vscode/src/report.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const report = {
  at: 0,
  proxy: { key: "HTTPS_PROXY", display: "http://127.0.0.1:7890", mode: "proxy", supported: true, bypassed: false },
  trace: { ok: true },
  claudeTrace: { ok: true, ip: "198.51.100.77", country: "US", colo: "LAX", org: "<script>alert(1)</script>" },
  exitModeLabel: "claude.ai 实测",
  targets: [{ host: "claude.ai", status: 200, rttMs: 100, verdict: "reachable" }],
  network: { riskScore: 8, riskLevel: "low", items: [{ id: "x", title: "T", score: 0, status: "ok", value: "出口 198.51.100.77", detail: "<img src=x onerror=alert(1)>" }] },
  local: { riskScore: 0, riskLevel: "low", items: [] },
  fixes: [],
};

test("report escapes untrusted text and masks IPs by default", () => {
  const html = renderReport(report, { nonce: "abc", cspSource: "vscode-resource:" });
  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.equal(html.includes("<img src=x"), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<span class="m">198\.51\.\*\.\*<\/span>/);
  assert.match(html, /script-src 'nonce-abc'/);
  assert.equal((html.match(/<script nonce="abc">/g) || []).length, 1);
  assert.equal(esc(`"'&`), "&quot;&#39;&amp;");
});

test("idle report has a start button and no auto-run", () => {
  const html = renderReport(null, { nonce: "n" });
  assert.match(html, /id="run"[^>]*>开始检测/);
});

test("extension manifest: no activation network, monitor off by default, neutral brand", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "vscode/package.json"), "utf8"));
  assert.deepEqual(pkg.activationEvents, ["onStartupFinished"]);
  assert.equal(pkg.contributes.configuration.properties["claudecheck.monitor.interval"].default, 0);
  assert.equal(pkg.main, "./src/extension.cjs");
  assert.equal(pkg.homepage, "https://shuita.xyz/check");
  for (const f of ["src/extension.cjs", "src/check.js", "src/report.js", "src/proxy.js", "src/net.js", "README.md", "package.json"]) {
    const text = fs.readFileSync(path.join(root, "vscode", f), "utf8");
    assert.equal(/水獭|tgaicrawl/i.test(text), false, `brand leak in ${f}`);
  }
  // activate() 只恢复状态栏与定时器，不能直接发起检测
  const ext = fs.readFileSync(path.join(root, "vscode/src/extension.cjs"), "utf8");
  const activate = ext.slice(ext.indexOf("function activate"), ext.indexOf("function deactivate"));
  assert.equal(/runCheckCommand\(context\)\s*;?\s*$/m.test(activate.replace(/registerCommand[^\n]*/g, "")), false);
  assert.equal(/\btick\(context\)/.test(activate), false);
});

test("loopback proxy examples are not masked, public IPs are", () => {
  const html = renderReport({ ...report, fixes: [{ severity: "warn", title: "t", body: "写 HTTPS_PROXY=http://127.0.0.1:7890，出口 203.0.113.9" }] }, { nonce: "n" });
  assert.match(html, /<span class="m">写 HTTPS_PROXY=http:\/\/127\.0\.0\.1:7890，出口 203\.0\.\*\.\*<\/span>/);
});

test("marketplace README uses absolute image URLs (vsce drops repository.directory when rewriting)", () => {
  const readme = fs.readFileSync(path.join(root, "vscode/README.md"), "utf8");
  const imgs = [...readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
  assert.ok(imgs.length >= 2);
  for (const u of imgs) {
    assert.match(u, /^https:\/\/raw\.githubusercontent\.com\/gm365\/claudecheck-extensions\/main\/vscode\/images\/[\w-]+\.png$/);
    assert.ok(fs.existsSync(path.join(root, "vscode/images", path.basename(u))), `missing ${u}`);
  }
});
