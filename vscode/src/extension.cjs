// VS Code 入口（CommonJS）：命令、状态栏、Webview 报告与可选的后台巡检。
// 检测逻辑都在 ESM 模块里（check.js 等），这里只负责与 vscode API 打交道。
const vscode = require("vscode");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const load = (rel) => import(pathToFileURL(path.join(__dirname, rel)).href);
const STATE_REPORT = "claudecheck.report";
const STATE_MONITOR = "claudecheck.monitor";

let panel = null;
let statusItem = null;
let timer = null;
let running = false;

function readSettingsEnv(file) {
  try {
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    return json && typeof json.env === "object" ? json.env : {};
  } catch {
    return {};
  }
}

/** Claude Code settings 层级（低 → 高）：用户 → 项目 → 项目本地。只读 env 块，值由 proxy.js 白名单过滤 */
function settingsLayers() {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  const layers = [{ name: "user", env: readSettingsEnv(path.join(home, "settings.json")) }];
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (folder) {
    layers.push({ name: "project", env: readSettingsEnv(path.join(folder, ".claude", "settings.json")) });
    layers.push({ name: "local", env: readSettingsEnv(path.join(folder, ".claude", "settings.local.json")) });
  }
  return layers;
}

async function claudeEnv() {
  const { mergeClaudeEnv } = await load("./proxy.js");
  return mergeClaudeEnv(process.env, settingsLayers());
}

function updateStatus(context, state) {
  if (!statusItem) return;
  const enabled = vscode.workspace.getConfiguration("claudecheck").get("statusBar.enabled", true);
  if (!enabled || !state?.country) {
    statusItem.text = "$(shield) Claude";
    statusItem.tooltip = "ClaudeCheck：检测 Claude Code 的真实出口";
    statusItem.backgroundColor = undefined;
  } else {
    const icon = state.error ? "$(question)" : state.blocked ? "$(error)" : state.changedFrom ? "$(warning)" : "$(pass)";
    statusItem.text = `${icon} Claude ${state.country}${state.colo ? ` · ${state.colo}` : ""}`;
    statusItem.tooltip = state.blocked
      ? `Claude Code 出口位于受限地区（${state.country}），点击查看报告`
      : state.changedFrom
        ? `Claude Code 出口由 ${state.changedFrom} 切换为 ${state.country}，点击查看报告`
        : `Claude Code 出口：${state.country}${state.colo ? ` · ${state.colo}` : ""}，点击查看报告`;
    statusItem.backgroundColor = state.blocked
      ? new vscode.ThemeColor("statusBarItem.errorBackground")
      : state.changedFrom
        ? new vscode.ThemeColor("statusBarItem.warningBackground")
        : undefined;
  }
  enabled ? statusItem.show() : statusItem.hide();
}

function render(context) {
  if (!panel) return;
  const nonce = crypto.randomBytes(16).toString("base64");
  load("./report.js").then(({ renderReport }) => {
    if (!panel) return;
    panel.webview.html = renderReport(context.globalState.get(STATE_REPORT) || null, { cspSource: panel.webview.cspSource, nonce, running });
  });
}

function openPanel(context) {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Active);
    return;
  }
  panel = vscode.window.createWebviewPanel("claudecheck.report", "ClaudeCheck", vscode.ViewColumn.Active, {
    enableScripts: true,
    localResourceRoots: [],
  });
  panel.iconPath = vscode.Uri.joinPath(context.extensionUri, "icon.png");
  panel.onDidDispose(() => (panel = null));
  panel.webview.onDidReceiveMessage((msg) => {
    if (msg?.type === "run") runCheckCommand(context);
  });
  render(context);
}

async function runCheckCommand(context) {
  openPanel(context);
  if (running) return;
  running = true;
  render(context);
  try {
    const [{ runCheck }, { acknowledge, nextMonitorState }] = await Promise.all([load("./check.js"), load("../shared/lib/monitor.js")]);
    const { env, source } = await claudeEnv();
    const vscodeProxy = String(vscode.workspace.getConfiguration("http").get("proxy") || "");
    const report = await runCheck({ env, envSource: source, vscodeProxy });
    await context.globalState.update(STATE_REPORT, report);
    const state = acknowledge(nextMonitorState(context.globalState.get(STATE_MONITOR), report.trace).state);
    await context.globalState.update(STATE_MONITOR, state);
    updateStatus(context, state);
  } catch (err) {
    vscode.window.showErrorMessage(`ClaudeCheck 检测失败：${err?.message || err}`);
  } finally {
    running = false;
    render(context);
  }
}

/** 后台巡检：只请求 claude.ai/cdn-cgi/trace，沿 Claude Code 的同一条代理路径 */
async function tick(context) {
  const [{ fetchTraceVia }, { nextMonitorState }] = await Promise.all([load("./monitor-trace.js"), load("../shared/lib/monitor.js")]);
  const { env } = await claudeEnv();
  const { state, alert } = nextMonitorState(context.globalState.get(STATE_MONITOR), await fetchTraceVia(env));
  await context.globalState.update(STATE_MONITOR, state);
  updateStatus(context, state);
  if (alert) {
    const pick = await vscode.window.showWarningMessage(`${alert.title}：${alert.message}`, "查看报告");
    if (pick) runCheckCommand(context);
  }
}

function schedule(context) {
  clearInterval(timer);
  timer = null;
  const minutes = Number(vscode.workspace.getConfiguration("claudecheck").get("monitor.interval", 0));
  if (minutes > 0) timer = setInterval(() => tick(context).catch(() => {}), minutes * 60000);
}

function activate(context) {
  statusItem = vscode.window.createStatusBarItem("claudecheck.status", vscode.StatusBarAlignment.Right, 90);
  statusItem.name = "ClaudeCheck";
  statusItem.command = "claudecheck.showReport";
  context.subscriptions.push(
    statusItem,
    vscode.commands.registerCommand("claudecheck.runCheck", () => runCheckCommand(context)),
    vscode.commands.registerCommand("claudecheck.showReport", () => openPanel(context)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("claudecheck")) {
        schedule(context);
        updateStatus(context, context.globalState.get(STATE_MONITOR));
      }
    }),
    { dispose: () => clearInterval(timer) },
  );
  updateStatus(context, context.globalState.get(STATE_MONITOR));
  schedule(context);
  // 供集成测试读取最近一次报告；不暴露任何写操作
  return { lastReport: () => context.globalState.get(STATE_REPORT) || null };
}

function deactivate() {
  clearInterval(timer);
}

module.exports = { activate, deactivate };
