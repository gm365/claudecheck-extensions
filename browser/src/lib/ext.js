// Chromium 用 chrome.*，Firefox 同时提供 browser.* 与 chrome.*（MV3 均返回 Promise）
export const ext = globalThis.browser ?? globalThis.chrome;

export async function applyBadge(badge) {
  await ext.action.setBadgeBackgroundColor({ color: badge.color });
  await ext.action.setBadgeText({ text: badge.text });
}

export async function getSettings(defaults) {
  const { settings } = await ext.storage.local.get("settings");
  return { ...defaults, ...(settings || {}) };
}
