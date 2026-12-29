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
<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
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
  .search-wrap { position: relative; margin-bottom: 16px; }
  .search-wrap input { width: 100%; border: none; background: var(--card); border-radius: 999px; padding: 11px 16px 11px 38px; font-size: 15px; color: var(--text); box-shadow: var(--shadow); font-family: inherit; outline: none; }
  .search-wrap .mag { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--secondary); font-size: 15px; }
  .flow-bar { height: 6px; border-radius: 99px; background: var(--code-bg); overflow: hidden; margin: 8px 0 4px; }
  .flow-fill { height: 100%; border-radius: 99px; background: var(--green); }
  .flow-fill.warn { background: #ff9f0a; }
  .flow-fill.full { background: var(--red); }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 99px; background: var(--green); margin-right: 6px; }
  .dot.err { background: var(--red); }
  .dot.off { background: var(--secondary); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .chip { border: 1px solid var(--sep); background: none; border-radius: 999px; padding: 5px 12px; font-size: 13px; color: var(--secondary); cursor: pointer; font-family: inherit; }
  .chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
  .seg { display: flex; background: var(--code-bg); border-radius: 11px; padding: 2px; margin: 4px 0 8px; }
  .seg button { flex: 1; border: none; background: none; font-size: 14px; padding: 7px; border-radius: 9px; color: var(--secondary); cursor: pointer; font-family: inherit; }
  .seg button.on { background: var(--card); color: var(--text); font-weight: 600; box-shadow: var(--shadow); }
  .node-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 14px; padding: 8px 0; border-bottom: 1px solid var(--sep); }
  .node-row:last-child { border-bottom: none; }
  .node-tag { font-size: 11px; color: var(--accent); border: 1px solid var(--sep); padding: 1px 8px; border-radius: 99px; flex: none; }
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
  .sub-row { padding: 13px 0; border-bottom: 1px solid var(--sep); }
  .sub-row:last-child { border-bottom: none; padding-bottom: 2px; }
  .sub-row:first-of-type { padding-top: 2px; }
  .sub-head { display: flex; align-items: center; gap: 12px; cursor: pointer; }
  .sub-head .info { flex: 1; min-width: 0; }
  .sub-head .name { font-size: 16px; font-weight: 600; word-break: break-all; }
  .sub-head .name .remark { color: var(--secondary); font-weight: 400; font-size: 14px; }
  .sub-head .meta { font-size: 13px; color: var(--secondary); margin-top: 2px; line-height: 1.5; }
  .sub-head .meta .off { color: var(--red); }
  .chev { color: var(--secondary); font-size: 18px; flex: none; }
  .sub-body { margin-top: 14px; }
  .check-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--sep); cursor: pointer; }
  .check-row:last-child { border-bottom: none; }
  .check-row .info { flex: 1; min-width: 0; }
  .check-row .name { font-size: 16px; }
  .check-row .meta { font-size: 13px; color: var(--secondary); margin-top: 1px; }
  .check { color: var(--accent); font-size: 20px; font-weight: 700; width: 24px; text-align: center; flex: none; }
  .check.none { color: transparent; }
  .field .hint { font-size: 13px; color: var(--secondary); margin-top: 6px; line-height: 1.5; }
  .preview { background: var(--code-bg); border-radius: 10px; padding: 12px; font-size: 14px; line-height: 1.9; word-break: break-all; }
  .preview .before { color: var(--secondary); }
  .preview .arrow { color: var(--accent); font-weight: 700; }
  .preview .gone { color: var(--red); }
  .preset-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .preset { border: none; background: var(--code-bg); color: var(--accent); font-size: 13px; font-weight: 600; border-radius: 999px; padding: 6px 12px; cursor: pointer; font-family: inherit; }

  /* Sub-Store Desktop style layout */
  .wrap { max-width: 1100px; }
  .app { display: flex; gap: 0; background: var(--card); border-radius: 18px; box-shadow: var(--shadow); overflow: hidden; min-height: 70vh; }
  .side { width: 150px; flex: none; padding: 20px 12px; border-right: 1px solid var(--sep); }
  .side .nav-item { display: flex; gap: 10px; align-items: center; padding: 11px 12px; border-radius: 11px; font-size: 15px; color: var(--secondary); cursor: pointer; margin-bottom: 4px; }
  .side .nav-item.on { color: var(--accent); font-weight: 600; background: var(--code-bg); }
  .side .nav-ic { font-size: 17px; width: 22px; text-align: center; }
  .page { flex: 1; min-width: 0; padding: 18px 20px 24px; }
  .topbar { display: flex; align-items: center; gap: 18px; margin-bottom: 16px; }
  .topbar .tb-ic { color: var(--secondary); font-size: 18px; cursor: pointer; background: none; border: none; font-family: inherit; padding: 4px; }
  .topbar h2 { flex: 1; text-align: center; font-size: 17px; font-weight: 700; color: var(--text); }
  .tabs { display: flex; gap: 22px; font-size: 15px; color: var(--secondary); margin-bottom: 6px; }
  .tabs span { cursor: pointer; padding-bottom: 6px; }
  .tabs .on { color: var(--accent); font-weight: 600; border-bottom: 2px solid var(--accent); }
  .group-title { font-size: 15px; font-weight: 700; margin: 18px 0 10px; display: flex; justify-content: space-between; align-items: center; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .sub-card { background: var(--bg); border: 1px solid var(--sep); border-radius: 14px; padding: 14px; }
  body.dark .sub-card { background: var(--code-bg); }
  .sub-card .head { display: flex; gap: 12px; align-items: center; }
  .avatar { width: 42px; height: 42px; border-radius: 12px; background: var(--red); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; flex: none; }
  .avatar.blue { background: var(--accent); } .avatar.green { background: var(--green); }
  .sub-card .nm { font-weight: 600; font-size: 16px; word-break: break-all; }
  .sub-card .mt { font-size: 12.5px; color: var(--secondary); margin-top: 2px; line-height: 1.55; word-break: break-all; }
  .sub-card .mt .err { color: var(--red); }
  .sub-card .ops { margin-left: auto; display: flex; gap: 2px; align-items: center; flex: none; }
  .sub-card .ops button { border: none; background: none; color: var(--secondary); font-size: 16px; cursor: pointer; padding: 6px 5px; font-family: inherit; }
  .sub-card .acts { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; align-items: center; }
  @media (max-width: 760px) {
    body { padding: 10px 8px 30px; }
    .side { width: 60px; padding: 16px 8px; }
    .side .nav-item span.lbl { display: none; }
    .side .nav-item { justify-content: center; }
    .grid { grid-template-columns: 1fr; }
    .page { padding: 14px 12px 20px; }
  }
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
    <div class="app">
      <div class="side" id="sideNav">
        <div class="nav-item on" data-page="subs"><span class="nav-ic">🔗</span><span class="lbl">订阅</span></div>
        <div class="nav-item" data-page="files"><span class="nav-ic">▦</span><span class="lbl">文件</span></div>
        <div class="nav-item" data-page="sync"><span class="nav-ic">⟳</span><span class="lbl">同步</span></div>
        <div class="nav-item" data-page="share"><span class="nav-ic">⇪</span><span class="lbl">分享</span></div>
        <div class="nav-item" data-page="archive"><span class="nav-ic">▤</span><span class="lbl">归档</span></div>
        <div class="nav-item" data-page="mine"><span class="nav-ic">⚙</span><span class="lbl">我的</span></div>
      </div>
      <div class="page">
        <div class="topbar">
          <button class="tb-ic" id="topRefresh" type="button" title="刷新">⟳</button>
          <button class="tb-ic" id="topAdd" type="button" title="添加">＋</button>
          <button class="tb-ic" id="topSearch" type="button" title="搜索">⌕</button>
          <h2 id="pageTitle">订阅管理</h2>
          <span style="width:84px"></span>
        </div>
        <div class="search-wrap hidden" id="searchWrap"><span class="mag">⌕</span><input id="searchInput" type="search" placeholder="搜索订阅名称"></div>

        <div class="page-sec" id="page-subs">
          <div class="tabs" id="subTabs">
            <span data-tab="all" class="on">全部</span>
            <span data-tab="remote">远程订阅</span>
            <span data-tab="local">本地订阅</span>
          </div>
          <div class="group-title"><span id="singleTitle">单条订阅</span><button class="add-btn" id="addUrlBtn" type="button">＋ 添加订阅</button></div>
          <div class="grid" id="urlList"></div>
          <div class="group-title"><span>本地 / 混合粘贴</span><button class="add-btn" id="addTextBtn" type="button">＋ 添加</button></div>
          <div class="grid" id="textList"></div>
          <div class="group-title"><span id="comboTitle">组合订阅</span><button class="add-btn" id="addSubBtn" type="button">＋ 新建组合</button></div>
          <div id="subList"></div>
        </div>

        <div class="page-sec hidden" id="page-files">
          <div class="card">
            <div class="card-head"><h2>托管文件</h2><button class="add-btn" id="addFileBtn" type="button">＋ 新建文件</button></div>
            <div id="fileList"></div>
            <div class="empty">把 Clash 配置、规则等文本放这里在线编辑，生成专属链接，软件里填这个链接就能拉。</div>
          </div>
    <div class="card">
      <div class="card-head"><h2>格式转换</h2></div>
      <div class="field">
        <label for="convertInput">粘贴订阅链接 / 节点 / 整份配置</label>
        <textarea id="convertInput" placeholder="粘贴订阅链接或节点内容，节点链接和订阅链接也可混粘"></textarea>
      </div>
      <div class="field">
        <label>转换成</label>
        <div class="check-row" id="convertFormatRow">
          <div class="info"><div class="name" id="convertFormatName">Clash / Clash Meta</div>
          <div class="meta">点这里选格式：通用 / 明文 / Clash / sing-box / Surge / Quantumult X / Loon</div></div>
          <span class="chev">›</span>
        </div>
      </div>
      <div class="field">
        <label>拉取身份和处理</label>
        <div class="chips" id="convertChips">
          <button class="chip on" type="button" data-convert-ua="auto">身份：自动</button>
          <button class="chip" type="button" data-convert-ua="clash">Clash</button>
          <button class="chip" type="button" data-convert-ua="shadowrocket">小火箭</button>
          <button class="chip" type="button" data-convert-ua="v2rayng">v2rayNG</button>
          <button class="chip on" type="button" data-convert-opt="dedupe">去重</button>
          <button class="chip" type="button" data-convert-opt="sort">按名称排序</button>
          <button class="chip" type="button" data-convert-opt="filterInfo">过滤信息节点</button>
        </div>
      </div>
      <div class="form-err hidden" id="convertErr"></div>
      <button class="btn btn-primary save-btn" id="convertBtn" type="button">转换</button>
      <div id="convertResultWrap" class="hidden">
        <div class="field" style="margin-top:14px">
          <label id="convertResultLabel">转换结果</label>
          <textarea id="convertResult" readonly></textarea>
        </div>
        <button class="btn btn-plain save-btn" id="convertCopy" type="button">复制结果</button>
      </div>
    </div>

        </div>

        <div class="page-sec hidden" id="page-sync">
          <div class="card">
            <div class="card-head"><h2>同步</h2></div>
            <div class="action">
              <div class="info">
                <div class="title">立即刷新</div>
                <div class="desc">重新拉取所有订阅来源。平时自动缓存，不用手动刷。</div>
              </div>
              <button class="btn btn-plain" id="refreshBtn" type="button">刷新</button>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">VPS 拉取助手 <span id="helperStatus"></span></div>
                <div class="desc">机场拦 Cloudflare 拉不到时，助手在你的 VPS 上自动拉取送回。装一次，以后全自动。</div>
              </div>
              <button class="btn btn-plain" id="helperBtn" type="button">安装命令</button>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">备份</div>
                <div class="desc">导出全部订阅、组合和规则成一个文件，存好。</div>
              </div>
              <button class="btn btn-plain" id="backupBtn" type="button">导出备份</button>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">恢复</div>
                <div class="desc">选之前导出的备份文件，订阅和组合会加回来（链接令牌重新生成）。</div>
              </div>
              <button class="btn btn-plain" id="restoreBtn" type="button">导入恢复</button>
              <input type="file" id="restoreFile" accept=".json,application/json" class="hidden">
            </div>
            <div class="action">
              <div class="info">
                <div class="title">Gist 云同步 <span id="gistStatus"></span></div>
                <div class="desc">把备份同步到你自己的 GitHub 私密 Gist，换机拉回来。令牌只存在面板里。</div>
              </div>
              <button class="btn btn-plain" id="gistBtn" type="button">设置 / 同步</button>
            </div>
          </div>
        </div>

        <div class="page-sec hidden" id="page-share">
          <div class="card">
            <div class="card-head"><h2>限时分享</h2><button class="add-btn" id="addShareBtn" type="button">＋ 新建分享</button></div>
            <div id="shareList"></div>
            <div class="empty">给别人一条带过期时间的订阅链接，到期自动失效，不暴露你的主链接。</div>
          </div>
    <div class="card">
      <div class="card-head"><h2>短链接</h2></div>
      <div class="field">
        <label for="shortUrl">长链接</label>
        <input id="shortUrl" type="url" placeholder="把长链接粘贴进来，例如合并订阅链接">
      </div>
      <div class="field">
        <label for="shortCode">自定义后缀（可选）</label>
        <input id="shortCode" type="text" placeholder="留空自动生成，例如填 zhangsan 就是 /s/zhangsan">
      </div>
      <div class="form-err hidden" id="shortErr"></div>
      <button class="btn btn-primary save-btn" id="shortBtn" type="button">生成短链接</button>
      <div id="shortList" style="margin-top:8px"></div>
    </div>

        </div>

        <div class="page-sec hidden" id="page-archive">
          <div class="group-title"><span>已停用的订阅</span></div>
          <div class="grid" id="archiveList"></div>
          <div class="empty" style="margin-top:10px">停用的单条/组合订阅放这里，点开关重新启用就回订阅页。</div>
        </div>

        <div class="page-sec hidden" id="page-mine">
          <div class="card">
            <div class="card-head"><h2>我的</h2></div>
            <div class="action">
              <div class="info"><div class="title">总览</div>
              <div class="desc" id="mineStats">—</div></div>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">外观</div>
                <div class="desc">自动按北京时间切换，或固定浅色/深色。</div>
              </div>
              <div class="chips" id="themeChips" style="margin-top:0">
                <button class="chip" type="button" data-theme-pref="auto">自动</button>
                <button class="chip" type="button" data-theme-pref="light">浅色</button>
                <button class="chip" type="button" data-theme-pref="dark">深色</button>
              </div>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">改登录密码</div>
                <div class="desc">管理页登录密码，和订阅链接令牌分开。</div>
              </div>
              <button class="btn btn-plain" id="passwordBtn" type="button">修改</button>
            </div>
            <div class="action">
              <div class="info">
                <div class="title">退出登录</div>
                <div class="desc">退出后需要重新输入登录密码。</div>
              </div>
              <button class="btn btn-plain" id="logoutBtn" type="button">退出</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <footer><span id="footerVersion">v2.7.0</span> · 北京时间 <span id="footerClock">--:--</span><br>白天 07:00–18:00 浅色，夜里自动深色</footer>
</div>

<div id="sheetRoot"></div>

<script>
'use strict';
var state = null;
var setupMode = false;
var expandedSubId = null;
var formatsOpenId = null;
var convertTarget = 'clash';

/* ---------- Beijing time + theme ---------- */
function bjNow() { return new Date(Date.now() + 8 * 3600 * 1000); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function bjClock(ts) {
  var d = new Date(ts + 8 * 3600 * 1000);
  return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}
function bjDateInput(ts) {
  var d = new Date(ts + 8 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0')
    + '-' + String(d.getUTCDate()).padStart(2, '0');
}
function bjDateTime(ts) {
  var d = new Date(ts + 8 * 3600 * 1000);
  return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日 ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}
function themePref() {
  try { return localStorage.getItem('themePref') || 'auto'; } catch (e) { return 'auto'; }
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
  var pref = themePref();
  var dark = pref === 'dark' ? true : pref === 'light' ? false
    : (manualDark !== null ? manualDark : autoDark());
  document.querySelectorAll('#themeChips .chip').forEach(function (el) {
    el.classList.toggle('on', el.getAttribute('data-theme-pref') === pref);
  });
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
  ['generic', '通用（base64）', '…/sub · 和上面通用链接一样'],
  ['plain', '明文节点列表', '…/sub.txt · 一行一个节点链接'],
  ['clash', 'Clash / Clash Meta', '…/clash · YAML 配置'],
  ['singbox', 'sing-box', '…/singbox · JSON 配置'],
  ['surge', 'Surge', '…/surge · Surge 配置'],
  ['quantumultx', 'Quantumult X', '…/quantumultx · QX 配置'],
  ['loon', 'Loon', '…/loon · Loon 配置']
];

function fmtBytes(n) {
  if (!n && n !== 0) return '';
  var units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var i = 0;
  var v = Number(n);
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(1)) + ' ' + units[i];
}
function flowHtml(flow) {
  if (!flow || !flow.total) return '';
  var used = (flow.upload || 0) + (flow.download || 0);
  var pct = Math.min(100, Math.round(used / flow.total * 100));
  var cls = pct >= 90 ? 'full' : (pct >= 70 ? 'warn' : '');
  var text = '流量 ' + fmtBytes(used) + ' / ' + fmtBytes(flow.total)
    + ' · 剩余 ' + fmtBytes(Math.max(0, flow.total - used));
  if (flow.expire) {
    var days = Math.ceil((flow.expire * 1000 - Date.now()) / 86400000);
    text += days >= 0 ? ' · ' + days + ' 天后到期' : ' · 已到期';
  }
  return '<div class="flow-bar"><div class="flow-fill ' + cls + '" style="width:' + pct + '%"></div></div>'
    + '<div class="meta">' + text + '</div>';
}
function helperHintHtml() {
  if (state.helper && state.helper.online) {
    return '<br><span class="err">已自动排队，VPS 助手拉取中，1 分钟内自动补齐。</span>';
  }
  return '<br><span class="err">CF 拉不到这家机场，装 VPS 拉取助手后自动拉（管理卡里生成安装命令，VPS 上粘一行）。</span>';
}
function sourceRow(s) {
  var meta = '';
  var countText = s.hasRules
    ? '过滤后 ' + s.displayCount + ' 个节点（原 ' + (s.lastCount || 0) + ' 个）'
    : (s.lastCount || 0) + ' 个节点';
  if (s.kind === 'url') {
    meta += countText;
    if (s.lastFetchAt) meta += ' · 上次拉取 ' + relTime(s.lastFetchAt) + '（北京时间 ' + bjDateTime(s.lastFetchAt) + '）';
    else meta += ' · 还没拉取过';
    if (s.lastStatus && s.lastStatus.indexOf('error') === 0) {
      meta += '<br><span class="err">拉取失败：' + esc(s.lastStatus.replace(/^error:\\s*/, '')) + '（该来源暂不计入合并）</span>';
      meta += helperHintHtml();
    }
    meta += '<br>' + esc(truncate(s.content, 72));
  } else {
    meta += countText;
    if (s.hasSubscriptionLinks) meta += ' · 含订阅链接，自动刷新';
    if (s.lastStatus && s.lastStatus.indexOf('partial') === 0) {
      meta += '<br><span class="err">' + esc(s.lastStatus.replace(/^partial:\s*/, '')) + '</span>';
    } else if (s.lastStatus && s.lastStatus.indexOf('error') === 0) {
      meta += '<br><span class="err">订阅链接拉取失败（该来源暂不计入合并）</span>';
      meta += helperHintHtml();
    }
    var firstLine = String(s.content || '').split('\\n')[0];
    meta += '<br>' + esc(truncate(firstLine, 72));
  }
  var prefix = s.prefix ? ' <span class="prefix">[' + esc(s.prefix) + ']</span>' : '';
  var failed = s.lastStatus && s.lastStatus.indexOf('error') === 0;
  var dotCls = !s.enabled ? 'off' : (failed ? 'err' : '');
  var avCls = s.kind === 'url' ? '' : ' blue';
  return '<div class="sub-card"><div class="head">'
    + '<div class="avatar' + avCls + '">' + esc(String(s.name || '?').slice(0, 2)) + '</div>'
    + '<div style="flex:1;min-width:0"><div class="nm"><span class="dot ' + dotCls + '"></span>' + esc(s.name) + prefix + '</div>'
    + '<div class="mt">' + meta + '</div></div>'
    + '<div class="ops"><button type="button" data-rename="' + s.id + '" title="节点编辑">✎</button>'
    + '<button type="button" data-source-link="' + s.id + '" title="订阅链接">»</button></div></div>'
    + flowHtml(s.flow)
    + '<div class="acts">'
    + '<label class="switch"><input type="checkbox" data-toggle="' + s.id + '"' + (s.enabled ? ' checked' : '') + '><span class="track"></span><span class="knob"></span></label>'
    + '<button class="chip" type="button" data-source-link="' + s.id + '">订阅链接</button>'
    + '<button class="chip" type="button" data-preview="' + s.id + '">预览</button>'
    + '<button class="chip" type="button" data-rename="' + s.id + '">节点编辑</button>'
    + '<button class="chip" type="button" data-del="' + s.id + '" style="color:var(--red)">删除</button>'
    + '</div></div>';
}

function subRow(sub) {
  var expanded = expandedSubId === sub.id;
  var remarkNote = sub.remark && sub.remark !== sub.name
    ? ' <span class="remark">备注名「' + esc(sub.remark) + '」</span>' : '';
  var meta = '备注名「' + esc(sub.remarkText) + '」 · ' + sub.nodeCount + ' 个节点 · 包含 '
    + sub.sourceIds.length + ' 个来源';
  if (!sub.enabled) meta += ' · <span class="off">已停用，链接拉不到更新</span>';
  var html = '<div class="sub-card" style="margin-bottom:12px"><div class="sub-head" data-sub-head="' + sub.id + '">'
    + '<div class="avatar green">' + esc(String(sub.name || '合').slice(0, 1)) + '</div>'
    + '<div class="info"><div class="name">' + esc(sub.name) + remarkNote + '</div>'
    + '<div class="meta">' + meta + '</div>' + flowHtml(sub.flow) + '</div>'
    + '<label class="switch"><input type="checkbox" data-sub-toggle="' + sub.id + '"'
    + (sub.enabled ? ' checked' : '') + '><span class="track"></span><span class="knob"></span></label>'
    + '<button class="edit" type="button" data-sub-edit="' + sub.id + '">编辑</button>'
    + '<button class="del" type="button" data-sub-del="' + sub.id + '">删除</button>'
    + '<span class="chev">' + (expanded ? '⌄' : '›') + '</span></div>';
  if (expanded) {
    html += '<div class="sub-body">'
      + '<div class="link-row"><div class="link-text">' + esc(sub.links.generic) + '</div>'
      + '<button class="btn btn-primary" type="button" data-copy="' + esc(sub.links.generic) + '">复制</button></div>'
      + '<div class="qr-area"><div class="qr-box"><img src="/api/qr?id=' + sub.id + '&t=' + Date.now()
      + '" alt="订阅二维码" width="132" height="132"></div>'
      + '<div class="qr-note">通用链接，备注名 <b>' + esc(sub.remarkText)
      + '</b>，Shadowrocket（小火箭）/ Karing / v2rayN / NekoBox / Hiddify 扫码或粘贴导入。其它软件点下面展开对应的链接。</div></div>'
      + '<div class="chips">' + FORMATS.map(function (f) {
          return '<button class="chip" type="button" data-copy="' + esc(sub.links[f[0]] || '') + '">复制 ' + esc(f[1].split('（')[0]) + '</button>';
        }).join('') + '</div>'
      + '<div class="action" style="border-bottom:none;padding-bottom:2px;cursor:pointer" data-fmt-toggle="' + sub.id + '">'
      + '<div class="info"><div class="title" style="font-size:15px">其它软件格式链接</div>'
      + '<div class="desc">明文 / Clash / sing-box / Surge / Quantumult X / Loon，点开再复制</div></div>'
      + '<span class="chev">' + (formatsOpenId === sub.id ? '⌄' : '›') + '</span></div>';
    if (formatsOpenId === sub.id) {
      FORMATS.slice(1).forEach(function (f) {
        var link = sub.links[f[0]] || '';
        var short = link.length > 34 ? '…' + link.slice(-33) : link;
        html += '<div class="out-row"><div class="fmt"><div class="t">' + esc(f[1]) + '</div>'
          + '<div class="d" title="' + esc(link) + '">' + esc(f[2]) + ' · ' + esc(short) + '</div></div>'
          + '<button class="copy" type="button" data-copy="' + esc(link) + '">复制</button></div>';
      });
    }
    html += '<div class="action" style="border-top:1px solid var(--sep);margin-top:6px">'
      + '<div class="info"><div class="title">换这条的令牌</div>'
      + '<div class="desc">旧链接立刻失效，只影响这一条。已导入软件的节点还能连，要彻底切断，去机场重置订阅或服务器换凭证。</div></div>'
      + '<button class="btn btn-plain" type="button" data-sub-rotate="' + sub.id + '">执行</button></div>'
      + '</div>';
  }
  return html + '</div>';
}

function shortRow(link) {
  var shortText = link.shortUrl.replace(/^https?:\\/\\//, '');
  return '<div class="row"><div class="info"><div class="name">' + esc(shortText) + '</div>'
    + '<div class="meta">指向 ' + esc(truncate(link.url, 56)) + ' · 已打开 ' + link.clicks + ' 次</div></div>'
    + '<button class="edit" type="button" data-copy="' + esc(link.shortUrl) + '">复制</button>'
    + '<button class="del" type="button" data-short-del="' + link.id + '">删除</button></div>';
}

function render() {
  if (!state) return;
  document.getElementById('authView').classList.add('hidden');
  document.getElementById('mainView').classList.remove('hidden');
  document.getElementById('footerVersion').textContent = 'v' + (state.version || '1.0');
  var totalFlow = state.totals.flow;
  var flowPct = totalFlow && totalFlow.total
    ? Math.min(100, Math.round(((totalFlow.upload || 0) + (totalFlow.download || 0)) / totalFlow.total * 100)) + '%'
    : '—';
  document.getElementById('mineStats').textContent =
    '组合订阅 ' + state.totals.subscriptions + ' 条 · 远程订阅 ' + state.totals.urlSources
    + ' 条 · 本地/混合 ' + state.totals.textSources + ' 条 · 流量已用 ' + flowPct;
  document.getElementById('singleTitle').textContent =
    '单条订阅 (' + state.sources.filter(function (x) { return x.kind === 'url' && x.enabled; }).length + ')';
  document.getElementById('comboTitle').textContent =
    '组合订阅 (' + state.subscriptions.filter(function (x) { return x.enabled; }).length + ')';
  var query = (document.getElementById('searchInput').value || '').trim().toLowerCase();
  var matchQ = function (name) { return !query || String(name || '').toLowerCase().indexOf(query) >= 0; };
  if (expandedSubId === null && state.subscriptions.length) {
    expandedSubId = state.subscriptions[0].id;
  }
  var shownSubs = state.subscriptions.filter(function (x) { return x.enabled && (matchQ(x.name) || matchQ(x.remarkText)); });
  var hs = document.getElementById('helperStatus');
  if (hs && state.helper) {
    hs.textContent = (state.helper.online ? '· 在线' : (state.helper.configured ? '· 离线' : '· 未安装'))
      + (state.helper.lastReport ? ' · ' + state.helper.lastReport : '');
    hs.style.color = state.helper.online ? '#30d158' : '#ff9500';
  }
  document.getElementById('subList').innerHTML = shownSubs.length
    ? shownSubs.map(subRow).join('')
    : '<div class="empty">还没有合并订阅。点右上角「＋ 新建」，给每人或每台设备建一条。</div>';
  document.getElementById('shortList').innerHTML = (state.shortLinks || []).map(shortRow).join('');

  var urls = state.sources.filter(function (s) { return s.kind === 'url' && s.enabled && matchQ(s.name); });
  var texts = state.sources.filter(function (s) { return s.kind === 'text' && s.enabled && matchQ(s.name); });
  if (subTab === 'remote') texts = [];
  if (subTab === 'local') urls = [];
  var archived = state.sources.filter(function (s) { return !s.enabled; });
  var archivedSubs = state.subscriptions.filter(function (x) { return !x.enabled; });
  document.getElementById('archiveList').innerHTML =
    (archived.length || archivedSubs.length)
      ? archived.map(sourceRow).join('') + archivedSubs.map(subRow).join('')
      : '<div class="empty">没有停用的订阅。</div>';
  document.getElementById('fileList').innerHTML = (state.files || []).length
    ? state.files.map(fileRow).join('') : '<div class="empty">还没有托管文件。</div>';
  document.getElementById('shareList').innerHTML = (state.shares || []).length
    ? state.shares.map(shareRow).join('') : '<div class="empty">还没有限时分享。</div>';
  var gs = document.getElementById('gistStatus');
  if (gs && state.gist) {
    gs.textContent = state.gist.configured
      ? '· 已配置' + (state.gist.lastSync ? ' · 上次同步 ' + relTime(state.gist.lastSync) : '')
      : '· 未配置';
    gs.style.color = state.gist.configured ? '#30d158' : '#ff9500';
  }
  document.getElementById('urlList').innerHTML = urls.length
    ? urls.map(sourceRow).join('')
    : '<div class="empty">还没有订阅来源。点右上角「＋ 添加订阅」，把机场订阅链接加进来。</div>';
  document.getElementById('textList').innerHTML = texts.length
    ? texts.map(sourceRow).join('')
    : '<div class="empty">还没有内容。点右上角「＋ 添加」，节点链接和订阅链接可以混在一起粘，一行一个。</div>';
}

var currentPage = 'subs';
var subTab = 'all';
var PAGE_TITLES = { subs: '订阅管理', files: '文件', sync: '同步', share: '分享', archive: '归档', mine: '我的' };
function showPage(page) {
  currentPage = page;
  document.querySelectorAll('#sideNav .nav-item').forEach(function (el) {
    el.classList.toggle('on', el.getAttribute('data-page') === page);
  });
  document.querySelectorAll('.page-sec').forEach(function (el) {
    el.classList.toggle('hidden', el.id !== 'page-' + page);
  });
  document.getElementById('pageTitle').textContent = PAGE_TITLES[page] || '订阅管理';
}
document.getElementById('sideNav').addEventListener('click', function (e) {
  var item = e.target.closest('[data-page]');
  if (item) showPage(item.getAttribute('data-page'));
});
document.getElementById('subTabs').addEventListener('click', function (e) {
  var tab = e.target.getAttribute('data-tab');
  if (!tab) return;
  subTab = tab;
  document.querySelectorAll('#subTabs span').forEach(function (el) {
    el.classList.toggle('on', el.getAttribute('data-tab') === tab);
  });
  render();
});
document.getElementById('topSearch').addEventListener('click', function () {
  var wrap = document.getElementById('searchWrap');
  wrap.classList.toggle('hidden');
  if (!wrap.classList.contains('hidden')) document.getElementById('searchInput').focus();
});
document.getElementById('topRefresh').addEventListener('click', function () { loadState(); });
document.getElementById('topAdd').addEventListener('click', function () {
  showPage('subs');
  openSourceSheet('text', null);
});
document.getElementById('backupBtn').addEventListener('click', function () {
  api('/api/backup').then(function (data) {
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sub-merge-backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }).catch(function (e) { alert(e.message); });
});
document.getElementById('restoreBtn').addEventListener('click', function () {
  document.getElementById('restoreFile').click();
});
document.getElementById('restoreFile').addEventListener('change', function () {
  var file = this.files && this.files[0];
  if (!file) return;
  file.text().then(function (text) {
    return api('/api/backup/import', { method: 'POST', body: JSON.parse(text) });
  }).then(function (data) {
    alert('恢复完成，加回 ' + data.sources + ' 条订阅，链接令牌已重新生成。');
    return loadState();
  }).catch(function (e) { alert('恢复失败：' + e.message); });
  this.value = '';
});

function fileRow(f) {
  return '<div class="row"><div class="info"><div class="name">' + esc(f.name) + '</div>'
    + '<div class="meta">' + f.size + ' 字节 · 更新 ' + relTime(f.updatedAt) + '<br>' + esc(f.url) + '</div></div>'
    + '<button class="edit" type="button" data-copy="' + esc(f.url) + '">复制链接</button>'
    + '<button class="edit" type="button" data-file-edit="' + f.id + '">编辑</button>'
    + '<button class="del" type="button" data-file-del="' + f.id + '">删除</button></div>';
}
function shareRow(sh) {
  var target = sh.kind === 'custom' ? (sh.customName || '链接')
    : sh.kind === 'source'
    ? (state.sources.filter(function (x) { return x.id === sh.targetId; })[0] || {}).name
    : (state.subscriptions.filter(function (x) { return x.id === sh.targetId; })[0] || {}).name;
  var usage = (sh.limitBytes > 0
    ? '总已用 ' + fmtBytes(sh.usedBytes) + ' / ' + fmtBytes(sh.limitBytes)
    : '总已用 ' + fmtBytes(sh.usedBytes) + ' · 总量不限')
    + (sh.monthlyLimitBytes > 0
      ? ' · 本周期 ' + fmtBytes(sh.monthUsedBytes) + ' / ' + fmtBytes(sh.monthlyLimitBytes)
        + '（每月 ' + (sh.resetDay || 1) + ' 号重置）'
      : '');
  var pct = sh.limitBytes > 0 ? Math.min(100, Math.round(sh.usedBytes / sh.limitBytes * 100)) : 0;
  return '<div class="row"><div class="info"><div class="name">' + esc(target || '已删除')
    + (sh.nodeFilter ? ' · 规则：' + esc(sh.nodeFilter) : '') + '</div>'
    + '<div class="meta">' + (sh.expired ? '<span class="err">已停用（到期或流量用尽）</span>'
      : (sh.expiresAt ? '到期 ' + bjDateTime(sh.expiresAt) : '不设到期日'))
    + ' · 打开 ' + sh.hits + ' 次<br>' + usage + '<br>' + esc(sh.url) + '</div>'
    + (sh.limitBytes > 0 ? '<div class="flow-bar"><div class="flow-fill' + (pct >= 90 ? ' full' : pct >= 70 ? ' warn' : '') + '" style="width:' + pct + '%"></div></div>' : '')
    + '</div>'
    + '<button class="edit" type="button" data-copy="' + esc(sh.url) + '">复制</button>'
    + '<button class="edit" type="button" data-share-edit="' + sh.id + '">管理</button>'
    + '<button class="del" type="button" data-share-del="' + sh.id + '">删除</button></div>';
}
function openFileSheet(file) {
  var body = field('fFileName', '文件名', file && file.name, '例如 config.yaml / rules.txt')
    + '<div class="field"><label for="fFileContent">内容</label>'
    + '<textarea id="fFileContent" style="min-height:260px" placeholder="把配置文本粘进来">'
    + esc(file ? file.content : '') + '</textarea></div>';
  openSheet(file ? '编辑文件' : '新建托管文件', body, function () {
    var payload = { name: val('fFileName'), content: document.getElementById('fFileContent').value };
    if (!payload.name) throw new Error('请填写文件名');
    if (file) return api('/api/files/' + file.id, { method: 'PUT', body: payload }).then(loadState);
    return api('/api/files', { method: 'POST', body: payload }).then(loadState);
  });
}
document.getElementById('addFileBtn').addEventListener('click', function () { openFileSheet(null); });
document.getElementById('addShareBtn').addEventListener('click', function () {
  var targets = [{ kind: 'custom', id: 0, label: '粘贴一条链接 / 节点' }].concat(state.subscriptions
    .map(function (x) { return { kind: 'subscription', id: x.id, label: '组合：' + x.name + (x.enabled ? '' : '（已停用）') }; })
    .concat(state.sources
      .map(function (x) { return { kind: 'source', id: x.id, label: '单条：' + x.name + (x.enabled ? '' : '（已停用）') }; })));
  var selected = 0;
  var body = '<div class="field"><label>分享哪条</label>'
    + (state.sources.length ? '' : '<div class="hint">面板里还没有单条来源，所以这里只有组合；单条链接/节点选第一项粘贴即可，或先去订阅页添加来源。</div>')
    + targets.map(function (t, i) {
        return '<div class="check-row" data-share-target="' + i + '"><div class="info"><div class="name">'
          + esc(t.label) + '</div></div><span class="check' + (i === 0 ? '' : ' none') + '">✓</span></div>';
      }).join('')
    + '</div><div id="shareCustomBox">'
    + field('fShareCustomName', '分享名称（不填自动命名）', '', '不填就叫链接1、链接2…，以后在管理里能改')
    + '<div class="field"><label for="fShareCustomContent">粘贴链接 / 节点</label>'
    + '<textarea id="fShareCustomContent" style="min-height:120px" placeholder="订阅链接、单个节点链接、多个节点混粘都可以"></textarea></div></div>'
    + field('fShareNodeFilter', '节点筛选 / 改名（用话说就行，不填 = 全部）', '', '例如：只要香港和日本，不要美国；把香港换成HK')
    + field('fShareLimit', '总流量上限 GB（0 = 不限）', '0', '用完自动停')
    + field('fShareMonthly', '月流量上限 GB（0 = 不限）', '0', '每月用尽就停，下个周期从零开始计')
    + field('fShareResetDay', '月流量重置日（每月几号，1-28）', '1', '例如填 15，就是每月 15 号重新开始计')
    + '<div class="field"><label>到期日（不填 = 不设到期）</label>'
    + '<input type="date" id="fShareExpiry">'
    + '<div class="chips" id="shareDays" style="margin-top:8px">'
    + [0, 1, 7, 30, 90, 365].map(function (d) {
        return '<button class="chip" type="button" data-days="' + d + '">'
          + (d === 0 ? '不设到期日' : d + ' 天后') + '</button>';
      }).join('') + '</div></div>';
  openSheet('新建限时分享', body, function () {
    var t = targets[selected];
    return api('/api/shares', { method: 'POST', body: { kind: t.kind, targetId: t.id, expiresDate: val('fShareExpiry'), resetDay: Number(val('fShareResetDay')) || 1, limitGB: Number(val('fShareLimit')) || 0, monthlyLimitGB: Number(val('fShareMonthly')) || 0, nodeFilter: val('fShareNodeFilter'), customName: val('fShareCustomName'), customContent: document.getElementById('fShareCustomContent').value } })
      .then(function (data) { alert('分享链接：' + data.url); return loadState(); });
  }, '生成');
  document.querySelectorAll('[data-share-target]').forEach(function (el) {
    el.addEventListener('click', function () {
      selected = Number(el.getAttribute('data-share-target'));
      document.querySelectorAll('[data-share-target] .check').forEach(function (c, i) {
        c.classList.toggle('none', i !== selected);
      });
      document.getElementById('shareCustomBox').style.display =
        targets[selected].kind === 'custom' ? '' : 'none';
    });
  });
  document.querySelectorAll('#shareDays .chip').forEach(function (el) {
    el.addEventListener('click', function () {
      var d = Number(el.getAttribute('data-days'));
      var input = document.getElementById('fShareExpiry');
      if (d === 0) { input.value = ''; }
      else {
        var t = new Date(Date.now() + 8 * 3600 * 1000 + d * 86400000);
        input.value = t.getUTCFullYear() + '-'
          + String(t.getUTCMonth() + 1).padStart(2, '0') + '-'
          + String(t.getUTCDate()).padStart(2, '0');
      }
      document.querySelectorAll('#shareDays .chip').forEach(function (c) {
        c.classList.toggle('on', c === el);
      });
    });
  });
});
document.getElementById('gistBtn').addEventListener('click', function () {
  var body = '<div class="field"><label for="fGistToken">GitHub 令牌（只需 gist 权限）</label>'
    + '<input id="fGistToken" type="password" placeholder="' + (state.gist && state.gist.configured ? '已保存，留空不改' : 'ghp_...') + '"></div>'
    + field('fGistId', 'Gist ID（首次推送自动生成）', state.gist && state.gist.gistId, '留空自动创建')
    + '<div class="chips"><button class="chip" type="button" id="gistPush">推送到 Gist</button>'
    + '<button class="chip" type="button" id="gistPull">从 Gist 拉回</button></div>';
  openSheet('Gist 云同步', body, function () {
    return api('/api/gist/config', { method: 'POST', body: {
      token: document.getElementById('fGistToken').value.trim(),
      gistId: val('fGistId')
    } }).then(loadState);
  }, '保存设置');
  var saveThen = function (path, okMsg) {
    api('/api/gist/config', { method: 'POST', body: {
      token: document.getElementById('fGistToken').value.trim(), gistId: val('fGistId')
    } }).then(function () { return api(path, { method: 'POST', body: {} }); })
      .then(function () { alert(okMsg); return loadState(); })
      .catch(function (e) { alert(e.message); });
  };
  document.getElementById('gistPush').addEventListener('click', function () { saveThen('/api/gist/push', '已推送到 Gist'); });
  document.getElementById('gistPull').addEventListener('click', function () { saveThen('/api/gist/pull', '已从 Gist 拉回'); });
});
document.getElementById('themeChips').addEventListener('click', function (e) {
  var pref = e.target.getAttribute('data-theme-pref');
  if (!pref) return;
  try { localStorage.setItem('themePref', pref); } catch (err) {}
  applyTheme();
});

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

var REGION_OPTS = ['香港', '台湾', '日本', '新加坡', '美国', '韩国', '英国', '德国', '法国', '加拿大', '澳大利亚'];
var PROTOCOL_OPTS = [['trojan', 'Trojan'], ['hysteria2', 'Hysteria2'], ['vless', 'VLESS'], ['vmess', 'VMess'], ['shadowsocks', 'Shadowsocks'], ['tuic', 'TUIC'], ['anytls', 'AnyTLS'], ['wireguard', 'WireGuard']];
function operatorFieldsHtml(source) {
  var o = (source && source.options) || {};
  var regions = o.regions || [];
  var protocols = o.protocols || [];
  var html = '<div class="field"><label>节点操作（参照 Sub-Store）</label>'
    + '<div class="hint" style="margin:0 0 6px">地区过滤（不选 = 全部保留）</div><div class="chips" id="regionChips">'
    + REGION_OPTS.map(function (r) {
        return '<button class="chip' + (regions.indexOf(r) >= 0 ? ' on' : '') + '" type="button" data-region="' + r + '">' + r + '</button>';
      }).join('')
    + '</div><div class="hint" style="margin:10px 0 6px">协议过滤（不选 = 全部保留）</div><div class="chips" id="protocolChips">'
    + PROTOCOL_OPTS.map(function (p) {
        return '<button class="chip' + (protocols.indexOf(p[0]) >= 0 ? ' on' : '') + '" type="button" data-protocol="' + p[0] + '">' + p[1] + '</button>';
      }).join('')
    + '</div></div>';
  html += switchRow('fFlag', '旗帜标记', '节点名前自动加地区旗帜', !!o.flag)
    + switchRow('fUdp', 'UDP 转发', '输出节点开启 UDP', !!o.udp)
    + switchRow('fSkipCert', '跳过证书验证', '输出节点跳过 TLS 证书验证', !!o.skipCert);
  return html;
}
function switchRow(id, title, desc, on) {
  return '<div class="action"><div class="info"><div class="title" style="font-size:15px">' + title + '</div>'
    + '<div class="desc">' + desc + '</div></div>'
    + '<label class="switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>'
    + '<span class="track"></span><span class="knob"></span></label></div>';
}
function collectOperatorOptions() {
  var pick = function (attr) {
    return Array.prototype.map.call(
      document.querySelectorAll('#sheetRoot [data-' + attr + '].on'),
      function (el) { return el.getAttribute('data-' + attr); });
  };
  return {
    regions: pick('region'),
    protocols: pick('protocol'),
    flag: document.getElementById('fFlag').checked,
    udp: document.getElementById('fUdp').checked,
    skipCert: document.getElementById('fSkipCert').checked
  };
}
document.addEventListener('click', function (e) {
  var chip = e.target.closest('#regionChips .chip, #protocolChips .chip');
  if (chip) chip.classList.toggle('on');
});

function openSourceSheet(kind, source) {
  var isUrl = kind === 'url';
  var title = (source ? '编辑' : '添加') + (isUrl ? '订阅来源' : '节点');
  var body = field('fName', '名称', source && source.name, isUrl ? '例如：机场A' : '例如：自建节点')
    + field('fPrefix', '名称前缀（可选）', source && source.prefix, '例如：机场A，合并后节点名前面会加上 [机场A]');
  if (isUrl) {
    body += field('fContent', '订阅链接', source && source.content, 'https://example.com/sub?token=…', 'url')
      + field('fUa', 'User-Agent（可选，高级）', source && source.userAgent, '留空用默认，一般不用填');
  } else {
    body += '<div class="field"><label for="fContent">粘贴节点 / 订阅链接 / 整份配置（可混粘）</label>'
      + '<textarea id="fContent" placeholder="节点链接和订阅链接可以混在一起粘，一行一个；也支持 base64 订阅内容、Clash / sing-box / Surge / Quantumult X / Loon 整份配置。订阅链接会自动拉取并定时刷新。">'
      + esc(source ? source.content : '') + '</textarea></div>'
      + field('fUa', 'User-Agent（可选，高级）', source && source.userAgent, '混粘了订阅链接时拉取用，留空用默认');
  }
  body += '<div class="field" id="renameSection"><label for="fRules">节点改名 / 过滤（用大白话写，可选）</label>'
    + '<textarea id="fRules" style="min-height:80px" placeholder="例如：去掉开头的[机场A]，去掉结尾的数字，去掉所有emoji，排除剩余流量和官网">'
    + esc(source ? source.rules : '') + '</textarea>'
    + '<div class="preset-row">'
    + '<button class="preset" type="button" data-preset="排除剩余流量、官网、过期、续费、套餐、到期">排除信息节点</button>'
    + '<button class="preset" type="button" data-preset="去掉所有emoji">去掉 emoji</button>'
    + '<button class="preset" type="button" data-preset="去掉结尾的数字">去掉结尾数字</button>'
    + '<button class="preset" type="button" data-preset="去掉所有空格，去掉所有符号">去掉空格和符号</button>'
    + '</div>'
    + '<div class="hint">能听懂：去掉开头/结尾/中间/所有的字或符号、去掉数字/字母/符号/空格/括号内容、把A换成B、只保留、排除。一句一条或逗号分开。</div></div>'
    + '<div class="field" id="previewWrap"><label id="previewLabel">效果预览</label>'
    + '<div class="preview" id="previewBox">'
    + (source ? '正在生成预览…' : '保存来源后，编辑时这里会演示改前改后。')
    + '</div></div>'
    + '<div class="field"><label>高级选项（正则）</label>'
    + '<div class="check-row" id="advancedToggle"><div class="info"><div class="name">正则过滤和重命名</div>'
    + '<div class="meta">排除正则、只保留正则、重命名规则都在下面</div></div><span class="chev" id="advancedChev">⌄</span></div>'
    + '<div id="advancedBody" style="margin-top:12px">'
    + field('fExcludeRegex', '排除正则', source && source.excludeRegex, '节点名匹配上就去掉，例如 过期|续费')
    + field('fIncludeRegex', '只保留正则', source && source.includeRegex, '只留匹配上的，例如 香港|日本')
    + '<div class="field"><label for="fRenameRules">重命名规则（一行一条）</label>'
    + '<textarea id="fRenameRules" style="min-height:80px" placeholder="查找正则 => 替换成">'
    + esc(source ? source.renameRules : '') + '</textarea></div>'
    + '</div></div>'
    + operatorFieldsHtml(source);
  openSheet(title, body, function () {
    var payload = {
      name: val('fName'),
      kind: kind,
      content: document.getElementById('fContent').value.trim(),
      prefix: val('fPrefix'),
      rules: document.getElementById('fRules').value.trim(),
      excludeRegex: val('fExcludeRegex'),
      includeRegex: val('fIncludeRegex'),
      renameRules: document.getElementById('fRenameRules').value.trim()
    };
    payload.userAgent = val('fUa');
    payload.options = collectOperatorOptions();
    if (!payload.name) throw new Error('请填写名称');
    if (!payload.content) throw new Error(isUrl ? '请填写订阅链接' : '请粘贴节点内容');
    if (source) return api('/api/sources/' + source.id, { method: 'PUT', body: payload });
    return api('/api/sources', { method: 'POST', body: payload });
  });
  var advancedOpen = true;
  function applyAdvanced() {
    document.getElementById('advancedBody').classList.toggle('hidden', !advancedOpen);
    document.getElementById('advancedChev').textContent = advancedOpen ? '⌄' : '›';
  }
  applyAdvanced();
  document.getElementById('advancedToggle').addEventListener('click', function () {
    advancedOpen = !advancedOpen;
    applyAdvanced();
  });
  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var ta = document.getElementById('fRules');
      var text = btn.getAttribute('data-preset');
      ta.value = ta.value.trim() ? ta.value.trim() + '，' + text : text;
      schedulePreview();
    });
  });
  var previewTimer = null;
  function schedulePreview() {
    if (!source) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(runPreview, 500);
  }
  function runPreview() {
    api('/api/preview-rules', {
      method: 'POST',
      body: {
        sourceId: source.id,
        rules: document.getElementById('fRules').value,
        excludeRegex: val('fExcludeRegex'),
        includeRegex: val('fIncludeRegex'),
        renameRules: document.getElementById('fRenameRules').value
      }
    }).then(function (data) {
      var label = document.getElementById('previewLabel');
      var box = document.getElementById('previewBox');
      if (!label || !box) return;
      label.textContent = '效果预览 · 过滤后 ' + data.kept + ' 个节点（原 ' + data.total + ' 个）';
      var html = '';
      if (data.errors.length) {
        html += '<div class="gone">' + esc(data.errors[0]) + '</div>';
      }
      html += data.examples.map(function (ex) {
        return '<div><span class="before">' + esc(ex.before) + '</span> <span class="arrow">→</span> '
          + (ex.after === null ? '<span class="gone">去掉</span>' : esc(ex.after)) + '</div>';
      }).join('');
      box.innerHTML = html || '还没有节点可预览。';
    }).catch(function () { /* preview is best-effort */ });
  }
  ['fRules', 'fExcludeRegex', 'fIncludeRegex', 'fRenameRules'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', schedulePreview);
  });
  if (source) runPreview();
}


