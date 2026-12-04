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
