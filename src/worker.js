// sub-merge-cf v1.0.1 — manual node/subscription merger on Workers + D1.
// Admin UI at /admin (login password), merged subscription output at
// /<token>/sub etc. (token separate from the login password).

import { parseAny } from './parse/detect.js';
import { dedupeNodes, applyPrefix } from './model.js';
import { produceBase64, producePlain } from './produce/links.js';
import { produceClash } from './produce/clash.js';
import { produceSingbox } from './produce/singbox.js';
import { produceSurge } from './produce/surge.js';
import { produceQuantumultX } from './produce/quantumultx.js';
import { produceLoon } from './produce/loon.js';
import { adminHtml } from './ui.js';
import { qrSvg } from './qr.js';

const VERSION = '1.0.1';
const SESSION_MAX_AGE = 7 * 24 * 3600; // seconds
const FETCH_TIMEOUT_MS = 10000;
const MAX_FETCH_BYTES = 4 * 1024 * 1024;
const STALE_MS = 5 * 60 * 1000;
const DEFAULT_UA = 'v2rayNG/1.8.19';
const PROFILE_TITLE = '合并订阅';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    kind TEXT,
    content TEXT,
    prefix TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    enabled INTEGER DEFAULT 1,
    sort INTEGER DEFAULT 0,
    created_at INTEGER,
    last_fetch_at INTEGER,
    last_status TEXT,
    last_count INTEGER DEFAULT 0,
    parsed_nodes TEXT DEFAULT '[]',
    content_hash TEXT DEFAULT ''
  )`,
];

// Schema auto-create: lazy, once per isolate (re-checked if DB binding changes).
let schemaDb = null;
let schemaPromise = null;
function ensureSchema(env) {
  if (schemaDb !== env.DB || !schemaPromise) {
    schemaDb = env.DB;
    schemaPromise = (async () => {
      for (const sql of SCHEMA) await env.DB.prepare(sql).run();
    })();
    schemaPromise.catch(() => { schemaPromise = null; });
  }
  return schemaPromise;
}

/* ---------------- small helpers (no Node Buffer) ---------------- */

function bytesToB64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function bytesToB64Url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64UrlToBytes(s) {
  let b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return b64ToBytes(b64);
}
function utf8B64(str) {
  return bytesToB64(new TextEncoder().encode(str));
}
function randomBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}
function randomToken() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = randomBytes(32);
  let out = '';
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}
function constantTimeEqual(a, b) {
  const ea = new TextEncoder().encode(String(a));
  const eb = new TextEncoder().encode(String(b));
  let diff = ea.length ^ eb.length;
  const len = Math.max(ea.length, eb.length);
  for (let i = 0; i < len; i++) {
    diff |= (ea[i % Math.max(ea.length, 1)] || 0) ^ (eb[i % Math.max(eb.length, 1)] || 0);
  }
  return diff === 0;
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}
async function readJson(request) {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== 'object') throw new Error('not object');
    return data;
  } catch {
    throw new HttpError(400, '请求内容不是有效的 JSON');
  }
}

/* ---------------- config ---------------- */

async function configGet(env, key) {
  const row = await env.DB.prepare('SELECT value FROM config WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}
async function configSet(env, key, value) {
  await env.DB.prepare(
    'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).bind(key, value).run();
}
async function getToken(env) {
  let token = await configGet(env, 'token');
  if (!token) {
    token = randomToken();
    await configSet(env, 'token', token);
  }
  return token;
}
function linksFor(origin, token) {
  const base = `${origin}/${token}`;
  return {
    generic: `${base}/sub`,
    plain: `${base}/sub.txt`,
    clash: `${base}/clash`,
    singbox: `${base}/singbox`,
    surge: `${base}/surge`,
    quantumultx: `${base}/quantumultx`,
    loon: `${base}/loon`,
  };
}

/* ---------------- auth ---------------- */

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256,
  );
  return `pbkdf2$100000$${bytesToB64(salt)}$${bytesToB64(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  if (!iterations) return false;
  let salt;
  try { salt = b64ToBytes(parts[2]); } catch { return false; }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256,
  );
  return constantTimeEqual(bytesToB64(new Uint8Array(bits)), parts[3]);
}

