import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildChromiumManifest, buildFirefoxManifest } from "../scripts/package-browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "browser/manifest.json"), "utf8"));

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}

test("permissions stay minimal: proxy never requested, privacy / notifications optional", () => {
  assert.deepEqual(manifest.permissions, ["storage", "alarms"]);
  assert.deepEqual(manifest.optional_permissions, ["privacy", "notifications"]);
  assert.deepEqual(manifest.host_permissions, [
    "https://claude.ai/*",
    "https://api.anthropic.com/*",
    "https://www.anthropic.com/*",
  ]);
  const all = JSON.stringify(manifest);
  for (const banned of ["proxy", "<all_urls>", "tabs", "webRequest", "cookies"]) {
    assert.equal(all.includes(`"${banned}"`), false, banned);
  }
  assert.equal("content_scripts" in manifest, false);
  assert.equal("web_accessible_resources" in manifest, false);
  assert.ok(manifest.description.length <= 132, "Chrome Web Store description limit");
});

test("neutral brand: homepage and the only report link point to shuita.xyz/check without parameters", () => {
  assert.equal(manifest.homepage_url, "https://shuita.xyz/check");
  const files = walk(path.join(root, "browser")).filter((f) => /\.(js|html|css|json)$/.test(f));
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    assert.equal(/水獭|tgaicrawl/i.test(text), false, `brand leak in ${f}`);
    for (const m of text.matchAll(/https?:\/\/[^\s"'`)<>]*shuita[^\s"'`)<>]*/gi)) {
      assert.equal(m[0], "https://shuita.xyz/check", `unexpected shuita link in ${f}`);
    }
  }
});

test("popup renders untrusted text via textContent, never innerHTML", () => {
  const popup = fs.readFileSync(path.join(root, "browser/src/popup.js"), "utf8");
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(popup), false);
});

test("source manifest loads unpacked in both engines; store builds keep only their own background key", () => {
  assert.deepEqual(manifest.background, { service_worker: "src/background.js", scripts: ["src/background.js"], type: "module" });
  assert.equal(manifest.browser_specific_settings.gecko.id, "claudecheck@gm365");
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, "142.0");
  const snapshot = JSON.stringify(manifest);
  const cr = buildChromiumManifest(manifest);
  const ff = buildFirefoxManifest(manifest);
  assert.equal(JSON.stringify(manifest), snapshot);
  assert.deepEqual(cr.background, { service_worker: "src/background.js", type: "module" });
  assert.equal("browser_specific_settings" in cr, false);
  assert.deepEqual(ff.background, { scripts: ["src/background.js"], type: "module" });
  assert.equal("minimum_chrome_version" in ff, false);
  assert.deepEqual(ff.browser_specific_settings, manifest.browser_specific_settings);
});
