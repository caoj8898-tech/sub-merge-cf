#!/usr/bin/env bash
# sub-merge VPS edition installer / manager.
# Run from the extracted package root:  bash vps/install.sh
set -u

APP_DIR="/opt/sub-merge-vps"
SERVICE="sub-merge-vps"
PORT="${PORT:-18080}"
PKG_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

need_root() {
  if [ "$(id -u)" -ne 0 ]; then
    echo "请用 root 运行：sudo bash vps/install.sh"
    exit 1
  fi
}

check_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "没找到 Node.js。请先安装 Node.js 22 或更高版本（例如用 NodeSource 或 nvm），再重新运行。"
    exit 1
  fi
  local major
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$major" -lt 22 ]; then
    echo "Node.js 版本太低（当前 $(node -v)），需要 22 或更高版本。"
    exit 1
  fi
}

do_install() {
  need_root
  check_node
  echo "安装到 $APP_DIR（数据文件 data.db 会保留，更新不丢数据）…"
  mkdir -p "$APP_DIR/vps" "$APP_DIR/src"
  cp -r "$PKG_ROOT/src/." "$APP_DIR/src/"
  cp "$PKG_ROOT/vps/server.mjs" "$PKG_ROOT/vps/package.json" "$APP_DIR/vps/"
  cd "$APP_DIR/vps" && npm install --omit=dev --no-audit --no-fund
  cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=sub-merge VPS edition (manual node/subscription merger)
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR/vps
Environment=PORT=$PORT
Environment=DB_PATH=$APP_DIR/data.db
ExecStart=$(command -v node) $APP_DIR/vps/server.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  chmod 600 "$APP_DIR/data.db" 2>/dev/null || true
  systemctl daemon-reload
  systemctl enable "$SERVICE" >/dev/null 2>&1
  systemctl restart "$SERVICE"
  sleep 1
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  echo ""
  echo "装好了。管理页：http://${ip:-服务器IP}:$PORT/admin"
  echo "第一次打开设置登录密码。合并链接也在管理页里复制。"
  echo "提醒：这是 http 明文访问，建议只在自己网络用，或用 nginx/Caddy 反代加 https 和域名。"
}

do_status() {
  systemctl status "$SERVICE" --no-pager || true
}

do_restart() {
  need_root
  systemctl restart "$SERVICE"
  echo "已重启。"
}

do_uninstall() {
  need_root
  echo "一键卸载会删除程序和全部数据（来源、合并订阅、短链接），不能恢复。"
  read -r -p "确定卸载？输入 yes 继续：" ans
  if [ "$ans" != "yes" ]; then
    echo "已取消。"
    return
  fi
  systemctl stop "$SERVICE" 2>/dev/null || true
  systemctl disable "$SERVICE" 2>/dev/null || true
  rm -f "/etc/systemd/system/$SERVICE.service"
  systemctl daemon-reload
  rm -rf "$APP_DIR"
  echo "卸载完成，程序、服务和数据都已删除。"
}

while true; do
  echo ""
  echo "===== 合并订阅 VPS 版 ====="
  echo "1. 安装 / 更新"
  echo "2. 查看状态"
  echo "3. 重启服务"
  echo "4. 一键卸载"
  echo "0. 退出"
  read -r -p "请选择：" choice
  case "$choice" in
    1) do_install ;;
    2) do_status ;;
    3) do_restart ;;
    4) do_uninstall ;;
    0) exit 0 ;;
    *) echo "输入不对，重新选。" ;;
  esac
done
