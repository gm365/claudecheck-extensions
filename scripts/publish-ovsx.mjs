#!/usr/bin/env node
// 发布 VS Code 插件到 Open VSX：令牌只从仓库根目录的 .env 读取，经子进程环境变量 OVSX_PAT 传给 ovsx
// （不出现在命令行参数里），并在发布前用 verify-pat 确认令牌对目标命名空间有发布权限，避免用错账号。
// 用法：npm run vscode:publish-ovsx            发布 dist/claudecheck-<版本>.vsix
//       npm run vscode:publish-ovsx -- --check 只校验令牌与命名空间，不发布
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OVSX = "ovsx@1.4.0";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function parseDotenv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

function ovsx(args, env) {
  // 只把需要的变量交给子进程；令牌不进入命令行参数，也不打印
  const r = spawnSync("npx", ["-y", OVSX, ...args], { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  return r.status ?? 1;
}

function main() {
  const file = path.join(root, ".env");
  if (!fs.existsSync(file)) throw new Error("缺少 .env：复制 .env.example 为 .env 并填写 OVSX_PAT");
  const mode = fs.statSync(file).mode & 0o077;
  if (mode) console.warn("提示：.env 对其他用户可读，建议运行 chmod 600 .env");
  const env = parseDotenv(fs.readFileSync(file, "utf8"));
  const pat = env.OVSX_PAT || "";
  if (!pat) throw new Error(".env 里的 OVSX_PAT 为空");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "vscode/package.json"), "utf8"));
  const namespace = env.OVSX_NAMESPACE || pkg.publisher;
  if (namespace !== pkg.publisher) throw new Error(`OVSX_NAMESPACE=${namespace} 与 vscode/package.json 的 publisher=${pkg.publisher} 不一致`);
  console.log(`令牌：已读取（${pat.length} 个字符，来自 .env）· 命名空间：${namespace}`);

  if (ovsx(["verify-pat", namespace], { OVSX_PAT: pat }) !== 0) {
    throw new Error(`令牌不能发布到命名空间 ${namespace}：确认 .env 里是 gm365 账号生成的令牌；首次发布需先运行 npx -y ${OVSX} create-namespace ${namespace}（同样从 .env 读令牌：npm run vscode:create-namespace）`);
  }
  if (process.argv.includes("--check")) return;

  const vsix = path.join(root, "dist", `${pkg.name}-${pkg.version}.vsix`);
  if (!fs.existsSync(vsix)) throw new Error(`缺少 ${path.relative(root, vsix)}：先运行 npm run vscode:package`);
  process.exitCode = ovsx(["publish", vsix], { OVSX_PAT: pat });
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--create-namespace")) {
    const env = parseDotenv(fs.readFileSync(path.join(root, ".env"), "utf8"));
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "vscode/package.json"), "utf8"));
    process.exitCode = ovsx(["create-namespace", env.OVSX_NAMESPACE || pkg.publisher], { OVSX_PAT: env.OVSX_PAT || "" });
  } else {
    try {
      main();
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  }
}
