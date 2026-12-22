#!/usr/bin/env bash
# sub-merge VPS fetch helper one-line install (run as root):
#   curl -fsSL https://raw.githubusercontent.com/caoj8898-tech/sub-merge-cf/main/helper/install.sh | sudo PANEL_URL=https://panel.example.com HELPER_SECRET=xxxx bash
set -e
DIR=/opt/sub-merge-helper
RAW=https://raw.githubusercontent.com/caoj8898-tech/sub-merge-cf/main/helper

if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js 18+，正在安装..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

mkdir -p "$DIR"
curl -fsSL "$RAW/helper.mjs" -o "$DIR/helper.mjs"

if [ -n "$PANEL_URL" ] && [ -n "$HELPER_SECRET" ]; then
  printf 'PANEL_URL=%s\nHELPER_SECRET=%s\n' "$PANEL_URL" "$HELPER_SECRET" > "$DIR/helper.env"
  chmod 600 "$DIR/helper.env"
fi
[ -f "$DIR/helper.env" ] || { echo "缺少 PANEL_URL / HELPER_SECRET，请从面板复制完整安装命令"; exit 1; }

cat > /etc/systemd/system/sub-merge-helper.service << 'UNIT'
[Unit]
Description=sub-merge VPS fetch helper
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=/usr/bin/env node /opt/sub-merge-helper/helper.mjs
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/sub-merge-helper-update.service << 'UNIT'
[Unit]
Description=sub-merge helper auto update
[Service]
Type=oneshot
ExecStart=/bin/bash -c "curl -fsSL https://raw.githubusercontent.com/caoj8898-tech/sub-merge-cf/main/helper/helper.mjs -o /opt/sub-merge-helper/helper.mjs.new && mv /opt/sub-merge-helper/helper.mjs.new /opt/sub-merge-helper/helper.mjs && systemctl restart sub-merge-helper"
UNIT
cat > /etc/systemd/system/sub-merge-helper-update.timer << 'UNIT'
[Unit]
Description=daily sub-merge helper update
[Timer]
OnCalendar=daily
Persistent=true
[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now sub-merge-helper.service sub-merge-helper-update.timer
echo "安装完成，助手已启动。回面板看「VPS 拉取助手」状态，1 分钟内变在线。"