async function getSessionSecret(env) {
  let secret = await configGet(env, 'session_secret');
  if (!secret) {
    secret = bytesToB64(randomBytes(32));
    await configSet(env, 'session_secret', secret);
  }
  return secret;
}
async function hmacB64Url(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return bytesToB64Url(new Uint8Array(sig));
}
async function sessionCookie(env) {
  const secret = await getSessionSecret(env);
  const payload = bytesToB64Url(new TextEncoder().encode(JSON.stringify({ exp: Date.now() + SESSION_MAX_AGE * 1000 })));
  const value = `${payload}.${await hmacB64Url(secret, payload)}`;
  return `sm_session=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE}`;
}
const CLEAR_COOKIE = 'sm_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';

async function hasSession(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/(?:^|;\s*)sm_session=([^;]+)/);
  if (!match) return false;
  const [payload, sig] = match[1].split('.');
  if (!payload || !sig) return false;
  const secret = await getSessionSecret(env);
  const expected = await hmacB64Url(secret, payload);
  if (!constantTimeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64UrlToBytes(payload)));
    return typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

// Best-effort login rate limit: 10 failures / 10 min per IP.
const loginFailures = new Map();
function clientIp(request) {
  return request.headers.get('CF-Connecting-IP')
    || (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
    || 'unknown';
}
function loginRateLimited(ip) {
  const rec = loginFailures.get(ip);
  return !!(rec && rec.count >= 10 && Date.now() < rec.resetAt);
}
function recordLoginFailure(ip) {
  const now = Date.now();
  const rec = loginFailures.get(ip);
  if (!rec || now >= rec.resetAt) loginFailures.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
  else rec.count += 1;
}

/* ---------------- sources ---------------- */

function sourceToApi(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    content: row.content,
    prefix: row.prefix || '',
    userAgent: row.user_agent || '',
    enabled: !!row.enabled,
    sort: row.sort || 0,
    lastFetchAt: row.last_fetch_at || null,
    lastStatus: row.last_status || null,
    lastCount: row.last_count || 0,
  };
}
async function listSources(env) {
  const { results } = await env.DB.prepare('SELECT * FROM sources ORDER BY sort ASC, id ASC').all();
  return results || [];
}
async function getSource(env, id) {
  return env.DB.prepare('SELECT * FROM sources WHERE id = ?').bind(id).first();
}
function storedNodes(row) {
  try {
    const nodes = JSON.parse(row.parsed_nodes || '[]');
    return Array.isArray(nodes) ? nodes : [];
  } catch {
    return [];
  }
}
function isFailed(row) {
  return row.kind === 'url' && typeof row.last_status === 'string' && row.last_status.startsWith('error');
}
function prefixedNodes(row) {
  const nodes = storedNodes(row);
  if (!row.prefix) return nodes;
  return nodes.map((n) => applyPrefix(n, row.prefix) || n);
}

// Fetch one url source, parse, persist result. On failure keep the old
// parsed_nodes/last_count for display; last_status marks it failed so the
// merge excludes it until a fetch succeeds again.
async function fetchSource(env, row) {
  const now = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(row.content, {
        headers: { 'User-Agent': row.user_agent || DEFAULT_UA, Accept: '*/*' },
        redirect: 'follow',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get('Content-Length') || 0);
    if (declared > MAX_FETCH_BYTES) throw new Error('订阅内容过大（超过 4MB）');
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_FETCH_BYTES) throw new Error('订阅内容过大（超过 4MB）');
    const text = new TextDecoder().decode(buf);
    const { nodes } = parseAny(text);
    if (!nodes || nodes.length === 0) throw new Error('没有解析到节点');
    await env.DB.prepare(
      'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ?, content_hash = ? WHERE id = ?',
    ).bind(JSON.stringify(nodes), now, 'ok', nodes.length, await sha256Hex(text), row.id).run();
    return true;
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? '拉取超时（10 秒）' : (e && e.message) || '拉取失败';
    await env.DB.prepare(
      'UPDATE sources SET last_fetch_at = ?, last_status = ? WHERE id = ?',
    ).bind(now, `error: ${String(msg).slice(0, 200)}`, row.id).run();
    return false;
  }
}

