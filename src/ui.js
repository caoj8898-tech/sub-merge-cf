// Admin single-page UI (inline CSS/JS, no external assets).
// Look follows sub-merge-cf-mockup.html: Apple iOS style, rounded cards,
// UISwitch toggles (green #30d158), bottom sheets for add/edit.
// Theme auto by Beijing time (07:00-18:00 light, else dark); manual
// toggle is temporary until the next 07:00/18:00 boundary.

export function adminHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>合并订阅</title>
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" id="themeColor" content="#f2f2f7">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="合并订阅">
<link rel="apple-touch-icon" href="/icon.svg">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #f2f2f7; --card: #ffffff; --text: #000000; --secondary: #8e8e93;
    --accent: #007aff; --green: #30d158; --red: #ff3b30; --sep: #e5e5ea;
    --code-bg: #f2f2f7; --shadow: 0 1px 3px rgba(0,0,0,.06);
    --switch-off: #e9e9ea;
  }
  body.dark {
    --bg: #000000; --card: #1c1c1e; --text: #ffffff; --secondary: #98989f;
    --sep: #38383a; --code-bg: #2c2c2e; --shadow: none; --switch-off: #39393d;
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: var(--bg); color: var(--text);
    -webkit-font-smoothing: antialiased; padding: 20px 16px 40px;
    transition: background .3s, color .3s;
  }
  .wrap { max-width: 640px; margin: 0 auto; }
  header { display: flex; align-items: flex-end; justify-content: space-between; margin: 8px 4px 18px; }
  header h1 { font-size: 30px; font-weight: 700; }
  header .sub { color: var(--secondary); font-size: 14px; margin-top: 2px; }
  .theme-btn { border: none; background: var(--card); color: var(--accent); font-size: 14px; padding: 7px 14px; border-radius: 999px; cursor: pointer; box-shadow: var(--shadow); font-family: inherit; }
  .card { background: var(--card); border-radius: 16px; padding: 18px; margin-bottom: 16px; box-shadow: var(--shadow); }
  .card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .card h2 { font-size: 15px; font-weight: 600; color: var(--secondary); }
  .add-btn { border: none; background: none; color: var(--accent); font-size: 15px; font-weight: 600; cursor: pointer; padding: 2px 0; font-family: inherit; }
  .stats { display: flex; gap: 12px; }
  .stat { flex: 1; text-align: center; padding: 6px 0; }
  .stat .num { font-size: 34px; font-weight: 700; line-height: 1.1; }
  .stat .label { font-size: 13px; color: var(--secondary); margin-top: 4px; }
  .link-row { display: flex; gap: 10px; align-items: stretch; }
  .link-text { flex: 1; min-width: 0; background: var(--code-bg); border-radius: 10px; padding: 11px 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; word-break: break-all; line-height: 1.45; }
  .btn { border: none; border-radius: 10px; padding: 0 18px; font-size: 15px; font-weight: 600; cursor: pointer; white-space: nowrap; font-family: inherit; }
  .btn-primary { background: var(--accent); color: #fff; }
  .btn-plain { background: var(--code-bg); color: var(--accent); }
  .btn:disabled { opacity: .5; cursor: default; }
  .qr-area { display: flex; gap: 18px; align-items: center; margin-top: 16px; }
  .qr-box { background: #fff; border-radius: 12px; padding: 10px; line-height: 0; flex: none; }
  .qr-box img { width: 132px; height: 132px; display: block; }
  .qr-note { font-size: 14px; color: var(--secondary); line-height: 1.6; }
  .qr-note b { color: var(--text); font-weight: 600; }
  .row { display: flex; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--sep); }
  .row:last-child { border-bottom: none; padding-bottom: 2px; }
  .row:first-of-type { padding-top: 2px; }
  .row .info { flex: 1; min-width: 0; }
  .row .name { font-size: 16px; font-weight: 600; word-break: break-all; }
  .row .name .prefix { color: var(--secondary); font-weight: 400; font-size: 14px; }
  .row .meta { font-size: 13px; color: var(--secondary); margin-top: 2px; word-break: break-all; line-height: 1.5; }
  .row .meta .err { color: var(--red); }
  .row .meta .ok { color: var(--green); }
  .edit { border: none; background: none; color: var(--accent); font-size: 14px; cursor: pointer; padding: 6px 2px; flex: none; font-family: inherit; }
  .del { border: none; background: none; color: var(--red); font-size: 14px; cursor: pointer; padding: 6px 2px; flex: none; font-family: inherit; }
  .empty { color: var(--secondary); font-size: 14px; padding: 4px 0 2px; line-height: 1.6; }
  /* iOS UISwitch */
  .switch { position: relative; width: 51px; height: 31px; flex: none; cursor: pointer; }
  .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
  .switch .track { position: absolute; inset: 0; border-radius: 999px; background: var(--switch-off); transition: background .25s; }
  .switch .knob { position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.25); transition: transform .25s; }
  .switch input:checked ~ .track { background: var(--green); }
  .switch input:checked ~ .knob { transform: translateX(20px); }
  .action { display: flex; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--sep); }
  .action:last-child { border-bottom: none; padding-bottom: 2px; }
  .action:first-of-type { padding-top: 2px; }
  .action .info { flex: 1; min-width: 0; }
  .action .title { font-size: 16px; font-weight: 600; }
  .action .desc { font-size: 13px; color: var(--secondary); margin-top: 2px; line-height: 1.5; }
  .action .btn { padding: 8px 16px; font-size: 14px; }
  .out-row { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--sep); }
  .out-row:last-child { border-bottom: none; padding-bottom: 2px; }
  .out-row .fmt { flex: 1; min-width: 0; }
  .out-row .fmt .t { font-size: 15.5px; font-weight: 600; }
  .out-row .fmt .d { font-size: 12.5px; color: var(--secondary); margin-top: 1px; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .out-row .copy { border: none; background: var(--code-bg); color: var(--accent); font-size: 14px; font-weight: 600; border-radius: 9px; padding: 7px 14px; cursor: pointer; flex: none; font-family: inherit; }
  footer { text-align: center; color: var(--secondary); font-size: 13px; margin-top: 24px; line-height: 1.7; }
  .hidden { display: none !important; }
  /* Auth */
  .auth-card { max-width: 420px; margin: 40px auto 0; }
  .auth-card h2 { font-size: 20px; color: var(--text); margin-bottom: 6px; }
  .auth-card .hint { color: var(--secondary); font-size: 14px; line-height: 1.6; margin-bottom: 16px; }
  /* Forms */
  .field { margin-bottom: 14px; }
  .field label { display: block; font-size: 13px; font-weight: 600; color: var(--secondary); margin-bottom: 6px; }
  .field input, .field textarea {
    width: 100%; border: none; background: var(--code-bg); color: var(--text);
    border-radius: 10px; padding: 12px; font-size: 16px; font-family: inherit;
    outline: none; -webkit-appearance: none; appearance: none;
  }
  .field textarea { min-height: 150px; resize: vertical; line-height: 1.5; font-size: 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .field input:focus, .field textarea:focus { box-shadow: 0 0 0 2px var(--accent); }
  .form-err { color: var(--red); font-size: 14px; line-height: 1.5; margin: 4px 0 12px; word-break: break-all; }
  .save-btn { width: 100%; padding: 14px; font-size: 16px; border-radius: 12px; }
  /* Bottom sheet */
  .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 50; display: flex; align-items: flex-end; justify-content: center; }
  .sheet {
    background: var(--card); color: var(--text); width: 100%; max-width: 640px;
    border-radius: 20px 20px 0 0; padding: 10px 20px calc(20px + env(safe-area-inset-bottom));
    max-height: 92vh; overflow-y: auto; animation: sheet-up .28s ease-out;
  }
  @keyframes sheet-up { from { transform: translateY(40px); opacity: .6; } to { transform: translateY(0); opacity: 1; } }
  .sheet .handle { width: 38px; height: 5px; border-radius: 999px; background: var(--sep); margin: 0 auto 14px; }
  .sheet h3 { font-size: 19px; font-weight: 700; margin-bottom: 16px; }
  @media (max-width: 420px) {
    header h1 { font-size: 26px; }
    .qr-area { flex-direction: column; align-items: flex-start; }
    .stat .num { font-size: 28px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>合并订阅</h1>
      <div class="sub">节点 / 订阅合并 · Cloudflare 版</div>
    </div>
    <button class="theme-btn" id="themeBtn" type="button">深色 / 浅色</button>
  </header>

  <div id="authView" class="hidden">
    <div class="card auth-card">
      <h2 id="authTitle">登录</h2>
      <div class="hint" id="authHint"></div>
      <div class="field">
        <label for="authPassword">登录密码</label>
        <input id="authPassword" type="password" autocomplete="current-password" placeholder="请输入登录密码">
      </div>
      <div class="field hidden" id="authConfirmWrap">
        <label for="authConfirm">再输入一次</label>
        <input id="authConfirm" type="password" autocomplete="new-password" placeholder="确认密码">
      </div>
      <div class="form-err hidden" id="authErr"></div>
      <button class="btn btn-primary save-btn" id="authBtn" type="button">登录</button>
    </div>
  </div>

  <div id="mainView" class="hidden">
    <div class="card">
      <div class="card-head"><h2>总览</h2></div>
      <div class="stats">
        <div class="stat"><div class="num" id="statNodes">0</div><div class="label">合并节点</div></div>
        <div class="stat"><div class="num" id="statUrl">0</div><div class="label">订阅来源</div></div>
        <div class="stat"><div class="num" id="statText">0</div><div class="label">粘贴节点</div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>合并链接（按软件选一条导入）</h2></div>
      <div class="link-row">
        <div class="link-text" id="genericLink"></div>
        <button class="btn btn-primary" id="genericCopy" type="button">复制</button>
      </div>
      <div class="qr-area">
        <div class="qr-box"><img id="qrImg" src="/api/qr" alt="订阅二维码" width="132" height="132"></div>
        <div class="qr-note">通用链接，备注名 <b>合并订阅</b>，小火箭 / Karing / v2rayN / NekoBox / Hiddify 扫码或粘贴导入。其它软件用下面对应的链接。</div>
      </div>
      <div id="formatRows" style="margin-top:14px"></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>订阅来源</h2><button class="add-btn" id="addUrlBtn" type="button">＋ 添加订阅</button></div>
      <div id="urlList"></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>粘贴节点</h2><button class="add-btn" id="addTextBtn" type="button">＋ 添加节点</button></div>
      <div id="textList"></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>管理</h2></div>
      <div class="action">
        <div class="info">
          <div class="title">立即刷新</div>
          <div class="desc">重新拉取所有订阅来源，更新合并节点。平时自动缓存几分钟，不用手动刷。</div>
        </div>
        <button class="btn btn-plain" id="refreshBtn" type="button">刷新</button>
      </div>
      <div class="action">
        <div class="info">
          <div class="title">换合并链接令牌</div>
          <div class="desc">旧链接立刻失效，新链接在上方显示。已导入软件的节点还能连，要彻底切断，去机场重置订阅或服务器换凭证。</div>
        </div>
        <button class="btn btn-plain" id="rotateBtn" type="button">执行</button>
      </div>
      <div class="action">
        <div class="info">
          <div class="title">改登录密码</div>
          <div class="desc">管理页登录密码，和合并链接令牌分开。</div>
        </div>
        <button class="btn btn-plain" id="passwordBtn" type="button">修改</button>
      </div>
      <div class="action">
        <div class="info">
          <div class="title">退出登录</div>
          <div class="desc">退出后需要重新输入登录密码才能打开管理页。</div>
        </div>
        <button class="btn btn-plain" id="logoutBtn" type="button">退出</button>
      </div>
    </div>
  </div>

  <footer><span id="footerVersion">v1.0.2</span> · 北京时间 <span id="footerClock">--:--</span><br>白天 07:00–18:00 浅色，夜里自动深色</footer>
</div>

<div id="sheetRoot"></div>

<script>
'use strict';
var state = null;
var setupMode = false;

/* ---------- Beijing time + theme ---------- */
function bjNow() { return new Date(Date.now() + 8 * 3600 * 1000); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function bjClock(ts) {
  var d = new Date(ts + 8 * 3600 * 1000);
  return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}
function bjDateTime(ts) {
  var d = new Date(ts + 8 * 3600 * 1000);
  return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日 ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}
function autoDark() {
  var h = bjNow().getUTCHours();
  return h < 7 || h >= 18;
}
var manualDark = null;
var manualUntil = 0;
function nextBoundary() {
  // Next 07:00 / 18:00 Beijing time, as epoch ms.
  var bj = bjNow();
  var y = bj.getUTCFullYear(), mo = bj.getUTCMonth(), da = bj.getUTCDate(), h = bj.getUTCHours();
  var targetHour, addDay = 0;
  if (h < 7) targetHour = 7;
  else if (h < 18) targetHour = 18;
  else { targetHour = 7; addDay = 1; }
  return Date.UTC(y, mo, da + addDay, targetHour, 0, 0) - 8 * 3600 * 1000;
}
function applyTheme() {
  if (manualDark !== null && Date.now() >= manualUntil) manualDark = null;
  var dark = manualDark !== null ? manualDark : autoDark();
  document.body.classList.toggle('dark', dark);
  document.getElementById('themeColor').setAttribute('content', dark ? '#000000' : '#f2f2f7');
  document.getElementById('footerClock').textContent = bjClock(Date.now());
}
document.getElementById('themeBtn').addEventListener('click', function () {
  var dark = document.body.classList.contains('dark');
  manualDark = !dark;
  manualUntil = nextBoundary();
  applyTheme();
});
applyTheme();
setInterval(applyTheme, 10000);

/* ---------- helpers ---------- */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function relTime(ts) {
  var diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  var min = Math.floor(diff / 60000);
  if (min < 60) return min + ' 分钟前';
  var hr = Math.floor(min / 60);
  if (hr < 24) return hr + ' 小时前';
  return Math.floor(hr / 24) + ' 天前';
}
function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n) + '…' : s;
}
function api(path, options) {
  options = options || {};
  options.headers = { 'Content-Type': 'application/json' };
  if (options.body && typeof options.body !== 'string') options.body = JSON.stringify(options.body);
  return fetch(path, options).then(function (res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { /* keep null */ }
      if (!res.ok) {
        var err = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    });
  });
}
function copyText(text, btn) {
  function done() {
    if (!btn) return;
    var old = btn.textContent;
    btn.textContent = '已复制';
    setTimeout(function () { btn.textContent = old; }, 1200);
  }
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    done();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, fallback);
  } else {
    fallback();
  }
}

