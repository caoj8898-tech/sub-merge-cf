import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { qrSvg } from '../src/qr.js';

// --- In-memory D1 mock (pattern-matches the worker's SQL surface) ---
function makeDb() {
  const config = new Map();
  const sources = [];
  let nextId = 1;
  function prepare(sql) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async first() {
        if (norm.startsWith('SELECT value FROM config')) {
          return config.has(args[0]) ? { value: config.get(args[0]) } : null;
        }
        if (norm.startsWith('SELECT * FROM sources WHERE id')) {
          return sources.find((s) => s.id === args[0]) || null;
        }
        if (norm.startsWith('SELECT COALESCE(MAX(sort)')) {
          return { m: sources.reduce((m, s) => Math.max(m, s.sort || 0), 0) };
        }
        if (norm.startsWith('SELECT id FROM sources')) {
          const last = sources[sources.length - 1];
          return last ? { id: last.id } : null;
        }
        throw new Error('mock first() unhandled: ' + norm);
      },
      async all() {
        if (norm.startsWith('SELECT * FROM sources')) {
          return { results: [...sources].sort((a, b) => (a.sort - b.sort) || (a.id - b.id)) };
        }
        throw new Error('mock all() unhandled: ' + norm);
      },
      async run() {
        if (norm.startsWith('CREATE TABLE')) return { meta: {} };
        if (norm.startsWith('INSERT INTO config')) { config.set(args[0], args[1]); return { meta: {} }; }
        if (norm.startsWith('INSERT INTO sources')) {
          const cols = norm.match(/\(([^)]+)\) VALUES/)[1].split(',').map((s) => s.trim());
          const row = { id: nextId++, enabled: 1, prefix: '', user_agent: '', last_fetch_at: null, last_status: null, last_count: 0, parsed_nodes: '[]', content_hash: '' };
          // bind args map to '?' placeholders in order; literal values (1, '') are in the SQL
          const valuesPart = norm.match(/VALUES \(([^)]+)\)/)[1].split(',').map((s) => s.trim());
          let ai = 0;
          cols.forEach((col, i) => {
            if (valuesPart[i] === '?') row[col] = args[ai++];
            else if (valuesPart[i] === "''") row[col] = '';
            else row[col] = Number(valuesPart[i]);
          });
          sources.push(row);
          return { meta: { last_row_id: row.id } };
        }
        if (norm.startsWith('DELETE FROM sources')) {
          const i = sources.findIndex((s) => s.id === args[0]);
          if (i >= 0) sources.splice(i, 1);
          return { meta: {} };
        }
        if (norm.startsWith('UPDATE sources SET')) {
          const setPart = norm.match(/SET (.+) WHERE/)[1];
          const cols = setPart.split(',').map((s) => s.trim().split(' ')[0]);
          const id = args[args.length - 1];
          const row = sources.find((s) => s.id === id);
          if (row) cols.forEach((col, i) => { row[col] = args[i]; });
          return { meta: {} };
        }
        throw new Error('mock run() unhandled: ' + norm);
      },
    };
    return stmt;
  }
  return { prepare, _config: config, _sources: sources };
}

// --- Fetch mock for subscription URLs ---
const SUB_BODY = Buffer.from([
  'trojan://trojpw@example.com:443?sni=example.com#机场Trojan',
  'vless://11111111-2222-3333-4444-555555555555@example.com:443?security=tls&type=ws&path=%2Fws&host=cdn.example.com&sni=example.com#机场VLESS',
].join('\n'), 'utf8').toString('base64');

let fetchCount = 0;
globalThis.fetch = async (url) => {
  fetchCount++;
  if (String(url).startsWith('https://example.com/sub')) {
    return new Response(SUB_BODY, { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  return new Response('not found', { status: 404 });
};

const env = { DB: makeDb() };
const ORIGIN = 'https://subcf.example.com';
let cookie = '';
let token = '';

async function call(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie && !opts.noCookie) headers.cookie = cookie;
  let body;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }
  const res = await worker.fetch(new Request(ORIGIN + path, { method: opts.method || 'GET', headers, body }), env, {});
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && setCookie.includes('sm_session=') && !setCookie.includes('sm_session=;')) {
    cookie = setCookie.split(';')[0];
  }
  return res;
}

test('qr svg sanity', () => {
  const svg = qrSvg('https://subcf.example.com/XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/sub');
  assert.ok(svg.startsWith('<svg'));
  assert.equal(qrSvg('x'.repeat(5000)), '');
});

test('root + unauthenticated state', async () => {
  const root = await call('/', { noCookie: true });
  assert.equal(root.status, 200);
  assert.equal(await root.text(), '服务正常');
  const state = await call('/api/state', { noCookie: true });
  assert.equal(state.status, 401);
  assert.equal((await state.json()).setupNeeded, true);
});

test('setup + empty state', async () => {
  const res = await call('/api/setup', { method: 'POST', json: { password: 'test-password-123' }, noCookie: true });
  assert.equal(res.status, 200);
  assert.ok(cookie.startsWith('sm_session='));
  const state = await (await call('/api/state')).json();
  assert.equal(state.totals.nodes, 0);
  assert.ok(state.links.generic.endsWith('/sub'));
  token = state.links.generic.split('/')[3];
  assert.equal(token.length, 32);
});