function openSubSheet(sub, draft) {
  var selected = {};
  if (draft) selected = draft.selected;
  else if (sub) sub.sourceIds.forEach(function (id) { selected[id] = true; });
  var checks = state.sources.map(function (s) {
    var kindLabel = s.kind === 'url' ? '订阅来源' : '粘贴节点';
    return '<div class="check-row" data-check-source="' + s.id + '">'
      + '<div class="info"><div class="name">' + esc(s.name) + '</div>'
      + '<div class="meta">' + kindLabel + ' · ' + (s.lastCount || 0) + ' 个节点'
      + (s.enabled ? '' : ' · 来源已关') + '</div></div>'
      + '<span class="check' + (selected[s.id] ? '' : ' none') + '">✓</span></div>';
  }).join('');
  if (!state.sources.length) {
    checks = '<div class="empty">还没有来源。先在下面添加订阅来源或粘贴节点，再回来勾选。</div>';
  }
  var dedupeChoice = draft ? draft.dedupe : (sub ? (sub.dedupe || 'connection') : 'connection');
  var sortChoice = draft ? draft.sort : (sub ? (sub.sortNodes || 'original') : 'original');
  var DEDUPE_LABELS = {
    connection: ['按连接去重', '同一个节点出现多次只留一个，名字不同也算重复'],
    name: ['按名称去重', '名字相同的只留一个'],
    none: ['不去重', '重复节点也全部保留']
  };
  var SORT_LABELS = {
    original: ['原顺序', '按来源和原订阅顺序'],
    name: ['按名称排序', '节点名排好序再输出']
  };
  var body = field('fSubName', '名称', draft ? draft.name : (sub && sub.name), '例如：张三 / 手机 / 电脑')
    + '<div class="field"><label for="fSubRemark">备注名（可选）</label>'
    + '<input id="fSubRemark" type="text" value="' + esc(draft ? draft.remark : (sub ? sub.remark : ''))
    + '" placeholder="留空自动用上面的名称">'
    + '<div class="hint">导入软件时显示的名字。不填就自动用名称，填了就用你填的。</div></div>'
    + '<div class="field"><label>包含哪些来源</label>' + checks + '</div>'
    + '<div class="field"><label>去重方式</label>'
    + '<div class="check-row" id="dedupeRow"><div class="info"><div class="name" id="dedupeName">'
    + esc(DEDUPE_LABELS[dedupeChoice][0]) + '</div>'
    + '<div class="meta" id="dedupeDesc">' + esc(DEDUPE_LABELS[dedupeChoice][1]) + '</div></div>'
    + '<span class="chev">›</span></div></div>'
    + '<div class="field"><label>节点排序</label>'
    + '<div class="check-row" id="sortRow"><div class="info"><div class="name" id="sortName">'
    + esc(SORT_LABELS[sortChoice][0]) + '</div>'
    + '<div class="meta" id="sortDesc">' + esc(SORT_LABELS[sortChoice][1]) + '</div></div>'
    + '<span class="chev">›</span></div></div>';
  openSheet(sub ? '编辑合并订阅' : '新建合并订阅', body, function () {
    var name = val('fSubName');
    if (!name) throw new Error('请填写名称');
    var payload = {
      name: name,
      remark: val('fSubRemark'),
      dedupe: dedupeChoice,
      sortNodes: sortChoice,
      sourceIds: Object.keys(selected).filter(function (id) { return selected[id]; })
        .map(function (id) { return Number(id); })
    };
    if (sub) return api('/api/subscriptions/' + sub.id, { method: 'PUT', body: payload });
    return api('/api/subscriptions', { method: 'POST', body: payload })
      .then(function (data) {
        if (data.subscription) expandedSubId = data.subscription.id;
      });
  });
  document.querySelectorAll('[data-check-source]').forEach(function (row) {
    row.addEventListener('click', function () {
      var id = row.getAttribute('data-check-source');
      selected[id] = !selected[id];
      row.querySelector('.check').classList.toggle('none', !selected[id]);
    });
  });
  function captureDraft() {
    return {
      name: val('fSubName'),
      remark: val('fSubRemark'),
      selected: selected,
      dedupe: dedupeChoice,
      sort: sortChoice
    };
  }
  function optionSheet(title, labels, current, onPick) {
    var draft = captureDraft();
    var rows = Object.keys(labels).map(function (key) {
      return '<div class="check-row" data-option="' + key + '">'
        + '<div class="info"><div class="name">' + esc(labels[key][0]) + '</div>'
        + '<div class="meta">' + esc(labels[key][1]) + '</div></div>'
        + '<span class="check' + (current === key ? '' : ' none') + '">✓</span></div>';
    }).join('');
    openSheet(title, rows, function () { return Promise.resolve(); }, '完成');
    document.querySelectorAll('[data-option]').forEach(function (row) {
      row.addEventListener('click', function () {
        onPick(row.getAttribute('data-option'), draft);
        closeSheet();
        openSubSheet(sub, draft);
      });
    });
  }
  document.getElementById('dedupeRow').addEventListener('click', function () {
    optionSheet('去重方式', DEDUPE_LABELS, dedupeChoice, function (key, draft) {
      draft.dedupe = key;
    });
  });
  document.getElementById('sortRow').addEventListener('click', function () {
    optionSheet('节点排序', SORT_LABELS, sortChoice, function (key, draft) {
      draft.sort = key;
    });
  });
}

