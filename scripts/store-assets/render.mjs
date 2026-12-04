#!/usr/bin/env node
// 渲染商店素材：真实插件 + 演示数据截弹窗 → HTML 模板排版成商店尺寸 → ffmpeg 合成演示视频。
// 用法：npm run store-assets   （需要 Chrome Canary 或 CHROME=<Chromium 内核浏览器路径>，视频需 ffmpeg）
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { launch, openPage, sleep, workerEval } from "./cdp.mjs";
import { IDLE_MONITOR, SCENES } from "./fixtures.mjs";
import { PAGES } from "./templates.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const OUT = path.join(root, "docs/store/images");
const RAW = path.join(root, "dist/store-raw");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });

const POPUP_W = 392;

async function capturePopup(cdp, extId, name, { report, monitor, scheme, height, open = false }) {
  await workerEval(
    cdp,
    extId,
    `chrome.storage.local.clear().then(() => chrome.storage.local.set(${JSON.stringify({
      settings: { monitorMinutes: 30, notify: false },
      ...(report ? { report } : {}),
      ...(monitor ? { monitor } : {}),
    })}))`,
  );
  const page = await openPage(cdp, `chrome-extension://${extId}/popup.html`, { width: POPUP_W, height: 600, scheme });
  if (open) await page.evaluate("document.querySelectorAll('details').forEach((d) => (d.open = true))");
  await sleep(400);
  const full = await page.evaluate("document.documentElement.scrollHeight");
  await page.resize(POPUP_W, height || full);
  await sleep(300);
  const file = path.join(RAW, `${name}.png`);
  await page.shot(file);
  await page.close();
  return file;
}

async function main() {
  const cdp = await launch();
  try {
    const { id: extId } = await cdp.send("Extensions.loadUnpacked", { path: path.join(root, "browser") });
    await sleep(2500);
    await workerEval(cdp, extId, "chrome.alarms.clearAll()");

    const shots = {
      issuesDark: await capturePopup(cdp, extId, "popup-issues-dark", { report: SCENES.issues(), scheme: "dark" }),
      issuesLight: await capturePopup(cdp, extId, "popup-issues-light", { report: SCENES.issues(), scheme: "light" }),
      cleanDark: await capturePopup(cdp, extId, "popup-clean-dark", { report: SCENES.clean(), scheme: "dark", open: true }),
      cleanLight: await capturePopup(cdp, extId, "popup-clean-light", { report: SCENES.clean(), scheme: "light" }),
      blockedDark: await capturePopup(cdp, extId, "popup-blocked-dark", { report: SCENES.blocked(), scheme: "dark" }),
      idleDark: await capturePopup(cdp, extId, "popup-idle-dark", { monitor: IDLE_MONITOR(), scheme: "dark" }),
      idleLight: await capturePopup(cdp, extId, "popup-idle-light", { monitor: IDLE_MONITOR(), scheme: "light" }),
    };
    const b64 = Object.fromEntries(Object.entries(shots).map(([k, f]) => [k, `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`]));
    const icon = `data:image/png;base64,${fs.readFileSync(path.join(root, "browser/icons/icon-128.png")).toString("base64")}`;

    for (const pg of PAGES) {
      const html = pg.html({ img: b64, icon });
      const tmp = path.join(RAW, `${pg.name}.html`);
      fs.writeFileSync(tmp, html);
      const page = await openPage(cdp, `file://${tmp}`, { width: pg.w, height: pg.h, scale: 1 });
      await sleep(500);
      await page.shot(path.join(OUT, `${pg.name}.png`), { x: 0, y: 0, width: pg.w, height: pg.h });
      await page.close();
      console.log(`✓ ${pg.name}.png  ${pg.w}×${pg.h}`);
    }
  } finally {
    cdp.close();
  }

  const slides = PAGES.filter((p) => p.video).map((p) => path.join(OUT, `${p.name}.png`));
  if (slides.length) {
    const video = path.join(root, "dist/claudecheck-demo.mp4");
    const per = 3.2;
    const fade = 0.6;
    const inputs = slides.flatMap((f) => ["-loop", "1", "-t", String(per + fade), "-i", f]);
    let chain = "";
    let last = "[0:v]";
    slides.slice(1).forEach((_, i) => {
      const out = `[v${i + 1}]`;
      chain += `${last}[${i + 1}:v]xfade=transition=fade:duration=${fade}:offset=${((i + 1) * per).toFixed(2)}${out};`;
      last = out;
    });
    chain += `${last}format=yuv420p[out]`;
    try {
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", chain, "-map", "[out]", "-r", "30", "-c:v", "libx264", "-crf", "20", video]);
      console.log(`✓ ${path.relative(root, video)}`);
    } catch (e) {
      console.warn(`跳过视频：${e.message.split("\n")[0]}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