async function buildState(env, origin) {
  const token = await getToken(env);
  const rows = await listSources(env);
  let merged = [];
  for (const row of rows) {
    if (row.enabled && !isFailed(row)) merged = merged.concat(prefixedNodes(row));
  }
  return {
    version: VERSION,
    totals: {
      nodes: dedupeNodes(merged).length,
      urlSources: rows.filter((r) => r.kind === 'url').length,
      textSources: rows.filter((r) => r.kind === 'text').length,
    },
    links: linksFor(origin, token),
    sources: rows.map(sourceToApi),
  };
}

// Merge for output: refetch stale (>5 min / never) enabled url sources in
// parallel, exclude sources whose latest fetch failed, apply prefixes, dedupe.
async function mergedNodes(env) {
  let rows = await listSources(env);
  const now = Date.now();
  const stale = rows.filter((r) => r.enabled && r.kind === 'url'
    && (!r.last_fetch_at || now - r.last_fetch_at > STALE_MS));
  if (stale.length) {
    await Promise.allSettled(stale.map((r) => fetchSource(env, r)));
    rows = await listSources(env);
  }
  let merged = [];
  for (const row of rows) {
    if (row.enabled && !isFailed(row)) merged = merged.concat(prefixedNodes(row));
  }
  return dedupeNodes(merged);
}

