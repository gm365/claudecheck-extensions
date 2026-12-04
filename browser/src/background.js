import { applyBadge, ext, getSettings } from "./lib/ext.js";
import { ALARM, DEFAULT_SETTINGS, nextMonitorState } from "./lib/monitor.js";
import { fetchTrace } from "./lib/probes.js";

async function schedule() {
  const { monitorMinutes } = await getSettings(DEFAULT_SETTINGS);
  await ext.alarms.clear(ALARM);
  if (monitorMinutes > 0) {
    await ext.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: monitorMinutes });
  }
}

async function notify(alert) {
  const { notify: enabled } = await getSettings(DEFAULT_SETTINGS);
  if (!enabled || !ext.notifications) return;
  if (!(await ext.permissions.contains({ permissions: ["notifications"] }))) return;
  await ext.notifications.create({
    type: "basic",
    iconUrl: ext.runtime.getURL("icons/icon-128.png"),
    title: alert.title,
    message: alert.message,
  });
}

async function tick() {
  if (!(await ext.permissions.contains({ origins: ["https://claude.ai/*"] }))) return;
  const { monitor: prev } = await ext.storage.local.get("monitor");
  const { state, badge, alert } = nextMonitorState(prev, await fetchTrace());
  await ext.storage.local.set({ monitor: state });
  await applyBadge(badge);
  if (alert) await notify(alert);
}

ext.runtime.onInstalled.addListener(() => schedule().then(tick));
ext.runtime.onStartup.addListener(() => schedule().then(tick));
ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) tick();
});
ext.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) schedule();
});