/* ---------- auth ---------- */
function showAuth(setup) {
  setupMode = setup;
  document.getElementById('mainView').classList.add('hidden');
  document.getElementById('authView').classList.remove('hidden');
  document.getElementById('authTitle').textContent = setup ? '设置登录密码' : '登录';
  document.getElementById('authHint').textContent = setup
    ? '第一次使用，先给管理页设置一个登录密码。以后打开管理页要输入这个密码。'
    : '请输入管理页登录密码。';
  document.getElementById('authBtn').textContent = setup ? '设置并进入' : '登录';
  document.getElementById('authConfirmWrap').classList.toggle('hidden', !setup);
  document.getElementById('authErr').classList.add('hidden');
  document.getElementById('authPassword').value = '';
  document.getElementById('authConfirm').value = '';
}
function authError(msg) {
  var el = document.getElementById('authErr');
  el.textContent = msg;
  el.classList.remove('hidden');
}
function submitAuth() {
  var pw = document.getElementById('authPassword').value;
  if (!pw) { authError('请输入密码'); return; }
  if (setupMode && pw !== document.getElementById('authConfirm').value) {
    authError('两次输入的密码不一致');
    return;
  }
  var btn = document.getElementById('authBtn');
  btn.disabled = true;
  api(setupMode ? '/api/setup' : '/api/login', { method: 'POST', body: { password: pw } })
    .then(function () { return loadState(); })
    .catch(function (e) { authError(e.message); })
    .then(function () { btn.disabled = false; });
}
document.getElementById('authBtn').addEventListener('click', submitAuth);
document.getElementById('authPassword').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') submitAuth();
});
document.getElementById('authConfirm').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') submitAuth();
});

