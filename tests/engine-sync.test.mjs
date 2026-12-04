import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { UPSTREAM_FILE, VENDOR_FILE, sha256 } from "../scripts/sync-engine.mjs";

test("vendored engine matches the recorded ClaudeCheck upstream hash (no in-place edits)", () => {
  const meta = JSON.parse(fs.readFileSync(UPSTREAM_FILE, "utf8"));
  assert.equal(meta.repo, "gm365/ClaudeCheck");
  assert.match(meta.commit, /^[0-9a-f]{40}$/);
  assert.equal(sha256(fs.readFileSync(VENDOR_FILE)), meta.sha256, "请改上游 ClaudeCheck 后运行 npm run sync-engine");
});

test("vscode/shared is a byte-identical copy of the browser sources (run npm run sync-vscode)", async () => {
  const { SHARED_FILES, SRC_DIR, DST_DIR } = await import("../scripts/sync-vscode-shared.mjs");
  const path = await import("node:path");
  for (const rel of SHARED_FILES) {
    assert.equal(
      sha256(fs.readFileSync(path.join(DST_DIR, rel))),
      sha256(fs.readFileSync(path.join(SRC_DIR, rel))),
      `vscode/shared/${rel} 与 browser/src/${rel} 不一致，请运行 npm run sync-vscode`,
    );
  }
});