function validateUrlContent(content) {
  let url;
  try {
    url = new URL(content);
  } catch {
    throw new HttpError(400, '订阅链接不是有效的 URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError(400, '订阅链接只支持 http / https');
  }
}
function parseTextContent(content) {
  const { nodes } = parseAny(content);
  if (!nodes || nodes.length === 0) {
    throw new HttpError(400, '没有解析到节点，请检查粘贴的内容（支持节点链接、base64 订阅内容、Clash / sing-box / Surge / Quantumult X / Loon 配置）');
  }
  return nodes;
}

/* ---------------- API ---------------- */

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const origin = url.origin;

  if (path === '/api/setup' || path === '/api/login') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) throw new HttpError(400, '请输入密码');
    const storedHash = await configGet(env, 'password_hash');

    if (path === '/api/setup') {
      if (storedHash) return json({ error: '已经设置过登录密码，请直接登录' }, 403);
      if (env.ADMIN_PASSWORD) return json({ error: '已通过环境变量设置登录密码，请直接登录' }, 403);
      await configSet(env, 'password_hash', await hashPassword(password));
      return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(env) });
    }

    // login
    const ip = clientIp(request);
    if (loginRateLimited(ip)) return json({ error: '尝试次数过多，请 10 分钟后再试' }, 429);
    let ok = false;
    if (storedHash) {
      ok = await verifyPassword(password, storedHash);
    } else if (env.ADMIN_PASSWORD && constantTimeEqual(password, env.ADMIN_PASSWORD)) {
      ok = true;
      await configSet(env, 'password_hash', await hashPassword(password));
    }
    if (!ok) {
      recordLoginFailure(ip);
      return json({ error: storedHash || env.ADMIN_PASSWORD ? '密码不正确' : '还没有设置登录密码' }, 401);
    }
    loginFailures.delete(ip);
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(env) });
  }

  if (path === '/api/logout') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    return json({ ok: true }, 200, { 'Set-Cookie': CLEAR_COOKIE });
  }

  // Everything below needs a session.
  if (!(await hasSession(request, env))) {
    const setupNeeded = !(await configGet(env, 'password_hash')) && !env.ADMIN_PASSWORD;
    return json({ error: 'unauthorized', setupNeeded }, 401);
  }

  if (path === '/api/state') {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    return json(await buildState(env, origin));
  }

  if (path === '/api/qr') {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const token = await getToken(env);
    const svg = qrSvg(linksFor(origin, token).generic, 132)
      || '<svg width="132" height="132" viewBox="0 0 132 132" xmlns="http://www.w3.org/2000/svg"><rect width="132" height="132" fill="white"/><text x="66" y="70" font-size="13" text-anchor="middle" fill="#8e8e93">链接过长</text></svg>';
    return new Response(svg, {
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/api/sources' && method === 'POST') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const kind = body.kind;
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const prefix = typeof body.prefix === 'string' ? body.prefix.trim() : '';
    const userAgent = typeof body.userAgent === 'string' ? body.userAgent.trim() : '';
    if (!name) throw new HttpError(400, '请填写名称');
    if (kind !== 'url' && kind !== 'text') throw new HttpError(400, '来源类型不正确');
    if (!content) throw new HttpError(400, kind === 'url' ? '请填写订阅链接' : '请粘贴节点内容');

    let parsed = [];
    if (kind === 'url') validateUrlContent(content);
    else parsed = parseTextContent(content);

    const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM sources').first();
    const now = Date.now();
    const inserted = await env.DB.prepare(
      `INSERT INTO sources (name, kind, content, prefix, user_agent, enabled, sort, created_at,
        last_fetch_at, last_status, last_count, parsed_nodes, content_hash)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, '')`,
    ).bind(
      name, kind, content, prefix, userAgent, (maxRow ? maxRow.m : 0) + 1, now,
      kind === 'text' ? now : null, kind === 'text' ? 'ok' : null,
      parsed.length, JSON.stringify(parsed),
    ).run();
    let id = inserted.meta && inserted.meta.last_row_id;
    if (!id) {
      const last = await env.DB.prepare('SELECT id FROM sources ORDER BY id DESC LIMIT 1').first();
      id = last && last.id;
    }
    let row = id ? await getSource(env, id) : null;
    if (kind === 'url' && row) {
      await fetchSource(env, row);
      row = await getSource(env, id);
    }
    return json({ source: sourceToApi(row) }, 201);
  }

  const sourceMatch = path.match(/^\/api\/sources\/(\d+)$/);
  if (sourceMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(sourceMatch[1]);
    const row = await getSource(env, id);
    if (!row) return json({ error: '来源不存在' }, 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM sources WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    const body = await readJson(request);
    const next = { ...row };
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) throw new HttpError(400, '请填写名称');
      next.name = name;
    }
    if (body.prefix !== undefined) next.prefix = typeof body.prefix === 'string' ? body.prefix.trim() : '';
    if (body.userAgent !== undefined) next.user_agent = typeof body.userAgent === 'string' ? body.userAgent.trim() : '';
    if (body.enabled !== undefined) next.enabled = body.enabled ? 1 : 0;
    if (body.sort !== undefined && Number.isFinite(Number(body.sort))) next.sort = Number(body.sort);
    const contentChanged = body.content !== undefined
      && typeof body.content === 'string' && body.content.trim() !== row.content;
    if (body.content !== undefined) {
      if (typeof body.content !== 'string' || !body.content.trim()) {
        throw new HttpError(400, row.kind === 'url' ? '请填写订阅链接' : '请粘贴节点内容');
      }
      next.content = body.content.trim();
    }
    const uaChanged = next.user_agent !== (row.user_agent || '');

    let parsed = null;
    if (contentChanged && row.kind === 'url') validateUrlContent(next.content);
    if (contentChanged && row.kind === 'text') parsed = parseTextContent(next.content);

    await env.DB.prepare(
      'UPDATE sources SET name = ?, content = ?, prefix = ?, user_agent = ?, enabled = ?, sort = ? WHERE id = ?',
    ).bind(next.name, next.content, next.prefix || '', next.user_agent || '', next.enabled, next.sort || 0, id).run();

    if (parsed) {
      await env.DB.prepare(
        'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ? WHERE id = ?',
      ).bind(JSON.stringify(parsed), Date.now(), 'ok', parsed.length, id).run();
    } else if (row.kind === 'url' && (contentChanged || uaChanged)) {
      await fetchSource(env, await getSource(env, id));
    }
    return json({ source: sourceToApi(await getSource(env, id)) });
  }

  if (path === '/api/refresh') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const rows = await listSources(env);
    await Promise.allSettled(rows.filter((r) => r.kind === 'url').map((r) => fetchSource(env, r)));
    return json(await buildState(env, origin));
  }

  if (path === '/api/rotate-token') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const token = randomToken();
    await configSet(env, 'token', token);
    return json({ token, links: linksFor(origin, token) });
  }

  if (path === '/api/change-password') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const current = typeof body.current === 'string' ? body.current : '';
    const next = typeof body.new === 'string' ? body.new : '';
    if (!current || !next) throw new HttpError(400, '请填写当前密码和新密码');
    const storedHash = await configGet(env, 'password_hash');
    if (!storedHash || !(await verifyPassword(current, storedHash))) {
      return json({ error: '当前密码不正确' }, 401);
    }
    await configSet(env, 'password_hash', await hashPassword(next));
    // Rotate the session secret so other sessions are invalidated,
    // then re-issue this session's cookie.
    await configSet(env, 'session_secret', bytesToB64(randomBytes(32)));
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(env) });
  }

  if (path === '/api/sources' || sourceMatch) return json({ error: 'method not allowed' }, 405);
  return json({ error: 'not found' }, 404);
}