/* ---------- render ---------- */
var FORMATS = [
  ['generic', '通用（base64）', '…/sub · 小火箭 / Karing / v2rayN 等'],
  ['plain', '明文节点列表', '…/sub.txt · 一行一个节点链接'],
  ['clash', 'Clash / Clash Meta', '…/clash · YAML 配置'],
  ['singbox', 'sing-box', '…/singbox · JSON 配置'],
  ['surge', 'Surge', '…/surge · Surge 配置'],
  ['quantumultx', 'Quantumult X', '…/quantumultx · QX 配置'],
  ['loon', 'Loon', '…/loon · Loon 配置']
];

function sourceRow(s) {
  var meta = '';
  if (s.kind === 'url') {
    meta += (s.lastCount || 0) + ' 个节点';
    if (s.lastFetchAt) meta += ' · 上次拉取 ' + relTime(s.lastFetchAt) + '（北京时间 ' + bjDateTime(s.lastFetchAt) + '）';
    else meta += ' · 还没拉取过';
    if (s.lastStatus && s.lastStatus.indexOf('error') === 0) {
      meta += '<br><span class="err">拉取失败：' + esc(s.lastStatus.replace(/^error:\\s*/, '')) + '（该来源暂不计入合并）</span>';
    }
    meta += '<br>' + esc(truncate(s.content, 72));
  } else {
    meta += (s.lastCount || 0) + ' 个节点';
    var firstLine = String(s.content || '').split('\\n')[0];
    meta += '<br>' + esc(truncate(firstLine, 72));
  }
  var prefix = s.prefix ? ' <span class="prefix">[' + esc(s.prefix) + ']</span>' : '';
  return '<div class="row">'
    + '<div class="info"><div class="name">' + esc(s.name) + prefix + '</div>'
    + '<div class="meta">' + meta + '</div></div>'
    + '<label class="switch"><input type="checkbox" data-toggle="' + s.id + '"' + (s.enabled ? ' checked' : '') + '><span class="track"></span><span class="knob"></span></label>'
    + '<button class="edit" type="button" data-edit="' + s.id + '">编辑</button>'
    + '<button class="del" type="button" data-del="' + s.id + '">删除</button>'
    + '</div>';
}

