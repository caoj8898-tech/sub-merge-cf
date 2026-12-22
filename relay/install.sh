#!/usr/bin/env bash
# sub-merge relay installer / manager.
# One-line install from the public repo:
#   rm -rf /tmp/sub-merge-cf-main && curl -fsSL https://github.com/caoj8898-tech/sub-merge-cf/archive/refs/heads/main.tar.gz | tar xz -C /tmp && cd /tmp/sub-merge-cf-main && sudo bash relay/install.sh
set -u

APP_DIR="/opt/sub-merge-relay"
SERVICE="sub-merge-relay"
PORT="${PORT:-18081}"
PKG_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO_TARBALL="https://github.com/caoj8898-tech/sub-merge-cf/archive/refs/heads/main.tar.gz"

need_root() {
  if [ "$(id -u)" -ne 0 ]; then
    echo "请用 root 运行：sudo bash relay/install.sh"
    exit 1
  fi
}

check_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "没找到 Node.js。请先安装 Node.js 18 或更高版本，再重新运行。"
    exit 1
  fi
  local major
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$major" -lt 18 ]; then
    echo "Node.js 版本太低（当前 $(node -v)），需要 18 或更高版本。"
    exit 1
  fi
}

do_install() {
  need_root
  check_node
  echo "安装中转到 $APP_DIR …"
  mkdir -p "$APP_DIR"
  cp "$PKG_ROOT/relay/relay.mjs" "$APP_DIR/relay.mjs"
  if [ ! -s "$APP_DIR/secret" ]; then
    head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$APP_DIR/secret"
    echo "" >> "$APP_DIR/secret"
  fi
  chmod 600 "$APP_DIR/secret"
  cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=sub-merge relay (subscription fetch relay)
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=PORT=$PORT
Environment=SECRET_FILE=$APP_DIR/secret
ExecStart=$(command -v node) $APP_DIR/relay.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  # Auto-update: daily check the public repo, replace relay.mjs if changed.
  cat > "$APP_DIR/update.sh" <<'UPDATE'
#!/usr/bin/env bash
set -eu
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "https://github.com/caoj8898-tech/sub-merge-cf/archive/refs/heads/main.tar.gz" | tar xz -C "$TMP"
NEW="$TMP/sub-merge-cf-main/relay/relay.mjs"
if [ -f "$NEW" ] && ! cmp -s "$NEW" /opt/sub-merge-relay/relay.mjs; then
  cp "$NEW" /opt/sub-merge-relay/relay.mjs
  systemctl restart sub-merge-relay
fi
UPDATE
  chmod +x "$APP_DIR/update.sh"
  cat > "/etc/systemd/system/$SERVICE-update.service" <<UNIT
[Unit]
Description=sub-merge relay auto-update

[Service]
Type=oneshot
ExecStart=/usr/bin/env bash $APP_DIR/update.sh
UNIT
  cat > "/etc/systemd/system/$SERVICE-update.timer" <<UNIT
[Unit]
Description=sub-merge relay auto-update daily

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable "$SERVICE" >/dev/null 2>&1
  systemctl enable --now "$SERVICE-update.timer" >/dev/null 2>&1
  systemctl restart "$SERVICE"
  sleep 1
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  echo ""
  echo "装好了。把下面两项填到 CF 版管理页的「中转设置」里（只填一次）："
  echo "中转地址：http://${ip:-服务器IP}:$PORT"
  echo "中转密码：$(cat "$APP_DIR/secret")"
  echo "提醒：服务器防火墙/安全组要放行 $PORT 端口。传输是加密的，密码别外传。"
}

do_status() {
  systemctl status "$SERVICE" --no-pager || true
  curl -s "http://127.0.0.1:$PORT/health" && echo " <- 中转正常" || echo "中转没响应"
}

do_restart() {
  need_root
  systemctl restart "$SERVICE"
  echo "已重启。"
}

do_uninstall() {
  need_root
  read -r -p "确定卸载中转？输入 yes 继续：" ans
  if [ "$ans" != "yes" ]; then
    echo "已取消。"
    return
  fi
  systemctl stop "$SERVICE" "$SERVICE-update.timer" 2>/dev/null || true
  systemctl disable "$SERVICE" "$SERVICE-update.timer" 2>/dev/null || true
  rm -f "/etc/systemd/system/$SERVICE.service" \
        "/etc/systemd/system/$SERVICE-update.service" \
        "/etc/systemd/system/$SERVICE-update.timer"
  systemctl daemon-reload
  rm -rf "$APP_DIR"
  echo "卸载完成。"
}

while true; do
  echo ""
  echo "===== 合并订阅中转 ====="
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