document.getElementById('searchInput').addEventListener('input', function () { render(); });
function browserFetchSource(source, btn) {
  var urls = source.kind === 'url'
    ? [source.content]
    : (String(source.content || '').match(/https?:\\/\\/[^\\s]+/g) || []);
  if (!urls.length) { alert('这个来源里没有订阅链接'); return; }
  btn.disabled = true;
  btn.textContent = '拉取中…';
  var texts = [];
  var chain = Promise.resolve();
  urls.forEach(function (u) {
    chain = chain.then(function () {
      return fetch(u, { headers: { Accept: '*/*' } }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      }).then(function (text) { texts.push(text); });
    });
  });
  chain.then(function () {
    return api('/api/sources/' + source.id + '/browser-fetch', {
      method: 'POST', body: { content: texts.join('\\n') }
    });
  }).then(function () {
    return loadState();
  }).catch(function (e) {
    alert('浏览器拉取失败：' + e.message + '。可能是机场不允许浏览器跨域拉取，只能手动粘订阅内容。');
  }).then(function () {
    btn.disabled = false;
    btn.textContent = '浏览器拉取';
  });
}
function openSourceLinkSheet(source) {
  var body = '<div class="link-row"><div class="link-text">' + esc(source.links.generic) + '</div>'
    + '<button class="btn btn-primary" type="button" data-copy="' + esc(source.links.generic) + '">复制</button></div>'
    + '<div class="qr-area"><div class="qr-box"><img src="/api/qr-source?id=' + source.id + '&t=' + Date.now()
    + '" alt="来源二维码" width="132" height="132"></div>'
    + '<div class="qr-note">这是「' + esc(source.name) + '」单独的订阅链接，只含这个来源的节点，备注名就是来源名。Shadowrocket（小火箭）/ Karing / v2rayN 扫码或粘贴导入。</div></div>'
    + '<div class="chips">' + FORMATS.map(function (f) {
        return '<button class="chip" type="button" data-copy="' + esc(source.links[f[0]] || '') + '">复制 ' + esc(f[1].split('（')[0]) + '</button>';
      }).join('') + '</div>';
  openSheet(source.name + ' · 单独订阅', body, function () { return Promise.resolve(); }, '完成');
  document.querySelectorAll('#sheetRoot [data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () { copyText(btn.getAttribute('data-copy'), btn); });
  });
}
function openPreviewSheet(source) {
  api('/api/sources/' + source.id + '/nodes').then(function (data) {
    var tab = 'kept';
    function body() {
      var list = tab === 'kept' ? data.kept : data.filtered;
      var rows = list.length
        ? list.map(function (n) {
            return '<div class="node-row"><span>' + esc(n.name) + '</span>'
              + '<span class="node-tag">' + esc(n.type) + '</span></div>';
          }).join('')
        : '<div class="empty">' + (tab === 'kept' ? '没有节点。' : '没有被过滤的节点。') + '</div>';
      return '<div class="seg">'
        + '<button type="button" data-preview-tab="kept" class="' + (tab === 'kept' ? 'on' : '') + '">保留 ' + data.keptTotal + '</button>'
        + '<button type="button" data-preview-tab="filtered" class="' + (tab === 'filtered' ? 'on' : '') + '">已过滤 ' + data.filteredTotal + '</button>'
        + '</div>' + rows;
    }
    openSheet('节点预览 · ' + source.name, '<div id="previewBody">' + body() + '</div>',
      function () { return Promise.resolve(); }, '完成');
    document.getElementById('previewBody').addEventListener('click', function (e) {
      var next = e.target.getAttribute && e.target.getAttribute('data-preview-tab');
      if (!next) return;
      tab = next;
      document.getElementById('previewBody').innerHTML = body();
    });
  }).catch(function (e) { alert(e.message); });
}
document.getElementById('addSubBtn').addEventListener('click', function () { openSubSheet(null); });
document.getElementById('addUrlBtn').addEventListener('click', function () { openSourceSheet('url', null); });
document.getElementById('addTextBtn').addEventListener('click', function () { openSourceSheet('text', null); });

