// 在真实 VS Code 扩展宿主里跑：激活插件 → 执行检测命令 → 校验报告与状态栏。
// 用法见 scripts/vscode-integration.sh；不打包进 vsix（.vscodeignore 已排除 test/）。
const assert = require("node:assert/strict");
const vscode = require("vscode");

exports.run = async function run() {
  const ext = vscode.extensions.getExtension("gm365.claudecheck");
  assert.ok(ext, "插件未加载");
  const api = await ext.activate();
  assert.equal(api.lastReport(), null, "激活时不应自动检测");
  const cmds = await vscode.commands.getCommands(true);
  for (const c of ["claudecheck.runCheck", "claudecheck.showReport"]) assert.ok(cmds.includes(c), `缺少命令 ${c}`);
  await vscode.commands.executeCommand("claudecheck.runCheck");
  let report = null;
  for (let i = 0; i < 60 && !report; i++) {
    await new Promise((r) => setTimeout(r, 500));
    report = api.lastReport();
  }
  assert.ok(report, "30 秒内没有生成报告");
  const summary = {
    proxy: report.proxy,
    exit: report.claudeTrace ? [report.claudeTrace.country, report.claudeTrace.colo] : null,
    network: [report.network.riskScore, report.network.riskLevel],
    local: [report.local.riskScore, report.local.riskLevel],
    targets: report.targets.map((t) => [t.host, t.status]),
    fixes: report.fixes.map((f) => f.title),
  };
  console.log(`CLAUDECHECK_REPORT ${JSON.stringify(summary)}`);
};
