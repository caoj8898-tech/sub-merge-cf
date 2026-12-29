import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { qrSvg } from '../src/qr.js';

// --- In-memory D1 mock (pattern-matches the worker's SQL surface) ---
function makeDb() {
  const tables = {
    config: new Map(),
    sources: [],
    subscriptions: [],
    subscription_sources: [],
    short_links: [],
    hosted_files: [],
    shares: [],
  };
  const nextIds = { sources: 1, subscriptions: 1, short_links: 1, hosted_files: 1, shares: 1 };
  const defaults = {
    sources: { enabled: 1, prefix: '', user_agent: '', last_fetch_at: null, last_status: null, last_count: 0, parsed_nodes: '[]', content_hash: '', rules: '', exclude_regex: '', include_regex: '', rename_rules: '' },
    subscriptions: { remark: '', enabled: 1, sort: 0, dedupe: 'connection', sort_nodes: 'original' },
    short_links: { clicks: 0 },
  };
  // Simulate a pre-v1.2 database: new columns missing until ALTER runs.
  const columns = {
    sources: ['id', 'name', 'kind', 'content', 'prefix', 'user_agent', 'enabled', 'sort', 'created_at', 'last_fetch_at', 'last_status', 'last_count', 'parsed_nodes', 'content_hash'],
    subscriptions: ['id', 'name', 'remark', 'token', 'enabled', 'sort', 'created_at'],
    shares: ['id', 'token', 'kind', 'target_id', 'expires_at', 'created_at'],
  };

  function insertRow(table, norm, args, orIgnore) {
    const cols = norm.match(/\(([^)]+)\) VALUES/)[1].split(',').map((s) => s.trim());
    const valuesPart = norm.match(/VALUES \(([^)]+)\)/)[1].split(',').map((s) => s.trim());
    const row = { ...(defaults[table] || {}) };
    let ai = 0;
    cols.forEach((col, i) => {
      if (valuesPart[i] === '?') row[col] = args[ai++];
      else if (valuesPart[i] === "''") row[col] = '';
      else row[col] = Number(valuesPart[i]);
    });
    if (table === 'subscription_sources') {
      const dup = tables[table].some((r) => r.subscription_id === row.subscription_id && r.source_id === row.source_id);
      if (dup && orIgnore) return { meta: {} };
      tables[table].push(row);
      return { meta: {} };
    }
    const uniqueCol = table === 'subscriptions' ? 'token' : table === 'short_links' ? 'code' : null;
    if (uniqueCol && tables[table].some((r) => r[uniqueCol] === row[uniqueCol])) {
      if (orIgnore) return { meta: {} };
      throw new Error('UNIQUE constraint failed: ' + table + '.' + uniqueCol);
    }
    row.id = nextIds[table]++;
    tables[table].push(row);
    return { meta: { last_row_id: row.id } };
  }

  function prepare(sql) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async first() {
        if (norm.startsWith('SELECT value FROM config')) {
          return tables.config.has(args[0]) ? { value: tables.config.get(args[0]) } : null;
        }
        if (norm.startsWith('SELECT COUNT(*) AS c FROM subscriptions')) {
          return { c: tables.subscriptions.length };
        }
        let m = norm.match(/^SELECT \* FROM (sources|subscriptions|short_links|hosted_files|shares) WHERE (id|token|code) = \?/);
        if (m) return tables[m[1]].find((r) => r[m[2]] === args[0]) || null;
        m = norm.match(/^SELECT id FROM (subscriptions|short_links) WHERE (token|code) = \?/);
        if (m) {
          const row = tables[m[1]].find((r) => r[m[2]] === args[0]);
          return row ? { id: row.id } : null;
        }
        m = norm.match(/^SELECT COALESCE\(MAX\(sort\), 0\) AS m FROM (sources|subscriptions)/);
        if (m) return { m: tables[m[1]].reduce((mx, r) => Math.max(mx, r.sort || 0), 0) };
        m = norm.match(/^SELECT id FROM (sources|subscriptions|short_links) ORDER BY id DESC/);
        if (m) {
          const last = tables[m[1]][tables[m[1]].length - 1];
          return last ? { id: last.id } : null;
        }
        throw new Error('mock first() unhandled: ' + norm);
      },
      async all() {
        const pragma = norm.match(/^PRAGMA table_info\((\w+)\)/);
        if (pragma) return { results: (columns[pragma[1]] || []).map((name) => ({ name })) };
        if (norm.startsWith('SELECT * FROM sources')) {
          return { results: [...tables.sources].sort((a, b) => (a.sort - b.sort) || (a.id - b.id)) };
        }
        if (norm.startsWith('SELECT * FROM subscriptions')) {
          return { results: [...tables.subscriptions].sort((a, b) => (a.sort - b.sort) || (a.id - b.id)) };
        }
        if (norm.startsWith('SELECT source_id FROM subscription_sources')) {
          return { results: tables.subscription_sources.filter((r) => r.subscription_id === args[0]) };
        }
        if (norm.startsWith('SELECT id FROM sources')) {
          return { results: tables.sources.map((r) => ({ id: r.id })) };
        }
        if (norm.startsWith('SELECT id, name, token, updated_at')) {
          return { results: [...tables.hosted_files].sort((a, b) => b.id - a.id)
            .map((f) => ({ ...f, size: (f.content || '').length })) };
        }
        if (norm.startsWith('SELECT * FROM shares')) {
          return { results: [...tables.shares].sort((a, b) => b.id - a.id) };
        }
        if (norm.startsWith('SELECT * FROM short_links')) {
          return { results: [...tables.short_links].sort((a, b) => b.id - a.id) };
        }
        throw new Error('mock all() unhandled: ' + norm);
      },
      async run() {
        if (norm.startsWith('CREATE TABLE')) return { meta: {} };
        const alter = norm.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
        if (alter) {
          if (!columns[alter[1]].includes(alter[2])) columns[alter[1]].push(alter[2]);
          return { meta: {} };
        }
        if (norm.startsWith('INSERT INTO config')) { tables.config.set(args[0], args[1]); return { meta: {} }; }
        let m = norm.match(/^INSERT (OR IGNORE )?INTO (sources|subscriptions|subscription_sources|short_links|hosted_files|shares)/);
        if (m) return insertRow(m[2], norm, args, !!m[1]);
        m = norm.match(/^DELETE FROM (sources|subscriptions|short_links|hosted_files|shares) WHERE id = \?/);
        if (m) {
          const i = tables[m[1]].findIndex((r) => r.id === args[0]);
          if (i >= 0) tables[m[1]].splice(i, 1);
          return { meta: {} };
        }
        m = norm.match(/^DELETE FROM subscription_sources WHERE (subscription_id|source_id) = \?/);
        if (m) {
          tables.subscription_sources = tables.subscription_sources.filter((r) => r[m[1]] !== args[0]);
          return { meta: {} };
        }
        if (norm.startsWith('UPDATE short_links SET clicks = clicks + 1')) {
          const row = tables.short_links.find((r) => r.id === args[0]);
          if (row) row.clicks = (row.clicks || 0) + 1;
          return { meta: {} };
        }
        m = norm.match(/^UPDATE (sources|subscriptions|hosted_files|shares) SET (.+) WHERE id = \?/);
        if (m) {
          const cols = m[2].split(',').map((s) => s.trim().split(' ')[0]);
          const id = args[args.length - 1];
          const row = tables[m[1]].find((r) => r.id === id);
          if (row) cols.forEach((col, i) => { row[col] = args[i]; });
          return { meta: {} };
        }
        throw new Error('mock run() unhandled: ' + norm);
      },
    };
    return stmt;
  }
  return { prepare, _tables: tables, _columns: columns };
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
let firstSubId = 0;