/* ---------------- subscription output ---------------- */

const FORMATS = {
  base64: { produce: produceBase64, file: 'sub.txt', titleFile: `${PROFILE_TITLE}.txt`, type: 'text/plain; charset=utf-8' },
  plain: { produce: producePlain, file: 'sub.txt', titleFile: `${PROFILE_TITLE}.txt`, type: 'text/plain; charset=utf-8' },
  clash: { produce: produceClash, file: 'clash.yaml', titleFile: `${PROFILE_TITLE}.yaml`, type: 'text/plain; charset=utf-8' },
  singbox: { produce: produceSingbox, file: 'singbox.json', titleFile: `${PROFILE_TITLE}.json`, type: 'application/json; charset=utf-8' },
  surge: { produce: produceSurge, file: 'surge.conf', titleFile: `${PROFILE_TITLE}.conf`, type: 'text/plain; charset=utf-8' },
  quantumultx: { produce: produceQuantumultX, file: 'quantumultx.txt', titleFile: `${PROFILE_TITLE}.txt`, type: 'text/plain; charset=utf-8' },
  loon: { produce: produceLoon, file: 'loon.conf', titleFile: `${PROFILE_TITLE}.conf`, type: 'text/plain; charset=utf-8' },
};
const PATH_FORMATS = {
  sub: 'base64',
  'sub.txt': 'plain',
  clash: 'clash',
  singbox: 'singbox',
  surge: 'surge',
  quantumultx: 'quantumultx',
  loon: 'loon',
};

async function handleOutput(request, env, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 2 || !(parts[1] in PATH_FORMATS)) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('method not allowed', { status: 405, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const token = await getToken(env);
  if (!constantTimeEqual(parts[0], token)) return null;

  let format = PATH_FORMATS[parts[1]];
  const target = url.searchParams.get('target');
  if (target) {
    if (!(target in FORMATS)) {
      return new Response('unsupported target', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    format = target;
  }
  const spec = FORMATS[format];
  const nodes = await mergedNodes(env);
  const body = spec.produce(nodes);
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': spec.type,
      'Cache-Control': 'no-store',
      'Profile-Title': `base64:${utf8B64(PROFILE_TITLE)}`,
      'Content-Disposition': `attachment; filename="${spec.file}"; filename*=UTF-8''${encodeURIComponent(spec.titleFile)}`,
    },
  });
}

/* ---------------- static bits ---------------- */

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="112" fill="#007aff"/>
<g stroke="#ffffff" stroke-width="26" stroke-linecap="round" fill="none">
<path d="M150 140 L330 256"/>
<path d="M150 256 L330 256"/>
<path d="M150 372 L330 256"/>
</g>
<g fill="#ffffff">
<circle cx="140" cy="140" r="42"/>
<circle cx="140" cy="256" r="42"/>
<circle cx="140" cy="372" r="42"/>
<circle cx="372" cy="256" r="52"/>
</g>
</svg>`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      await ensureSchema(env);

      if (url.pathname === '/') {
        return new Response('服务正常', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (url.pathname === '/admin') {
        return new Response(adminHtml(), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      if (url.pathname === '/manifest.webmanifest') {
        return json({
          name: PROFILE_TITLE,
          short_name: PROFILE_TITLE,
          start_url: '/admin',
          display: 'standalone',
          background_color: '#f2f2f7',
          theme_color: '#007aff',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
        });
      }
      if (url.pathname === '/icon.svg') {
        return new Response(ICON_SVG, {
          headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
        });
      }
      if (url.pathname.startsWith('/api/')) {
        return await handleApi(request, env, url);
      }
      const output = await handleOutput(request, env, url);
      if (output) return output;
      return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    } catch (e) {
      if (e instanceof HttpError) {
        if (url.pathname.startsWith('/api/')) return json({ error: e.message }, e.status);
        return new Response(e.message, { status: e.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      const message = (e && e.message) || 'internal error';
      if (url.pathname.startsWith('/api/')) return json({ error: message }, 500);
      return new Response('internal error', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  },
};
