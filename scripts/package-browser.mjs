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

export const FIREFOX_GECKO_SETTINGS = {
  id: "claudecheck@gm365",
  strict_min_version: "142.0",
  data_collection_permissions: {
    required: ["none"],
  },
};

/** Chromium MV3 manifest → Firefox MV3：service_worker 改为 background.scripts，并注入 gecko 设置。 */
export function buildFirefoxManifest(manifest) {
  const next = structuredClone(manifest);
  next.background = {
    scripts: [next.background?.service_worker || "src/background.js"],
    type: next.background?.type || "module",
  };
  delete next.minimum_chrome_version;
  next.browser_specific_settings = {
    ...(next.browser_specific_settings || {}),
    gecko: structuredClone(FIREFOX_GECKO_SETTINGS),
  };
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
  zipStage(manifest, path.join(dist, `claudecheck-chromium-v${manifest.version}.zip`));
  zipStage(buildFirefoxManifest(manifest), path.join(dist, `claudecheck-firefox-v${manifest.version}.zip`));
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main();
}
