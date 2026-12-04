import assert from "node:assert/strict";
import test from "node:test";

import { acknowledge, BADGE_COLORS, badgeFor, nextMonitorState } from "../browser/src/lib/monitor.js";

const trace = (country, colo = "NRT") => ({ ok: true, country, colo });

test("first healthy check: no badge, no alert", () => {
  const r = nextMonitorState(undefined, trace("JP"), 1);
  assert.deepEqual(r.badge, { text: "", color: BADGE_COLORS.idle });
  assert.equal(r.alert, null);
  assert.equal(r.state.country, "JP");
});

test("entering a restricted region: red badge and a single alert", () => {
  const first = nextMonitorState({ country: "JP", blocked: false }, trace("HK", "HKG"), 2);
  assert.deepEqual(first.badge, { text: "HK", color: BADGE_COLORS.err });
  assert.match(first.alert.title, /受限地区/);
  const again = nextMonitorState(first.state, trace("HK", "HKG"), 3);
  assert.equal(again.alert, null);
  assert.equal(again.badge.color, BADGE_COLORS.err);
});

test("country switch: amber badge until acknowledged, alert once", () => {
  const sw = nextMonitorState({ country: "JP", blocked: false }, trace("US", "LAX"), 2);
  assert.deepEqual(sw.badge, { text: "US", color: BADGE_COLORS.warn });
  assert.match(sw.alert.message, /JP → US/);
  const stay = nextMonitorState(sw.state, trace("US", "LAX"), 3);
  assert.equal(stay.alert, null);
  assert.equal(stay.badge.color, BADGE_COLORS.warn);
  assert.deepEqual(badgeFor(acknowledge(stay.state)), { text: "", color: BADGE_COLORS.idle });
  const back = nextMonitorState(stay.state, trace("JP"), 4);
  assert.equal(back.state.changedFrom, null);
  assert.equal(back.badge.text, "");
  const hop = nextMonitorState(sw.state, trace("SG", "SIN"), 5);
  assert.equal(hop.state.changedFrom, "JP");
  assert.match(hop.alert.message, /US → SG/);
});

test("trace failure: grey ? badge, keeps last country, no alert", () => {
  const r = nextMonitorState({ country: "JP", blocked: false }, { ok: false, error: "timeout" }, 5);
  assert.deepEqual(r.badge, { text: "?", color: BADGE_COLORS.idle });
  assert.equal(r.state.country, "JP");
  assert.equal(r.alert, null);
  const recovered = nextMonitorState(r.state, trace("JP"), 6);
  assert.deepEqual(recovered.badge, { text: "", color: BADGE_COLORS.idle });
});