function render() {
  if (!state) return;
  document.getElementById('authView').classList.add('hidden');
  document.getElementById('mainView').classList.remove('hidden');
  document.getElementById('footerVersion').textContent = 'v' + (state.version || '1.0');
  document.getElementById('statNodes').textContent = state.totals.nodes;
  document.getElementById('statUrl').textContent = state.totals.urlSources;
  document.getElementById('statText').textContent = state.totals.textSources;
  document.getElementById('genericLink').textContent = state.links.generic;
  document.getElementById('qrImg').src = '/api/qr?t=' + Date.now();

  var rows = '';
  FORMATS.forEach(function (f) {
    var link = state.links[f[0]] || '';
    var short = link.length > 34 ? '…' + link.slice(-33) : link;
    rows += '<div class="out-row"><div class="fmt"><div class="t">' + esc(f[1]) + '</div>'
      + '<div class="d" title="' + esc(link) + '">' + esc(f[2]) + ' · ' + esc(short) + '</div></div>'
      + '<button class="copy" type="button" data-copy="' + esc(link) + '">复制</button></div>';
  });
  document.getElementById('formatRows').innerHTML = rows;

  var urls = state.sources.filter(function (s) { return s.kind === 'url'; });
  var texts = state.sources.filter(function (s) { return s.kind === 'text'; });
  document.getElementById('urlList').innerHTML = urls.length
    ? urls.map(sourceRow).join('')
    : '<div class="empty">还没有订阅来源。点右上角「＋ 添加订阅」，把机场订阅链接加进来。</div>';
  document.getElementById('textList').innerHTML = texts.length
    ? texts.map(sourceRow).join('')
    : '<div class="empty">还没有粘贴节点。点右上角「＋ 添加节点」，粘贴单个节点链接或整份配置。</div>';
}