/* Delegated clicks: copy rows, edit, delete; toggle switches. */
document.getElementById('mainView').addEventListener('click', function (e) {
  var t = e.target;
  if (t.hasAttribute('data-copy')) { copyText(t.getAttribute('data-copy'), t); return; }
  if (!state) return;
  var subEditId = t.getAttribute('data-sub-edit');
  var subDelId = t.getAttribute('data-sub-del');
  var subRotateId = t.getAttribute('data-sub-rotate');
  var fmtToggleId = t.getAttribute('data-fmt-toggle')
    || (t.closest && t.closest('[data-fmt-toggle]')
      ? t.closest('[data-fmt-toggle]').getAttribute('data-fmt-toggle') : null);
  var shortDelId = t.getAttribute('data-short-del');
  if (subEditId) {
    var subToEdit = state.subscriptions.filter(function (x) { return String(x.id) === subEditId; })[0];
    if (subToEdit) openSubSheet(subToEdit);
    return;
  }
  if (subDelId) {
    var subToDel = state.subscriptions.filter(function (x) { return String(x.id) === subDelId; })[0];
    if (subToDel && confirm('删除合并订阅「' + subToDel.name + '」？它的链接立刻失效，已导入软件的节点还能连。')) {
      api('/api/subscriptions/' + subDelId, { method: 'DELETE' })
        .then(loadState)
        .catch(function (err) { alert(err.message); });
    }
    return;
  }
  if (subRotateId) {
    var subToRotate = state.subscriptions.filter(function (x) { return String(x.id) === subRotateId; })[0];
    if (subToRotate && confirm('换「' + subToRotate.name + '」这条的令牌？旧链接立刻失效，只影响这一条。')) {
      api('/api/subscriptions/' + subRotateId + '/rotate-token', { method: 'POST', body: {} })
        .then(loadState)
        .catch(function (err) { alert(err.message); });
    }
    return;
  }
  if (fmtToggleId) {
    formatsOpenId = formatsOpenId === Number(fmtToggleId) ? null : Number(fmtToggleId);
    render();
    return;
  }
  if (shortDelId) {
    if (confirm('删除这个短链接？删掉后短链接就打不开了。')) {
      api('/api/short-links/' + shortDelId, { method: 'DELETE' })
        .then(loadState)
        .catch(function (err) { alert(err.message); });
    }
    return;
  }
  var sourceLinkId = t.getAttribute('data-source-link');
  if (sourceLinkId) {
    var ls = state.sources.filter(function (x) { return String(x.id) === sourceLinkId; })[0];
    if (ls && ls.links) openSourceLinkSheet(ls);
    return;
  }
  var browserFetchId = t.getAttribute('data-browser-fetch');
  if (browserFetchId) {
    var bs = state.sources.filter(function (x) { return String(x.id) === browserFetchId; })[0];
    if (bs) browserFetchSource(bs, t);
    return;
  }
  var previewId = t.getAttribute('data-preview');
  if (previewId) {
    var ps = state.sources.filter(function (x) { return String(x.id) === previewId; })[0];
    if (ps) openPreviewSheet(ps);
    return;
  }
  var renameId = t.getAttribute('data-rename');
  if (renameId) {
    var rs = state.sources.filter(function (x) { return String(x.id) === renameId; })[0];
    if (rs) {
      openSourceSheet(rs.kind, rs);
      setTimeout(function () {
        var el = document.getElementById('renameSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 350);
    }
    return;
  }
  var editId = t.getAttribute('data-edit');
  var fileEditId = t.getAttribute('data-file-edit');
  if (fileEditId) {
    api('/api/files/' + fileEditId).then(function (data) { openFileSheet(data.file); })
      .catch(function (e) { alert(e.message); });
    return;
  }
  var fileDelId = t.getAttribute('data-file-del');
  if (fileDelId) {
    if (confirm('删除这个托管文件？链接会立刻失效。')) {
      api('/api/files/' + fileDelId, { method: 'DELETE' }).then(loadState)
        .catch(function (e) { alert(e.message); });
    }
    return;
  }
  var shareEditId = t.getAttribute('data-share-edit');
  if (shareEditId) {
    var sh = (state.shares || []).filter(function (x) { return String(x.id) === shareEditId; })[0];
    if (sh) {
      var limitGB = sh.limitBytes > 0 ? String(Math.round(sh.limitBytes / 1073741824 * 100) / 100) : '0';
      var monthlyGB = sh.monthlyLimitBytes > 0 ? String(Math.round(sh.monthlyLimitBytes / 1073741824 * 100) / 100) : '0';
      var body = (sh.kind === 'custom'
          ? field('fShareCustomName2', '分享名称', sh.customName || '', '改名后对方客户端刷新就变')
          : '')
        + field('fShareNodeFilter2', '节点筛选 / 改名（用话说就行，不填 = 全部）', sh.nodeFilter || '', '例如：只要香港和日本，不要美国；把香港换成HK')
        + field('fShareLimit2', '总流量上限 GB（0 = 不限）', limitGB, '改小到已用以下会立刻停用')
        + field('fShareMonthly2', '月流量上限 GB（0 = 不限）', monthlyGB, '每月用尽就停，下个月从零开始')
        + field('fShareResetDay2', '月流量重置日（每月几号，1-28）', String(sh.resetDay || 1), '')
        + '<div class="field"><label>到期日（清空 = 不设到期）</label>'
        + '<input type="date" id="fShareExpiry2" value="'
        + (sh.expiresAt ? bjDateInput(sh.expiresAt) : '') + '"></div>'
        + '<div class="chips"><button class="chip" type="button" id="shareReset">已用流量清零</button>'
        + '<button class="chip" type="button" id="shareExtend">延期 7 天</button></div>'
        + '<div class="hint" style="margin-top:8px">已用 ' + fmtBytes(sh.usedBytes) + ' · 打开 ' + sh.hits + ' 次</div>';
      openSheet('管理分享链接', body, function () {
        return api('/api/shares/' + sh.id, { method: 'PUT', body: {
          limitGB: Number(val('fShareLimit2')) || 0,
          monthlyLimitGB: Number(val('fShareMonthly2')) || 0,
          expiresDate: val('fShareExpiry2'), resetDay: Number(val('fShareResetDay2')) || 1, nodeFilter: val('fShareNodeFilter2'), customName: document.getElementById('fShareCustomName2') ? val('fShareCustomName2') : undefined
        } })
          .then(loadState);
      }, '保存');
      document.getElementById('shareReset').addEventListener('click', function () {
        api('/api/shares/' + sh.id, { method: 'PUT', body: { resetUsed: true } })
          .then(function () { alert('已清零'); return loadState(); });
      });
      document.getElementById('shareExtend').addEventListener('click', function () {
        api('/api/shares/' + sh.id, { method: 'PUT', body: { days: 7 } })
          .then(function () { alert('已延期 7 天'); return loadState(); });
      });
    }
    return;
  }
  var shareDelId = t.getAttribute('data-share-del');
  if (shareDelId) {
    api('/api/shares/' + shareDelId, { method: 'DELETE' }).then(loadState)
      .catch(function (e) { alert(e.message); });
    return;
  }
  var delId = t.getAttribute('data-del');
  if (editId) {
    var s = state.sources.filter(function (x) { return String(x.id) === editId; })[0];
    if (s) openSourceSheet(s.kind, s);
    return;
  }
  if (delId) {
    var src = state.sources.filter(function (x) { return String(x.id) === delId; })[0];
    if (src && confirm('删除「' + src.name + '」？删除后它的节点不再计入合并。')) {
      api('/api/sources/' + delId, { method: 'DELETE' })
        .then(loadState)
        .catch(function (err) { alert(err.message); });
    }
    return;
  }
  var head = t.closest ? t.closest('[data-sub-head]') : null;
  if (head && !t.closest('.switch')) {
    var headId = Number(head.getAttribute('data-sub-head'));
    expandedSubId = expandedSubId === headId ? null : headId;
    render();
  }
});
document.getElementById('mainView').addEventListener('change', function (e) {
  var t = e.target;
  var subId = t.getAttribute('data-sub-toggle');
  if (subId) {
    api('/api/subscriptions/' + subId, { method: 'PUT', body: { enabled: t.checked } })
      .then(loadState)
      .catch(function (err) { alert(err.message); loadState(); });
    return;
  }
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
document.getElementById('helperBtn').addEventListener('click', function () {
  api('/api/helper/setup', { method: 'POST', body: {} }).then(function (data) {
    var body = '<div class="desc" style="margin-bottom:8px">在你的 VPS（比如 DD）上粘这一行，回车。装完不用管，以后机场拉不到时助手自动拉取送回面板，助手自己也会自动更新。重新生成命令会让旧助手失效。</div>'
      + '<div class="link-row"><div class="link-text">' + esc(data.command) + '</div>'
      + '<button class="btn btn-primary" type="button" id="helperCopy">复制</button></div>';
    openSheet('VPS 拉取助手安装', body, function () { return loadState(); }, '完成');
    document.getElementById('helperCopy').addEventListener('click', function () {
      copyText(data.command, this);
    });
  }).catch(function (e) { alert(e.message); });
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

/* ---------- format converter ---------- */
var CONVERT_FORMATS = [
  ['base64', '通用（base64）· Shadowrocket / Karing / v2rayN'],
  ['plain', '明文节点列表'],
  ['clash', 'Clash / Clash Meta'],
  ['singbox', 'sing-box'],
  ['surge', 'Surge'],
  ['quantumultx', 'Quantumult X'],
  ['loon', 'Loon']
];
document.getElementById('convertFormatRow').addEventListener('click', function () {
  var rows = CONVERT_FORMATS.map(function (f) {
    return '<div class="check-row" data-convert-format="' + f[0] + '">'
      + '<div class="info"><div class="name">' + esc(f[1]) + '</div></div>'
      + '<span class="check' + (convertTarget === f[0] ? '' : ' none') + '">✓</span></div>';
  }).join('');
  openSheet('转换成', rows, function () { return Promise.resolve(); }, '完成');
  document.querySelectorAll('[data-convert-format]').forEach(function (row) {
    row.addEventListener('click', function () {
      convertTarget = row.getAttribute('data-convert-format');
      var label = CONVERT_FORMATS.filter(function (f) { return f[0] === convertTarget; })[0][1];
      document.getElementById('convertFormatName').textContent = label;
      closeSheet();
    });
  });
});
var convertUa = 'auto';
var convertOpts = { dedupe: true, sort: false, filterInfo: false };
document.getElementById('convertChips').addEventListener('click', function (e) {
  var ua = e.target.getAttribute && e.target.getAttribute('data-convert-ua');
  var opt = e.target.getAttribute && e.target.getAttribute('data-convert-opt');
  if (ua) {
    convertUa = ua;
    document.querySelectorAll('[data-convert-ua]').forEach(function (chip) {
      chip.classList.toggle('on', chip.getAttribute('data-convert-ua') === ua);
    });
  }
  if (opt) {
    convertOpts[opt] = !convertOpts[opt];
    e.target.classList.toggle('on', convertOpts[opt]);
  }
});
document.getElementById('convertBtn').addEventListener('click', function () {
  var btn = this;
  var errEl = document.getElementById('convertErr');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = '转换中…';
  api('/api/convert', {
    method: 'POST',
    body: {
      content: document.getElementById('convertInput').value,
      target: convertTarget,
      ua: convertUa,
      dedupe: convertOpts.dedupe,
      sort: convertOpts.sort ? 'name' : 'original',
      filterInfo: convertOpts.filterInfo
    }
  }).then(function (data) {
    document.getElementById('convertResultLabel').textContent = '转换结果 · ' + data.count + ' 个节点';
    document.getElementById('convertResult').value = data.result;
    document.getElementById('convertResultWrap').classList.remove('hidden');
  }).catch(function (e) {
    errEl.textContent = e.message;
    errEl.classList.remove('hidden');
  }).then(function () {
    btn.disabled = false;
    btn.textContent = '转换';
  });
});
document.getElementById('convertCopy').addEventListener('click', function () {
  copyText(document.getElementById('convertResult').value, this);
});

/* ---------- short links ---------- */
document.getElementById('shortBtn').addEventListener('click', function () {
  var btn = this;
  var errEl = document.getElementById('shortErr');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = '生成中…';
  api('/api/short-links', {
    method: 'POST',
    body: {
      url: document.getElementById('shortUrl').value.trim(),
      code: document.getElementById('shortCode').value.trim()
    }
  }).then(function () {
    document.getElementById('shortUrl').value = '';
    document.getElementById('shortCode').value = '';
    return loadState();
  }).catch(function (e) {
    errEl.textContent = e.message;
    errEl.classList.remove('hidden');
  }).then(function () {
    btn.disabled = false;
    btn.textContent = '生成短链接';
  });
});

loadState();
</script>
</body>
</html>`;
}
