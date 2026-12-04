import { BLOCKED_COUNTRIES } from "../vendor/env-check.js";

export const ALARM = "claudecheck-monitor";
export const MONITOR_CHOICES = [0, 15, 30, 60];
export const DEFAULT_SETTINGS = { monitorMinutes: 30, notify: false };
export const BADGE_COLORS = { err: "#be123c", warn: "#b45309", idle: "#6f6a64" };

/**
 * 巡检状态机（纯函数）：根据上一次状态与本次 trace 计算新状态、角标与是否告警。
 * - 出口进入受限地区：红色角标 + 告警（仅在刚进入时告警一次）
 * - 出口国家变化：琥珀色角标 + 告警，角标保留到用户打开弹窗确认
 * - trace 失败：灰色「?」，不告警（离线、休眠唤醒时常见，避免打扰）
 */
export function nextMonitorState(prev, trace, now = Date.now()) {
  if (!trace?.ok) {
    const state = { ...(prev || {}), error: trace?.error || "network", checkedAt: now };
    return { state, badge: badgeFor(state), alert: null };
  }
  const country = String(trace.country || "").toUpperCase();
  const blocked = BLOCKED_COUNTRIES.has(country);
  const switched = Boolean(prev?.country) && prev.country !== country;
  // changedFrom 记最初的基线国家：切走再切回基线即视为恢复
  let changedFrom = prev?.changedFrom ?? (switched ? prev.country : null);
  if (changedFrom === country) changedFrom = null;
  const state = { country, colo: trace.colo || "", blocked, changedFrom, error: null, checkedAt: now };

  let alert = null;
  if (blocked && !prev?.blocked) {
    alert = {
      title: "Claude 出口进入受限地区",
      message: `当前出口 ${country}${state.colo ? ` · ${state.colo}` : ""}，登录或使用 Claude 前请先切换节点。`,
    };
  } else if (switched) {
    alert = { title: "Claude 出口已切换", message: `${prev.country} → ${country}${state.colo ? ` · ${state.colo}` : ""}` };
  }
  return { state, badge: badgeFor(state), alert };
}

export function acknowledge(state) {
  return state ? { ...state, changedFrom: null } : state;
}

export function badgeFor(state) {
  if (!state) return { text: "", color: BADGE_COLORS.idle };
  if (state.error) return { text: "?", color: BADGE_COLORS.idle };
  if (state.blocked) return { text: state.country || "!", color: BADGE_COLORS.err };
  if (state.changedFrom) return { text: state.country, color: BADGE_COLORS.warn };
  return { text: "", color: BADGE_COLORS.idle };
}
