#!/usr/bin/env node
// 从 gm365/ClaudeCheck 同步检测引擎（单一上游），禁止在本仓库就地修改 vendored 文件。
// 用法：node scripts/sync-engine.mjs [ClaudeCheck 本地路径，默认 ../ClaudeCheck]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const VENDOR_FILE = path.join(root, "browser/src/vendor/env-check.js");
export const UPSTREAM_FILE = path.join(root, "browser/src/vendor/UPSTREAM.json");

export function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function main() {
  const upstreamRoot = path.resolve(process.argv[2] || path.join(root, "../ClaudeCheck"));
  const src = path.join(upstreamRoot, "src/lib/env-check.js");
  const git = (...args) => execFileSync("git", ["-C", upstreamRoot, ...args], { encoding: "utf8" }).trim();
  if (git("status", "--porcelain", "--", "src/lib/env-check.js")) {
    throw new Error("上游 env-check.js 有未提交改动，请先在 ClaudeCheck 提交后再同步");
  }
  const buf = fs.readFileSync(src);
  fs.copyFileSync(src, VENDOR_FILE);
  const meta = {
    repo: "gm365/ClaudeCheck",
    path: "src/lib/env-check.js",
    commit: git("rev-parse", "HEAD"),
    sha256: sha256(buf),
  };
  fs.writeFileSync(UPSTREAM_FILE, `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`Synced engine @ ${meta.commit.slice(0, 7)} (${meta.sha256.slice(0, 12)})`);
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main();
}