function loadState() {
  return api('/api/state').then(function (data) {
    state = data;
    render();
  }).catch(function (e) {
    if (e.status === 401) showAuth(!!(e.data && e.data.setupNeeded));
    else showAuth(false), authError(e.message);
  });
}

/* ---------- bottom sheet ---------- */
function openSheet(title, bodyHtml, onSave, saveLabel) {
  var root = document.getElementById('sheetRoot');
  root.innerHTML = '<div class="overlay" id="sheetOverlay"><div class="sheet">'
    + '<div class="handle"></div><h3>' + esc(title) + '</h3>'
    + bodyHtml
    + '<div class="form-err hidden" id="sheetErr"></div>'
    + '<button class="btn btn-primary save-btn" id="sheetSave" type="button">' + esc(saveLabel || '保存') + '</button>'
    + '</div></div>';
  document.getElementById('sheetOverlay').addEventListener('click', function (e) {
    if (e.target.id === 'sheetOverlay') closeSheet();
  });
  document.getElementById('sheetSave').addEventListener('click', function () {
    var btn = document.getElementById('sheetSave');
    btn.disabled = true;
    btn.textContent = '保存中…';
    Promise.resolve().then(onSave).then(function () {
      closeSheet();
      return loadState();
    }).catch(function (e) {
      var el = document.getElementById('sheetErr');
      el.textContent = e.message;
      el.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = saveLabel || '保存';
    });
  });
}
function closeSheet() {
  document.getElementById('sheetRoot').innerHTML = '';
}
function field(id, label, value, placeholder, type) {
  return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>'
    + '<input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value || '') + '" placeholder="' + esc(placeholder || '') + '"></div>';
}
function val(id) { return document.getElementById(id).value.trim(); }

