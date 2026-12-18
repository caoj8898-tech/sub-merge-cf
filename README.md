# 合并订阅（sub-merge-cf）v1.0.1

手动添加节点 / 订阅，合并成一条订阅链接的 Cloudflare Workers + D1 小工具。
在网页管理页里添加机场订阅链接、单个节点或整份配置，开关控制每个来源是否计入，
最后得到一条合并订阅链接，备注名「合并订阅」，导入各软件即可。

## 功能

- **手动添加来源**，两种：
  - **订阅来源**：填机场等订阅链接（http/https），自动拉取解析；
  - **粘贴节点**：粘贴单个/多个节点链接、base64 订阅内容，或整份配置，一次可贴多个。
- **输入格式自动识别**：节点链接、base64 订阅、明文订阅、Clash / Clash Meta YAML、
  sing-box JSON、Surge、Quantumult X、Loon 配置。
- **支持的协议**：Shadowsocks、SSR、VMess、VLESS、Trojan、Hysteria、Hysteria2、
  TUIC、AnyTLS、SOCKS5、HTTP、WireGuard、Snell、Juicity、Naive。
- **输出链接（按软件选一条）**：
  - 通用（base64）：`https://subcf.example.com/<令牌>/sub`，小火箭 / Karing / v2rayN / NekoBox / Hiddify 等，管理页带二维码扫码导入；
  - 明文节点列表：`…/sub.txt`；
  - Clash / Clash Meta：`…/clash`；
  - sing-box：`…/singbox`；
  - Surge：`…/surge`；
  - Quantumult X：`…/quantumultx`；
  - Loon：`…/loon`。
- **每个来源可开关、可设名称前缀**（合并后节点名前加 `[前缀]`），重复节点自动去重。
- **拉取缓存**：订阅来源 5 分钟内不重复拉取，管理页可「立即刷新」；
  某个来源拉取失败时它暂不计入合并，管理页会显示失败原因，恢复后自动计入。
- **备注名**统一为「合并订阅」。
- **管理页**：Apple 风格界面，可添加到手机主屏幕（PWA）；按北京时间自动深浅色
  （07:00–18:00 浅色，18:00–07:00 深色），手动切换只在当前时段有效。

## 部署步骤

1. **建 GitHub 仓库并推送代码**：把本项目推到自己的 GitHub 仓库（建议设为 Private）。
2. **创建 D1 数据库**：本地装好 wrangler 后运行 `wrangler d1 create sub-merge-cf`，
   把输出的 `database_id` 填进 `wrangler.toml`（替换那串全 0）。
   表结构 Worker 首次访问时会自动创建，不用手动建表（`schema.sql` 只是备查）。
3. **部署**，二选一：
   - GitHub 自动部署：在仓库 Settings → Secrets 里加 `CLOUDFLARE_API_TOKEN`
     和 `CLOUDFLARE_ACCOUNT_ID`，之后每次 push 到 `main` 分支自动部署；
   - 本地手动部署：`npm install` 后 `wrangler deploy`。
4. **绑定域名（可选）**：在 Cloudflare 后台 Workers → sub-merge-cf →
   Settings → Domains & Routes 里绑自己的域名（如 `subcf.example.com`），
   或直接用 `*.workers.dev` 地址。
5. **设置登录密码**：打开 `https://subcf.example.com/admin`，第一次会让你设置管理页登录密码。
6. **添加来源**：点「＋ 添加订阅」填机场订阅链接，或「＋ 添加节点」粘贴节点/配置，
   按需要给每个来源设名称前缀、开关。
7. **导入合并链接**：复制管理页上方的通用链接（或扫二维码），粘贴到软件里添加订阅；
   Clash / sing-box / Surge / Quantumult X / Loon 用下面对应的链接。

## 说明

- **额度**：没有定时任务（Cron），订阅只在有人拉合并链接且缓存过期时才去拉取，
  正常使用请求量很小，适合 Cloudflare 免费额度（注意免费额度是账号下所有项目共享
  100,000 次/天，多个项目共用时留意总量）。
- **安全**：管理页登录密码和合并链接里的令牌是两回事——密码管管理页，
  令牌管订阅链接。链接泄露时在管理页「换合并链接令牌」，旧链接立刻失效，
  各软件里换成新链接即可。仓库建议设为 Private。
- **格式差异**：有些协议某个软件不支持（例如 Clash 不支持的协议），
  输出该格式时这类节点会被跳过，其它格式不受影响。