test('add text + url sources, dedupe in totals', async () => {
  // text source: trojan duplicate of the airport one (same connection, diff name) + one ss
  const text = [
    'trojan://trojpw@example.com:443?sni=example.com#自建Trojan',
    'ss://YWVzLTEyOC1nY206cGFzczEyMw@example.com:8388#自建SS',
  ].join('\n');
  let res = await call('/api/sources', { method: 'POST', json: { name: '自建', kind: 'text', content: text, prefix: '自建' } });
  assert.equal(res.status, 201);
  res = await call('/api/sources', { method: 'POST', json: { name: '机场A', kind: 'url', content: 'https://example.com/sub?token=abc', prefix: '机场A' } });
  assert.equal(res.status, 201);
  const created = (await res.json()).source;
  assert.equal(created.lastStatus, 'ok');
  assert.equal(created.lastCount, 2);

  const state = await (await call('/api/state')).json();
  assert.equal(state.totals.urlSources, 1);
  assert.equal(state.totals.textSources, 1);
  assert.equal(state.totals.nodes, 3); // 2 + 2 - 1 duplicate trojan
});

test('output endpoints + headers + wrong token', async () => {
  const sub = await call(`/${token}/sub`, { noCookie: true });
  assert.equal(sub.status, 200);
  assert.ok(sub.headers.get('profile-title').startsWith('base64:'));
  assert.ok(sub.headers.get('content-disposition').includes('filename*='));
  const decoded = Buffer.from(await sub.text(), 'base64').toString('utf8');
  assert.ok(decoded.startsWith('#profile-title: 合并订阅'));
  assert.equal(decoded.trim().split('\n').length, 4); // title + 3 nodes
  assert.ok(decoded.includes(encodeURIComponent('[机场A]')) || decoded.includes('[机场A]'));

  for (const suffix of ['sub.txt', 'clash', 'singbox', 'surge', 'quantumultx', 'loon']) {
    const r = await call(`/${token}/${suffix}`, { noCookie: true });
    assert.equal(r.status, 200, suffix);
    assert.ok((await r.text()).length > 0, suffix);
  }
  const singbox = await call(`/${token}/singbox`, { noCookie: true });
  assert.ok(singbox.headers.get('content-type').includes('application/json'));
  const target = await call(`/${token}/sub?target=clash`, { noCookie: true });
  assert.equal(target.status, 200);
  assert.ok((await target.text()).includes('proxies:'));
  const bogus = await call(`/${token}/sub?target=bogus`, { noCookie: true });
  assert.equal(bogus.status, 400);
  const wrong = await call('/wrongtokenwrongtokenwrongtoken12/sub', { noCookie: true });
  assert.equal(wrong.status, 404);
});

test('cache: output fetch does not refetch fresh source; refresh does', async () => {
  const before = fetchCount;
  await call(`/${token}/sub`, { noCookie: true });
  await call(`/${token}/clash`, { noCookie: true });
  assert.equal(fetchCount, before);
  const res = await call('/api/refresh', { method: 'POST', json: {} });
  assert.equal(res.status, 200);
  assert.ok(fetchCount > before);
});

test('toggle off excludes, delete removes', async () => {
  const state = await (await call('/api/state')).json();
  const urlSource = state.sources.find((s) => s.kind === 'url');
  let res = await call(`/api/sources/${urlSource.id}`, { method: 'PUT', json: { enabled: false } });
  assert.equal(res.status, 200);
  let after = await (await call('/api/state')).json();
  assert.equal(after.totals.nodes, 2);
  res = await call(`/api/sources/${urlSource.id}`, { method: 'PUT', json: { enabled: true } });
  assert.equal(res.status, 200);
  after = await (await call('/api/state')).json();
  assert.equal(after.totals.nodes, 3);
  res = await call(`/api/sources/${urlSource.id}`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  after = await (await call('/api/state')).json();
  assert.equal(after.totals.nodes, 2);
});

test('validation errors', async () => {
  let res = await call('/api/sources', { method: 'POST', json: { name: 'x', kind: 'text', content: 'garbage no nodes' } });
  assert.equal(res.status, 400);
  res = await call('/api/sources', { method: 'POST', json: { name: 'x', kind: 'url', content: 'ftp://example.com/sub' } });
  assert.equal(res.status, 400);
});

test('rotate token kills old link', async () => {
  const old = token;
  const res = await call('/api/rotate-token', { method: 'POST', json: {} });
  assert.equal(res.status, 200);
  const state = await (await call('/api/state')).json();
  token = state.links.generic.split('/')[3];
  assert.notEqual(token, old);
  assert.equal((await call(`/${old}/sub`, { noCookie: true })).status, 404);
  assert.equal((await call(`/${token}/sub`, { noCookie: true })).status, 200);
});

test('change password invalidates session, login works', async () => {
  const res = await call('/api/change-password', { method: 'POST', json: { current: 'test-password-123', new: 'new-password-456' } });
  assert.equal(res.status, 200);
  // cookie was re-issued by change-password; simulate old session by clearing and logging in wrong/right
  const saved = cookie;
  cookie = '';
  let login = await call('/api/login', { method: 'POST', json: { password: 'test-password-123' }, noCookie: true });
  assert.equal(login.status, 401);
  login = await call('/api/login', { method: 'POST', json: { password: 'new-password-456' }, noCookie: true });
  assert.equal(login.status, 200);
  assert.ok(cookie.startsWith('sm_session='));
  assert.notEqual(cookie, saved);
  const state = await call('/api/state');
  assert.equal(state.status, 200);
});

test('admin page + manifest + icon', async () => {
  const admin = await call('/admin', { noCookie: true });
  assert.equal(admin.status, 200);
  assert.ok((await admin.text()).includes('合并订阅'));
  assert.equal((await call('/manifest.webmanifest', { noCookie: true })).status, 200);
  assert.equal((await call('/icon.svg', { noCookie: true })).status, 200);
});
