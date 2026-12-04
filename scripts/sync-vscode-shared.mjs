#!/usr/bin/env node
// 把浏览器插件的检测引擎、巡检状态机与 trace 解析复制进 vscode/shared/（vsix 只打包 vscode/ 目录）。
// 相对路径保持一致（lib/*.js → ../vendor/env-check.js），禁止在 vscode/shared/ 里直接修改。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SHARED_FILES = ["vendor/env-check.js", "vendor/UPSTREAM.json", "lib/monitor.js", "lib/probes.js"];
export const SRC_DIR = path.join(root, "browser/src");
export const DST_DIR = path.join(root, "vscode/shared");

function main() {
  for (const rel of SHARED_FILES) {
    const dst = path.join(DST_DIR, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(SRC_DIR, rel), dst);
  }
  console.log(`Synced ${SHARED_FILES.length} files into vscode/shared/`);
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main();
}
