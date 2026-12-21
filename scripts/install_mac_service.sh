#!/usr/bin/env bash
set -euo pipefail

# TypeQwerty macOS 本地常驻服务安装 / 同步 / 卸载脚本
# 将 dist 静态产物与轻量级 Node 服务部署到 ~/Library/Application Support/TypeQwerty（避开 macOS ~/Documents TCC 权限拦截）
# 并注册 ~/Library/LaunchAgents/com.typeqwerty.localserver.plist 实现开机自启与崩溃自动拉起。

LABEL="com.typeqwerty.localserver"
PORT="${PORT:-5173}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
RUNTIME_DIR="${HOME}/Library/Application Support/TypeQwerty"
PLIST_DIR="${HOME}/Library/LaunchAgents"
PLIST_PATH="${PLIST_DIR}/${LABEL}.plist"
LOG_DIR="${HOME}/Library/Logs/TypeQwerty"
UID_NUM="$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  echo "正在卸载 TypeQwerty macOS 本地常驻服务..."
  launchctl bootout "gui/${UID_NUM}/${LABEL}" 2>/dev/null || launchctl unload "${PLIST_PATH}" 2>/dev/null || true
  rm -f "${PLIST_PATH}"
  rm -rf "${RUNTIME_DIR}"
  echo "已卸载 ${LABEL}，并清理 ${RUNTIME_DIR}。"
  exit 0
fi

# 查找 Node 可执行文件
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
if [[ -z "${NODE_BIN}" && -x "/opt/homebrew/bin/node" ]]; then
  NODE_BIN="/opt/homebrew/bin/node"
elif [[ -z "${NODE_BIN}" && -x "/usr/local/bin/node" ]]; then
  NODE_BIN="/usr/local/bin/node"
fi

if [[ -z "${NODE_BIN}" || ! -x "${NODE_BIN}" ]]; then
  echo "错误：未找到 node 可执行文件，请先安装 Node.js。" >&2
  exit 1
fi

if [[ ! -f "${PROJECT_DIR}/dist/index.html" ]]; then
  echo "错误：未找到 ${PROJECT_DIR}/dist/index.html，请先运行 npm run build。" >&2
  exit 1
fi

mkdir -p "${RUNTIME_DIR}/dist" "${PLIST_DIR}" "${LOG_DIR}"

# 同步静态文件和服务脚本到非 TCC 受限目录
cp "${PROJECT_DIR}/scripts/local_server.mjs" "${RUNTIME_DIR}/local_server.mjs"
rsync -a --delete "${PROJECT_DIR}/dist/" "${RUNTIME_DIR}/dist/"

cat > "${PLIST_PATH}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${RUNTIME_DIR}/local_server.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PORT</key>
    <string>${PORT}</string>
    <key>DIST_DIR</key>
    <string>${RUNTIME_DIR}/dist</string>
  </dict>
  <key>WorkingDirectory</key>
  <string>${RUNTIME_DIR}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>3</integer>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/server.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/server.err.log</string>
</dict>
</plist>
EOF

# 加载或重启 LaunchAgent（若已加载则直接重启，避免 bootout 未完全释放时 bootstrap 报 I/O error）
if launchctl print "gui/${UID_NUM}/${LABEL}" >/dev/null 2>&1; then
  launchctl kickstart -k "gui/${UID_NUM}/${LABEL}"
else
  launchctl bootstrap "gui/${UID_NUM}" "${PLIST_PATH}"
  launchctl kickstart -k "gui/${UID_NUM}/${LABEL}"
fi

# 等待并验证 IPv4 / IPv6 健康检查
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS "http://127.0.0.1:${PORT}/__health" >/dev/null 2>&1; then
    echo "TypeQwerty 本地常驻服务安装成功！"
    echo "访问地址: http://localhost:${PORT}/"
    echo "运行目录: ${RUNTIME_DIR}"
    echo "日志目录: ${LOG_DIR}"
    exit 0
  fi
  sleep 0.3
done

echo "警告：服务已注册，但暂未通过 http://127.0.0.1:${PORT}/__health 校验，请检查日志：${LOG_DIR}/server.err.log" >&2
exit 1