function openSourceSheet(kind, source) {
  var isUrl = kind === 'url';
  var title = (source ? '编辑' : '添加') + (isUrl ? '订阅来源' : '节点');
  var body = field('fName', '名称', source && source.name, isUrl ? '例如：机场A' : '例如：自建节点')
    + field('fPrefix', '名称前缀（可选）', source && source.prefix, '例如：机场A，合并后节点名前面会加上 [机场A]');
  if (isUrl) {
    body += field('fContent', '订阅链接', source && source.content, 'https://example.com/sub?token=…', 'url')
      + field('fUa', 'User-Agent（可选，高级）', source && source.userAgent, '留空用默认，一般不用填');
  } else {
    body += '<div class="field"><label for="fContent">粘贴节点地址 / 订阅内容 / 整份配置（支持一次多个）</label>'
      + '<textarea id="fContent" placeholder="支持粘贴：单个或多个节点链接（一行一个）、base64 订阅内容、Clash / sing-box / Surge / Quantumult X / Loon 整份配置">'
      + esc(source ? source.content : '') + '</textarea></div>';
  }
  openSheet(title, body, function () {
    var payload = {
      name: val('fName'),
      kind: kind,
      content: document.getElementById('fContent').value.trim(),
      prefix: val('fPrefix')
    };
    if (isUrl) payload.userAgent = val('fUa');
    if (!payload.name) throw new Error('请填写名称');
    if (!payload.content) throw new Error(isUrl ? '请填写订阅链接' : '请粘贴节点内容');
    if (source) return api('/api/sources/' + source.id, { method: 'PUT', body: payload });
    return api('/api/sources', { method: 'POST', body: payload });
  });
}

