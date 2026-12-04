#!/usr/bin/env node
// 打包 browser/ 为 Chromium（Chrome / Edge）与 Firefox AMO 两个 MV3 ZIP，输出到 dist/。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browserDir = path.join(root, "browser");
export const PACKAGE_ENTRIES = ["manifest.json", "popup.html", "icons", "src"];

/**
 * 源 manifest 同时写 background.service_worker（Chromium）与 background.scripts（Firefox），
 * 方便两边直接载入 browser/ 调试；打包时各删掉对方的字段，商店包保持干净。
 */
export function buildChromiumManifest(manifest) {
  const next = structuredClone(manifest);
  next.background = { service_worker: next.background.service_worker, type: next.background.type || "module" };
  delete next.browser_specific_settings;
  return next;
}

export function buildFirefoxManifest(manifest) {
  const next = structuredClone(manifest);
  next.background = { scripts: next.background.scripts, type: next.background.type || "module" };
  delete next.minimum_chrome_version;
  return next;
}

function zipStage(manifest, outZip) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "claudecheck-pkg-"));
  try {
    fs.writeFileSync(path.join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    for (const entry of PACKAGE_ENTRIES.slice(1)) {
      fs.cpSync(path.join(browserDir, entry), path.join(stage, entry), {
        recursive: true,
        filter: (item) => path.basename(item) !== ".DS_Store",
      });
    }
    fs.rmSync(outZip, { force: true });
    execFileSync("zip", ["-qr", outZip, ...PACKAGE_ENTRIES], { cwd: stage, stdio: "inherit" });
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
  console.log(`Built ${path.relative(root, outZip)} (${fs.statSync(outZip).size} bytes)`);
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(browserDir, "manifest.json"), "utf8"));
  const dist = path.join(root, "dist");
  fs.mkdirSync(dist, { recursive: true });
  zipStage(buildChromiumManifest(manifest), path.join(dist, `claudecheck-chromium-v${manifest.version}.zip`));
  zipStage(buildFirefoxManifest(manifest), path.join(dist, `claudecheck-firefox-v${manifest.version}.zip`));
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main();
}