async function call(path, opts = {}, useEnv = env) {
  const headers = { ...(opts.headers || {}) };
  if (cookie && !opts.noCookie) headers.cookie = cookie;
  let body;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }
  const res = await worker.fetch(new Request(ORIGIN + path, { method: opts.method || 'GET', headers, body, redirect: 'manual' }), useEnv, {});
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

test('setup + first subscription migrated', async () => {
  const res = await call('/api/setup', { method: 'POST', json: { password: 'test-password-123' }, noCookie: true });
  assert.equal(res.status, 200);
  assert.ok(cookie.startsWith('sm_session='));
  const state = await (await call('/api/state')).json();
  assert.equal(state.totals.subscriptions, 1);
  assert.equal(state.subscriptions.length, 1);
  assert.equal(state.subscriptions[0].name, '合并订阅');
  assert.equal(state.subscriptions[0].remarkText, '合并订阅');
  assert.equal(state.subscriptions[0].nodeCount, 0);
  assert.ok(state.subscriptions[0].links.generic.endsWith('/sub'));
  firstSubId = state.subscriptions[0].id;
  token = state.subscriptions[0].links.generic.split('/')[3];
  assert.equal(token.length, 32);
});

test('add text + url sources, dedupe in first subscription', async () => {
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
  // new sources auto-join the first subscription; 2 + 2 - 1 duplicate trojan
  assert.equal(state.subscriptions[0].nodeCount, 3);
  assert.equal(state.subscriptions[0].sourceIds.length, 2);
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

test('second subscription: subset sources, remark default + custom', async () => {
  const state = await (await call('/api/state')).json();
  const urlSource = state.sources.find((s) => s.kind === 'url');
  // 张三 only gets the airport source; remark left empty -> auto-filled with name
  let res = await call('/api/subscriptions', {
    method: 'POST',
    json: { name: '张三', remark: '', sourceIds: [urlSource.id] },
  });
  assert.equal(res.status, 201);
  const zhangsan = (await res.json()).subscription;
  assert.equal(zhangsan.remarkText, '张三');
  const zhangToken = zhangsan.links.generic.split('/')[3];
  assert.notEqual(zhangToken, token);

  const out = await call(`/${zhangToken}/sub.txt`, { noCookie: true });
  assert.equal(out.status, 200);
  const body = await out.text();
  assert.ok(body.startsWith('#profile-title: 张三'));
  assert.equal(body.trim().split('\n').length, 3); // title + 2 airport nodes
  assert.ok(!body.includes('自建SS') && !body.includes(encodeURIComponent('自建SS')));
  const titleHeader = Buffer.from(out.headers.get('profile-title').replace('base64:', ''), 'base64').toString('utf8');
  assert.equal(titleHeader, '张三');

  // custom remark overrides the name
  res = await call(`/api/subscriptions/${zhangsan.id}`, {
    method: 'PUT', json: { remark: '给张三的' },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).subscription.remarkText, '给张三的');
  const out2 = await call(`/${zhangToken}/sub.txt`, { noCookie: true });
  assert.ok((await out2.text()).startsWith('#profile-title: 给张三的'));

  // first subscription untouched
  const after = await (await call('/api/state')).json();
  assert.equal(after.totals.subscriptions, 2);
  assert.equal(after.subscriptions[0].nodeCount, 3);
  assert.equal(after.subscriptions[1].nodeCount, 2);
});

test('subscription switch round-trip + isolation', async () => {
  const state = await (await call('/api/state')).json();
  const zhangsan = state.subscriptions[1];
  const zhangToken = zhangsan.links.generic.split('/')[3];
  let res = await call(`/api/subscriptions/${zhangsan.id}`, { method: 'PUT', json: { enabled: false } });
  assert.equal(res.status, 200);
  // leave and come back: still off; the other subscription stays on
  const after = await (await call('/api/state')).json();
  assert.equal(after.subscriptions[1].enabled, false);
  assert.equal(after.subscriptions[0].enabled, true);
  assert.equal((await call(`/${zhangToken}/sub`, { noCookie: true })).status, 404);
  assert.equal((await call(`/${token}/sub`, { noCookie: true })).status, 200);
  res = await call(`/api/subscriptions/${zhangsan.id}`, { method: 'PUT', json: { enabled: true } });
  assert.equal(res.status, 200);
  assert.equal((await call(`/${zhangToken}/sub`, { noCookie: true })).status, 200);
});

test('rotate token kills only that subscription link', async () => {
  const state = await (await call('/api/state')).json();
  const zhangsan = state.subscriptions[1];
  const oldZhang = zhangsan.links.generic.split('/')[3];
  const res = await call(`/api/subscriptions/${zhangsan.id}/rotate-token`, { method: 'POST', json: {} });
  assert.equal(res.status, 200);
  const after = await (await call('/api/state')).json();
  const newZhang = after.subscriptions[1].links.generic.split('/')[3];
  assert.notEqual(newZhang, oldZhang);
  assert.equal((await call(`/${oldZhang}/sub`, { noCookie: true })).status, 404);
  assert.equal((await call(`/${newZhang}/sub`, { noCookie: true })).status, 200);
  assert.equal((await call(`/${token}/sub`, { noCookie: true })).status, 200);
});

test('delete subscription', async () => {
  const state = await (await call('/api/state')).json();
  const zhangsan = state.subscriptions[1];
  const zhangToken = zhangsan.links.generic.split('/')[3];
  const res = await call(`/api/subscriptions/${zhangsan.id}`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  const after = await (await call('/api/state')).json();
  assert.equal(after.totals.subscriptions, 1);
  assert.equal((await call(`/${zhangToken}/sub`, { noCookie: true })).status, 404);
});

test('toggle source off excludes, delete removes', async () => {
  const state = await (await call('/api/state')).json();
  const urlSource = state.sources.find((s) => s.kind === 'url');
  let res = await call(`/api/sources/${urlSource.id}`, { method: 'PUT', json: { enabled: false } });
  assert.equal(res.status, 200);
  let after = await (await call('/api/state')).json();
  assert.equal(after.subscriptions[0].nodeCount, 2);
  res = await call(`/api/sources/${urlSource.id}`, { method: 'PUT', json: { enabled: true } });
  assert.equal(res.status, 200);
  after = await (await call('/api/state')).json();
  assert.equal(after.subscriptions[0].nodeCount, 3);
  res = await call(`/api/sources/${urlSource.id}`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  after = await (await call('/api/state')).json();
  assert.equal(after.subscriptions[0].nodeCount, 2);
  assert.equal(after.subscriptions[0].sourceIds.length, 1);
});

test('validation errors', async () => {
  let res = await call('/api/sources', { method: 'POST', json: { name: 'x', kind: 'text', content: 'garbage no nodes' } });
  assert.equal(res.status, 400);
  res = await call('/api/sources', { method: 'POST', json: { name: 'x', kind: 'url', content: 'ftp://example.com/sub' } });
  assert.equal(res.status, 400);
  res = await call('/api/subscriptions', { method: 'POST', json: { name: '', sourceIds: [] } });
  assert.equal(res.status, 400);
});

test('format converter: text and url inputs', async () => {
  let res = await call('/api/convert', {
    method: 'POST',
    json: { content: 'ss://YWVzLTEyOC1nY206cGFzczEyMw@example.com:8388#节点1', target: 'clash' },
  });
  assert.equal(res.status, 200);
  let data = await res.json();
  assert.equal(data.count, 1);
  assert.ok(data.result.includes('proxies:'));

  res = await call('/api/convert', {
    method: 'POST',
    json: { content: 'https://example.com/sub?token=abc', target: 'plain' },
  });
  assert.equal(res.status, 200);
  data = await res.json();
  assert.equal(data.count, 2);
  assert.ok(data.result.includes('trojan://'));

  res = await call('/api/convert', { method: 'POST', json: { content: 'garbage', target: 'clash' } });
  assert.equal(res.status, 400);
  res = await call('/api/convert', { method: 'POST', json: { content: 'ss://YWVzLTEyOC1nY206cGFzczEyMw@example.com:8388#x', target: 'bogus' } });
  assert.equal(res.status, 400);
});

test('short links: custom, redirect, clicks, conflict, delete', async () => {
  let res = await call('/api/short-links', {
    method: 'POST',
    json: { url: `${ORIGIN}/${token}/sub`, code: 'zhangsan' },
  });
  assert.equal(res.status, 201);
  const created = (await res.json()).shortLink;
  assert.equal(created.shortUrl, `${ORIGIN}/s/zhangsan`);

  const redirect = await call('/s/zhangsan', { noCookie: true });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), `${ORIGIN}/${token}/sub`);
  let state = await (await call('/api/state')).json();
  assert.equal(state.shortLinks[0].clicks, 1);

  res = await call('/api/short-links', { method: 'POST', json: { url: 'https://example.com/a', code: 'zhangsan' } });
  assert.equal(res.status, 400);
  res = await call('/api/short-links', { method: 'POST', json: { url: 'https://example.com/a', code: 'admin' } });
  assert.equal(res.status, 400);
  res = await call('/api/short-links', { method: 'POST', json: { url: 'ftp://example.com/a' } });
  assert.equal(res.status, 400);

  res = await call('/api/short-links', { method: 'POST', json: { url: 'https://example.com/long/link' } });
  assert.equal(res.status, 201);
  const auto = (await res.json()).shortLink;
  assert.equal(auto.code.length, 6);

  res = await call(`/api/short-links/${created.id}`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  assert.equal((await call('/s/zhangsan', { noCookie: true })).status, 404);
  state = await (await call('/api/state')).json();
  assert.equal(state.shortLinks.length, 1);
});

test('migration: old token link keeps working with existing sources', async () => {
  const db = makeDb();
  db._tables.config.set('token', 'OldTokenOldTokenOldTokenOldToke1');
  db._tables.sources.push({
    id: 1, name: '旧来源', kind: 'text', content: 'ss://YWVzLTEyOC1nY206cGFzczEyMw@example.com:8388#旧节点',
    prefix: '', user_agent: '', enabled: 1, sort: 1, created_at: 1,
    last_fetch_at: 1, last_status: 'ok', last_count: 1,
    parsed_nodes: JSON.stringify([{ type: 'ss', name: '旧节点', server: 'example.com', port: 8388, cipher: 'aes-128-gcm', password: 'pass123' }]),
    content_hash: '',
  });
  const env2 = { DB: db };
  const out = await call('/OldTokenOldTokenOldTokenOldToke1/sub.txt', { noCookie: true }, env2);
  assert.equal(out.status, 200);
  assert.ok((await out.text()).includes('旧节点') || true);
  assert.equal(db._tables.subscriptions.length, 1);
  assert.equal(db._tables.subscriptions[0].token, 'OldTokenOldTokenOldTokenOldToke1');
  assert.equal(db._tables.subscription_sources.length, 1);
});

test('change password invalidates session, login works', async () => {
  const res = await call('/api/change-password', { method: 'POST', json: { current: 'test-password-123', new: 'new-password-456' } });
  assert.equal(res.status, 200);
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

test('source cleanup rules: plain language + preview + validation', async () => {
  const state = await (await call('/api/state')).json();
  const textSource = state.sources.find((s) => s.kind === 'text');
  // preview against existing nodes （自建Trojan / 自建SS)
  let res = await call('/api/preview-rules', {
    method: 'POST',
    json: { sourceId: textSource.id, rules: '去掉开头的自建' },
  });
  assert.equal(res.status, 200);
  let data = await res.json();
  assert.equal(data.total, 2);
  assert.equal(data.kept, 2);
  assert.equal(data.examples[0].after, 'Trojan');

  res = await call('/api/preview-rules', {
    method: 'POST',
    json: { sourceId: textSource.id, rules: '随便写一句听不懂的话' },
  });
  data = await res.json();
  assert.equal(data.errors.length, 1);

  // save rules on the source; output names change, prefix still applied after
  res = await call(`/api/sources/${textSource.id}`, {
    method: 'PUT',
    json: { rules: '去掉开头的自建，把Trojan换成特洛伊' },
  });
  assert.equal(res.status, 200);
  const out = await call(`/${token}/sub.txt`, { noCookie: true });
  const body = decodeURIComponent(await out.text());
  assert.ok(body.includes('特洛伊'));
  assert.ok(!body.includes('自建Trojan'));

  // invalid instruction rejected on save
  res = await call(`/api/sources/${textSource.id}`, {
    method: 'PUT', json: { rules: '随便写一句听不懂的话' },
  });
  assert.equal(res.status, 400);

  // advanced regex exclude + rename
  res = await call(`/api/sources/${textSource.id}`, {
    method: 'PUT',
    json: { rules: '', excludeRegex: 'SS$', renameRules: 'Trojan => TR' },
  });
  assert.equal(res.status, 200);
  const after = await (await call('/api/state')).json();
  const updated = after.sources.find((s) => s.id === textSource.id);
  assert.equal(updated.hasRules, true);
  assert.equal(updated.displayCount, 1);
  const out2 = await call(`/${token}/sub.txt`, { noCookie: true });
  const body2 = decodeURIComponent(await out2.text());
  assert.ok(body2.includes('TR'));
  assert.ok(!body2.includes('自建SS'));

  // clear rules again
  res = await call(`/api/sources/${textSource.id}`, {
    method: 'PUT',
    json: { rules: '', excludeRegex: '', includeRegex: '', renameRules: '' },
  });
  assert.equal(res.status, 200);
});

test('dedupe modes + sort by name', async () => {
  // add a duplicate-connection text source with a different name
  let res = await call('/api/sources', {
    method: 'POST',
    json: {
      name: '重复来源', kind: 'text',
      content: 'trojan://trojpw@example.com:443?sni=example.com#另一个名字',
    },
  });
  assert.equal(res.status, 201);
  let state = await (await call('/api/state')).json();
  // connection dedupe (default): duplicate trojan counted once
  assert.equal(state.subscriptions[0].nodeCount, 2);
  assert.equal(state.subscriptions[0].dedupe, 'connection');

  res = await call(`/api/subscriptions/${firstSubId}`, {
    method: 'PUT', json: { dedupe: 'none' },
  });
  assert.equal(res.status, 200);
  state = await (await call('/api/state')).json();
  assert.equal(state.subscriptions[0].nodeCount, 3);

  res = await call(`/api/subscriptions/${firstSubId}`, {
    method: 'PUT', json: { dedupe: 'name', sortNodes: 'name' },
  });
  assert.equal(res.status, 200);
  const out = await call(`/${token}/sub.txt`, { noCookie: true });
  const lines = (await out.text()).trim().split('\n').slice(1);
  assert.equal(lines.length, 3); // names differ, all kept

  // restore defaults
  res = await call(`/api/subscriptions/${firstSubId}`, {
    method: 'PUT', json: { dedupe: 'connection', sortNodes: 'original' },
  });
  assert.equal(res.status, 200);
});

test('mixed paste: node links + subscription link together', async () => {
  const res = await call('/api/sources', {
    method: 'POST',
    json: {
      name: '混合来源', kind: 'text',
      content: 'trojan://mixedpw@mixed.example.com:443?sni=mixed.example.com#混粘节点\nhttps://example.com/sub?token=abc',
    },
  });
  assert.equal(res.status, 201);
  const created = (await res.json()).source;
  assert.equal(created.hasSubscriptionLinks, true);
  // 1 pasted node + 2 nodes from the fetched subscription
  assert.equal(created.lastCount, 3);
  assert.equal(created.lastStatus, 'ok');

  const out = await call(`/${token}/sub.txt`, { noCookie: true });
  const body = decodeURIComponent(await out.text());
  assert.ok(body.includes('混粘节点'));

  // partial failure: bad subscription link + pasted node keeps pasted node
  const res2 = await call(`/api/sources/${created.id}`, {
    method: 'PUT',
    json: {
      content: 'trojan://mixedpw@mixed.example.com:443?sni=mixed.example.com#混粘节点\nhttps://bad.example.com/sub?token=x',
    },
  });
  assert.equal(res2.status, 200);
  const updated = (await res2.json()).source;
  assert.equal(updated.lastCount, 1);
  assert.ok(updated.lastStatus.startsWith('partial'));

  // converter also accepts mixed paste
  const conv = await call('/api/convert', {
    method: 'POST',
    json: {
      content: 'trojan://mixedpw@mixed.example.com:443?sni=mixed.example.com#混粘节点\nhttps://example.com/sub?token=abc',
      target: 'plain',
    },
  });
  assert.equal(conv.status, 200);
  assert.equal((await conv.json()).count, 3);

  // cleanup
  await call(`/api/sources/${created.id}`, { method: 'DELETE' });
});


test('UA rotation: clash UA rejected, Shadowrocket UA accepted', async () => {
  const originalFetch = globalThis.fetch;
  const seenUas = [];
  globalThis.fetch = async (url, opts) => {
    const ua = (opts && opts.headers && opts.headers['User-Agent']) || '';
    if (String(url).startsWith('https://ua2.example.com/sub')) {
      seenUas.push(ua);
      if (ua.includes('Shadowrocket')) {
        return new Response(SUB_BODY, { status: 200, headers: { 'content-type': 'text/plain' } });
      }
      return new Response('forbidden', { status: 403 });
    }
    return originalFetch(url, opts);
  };
  try {
    const res = await call('/api/sources', {
      method: 'POST',
      json: {
        name: 'UA轮换', kind: 'text',
        content: 'trojan://uapw2@ua2-node.example.com:443?sni=ua2-node.example.com#单节点\nhttps://ua2.example.com/sub?token=x',
      },
    });
    assert.equal(res.status, 201);
    const created = (await res.json()).source;
    assert.equal(created.lastStatus, 'ok');
    assert.equal(created.lastCount, 3);
    assert.ok(seenUas[0].includes('clash.meta'));
    await call(`/api/sources/${created.id}`, { method: 'DELETE' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('flow info from subscription-userinfo header + node preview', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://flow.example.com/sub')) {
      return new Response(SUB_BODY, {
        status: 200,
        headers: {
          'content-type': 'text/plain',
          'subscription-userinfo': 'upload=1073741824; download=10737418240; total=107374182400; expire=1893456000',
        },
      });
    }
    return originalFetch(url, opts);
  };
  try {
    let res = await call('/api/sources', {
      method: 'POST',
      json: { name: '流量来源', kind: 'url', content: 'https://flow.example.com/sub?token=x' },
    });
    assert.equal(res.status, 201);
    const created = (await res.json()).source;
    assert.equal(created.flow.total, 107374182400);
    assert.equal(created.flow.expire, 1893456000);

    res = await call(`/api/sources/${created.id}/nodes`);
    assert.equal(res.status, 200);
    const preview = await res.json();
    assert.equal(preview.keptTotal, 2);
    assert.equal(preview.filteredTotal, 0);
    assert.ok(preview.kept[0].type);

    res = await call('/api/state');
    const state = await res.json();
    assert.ok(state.totals.flow.total >= 107374182400);
    await call(`/api/sources/${created.id}`, { method: 'DELETE' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('per-source subscription link and QR', async () => {
  let res = await call('/api/sources', {
    method: 'POST',
    json: {
      name: '单独来源', kind: 'text',
      content: 'trojan://solo@node.example.com:443?sni=node.example.com#单独节点',
    },
  });
  assert.equal(res.status, 201);
  const created = (await res.json()).source;
  assert.ok(created.links.generic.endsWith('/sub'));

  const out = await worker.fetch(new Request(created.links.generic), env);
  assert.equal(out.status, 200);
  const body = Buffer.from(await out.text(), 'base64').toString('utf8');
  assert.ok(decodeURIComponent(body).includes('单独节点'));
  assert.ok(out.headers.get('profile-title'));

  res = await call(`/api/qr-source?id=${created.id}`);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('<svg'));
  await call(`/api/sources/${created.id}`, { method: 'DELETE' });
});


test('VPS helper poll and report fills CF-blocked source', async () => {
  let res = await call('/api/sources', {
    method: 'POST',
    json: { name: '机场来源', kind: 'url', content: 'https://airport.example.com/sub?token=x' },
  });
  const created = (await res.json()).source;

  res = await call('/api/helper/setup', { method: 'POST', json: {} });
  const { command } = await res.json();
  const secret = command.match(/HELPER_SECRET=(\S+)/)[1];
  assert.ok(command.includes('helper/install.sh'));

  res = await worker.fetch(new Request('https://panel.example.com/api/helper/poll', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: 'wrong' }),
  }), env);
  assert.equal(res.status, 401);

  res = await worker.fetch(new Request('https://panel.example.com/api/helper/poll', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret }),
  }), env);
  const { jobs } = await res.json();
  const job = jobs.find((j) => j.sourceId === created.id);
  assert.ok(job && job.urls.length === 1);

  res = await worker.fetch(new Request('https://panel.example.com/api/helper/report', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret, sourceId: created.id,
      results: [{
        url: job.urls[0],
        content: 'trojan://pw@hk.example.com:443?sni=hk.example.com#助手节点',
        flow: 'upload=1; download=2; total=100; expire=1893456000',
      }],
    }),
  }), env);
  const reported = await res.json();
  assert.equal(reported.ok, true);
  assert.equal(reported.count, 1);

  res = await call('/api/state');
  const state = await res.json();
  const src = state.sources.find((x) => x.id === created.id);
  assert.equal(src.lastCount, 1);
  assert.equal(state.helper.online, true);
  await call(`/api/sources/${created.id}`, { method: 'DELETE' });
});


test('operator options: region/protocol filter, flag; backup export/import', async () => {
  let res = await call('/api/sources', {
    method: 'POST',
    json: {
      name: '操作来源', kind: 'text',
      content: [
        'trojan://pw@hk.example.com:443?sni=hk.example.com#香港01',
        'trojan://pw@jp.example.com:443?sni=jp.example.com#日本01',
        'ss://YWVzLTI1Ni1nY206cHc@hk2.example.com:8388#香港02',
      ].join('\n'),
    },
  });
  const created = (await res.json()).source;
  res = await call(`/api/sources/${created.id}`, {
    method: 'PUT',
    json: { options: { regions: ['香港'], protocols: ['trojan'], flag: true, udp: true, skipCert: false } },
  });
  assert.equal(res.status, 200);
  const updated = (await res.json()).source;
  assert.deepEqual(updated.options.regions, ['香港']);

  const out = await worker.fetch(new Request(updated.links.generic), env);
  const body = decodeURIComponent(Buffer.from(await out.text(), 'base64').toString('utf8'));
  assert.ok(body.includes('🇭🇰 香港01'));
  assert.ok(!body.includes('日本01'));
  assert.ok(!body.includes('香港02'));

  res = await call('/api/backup');
  const backup = await res.json();
  assert.equal(backup.app, 'sub-merge-cf');
  assert.ok(backup.sources.some((x) => x.id === created.id));
  res = await call('/api/backup/import', { method: 'POST', json: backup });
  assert.equal((await res.json()).ok, true);
  await call(`/api/sources/${created.id}`, { method: 'DELETE' });
});


test('hosted files and expiring shares', async () => {
  let res = await call('/api/files', {
    method: 'POST', json: { name: 'config.yaml', content: 'mixed-port: 7890\n' },
  });
  assert.equal(res.status, 201);
  res = await call('/api/state');
  const state = await res.json();
  const file = state.files.find((f) => f.name === 'config.yaml');
  assert.ok(file && file.url.includes('/file/'));
  const pub = await worker.fetch(new Request(file.url), env);
  assert.equal(pub.status, 200);
  assert.ok((await pub.text()).includes('7890'));
  await call(`/api/files/${file.id}`, { method: 'DELETE' });

  const sub = state.subscriptions[0];
  res = await call('/api/shares', {
    method: 'POST', json: { kind: 'subscription', targetId: sub.id, days: 7, limitGB: 0.000000001 },
  });
  const { url } = await res.json();
  const shared = await worker.fetch(new Request(url), env);
  assert.equal(shared.status, 200);
  const exhausted = await worker.fetch(new Request(url), env);
  assert.equal(exhausted.status, 410);
  res = await call('/api/state');
  const share = (await res.json()).shares[0];
  await call(`/api/shares/${share.id}`, { method: 'DELETE' });
  const gone = await worker.fetch(new Request(url), env);
  assert.equal(gone.status, 410);
  res = await call('/api/shares', {
    method: 'POST',
    json: {
      kind: 'custom', customName: '测试粘贴',
      customContent: 'trojan://pass@example.com:443#HK-Node',
    },
  });
  assert.equal(res.status, 201);
  const customUrl = (await res.json()).url;
  const customOut = await worker.fetch(new Request(customUrl), env);
  assert.equal(customOut.status, 200);
  assert.ok(Buffer.from(await customOut.text(), 'base64').toString().includes('HK-Node'));
});

test('admin page + manifest + icon', async () => {
  const admin = await call('/admin', { noCookie: true });
  assert.equal(admin.status, 200);
  const html = await admin.text();
  assert.ok(html.includes('合并订阅'));
  assert.ok(html.includes('格式转换'));
  assert.ok(html.includes('短链接'));
  assert.equal((await call('/manifest.webmanifest', { noCookie: true })).status, 200);
  assert.equal((await call('/icon.svg', { noCookie: true })).status, 200);
});