document.getElementById('addUrlBtn').addEventListener('click', function () { openSourceSheet('url', null); });
document.getElementById('addTextBtn').addEventListener('click', function () { openSourceSheet('text', null); });
document.getElementById('genericCopy').addEventListener('click', function () {
  if (state) copyText(state.links.generic, this);
});

/* Delegated clicks: copy rows, edit, delete; toggle switches. */
document.getElementById('mainView').addEventListener('click', function (e) {
  var t = e.target;
  if (t.hasAttribute('data-copy')) { copyText(t.getAttribute('data-copy'), t); return; }
  var editId = t.getAttribute('data-edit');
  var delId = t.getAttribute('data-del');
  if (editId && state) {
    var s = state.sources.filter(function (x) { return String(x.id) === editId; })[0];
    if (s) openSourceSheet(s.kind, s);
  }
  if (delId && state) {
    var src = state.sources.filter(function (x) { return String(x.id) === delId; })[0];
    if (src && confirm('删除「' + src.name + '」？删除后它的节点不再计入合并。')) {
      api('/api/sources/' + delId, { method: 'DELETE' })
        .then(loadState)
        .catch(function (err) { alert(err.message); });
    }
  }
});
document.getElementById('mainView').addEventListener('change', function (e) {
  var t = e.target;
  var id = t.getAttribute('data-toggle');
  if (!id) return;
  api('/api/sources/' + id, { method: 'PUT', body: { enabled: t.checked } })
    .then(loadState)
    .catch(function (err) { alert(err.message); loadState(); });
});

/* ---------- management actions ---------- */
document.getElementById('refreshBtn').addEventListener('click', function () {
  var btn = this;
  btn.disabled = true;
  btn.textContent = '刷新中…';
  api('/api/refresh', { method: 'POST', body: {} })
    .then(function (data) { state = data; render(); })
    .catch(function (e) { alert(e.message); })
    .then(function () { btn.disabled = false; btn.textContent = '刷新'; });
});
document.getElementById('rotateBtn').addEventListener('click', function () {
  if (!confirm('换合并链接令牌？旧链接立刻失效，所有软件里都要换成上方的新链接。')) return;
  api('/api/rotate-token', { method: 'POST', body: {} })
    .then(loadState)
    .catch(function (e) { alert(e.message); });
});
document.getElementById('passwordBtn').addEventListener('click', function () {
  var body = field('fCurrent', '当前密码', '', '', 'password')
    + field('fNew', '新密码', '', '', 'password')
    + field('fNew2', '再输入一次新密码', '', '', 'password');
  openSheet('改登录密码', body, function () {
    var current = document.getElementById('fCurrent').value;
    var next = document.getElementById('fNew').value;
    if (!current || !next) throw new Error('请填写当前密码和新密码');
    if (next !== document.getElementById('fNew2').value) throw new Error('两次输入的新密码不一致');
    return api('/api/change-password', { method: 'POST', body: { current: current, new: next } });
  }, '修改密码');
});
document.getElementById('logoutBtn').addEventListener('click', function () {
  api('/api/logout', { method: 'POST', body: {} })
    .then(function () { state = null; showAuth(false); })
    .catch(function (e) { alert(e.message); });
});

loadState();
</script>
</body>
</html>`;
}
