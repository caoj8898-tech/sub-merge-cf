// sub-merge VPS fetch helper: polls the CF panel for sources Cloudflare
// cannot fetch (airport blocks CF IPs / non-standard ports), fetches them
// from this server, and posts the content back. Outbound only: no inbound
// port, no domain, no firewall change needed.
import fs from 'node:fs';

const envFile = process.env.HELPER_ENV || '/opt/sub-merge-helper/helper.env';
const conf = {};
try {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) conf[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
} catch {}
const PANEL = (process.env.PANEL_URL || conf.PANEL_URL || '').replace(/\/$/, '');
const SECRET = process.env.HELPER_SECRET || conf.HELPER_SECRET || '';
if (!PANEL || !SECRET) {
  console.error('PANEL_URL / HELPER_SECRET missing');
  process.exit(1);
}

const UAS = [
  'clash.meta/1.18.0 mihomo/1.18.0',
  'Shadowrocket/2.2.50',
  'v2rayNG/1.8.19',
  'Surge/3200',
];

async function fetchOne(url, customUa) {
  const uas = customUa ? [customUa] : UAS;
  let lastErr = 'fetch failed';
  for (const ua of uas) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': ua, Accept: '*/*', 'Accept-Language': 'zh-CN,zh;q=0.9' },
        signal: AbortSignal.timeout(20000),
        redirect: 'follow',
      });
      const text = await res.text();
      if (res.ok && text.trim()) {
        return { url, content: text.slice(0, 4 * 1024 * 1024), flow: res.headers.get('subscription-userinfo') || '' };
      }
      lastErr = 'HTTP ' + res.status;
    } catch (e) {
      lastErr = e.message || 'fetch failed';
    }
  }
  return { url, error: lastErr };
}

async function post(path, body) {
  const res = await fetch(PANEL + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: SECRET, ...body }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(path + ' HTTP ' + res.status);
  return res.json();
}

async function tick() {
  const { jobs } = await post('/api/helper/poll', {});
  for (const job of jobs || []) {
    const results = [];
    for (const url of job.urls) results.push(await fetchOne(url, job.userAgent));
    await post('/api/helper/report', { sourceId: job.sourceId, results });
    console.log(new Date().toISOString(), 'source', job.sourceId, results.map((r) => r.error || (r.content.length + ' bytes')).join(', '));
  }
}

console.log('sub-merge helper started, panel', PANEL);
for (;;) {
  try { await tick(); } catch (e) { console.error(new Date().toISOString(), e.message); }
  await new Promise((r) => setTimeout(r, 60000));
}
