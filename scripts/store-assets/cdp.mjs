// 极简 CDP 客户端：启动临时 profile 的 Chrome（无头），加载未打包插件，供素材渲染使用。
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const CHROME =
  process.env.CHROME || "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ port = 9334, headless = true } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "claudecheck-assets-"));
  const args = [
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--enable-unsafe-extension-debugging",
    `--remote-debugging-port=${port}`,
    "--remote-allow-origins=*",
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "--font-render-hinting=none",
  ];
  if (headless) args.push("--headless=new");
  const proc = spawn(CHROME, [...args, "about:blank"], { stdio: "ignore" });
  let ver;
  for (let i = 0; i < 50 && !ver; i++) {
    await sleep(200);
    ver = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
  }
  if (!ver) throw new Error("Chrome 未启动：请确认 CHROME 路径");
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(`${m.error.message}`)) : resolve(m.result);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, { resolve, reject });
      ws.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
  const close = () => {
    ws.close();
    proc.kill();
    setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500);
  };
  return { send, close };
}

export async function openPage(cdp, url, { width, height, scale = 2, scheme } = {}) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  await s("Page.enable");
  await s("Page.bringToFront");
  await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  if (scheme) await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }] });
  await s("Page.navigate", { url });
  await sleep(1200);
  const evaluate = async (expression) =>
    (await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const shot = async (out, clip) => {
    const { data } = await s("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}), captureBeyondViewport: true });
    fs.writeFileSync(out, Buffer.from(data, "base64"));
  };
  const resize = (w, h) => s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  return { s, evaluate, shot, resize, close: () => cdp.send("Target.closeTarget", { targetId }) };
}

export async function workerEval(cdp, extId, expression) {
  const { targetInfos } = await cdp.send("Target.getTargets");
  const t = targetInfos.find((x) => x.url.startsWith(`chrome-extension://${extId}/`) && x.type === "service_worker");
  if (!t) throw new Error("插件 Service Worker 未就绪");
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: t.targetId, flatten: true });
  const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
  await cdp.send("Target.detachFromTarget", { sessionId });
  return r.result?.value;
}

export { sleep };
