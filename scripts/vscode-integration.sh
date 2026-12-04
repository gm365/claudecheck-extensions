#!/usr/bin/env bash
# 在本机已安装的 VS Code 里跑集成测试（临时用户目录与扩展目录，不影响日常配置）。
# 要求：VS Code 未在运行；会短暂弹出一个窗口。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CODE="${VSCODE_BIN:-/Applications/Visual Studio Code.app/Contents/MacOS/Code}"
USER_DIR="$(mktemp -d)"; EXT_DIR="$(mktemp -d)"; LOG="$(mktemp)"
trap 'rm -rf "$USER_DIR" "$EXT_DIR" "$LOG"' EXIT
# 在 Electron 应用（如 IDE 内置终端）里运行时会继承这个变量，导致 VS Code 以纯 Node 方式启动
env -u ELECTRON_RUN_AS_NODE "$CODE" --user-data-dir="$USER_DIR" --extensions-dir="$EXT_DIR" --disable-extensions \
  --disable-workspace-trust --skip-welcome --skip-release-notes \
  --extensionDevelopmentPath="$ROOT/vscode" --extensionTestsPath="$ROOT/vscode/test/integration.cjs" "$ROOT" >"$LOG" 2>&1 || { tail -40 "$LOG"; exit 1; }
grep -E "CLAUDECHECK_REPORT" "$LOG" | sed -E 's/\b([0-9]+\.[0-9]+)\.[0-9]+\.[0-9]+\b/\1.*.*/g'
grep -q "CLAUDECHECK_REPORT" "$LOG"
