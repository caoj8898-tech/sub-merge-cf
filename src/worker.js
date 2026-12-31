// sub-merge-cf v2.7.1 — manual node/subscription merger on Workers + D1.
// Admin UI at /admin (login password), merged subscription output at
// /<token>/sub etc. (token separate from the login password).

import { parseAny, splitMixedContent } from './parse/detect.js';
import { dedupeNodes, applyPrefix } from './model.js';
import { produceBase64, producePlain } from './produce/links.js';
import { produceClash } from './produce/clash.js';
import { produceSingbox } from './produce/singbox.js';
import { produceSurge } from './produce/surge.js';
import { produceQuantumultX } from './produce/quantumultx.js';
import { produceLoon } from './produce/loon.js';
import { adminHtml } from './ui.js';
import {
  parseInstructions, validateRegexOptions, applyCleanupRules, hasCleanupRules,
} from './rules.js';
import { qrSvg } from './qr.js';
import { ICONS } from './icons.js';

const VERSION = '2.7.1';
const SESSION_MAX_AGE = 7 * 24 * 3600; // seconds
const FETCH_TIMEOUT_MS = 10000;
const MAX_FETCH_BYTES = 4 * 1024 * 1024;
const STALE_MS = 5 * 60 * 1000;
const DEFAULT_UA = 'clash.meta/1.18.0 mihomo/1.18.0';
// Airports decide by User-Agent whether to serve nodes at all, and which
// format. Mature converters (Sub-Store, subconverter) default to a Clash
// UA and allow per-source override. When no custom UA is set we rotate
// through well-known client UAs until one returns parseable nodes.
const FETCH_UAS = [
  DEFAULT_UA,
  'Shadowrocket/2.2.50',
  'v2rayNG/1.8.19',
  'Surge/3200',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
];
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
    content_hash TEXT DEFAULT '',
    rules TEXT DEFAULT '',
    exclude_regex TEXT DEFAULT '',
    include_regex TEXT DEFAULT '',
    rename_rules TEXT DEFAULT '',
    flow_info TEXT DEFAULT '',
    token TEXT DEFAULT '',
    options TEXT DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    remark TEXT DEFAULT '',
    token TEXT UNIQUE,
    enabled INTEGER DEFAULT 1,
    sort INTEGER DEFAULT 0,
    created_at INTEGER,
    dedupe TEXT DEFAULT 'connection',
    sort_nodes TEXT DEFAULT 'original'
  )`,
  `CREATE TABLE IF NOT EXISTS subscription_sources (
    subscription_id INTEGER,
    source_id INTEGER,
    PRIMARY KEY (subscription_id, source_id)
  )`,
  `CREATE TABLE IF NOT EXISTS hosted_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    content TEXT DEFAULT '',
    token TEXT UNIQUE,
    created_at INTEGER,
    updated_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS shares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE,
    kind TEXT,
    target_id INTEGER,
    expires_at INTEGER,
    created_at INTEGER,
    limit_bytes INTEGER DEFAULT 0,
    used_bytes INTEGER DEFAULT 0,
    hits INTEGER DEFAULT 0,
    monthly_limit_bytes INTEGER DEFAULT 0,
    month_used_bytes INTEGER DEFAULT 0,
    month_key TEXT DEFAULT '',
    reset_day INTEGER DEFAULT 1,
    node_filter TEXT DEFAULT '',
    custom_name TEXT DEFAULT '',
    custom_content TEXT DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS short_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    url TEXT,
    clicks INTEGER DEFAULT 0,
    created_at INTEGER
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
      await addMissingColumns(env, 'sources', {
        rules: "TEXT DEFAULT ''",
        exclude_regex: "TEXT DEFAULT ''",
        include_regex: "TEXT DEFAULT ''",
        rename_rules: "TEXT DEFAULT ''",
        flow_info: "TEXT DEFAULT ''",
        token: "TEXT DEFAULT ''",
        options: "TEXT DEFAULT ''",
      });
      const missing = await env.DB.prepare(
        "SELECT id FROM sources WHERE token IS NULL OR token = ''",
      ).all();
      for (const row of missing.results || []) {
        await env.DB.prepare('UPDATE sources SET token = ? WHERE id = ?')
          .bind(randomToken(), row.id).run();
      }
      await addMissingColumns(env, 'shares', {
        limit_bytes: 'INTEGER DEFAULT 0',
        used_bytes: 'INTEGER DEFAULT 0',
        hits: 'INTEGER DEFAULT 0',
        monthly_limit_bytes: 'INTEGER DEFAULT 0',
        month_used_bytes: 'INTEGER DEFAULT 0',
        month_key: "TEXT DEFAULT ''",
        reset_day: 'INTEGER DEFAULT 1',
        node_filter: "TEXT DEFAULT ''",
        custom_name: "TEXT DEFAULT ''",
        custom_content: "TEXT DEFAULT ''",
      });
      await addMissingColumns(env, 'subscriptions', {
        dedupe: "TEXT DEFAULT 'connection'",
        sort_nodes: "TEXT DEFAULT 'original'",
      });
      await migrateSubscriptions(env);
    })();
    schemaPromise.catch(() => { schemaPromise = null; });
  }
  return schemaPromise;
}

// Add columns introduced by later versions to existing tables.
async function addMissingColumns(env, table, columns) {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
  const existing = new Set((results || []).map((r) => r.name));
  for (const [name, type] of Object.entries(columns)) {
    if (!existing.has(name)) {
      await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`).run();
    }
  }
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

/* ---------------- subscriptions (multiple merged subs) ---------------- */

// One-time migration from the single merged subscription (config token)
// to the subscriptions table. The existing link keeps working: the first
// subscription reuses the old token and includes every existing source.
async function migrateSubscriptions(env) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS c FROM subscriptions').first();
  if (row && row.c > 0) return;
  const token = await getToken(env);
  await env.DB.prepare(
    'INSERT OR IGNORE INTO subscriptions (name, remark, token, enabled, sort, created_at) VALUES (?, ?, ?, 1, 1, ?)',
  ).bind(PROFILE_TITLE, '', token, Date.now()).run();
  const sub = await env.DB.prepare('SELECT id FROM subscriptions WHERE token = ?').bind(token).first();
  if (!sub) return;
  const { results } = await env.DB.prepare('SELECT id FROM sources').all();
  for (const src of results || []) {
    await env.DB.prepare(
      'INSERT OR IGNORE INTO subscription_sources (subscription_id, source_id) VALUES (?, ?)',
    ).bind(sub.id, src.id).run();
  }
}

async function listSubscriptions(env) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM subscriptions ORDER BY sort ASC, id ASC',
  ).all();
  return results || [];
}
async function getSubscription(env, id) {
  return env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?').bind(id).first();
}
async function subscriptionSourceIds(env, subscriptionId) {
  const { results } = await env.DB.prepare(
    'SELECT source_id FROM subscription_sources WHERE subscription_id = ?',
  ).bind(subscriptionId).all();
  return (results || []).map((r) => r.source_id);
}
async function setSubscriptionSources(env, subscriptionId, sourceIds) {
  await env.DB.prepare('DELETE FROM subscription_sources WHERE subscription_id = ?')
    .bind(subscriptionId).run();
  for (const sourceId of sourceIds) {
    await env.DB.prepare(
      'INSERT OR IGNORE INTO subscription_sources (subscription_id, source_id) VALUES (?, ?)',
    ).bind(subscriptionId, sourceId).run();
  }
}
function remarkOf(sub) {
  return (sub.remark && sub.remark.trim()) || sub.name || PROFILE_TITLE;
}
function subscriptionToApi(sub, origin, sourceIds, nodeCount) {
  return {
    id: sub.id,
    name: sub.name,
    remark: sub.remark || '',
    remarkText: remarkOf(sub),
    enabled: !!sub.enabled,
    sort: sub.sort || 0,
    dedupe: sub.dedupe || 'connection',
    sortNodes: sub.sort_nodes || 'original',
    sourceIds,
    nodeCount,
    links: linksFor(origin, sub.token),
  };
}
function cleanSourceIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))];
}

/* ---------------- short links ---------------- */

const RESERVED_CODES = new Set(['admin', 'api', 's', 'manifest.webmanifest', 'icon.svg',
  'favicon.ico', 'favicon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']);
function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}
async function listShortLinks(env) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM short_links ORDER BY id DESC',
  ).all();
  return results || [];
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

function sourceToApi(row, origin) {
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
    rules: row.rules || '',
    excludeRegex: row.exclude_regex || '',
    includeRegex: row.include_regex || '',
    renameRules: row.rename_rules || '',
    displayCount: processedNodes(row).length,
    flow: parseFlowInfo(row.flow_info),
    links: origin && row.token ? linksFor(origin, row.token) : null,
    options: sourceOptions(row),
    hasSubscriptionLinks: hasSubscriptionLinks(row),
    hasRules: hasCleanupRules(row.rules, {
      excludeRegex: row.exclude_regex,
      includeRegex: row.include_regex,
      renameRules: row.rename_rules,
    }),
  };
}
function parseFlowInfo(raw) {
  try {
    const flow = JSON.parse(raw || '');
    return flow && typeof flow === 'object' ? flow : null;
  } catch {
    return null;
  }
}
function parseFlowHeader(header) {
  if (!header) return null;
  const flow = {};
  for (const part of String(header).split(';')) {
    const [key, value] = part.split('=').map((x) => (x || '').trim());
    const num = Number(value);
    if (['upload', 'download', 'total', 'expire'].includes(key) && Number.isFinite(num)) {
      flow[key] = num;
    }
  }
  return Object.keys(flow).length ? flow : null;
}
function regexOptsOf(row) {
  return {
    excludeRegex: row.exclude_regex || '',
    includeRegex: row.include_regex || '',
    renameRules: row.rename_rules || '',
  };
}
// Stored nodes after this source's cleanup rules (before prefix).
const REGION_FLAGS = [
  [/香港|HK|Hong ?Kong/i, '🇭🇰'], [/台湾|台灣|TW|Taiwan/i, '🇹🇼'],
  [/日本|东京|大阪|JP|Japan/i, '🇯🇵'], [/新加坡|狮城|SG|Singapore/i, '🇸🇬'],
  [/美国|洛杉矶|圣何塞|西雅图|US|United States/i, '🇺🇸'],
  [/韩国|首尔|KR|Korea/i, '🇰🇷'], [/英国|伦敦|UK|United Kingdom/i, '🇬🇧'],
  [/德国|法兰克福|DE|Germany/i, '🇩🇪'], [/法国|巴黎|FR|France/i, '🇫🇷'],
  [/加拿大|CA|Canada/i, '🇨🇦'], [/澳大利亚|悉尼|AU|Australia/i, '🇦🇺'],
  [/印度|IN|India/i, '🇮🇳'], [/荷兰|NL|Netherlands/i, '🇳🇱'],
];
function bjMonthKey(ts, resetDay) {
  const rd = Math.max(1, Math.min(28, Number(resetDay) || 1));
  const d = new Date((ts || Date.now()) + 8 * 3600 * 1000);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth() + 1;
  if (d.getUTCDate() < rd) {
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return y + '-' + String(m).padStart(2, '0') + '-' + rd;
}
function shareMonthUsed(sh) {
  return sh.month_key === bjMonthKey(Date.now(), sh.reset_day)
    ? (sh.month_used_bytes || 0) : 0;
}
function parseExpiry(body) {
  if (body.expiresDate !== undefined) {
    const m = String(body.expiresDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return 0;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 15, 59, 59);
  }
  if (body.days !== undefined) {
    return Number(body.days) > 0
      ? Date.now() + Math.min(3650, Number(body.days)) * 86400000 : 0;
  }
  return undefined;
}
function applyNodeFilter(nodes, filterText) {
  const text = String(filterText || '').trim();
  if (!text) return nodes;
  const parsed = parseInstructions(text);
  if (parsed.rules.length && !parsed.errors.length) {
    return applyCleanupRules(nodes, text, {});
  }
  const keys = text.split(/[,，、\s]+|和|或/).map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  if (!keys.length) return nodes;
  return nodes.filter((n) => keys.some(
    (k) => String(n.name || '').toLowerCase().includes(k)));
}
function shareStopped(sh) {
  if (sh.expires_at && sh.expires_at < Date.now()) return true;
  if (sh.limit_bytes > 0 && (sh.used_bytes || 0) >= sh.limit_bytes) return true;
  if (sh.monthly_limit_bytes > 0 && shareMonthUsed(sh) >= sh.monthly_limit_bytes) return true;
  return false;
}
function sourceOptions(row) {
  try { return JSON.parse(row.options || '{}') || {}; } catch { return {}; }
}
function processedNodes(row) {
  let nodes = applyCleanupRules(storedNodes(row), row.rules || '', regexOptsOf(row));
  const o = sourceOptions(row);
  if (Array.isArray(o.regions) && o.regions.length) {
    nodes = nodes.filter((n) => o.regions.some((r) => String(n.name || '').includes(r)));
  }
  if (Array.isArray(o.protocols) && o.protocols.length) {
    nodes = nodes.filter((n) => o.protocols.includes(n.type));
  }
  nodes = nodes.map((n) => {
    let out = n;
    if (o.flag) {
      const hit = REGION_FLAGS.find(([re]) => re.test(String(n.name || '')));
      if (hit && !String(n.name).startsWith(hit[1])) out = { ...out, name: hit[1] + ' ' + n.name };
    }
    if (o.udp) out = { ...out, udp: true };
    if (o.skipCert) out = { ...out, skipCertVerify: true, 'skip-cert-verify': true };
    return out;
  });
  return nodes;
}
function validateCleanupFields(fields) {
  const { errors } = parseInstructions(fields.rules || '');
  if (errors.length) {
    throw new HttpError(400, '这句没听懂：' + errors[0] + '。可以这样写：去掉开头的[机场A]，去掉结尾的数字，只保留香港和日本');
  }
  const regexErrors = validateRegexOptions(fields).errors;
  if (regexErrors.length) throw new HttpError(400, regexErrors[0]);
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
  return typeof row.last_status === 'string' && row.last_status.startsWith('error');
}
function hasSubscriptionLinks(row) {
  return row.kind === 'text' && splitMixedContent(row.content || '').subscriptionUrls.length > 0;
}
function prefixedNodes(row) {
  const nodes = processedNodes(row);
  if (!row.prefix) return nodes;
  return nodes.map((n) => applyPrefix(n, row.prefix) || n);
}

// Fetch one url source, parse, persist result. On failure keep the old
// parsed_nodes/last_count for display; last_status marks it failed so the
// merge excludes it until a fetch succeeds again.
async function fetchSource(env, row) {
  const now = Date.now();
  try {
    const { text, nodes, flow } = await fetchSubscriptionNodes(row.content, row.user_agent);
    await env.DB.prepare(
      'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ?, content_hash = ?, flow_info = ? WHERE id = ?',
    ).bind(JSON.stringify(nodes), now, 'ok', nodes.length, await sha256Hex(text),
      flow ? JSON.stringify(flow) : (row.flow_info || ''), row.id).run();
    return true;
  } catch (e) {
    const msg = (e && e.message) || '拉取失败';
    const keep = storedNodes(row).length > 0;
    await env.DB.prepare(
      'UPDATE sources SET last_fetch_at = ?, last_status = ? WHERE id = ?',
    ).bind(now, keep
      ? `partial: CF拉不到（${String(msg).slice(0, 80)}），已保留上次节点，等VPS助手更新`
      : `error: ${String(msg).slice(0, 200)}`, row.id).run();
    return false;
  }
}

// Re-resolve a mixed text source (pasted nodes + subscription links).
async function refreshMixedSource(env, row) {
  const now = Date.now();
  try {
    const { nodes, status, flow } = await resolveTextContent(row.content, row.user_agent);
    const old = storedNodes(row);
    if (status !== 'ok' && old.length > nodes.length) {
      // CF could not fetch the airport part; keep the fuller node set the
      // VPS helper delivered instead of overwriting it with the remainder.
      await env.DB.prepare(
        'UPDATE sources SET last_fetch_at = ?, last_status = ? WHERE id = ?',
      ).bind(now, 'partial: CF拉不到机场部分，已保留VPS助手拉到的节点', row.id).run();
      return false;
    }
    await env.DB.prepare(
      'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ?, flow_info = ? WHERE id = ?',
    ).bind(JSON.stringify(nodes), now, status, nodes.length,
      flow ? JSON.stringify(flow) : (row.flow_info || ''), row.id).run();
    return true;
  } catch (e) {
    const msg = (e && e.message) || '拉取失败';
    const keep = storedNodes(row).length > 0;
    await env.DB.prepare(
      'UPDATE sources SET last_fetch_at = ?, last_status = ? WHERE id = ?',
    ).bind(now, keep
      ? `partial: CF拉不到（${String(msg).slice(0, 80)}），已保留上次节点，等VPS助手更新`
      : `error: ${String(msg).slice(0, 200)}`, row.id).run();
    return false;
  }
}
function refreshSource(env, row) {
  return row.kind === 'url' ? fetchSource(env, row) : refreshMixedSource(env, row);
}
function needsRefresh(row) {
  return row.kind === 'url' || hasSubscriptionLinks(row);
}

function aggregateFlow(rows) {
  let used = 0;
  let total = 0;
  let expire = null;
  let any = false;
  for (const row of rows) {
    const flow = parseFlowInfo(row.flow_info);
    if (!flow) continue;
    any = true;
    used += (flow.upload || 0) + (flow.download || 0);
    total += flow.total || 0;
    if (flow.expire && (!expire || flow.expire < expire)) expire = flow.expire;
  }
  return any ? { upload: 0, download: used, total, expire } : null;
}
async function buildState(env, origin) {
  const rows = await listSources(env);
  const subs = await listSubscriptions(env);
  const subscriptions = [];
  for (const sub of subs) {
    const sourceIds = await subscriptionSourceIds(env, sub.id);
    const selected = new Set(sourceIds);
    let merged = [];
    for (const row of rows) {
      if (selected.has(row.id) && row.enabled && !isFailed(row)) {
        merged = merged.concat(prefixedNodes(row));
      }
    }
    let counted = merged;
    if ((sub.dedupe || 'connection') === 'connection') counted = dedupeNodes(merged);
    else if (sub.dedupe === 'name') {
      const seen = new Set();
      counted = merged.filter((n) => {
        const key = String(n.name || '');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const api = subscriptionToApi(sub, origin, sourceIds, counted.length);
    api.flow = aggregateFlow(rows.filter((r) => selected.has(r.id)));
    subscriptions.push(api);
  }
  const shortLinks = (await listShortLinks(env)).map((r) => ({
    id: r.id,
    code: r.code,
    url: r.url,
    clicks: r.clicks || 0,
    shortUrl: `${origin}/s/${r.code}`,
  }));
  const helperLastSeen = Number(await configGet(env, 'helper_last_seen')) || 0;
  const fileRows = (await env.DB.prepare(
    'SELECT id, name, token, updated_at, length(content) AS size FROM hosted_files ORDER BY id DESC',
  ).all()).results || [];
  const shareRows = (await env.DB.prepare(
    'SELECT * FROM shares ORDER BY id DESC',
  ).all()).results || [];
  return {
    version: VERSION,
    files: fileRows.map((f) => ({
      id: f.id, name: f.name, size: f.size, updatedAt: f.updated_at,
      url: origin + '/file/' + f.token + '/' + encodeURIComponent(f.name),
    })),
    shares: shareRows.map((sh) => ({
      id: sh.id, kind: sh.kind, targetId: sh.target_id,
      expiresAt: sh.expires_at, createdAt: sh.created_at,
      expired: shareStopped(sh),
      limitBytes: sh.limit_bytes || 0, usedBytes: sh.used_bytes || 0, hits: sh.hits || 0,
      monthlyLimitBytes: sh.monthly_limit_bytes || 0, monthUsedBytes: shareMonthUsed(sh),
      resetDay: sh.reset_day || 1, nodeFilter: sh.node_filter || '',
      customName: sh.custom_name || '',
      url: origin + '/share/' + sh.token + '/sub',
    })),
    gist: {
      configured: !!(await configGet(env, 'gist_token')),
      gistId: (await configGet(env, 'gist_id')) || '',
      lastSync: Number(await configGet(env, 'gist_last_sync')) || 0,
    },
    helper: {
      configured: !!(await configGet(env, 'helper_secret_hash')),
      online: helperLastSeen > 0 && Date.now() - helperLastSeen < 3 * 60 * 1000,
      lastSeen: helperLastSeen,
      lastReport: (await configGet(env, 'helper_last_report')) || '',
    },
    totals: {
      flow: aggregateFlow(rows),
      subscriptions: subs.length,
      urlSources: rows.filter((r) => r.kind === 'url').length,
      textSources: rows.filter((r) => r.kind === 'text').length,
    },
    subscriptions,
    sources: rows.map((r) => sourceToApi(r, origin)),
    shortLinks,
  };
}

// Merge for output: refetch stale (>5 min / never) enabled url sources in
// parallel, exclude sources whose latest fetch failed, apply prefixes, dedupe.
// Only sources selected by this subscription count.
async function mergedNodes(env, sourceIds, dedupeMode, sortMode, allowDisabled) {
  const selected = new Set(sourceIds || []);
  let rows = await listSources(env);
  const now = Date.now();
  const stale = rows.filter((r) => selected.has(r.id) && (r.enabled || allowDisabled) && needsRefresh(r)
    && (!r.last_fetch_at || now - r.last_fetch_at > STALE_MS));
  if (stale.length) {
    await Promise.allSettled(stale.map((r) => refreshSource(env, r)));
    rows = await listSources(env);
  }
  let merged = [];
  for (const row of rows) {
    if (selected.has(row.id) && (row.enabled || allowDisabled) && !isFailed(row)) {
      merged = merged.concat(prefixedNodes(row));
    }
  }
  let result;
  if (dedupeMode === 'none') {
    result = merged;
  } else if (dedupeMode === 'name') {
    const seen = new Set();
    result = merged.filter((n) => {
      const key = String(n.name || '');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } else {
    result = dedupeNodes(merged);
  }
  if (sortMode === 'name') {
    result = [...result].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh'));
  }
  return result;
}

// Fetch a subscription URL once with one UA (same caps everywhere).
async function fetchSubscriptionText(url, userAgent) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, {
      headers: {
        'User-Agent': userAgent || DEFAULT_UA,
        Accept: '*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (e) {
    throw new HttpError(400, e && e.name === 'AbortError' ? '拉取订阅链接超时（10 秒）' : '拉取订阅链接失败');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new HttpError(400, `拉取订阅链接失败（HTTP ${res.status}）`);
  const declared = Number(res.headers.get('Content-Length') || 0);
  if (declared > MAX_FETCH_BYTES) throw new HttpError(400, '订阅内容过大（超过 4MB）');
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_FETCH_BYTES) throw new HttpError(400, '订阅内容过大（超过 4MB）');
  return {
    text: new TextDecoder().decode(buf),
    flow: parseFlowHeader(res.headers.get('subscription-userinfo')),
  };
}

// Fetch + parse with UA rotation: custom UA tries once; otherwise rotate
// FETCH_UAS until one returns parseable nodes. Throws with the last reason.
async function fetchSubscriptionNodes(url, userAgent) {
  const uas = userAgent ? [userAgent] : FETCH_UAS;
  let lastReason = '拉取失败';
  for (const ua of uas) {
    try {
      const { text, flow } = await fetchSubscriptionText(url, ua);
      const nodes = parseAny(text).nodes || [];
      if (nodes.length) return { text, nodes, flow };
      lastReason = '链接里没有解析到节点';
    } catch (e) {
      lastReason = (e && e.message) || '拉取失败';
    }
  }
  throw new HttpError(400, lastReason);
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
// Pasted content may mix node links/configs with subscription links.
// Subscription links are fetched and their nodes merged with pasted ones.
// Returns { nodes, status } where status is 'ok', 'partial: ...' when some
// subscription links failed but pasted/other nodes remain, or throws when
// nothing at all could be parsed.
async function resolveTextContent(content, userAgent) {
  const { subscriptionUrls, restText } = splitMixedContent(content);
  let nodes = [];
  if (restText.trim()) {
    nodes = parseAny(restText).nodes || [];
  }
  const failures = [];
  let flow = null;
  if (subscriptionUrls.length) {
    const results = await Promise.allSettled(
      subscriptionUrls.map((u) => fetchSubscriptionNodes(u, userAgent)),
    );
    results.forEach((r) => {
      if (r.status === 'fulfilled') {
        nodes = nodes.concat(r.value.nodes);
        if (!flow && r.value.flow) flow = r.value.flow;
      } else failures.push((r.reason && r.reason.message) || '拉取失败');
    });
  }
  if (!nodes.length) {
    throw new HttpError(400, failures.length
      ? `订阅链接拉取失败（${failures[0]}），请检查链接`
      : '没有解析到节点，请检查粘贴的内容（支持节点链接、订阅链接混粘、base64 订阅内容、Clash / sing-box / Surge / Quantumult X / Loon 配置）');
  }
  return {
    nodes,
    flow,
    status: failures.length ? `partial: ${failures.length} 个订阅链接拉取失败（${failures[0]}），已保留其余节点` : 'ok',
  };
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

  if (path === '/api/helper/poll' || path === '/api/helper/report') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const stored = await configGet(env, 'helper_secret_hash');
    if (!stored || !body.secret
      || !constantTimeEqual(await sha256Hex(String(body.secret)), stored)) {
      return json({ error: 'unauthorized' }, 401);
    }
    await configSet(env, 'helper_last_seen', String(Date.now()));
    if (path === '/api/helper/poll') {
      const rows = await listSources(env);
      const jobs = [];
      for (const row of rows) {
        if (!row.enabled) continue;
        const urls = row.kind === 'url'
          ? [row.content]
          : splitMixedContent(row.content || '').subscriptionUrls;
        if (!urls.length) continue;
        const failed = isFailed(row) || String(row.last_status || '').startsWith('partial');
        const stale = !row.last_fetch_at || Date.now() - row.last_fetch_at > 6 * 3600 * 1000;
        if (failed || stale) {
          jobs.push({ sourceId: row.id, urls, userAgent: row.user_agent || '' });
        }
      }
      return json({ jobs });
    }
    const row = await getSource(env, Number(body.sourceId));
    if (!row) return json({ error: '来源不存在' }, 404);
    const results = Array.isArray(body.results) ? body.results : [];
    const contents = results.filter((r) => r && r.content).map((r) => r.content);
    const errors = results.filter((r) => r && r.error).map((r) => r.error);
    if (!contents.length) {
      await configSet(env, 'helper_last_report',
        '来源' + row.id + ' 助手拉取失败：' + (errors[0] || '无内容'));
      await env.DB.prepare('UPDATE sources SET last_status = ?, last_fetch_at = ? WHERE id = ?')
        .bind('error: VPS助手也拉不到 ' + (errors[0] || ''), Date.now(), row.id).run();
      return json({ ok: false });
    }
    let nodes;
    let status = errors.length ? 'partial: 部分链接VPS助手也拉不到' : 'ok';
    if (row.kind === 'text') {
      const rest = splitMixedContent(row.content || '').restText;
      const resolved = await resolveTextContent(rest + '\n' + contents.join('\n'), row.user_agent)
        .catch(() => null);
      if (resolved) {
        nodes = resolved.nodes;
        if (resolved.status !== 'ok') status = resolved.status;
      }
    }
    if (!nodes) nodes = contents.flatMap((c) => parseAny(c).nodes || []);
    const flowRaw = results.map((r) => r && r.flow).find(Boolean);
    const flow = flowRaw ? parseFlowHeader(flowRaw) : null;
    await env.DB.prepare(
      `UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ?,
         flow_info = CASE WHEN ? != '' THEN ? ELSE flow_info END WHERE id = ?`,
    ).bind(
      JSON.stringify(nodes), Date.now(), status, nodes.length,
      flow ? JSON.stringify(flow) : '', flow ? JSON.stringify(flow) : '', row.id,
    ).run();
    await configSet(env, 'helper_last_report',
      '来源' + row.id + ' 助手拉到 ' + nodes.length + ' 个节点');
    return json({ ok: true, count: nodes.length });
  }

  // Everything below needs a session.
  if (!(await hasSession(request, env))) {
    const setupNeeded = !(await configGet(env, 'password_hash')) && !env.ADMIN_PASSWORD;
    return json({ error: 'unauthorized', setupNeeded }, 401);
  }

  if (path === '/api/helper/setup') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const secret = randomToken() + randomToken();
    await configSet(env, 'helper_secret_hash', await sha256Hex(secret));
    const command = 'curl -fsSL https://raw.githubusercontent.com/caoj8898-tech/sub-merge-cf/main/helper/install.sh'
      + ' | sudo PANEL_URL=' + origin + ' HELPER_SECRET=' + secret + ' bash';
    return json({ command });
  }

  if (path === '/api/backup' && method === 'GET') {
    const sources = await listSources(env);
    const subs = await listSubscriptions(env);
    const outSubs = [];
    for (const sub of subs) {
      outSubs.push({ ...sub, sourceIds: await subscriptionSourceIds(env, sub.id) });
    }
    return json({
      app: 'sub-merge-cf', version: VERSION, exportedAt: Date.now(),
      sources: sources.map(({ parsed_nodes, ...rest }) => rest),
      subscriptions: outSubs,
      shortLinks: await listShortLinks(env),
    });
  }
  if (path === '/api/backup/import' && method === 'POST') {
    const body = await readJson(request);
    if (!body || body.app !== 'sub-merge-cf' || !Array.isArray(body.sources)) {
      throw new HttpError(400, '这不是 sub-merge-cf 的备份文件');
    }
    const idMap = new Map();
    for (const s of body.sources) {
      const inserted = await env.DB.prepare(
        `INSERT INTO sources (name, kind, content, prefix, user_agent, enabled, sort, created_at,
          rules, exclude_regex, include_regex, rename_rules, token, options)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(s.name || '来源', s.kind === 'url' ? 'url' : 'text', s.content || '',
        s.prefix || '', s.user_agent || '', s.enabled ? 1 : 0, s.sort || 0, Date.now(),
        s.rules || '', s.exclude_regex || '', s.include_regex || '', s.rename_rules || '',
        randomToken(), s.options || '').run();
      let nid = inserted.meta && inserted.meta.last_row_id;
      if (!nid) {
        const last = await env.DB.prepare('SELECT id FROM sources ORDER BY id DESC LIMIT 1').first();
        nid = last && last.id;
      }
      idMap.set(s.id, nid);
    }
    for (const sub of body.subscriptions || []) {
      const inserted = await env.DB.prepare(
        `INSERT INTO subscriptions (name, remark, token, enabled, sort, created_at, dedupe, sort_nodes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(sub.name || '合并订阅', sub.remark || '', randomToken(),
        sub.enabled ? 1 : 0, sub.sort || 0, Date.now(),
        sub.dedupe || 'connection', sub.sort_nodes || 'original').run();
      let nid = inserted.meta && inserted.meta.last_row_id;
      if (!nid) {
        const last = await env.DB.prepare('SELECT id FROM subscriptions ORDER BY id DESC LIMIT 1').first();
        nid = last && last.id;
      }
      for (const oldId of sub.sourceIds || []) {
        if (idMap.has(oldId)) {
          await env.DB.prepare(
            'INSERT OR IGNORE INTO subscription_sources (subscription_id, source_id) VALUES (?, ?)',
          ).bind(nid, idMap.get(oldId)).run();
        }
      }
    }
    return json({ ok: true, sources: idMap.size });
  }

  if (path === '/api/files' && method === 'POST') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw new HttpError(400, '请填写文件名');
    const inserted = await env.DB.prepare(
      'INSERT INTO hosted_files (name, content, token, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(name, typeof body.content === 'string' ? body.content : '', randomToken(), Date.now(), Date.now()).run();
    return json({ ok: true, id: inserted.meta && inserted.meta.last_row_id }, 201);
  }
  const fileMatch = path.match(/^\/api\/files\/(\d+)$/);
  if (fileMatch) {
    const id = Number(fileMatch[1]);
    const row = await env.DB.prepare('SELECT * FROM hosted_files WHERE id = ?').bind(id).first();
    if (!row) return json({ error: '文件不存在' }, 404);
    if (method === 'GET') return json({ file: row });
    if (method === 'PUT') {
      const body = await readJson(request);
      await env.DB.prepare('UPDATE hosted_files SET name = ?, content = ?, updated_at = ? WHERE id = ?')
        .bind(typeof body.name === 'string' && body.name.trim() ? body.name.trim() : row.name,
          typeof body.content === 'string' ? body.content : row.content, Date.now(), id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM hosted_files WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }
  if (path === '/api/shares' && method === 'POST') {
    const body = await readJson(request);
    const kind = body.kind === 'source' ? 'source'
      : body.kind === 'custom' ? 'custom' : 'subscription';
    const targetId = Number(body.targetId) || 0;
    let customName = String(body.customName || '').trim().slice(0, 100);
    if (kind === 'custom' && !customName) {
      const rows = (await env.DB.prepare(
        "SELECT custom_name FROM shares WHERE kind = 'custom'",
      ).all()).results || [];
      const used = new Set(rows.map((r) => r.custom_name));
      let n = 1;
      while (used.has('链接' + n)) n += 1;
      customName = '链接' + n;
    }
    const customContent = String(body.customContent || '').slice(0, 200000);
    const expiresAt = parseExpiry(body) || 0;
    const resetDay = Math.max(1, Math.min(28, Number(body.resetDay) || 1));
    const limitBytes = Math.max(0, Math.floor((Number(body.limitGB) || 0) * 1024 * 1024 * 1024));
    const monthlyLimitBytes = Math.max(0, Math.floor((Number(body.monthlyLimitGB) || 0) * 1024 * 1024 * 1024));
    if (kind === 'custom') {
      if (!customContent.trim()) throw new HttpError(400, '请粘贴要分享的链接或节点');
      await resolveTextContent(customContent, '');
    } else {
      const exists = kind === 'source' ? await getSource(env, targetId) : await getSubscription(env, targetId);
      if (!exists) throw new HttpError(400, '要分享的订阅不存在');
    }
    const token = randomToken();
    await env.DB.prepare(
      'INSERT INTO shares (token, kind, target_id, expires_at, created_at, limit_bytes, used_bytes, hits, monthly_limit_bytes, month_used_bytes, month_key, reset_day, node_filter, custom_name, custom_content) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, ?, ?, ?, ?)',
    ).bind(token, kind, targetId, expiresAt, Date.now(),
      limitBytes, monthlyLimitBytes, bjMonthKey(Date.now(), resetDay), resetDay,
      String(body.nodeFilter || '').slice(0, 200),
      kind === 'custom' ? customName : '', kind === 'custom' ? customContent : '').run();
    return json({ ok: true, url: origin + '/share/' + token + '/sub' }, 201);
  }
  const shareMatch = path.match(/^\/api\/shares\/(\d+)$/);
  if (shareMatch && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM shares WHERE id = ?').bind(Number(shareMatch[1])).run();
    return json({ ok: true });
  }
  if (shareMatch && method === 'PUT') {
    const body = await readJson(request);
    const row = await env.DB.prepare('SELECT * FROM shares WHERE id = ?')
      .bind(Number(shareMatch[1])).first();
    if (!row) return json({ error: '分享不存在' }, 404);
    const limitBytes = body.limitGB !== undefined
      ? Math.max(0, Math.floor((Number(body.limitGB) || 0) * 1024 * 1024 * 1024))
      : (row.limit_bytes || 0);
    const usedBytes = body.resetUsed ? 0 : (row.used_bytes || 0);
    const monthlyLimitBytes = body.monthlyLimitGB !== undefined
      ? Math.max(0, Math.floor((Number(body.monthlyLimitGB) || 0) * 1024 * 1024 * 1024))
      : (row.monthly_limit_bytes || 0);
    const monthUsedBytes = body.resetUsed ? 0 : shareMonthUsed(row);
    const parsedExpiry = parseExpiry(body);
    const expiresAt = parsedExpiry !== undefined ? parsedExpiry : row.expires_at;
    const resetDay = body.resetDay !== undefined
      ? Math.max(1, Math.min(28, Number(body.resetDay) || 1))
      : (row.reset_day || 1);
    await env.DB.prepare(
      'UPDATE shares SET limit_bytes = ?, used_bytes = ?, expires_at = ?, monthly_limit_bytes = ?, month_used_bytes = ?, month_key = ?, reset_day = ?, node_filter = ? WHERE id = ?',
    ).bind(limitBytes, usedBytes, expiresAt, monthlyLimitBytes, monthUsedBytes,
      bjMonthKey(Date.now(), resetDay), resetDay,
      body.nodeFilter !== undefined ? String(body.nodeFilter || '').slice(0, 200) : (row.node_filter || ''),
      row.id).run();
    if (body.customName !== undefined && row.kind === 'custom') {
      await env.DB.prepare('UPDATE shares SET custom_name = ? WHERE id = ?')
        .bind(String(body.customName || '').trim().slice(0, 100) || row.custom_name, row.id).run();
    }
    return json({ ok: true });
  }
  if (path === '/api/gist/config' && method === 'POST') {
    const body = await readJson(request);
    if (typeof body.token === 'string' && body.token.trim()) {
      await configSet(env, 'gist_token', body.token.trim());
    }
    if (typeof body.gistId === 'string') await configSet(env, 'gist_id', body.gistId.trim());
    return json({ ok: true });
  }
  if ((path === '/api/gist/push' || path === '/api/gist/pull') && method === 'POST') {
    const token = await configGet(env, 'gist_token');
    if (!token) throw new HttpError(400, '先填 GitHub 令牌');
    const headers = {
      Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
      'User-Agent': 'sub-merge-cf', 'Content-Type': 'application/json',
    };
    if (path === '/api/gist/push') {
      const backupRes = await handleApi(new Request(origin + '/api/backup', { headers: request.headers }), env, new URL(origin + '/api/backup'));
      const backup = await backupRes.json();
      const payload = {
        description: 'sub-merge-cf backup', public: false,
        files: { 'sub-merge-backup.json': { content: JSON.stringify(backup) } },
      };
      const gistId = await configGet(env, 'gist_id');
      const res = await fetch('https://api.github.com/gists' + (gistId ? '/' + gistId : ''), {
        method: gistId ? 'PATCH' : 'POST', headers, body: JSON.stringify(payload),
      });
      if (!res.ok) throw new HttpError(502, 'Gist 同步失败 HTTP ' + res.status);
      const data = await res.json();
      if (data.id) await configSet(env, 'gist_id', data.id);
      await configSet(env, 'gist_last_sync', String(Date.now()));
      return json({ ok: true, gistId: data.id || gistId });
    }
    const gistId = await configGet(env, 'gist_id');
    if (!gistId) throw new HttpError(400, '先填 Gist ID，或先推送一次');
    const res = await fetch('https://api.github.com/gists/' + gistId, { headers });
    if (!res.ok) throw new HttpError(502, 'Gist 拉取失败 HTTP ' + res.status);
    const data = await res.json();
    const file = data.files && data.files['sub-merge-backup.json'];
    if (!file || !file.content) throw new HttpError(400, 'Gist 里没有备份文件');
    const importRes = await handleApi(new Request(origin + '/api/backup/import', {
      method: 'POST', headers: request.headers, body: file.content,
    }), env, new URL(origin + '/api/backup/import'));
    await configSet(env, 'gist_last_sync', String(Date.now()));
    return importRes;
  }

  if (path === '/api/state') {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    return json(await buildState(env, origin));
  }

  if (path === '/api/qr') {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const id = Number(url.searchParams.get('id'));
    const sub = Number.isInteger(id) && id > 0
      ? await getSubscription(env, id)
      : (await listSubscriptions(env))[0];
    if (!sub) return json({ error: '合并订阅不存在' }, 404);
    const svg = qrSvg(linksFor(origin, sub.token).generic, 132)
      || '<svg width="132" height="132" viewBox="0 0 132 132" xmlns="http://www.w3.org/2000/svg"><rect width="132" height="132" fill="white"/><text x="66" y="70" font-size="13" text-anchor="middle" fill="#8e8e93">链接过长</text></svg>';
    return new Response(svg, {
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/api/qr-source') {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const id = Number(url.searchParams.get('id'));
    const row = Number.isInteger(id) && id > 0 ? await getSource(env, id) : null;
    if (!row || !row.token) return json({ error: '来源不存在' }, 404);
    const svg = qrSvg(linksFor(origin, row.token).generic, 132)
      || '<svg width="132" height="132" viewBox="0 0 132 132" xmlns="http://www.w3.org/2000/svg"><rect width="132" height="132" fill="white"/><text x="66" y="70" font-size="13" text-anchor="middle" fill="#8e8e93">链接过长</text></svg>';
    return new Response(svg, {
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/api/subscriptions' && method === 'POST') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw new HttpError(400, '请填写名称');
    const remark = typeof body.remark === 'string' ? body.remark.trim() : '';
    const sourceIds = cleanSourceIds(body.sourceIds);
    const dedupe = ['connection', 'name', 'none'].includes(body.dedupe) ? body.dedupe : 'connection';
    const sortNodes = body.sortNodes === 'name' ? 'name' : 'original';
    const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM subscriptions').first();
    const inserted = await env.DB.prepare(
      'INSERT INTO subscriptions (name, remark, token, enabled, sort, created_at, dedupe, sort_nodes) VALUES (?, ?, ?, 1, ?, ?, ?, ?)',
    ).bind(name, remark, randomToken(), (maxRow ? maxRow.m : 0) + 1, Date.now(), dedupe, sortNodes).run();
    let id = inserted.meta && inserted.meta.last_row_id;
    if (!id) {
      const last = await env.DB.prepare('SELECT id FROM subscriptions ORDER BY id DESC LIMIT 1').first();
      id = last && last.id;
    }
    await setSubscriptionSources(env, id, sourceIds);
    const created = await getSubscription(env, id);
    return json({ subscription: subscriptionToApi(created, origin, sourceIds, 0) }, 201);
  }

  const subMatch = path.match(/^\/api\/subscriptions\/(\d+)(\/rotate-token)?$/);
  if (subMatch && (method === 'PUT' || method === 'DELETE' || method === 'POST')) {
    const id = Number(subMatch[1]);
    const row = await getSubscription(env, id);
    if (!row) return json({ error: '合并订阅不存在' }, 404);
    if (subMatch[2]) {
      if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
      const token = randomToken();
      await env.DB.prepare('UPDATE subscriptions SET token = ? WHERE id = ?').bind(token, id).run();
      return json({ ok: true, links: linksFor(origin, token) });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM subscription_sources WHERE subscription_id = ?').bind(id).run();
      await env.DB.prepare('DELETE FROM subscriptions WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    if (method !== 'PUT') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const next = { ...row };
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) throw new HttpError(400, '请填写名称');
      next.name = name;
    }
    if (body.remark !== undefined) next.remark = typeof body.remark === 'string' ? body.remark.trim() : '';
    if (body.enabled !== undefined) next.enabled = body.enabled ? 1 : 0;
    if (body.dedupe !== undefined && ['connection', 'name', 'none'].includes(body.dedupe)) next.dedupe = body.dedupe;
    if (body.sortNodes !== undefined) next.sort_nodes = body.sortNodes === 'name' ? 'name' : 'original';
    await env.DB.prepare(
      'UPDATE subscriptions SET name = ?, remark = ?, enabled = ?, dedupe = ?, sort_nodes = ? WHERE id = ?',
    ).bind(next.name, next.remark || '', next.enabled, next.dedupe || 'connection', next.sort_nodes || 'original', id).run();
    if (body.sourceIds !== undefined) {
      await setSubscriptionSources(env, id, cleanSourceIds(body.sourceIds));
    }
    const updated = await getSubscription(env, id);
    const sourceIds = await subscriptionSourceIds(env, id);
    return json({ subscription: subscriptionToApi(updated, origin, sourceIds, 0) });
  }

  if (path === '/api/preview-rules') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const fields = {
      rules: typeof body.rules === 'string' ? body.rules : '',
      excludeRegex: typeof body.excludeRegex === 'string' ? body.excludeRegex : '',
      includeRegex: typeof body.includeRegex === 'string' ? body.includeRegex : '',
      renameRules: typeof body.renameRules === 'string' ? body.renameRules : '',
    };
    const { errors } = parseInstructions(fields.rules);
    const regexErrors = validateRegexOptions(fields).errors;
    const allErrors = [...errors.map((e) => '这句没听懂：' + e), ...regexErrors];
    let names = [];
    const sourceId = Number(body.sourceId);
    if (Number.isInteger(sourceId) && sourceId > 0) {
      const row = await getSource(env, sourceId);
      if (row) names = storedNodes(row).map((n) => String(n.name || ''));
    }
    const processed = applyCleanupRules(
      names.map((name) => ({ name })), fields.rules, fields,
    ).map((n) => n.name);
    // Build before/after examples by re-applying per node.
    const examples = [];
    for (const name of names) {
      const result = applyCleanupRules([{ name }], fields.rules, fields);
      examples.push({ before: name, after: result.length ? result[0].name : null });
      if (examples.length >= 6) break;
    }
    return json({
      errors: allErrors,
      total: names.length,
      kept: processed.length,
      examples,
    });
  }

  if (path === '/api/convert') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const body = await readJson(request);
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const target = typeof body.target === 'string' ? body.target : '';
    if (!content) throw new HttpError(400, '请粘贴订阅链接或节点内容');
    if (!(target in FORMATS)) throw new HttpError(400, '请选择要转换成的格式');
    const uaPresets = {
      auto: '', clash: FETCH_UAS[0], shadowrocket: FETCH_UAS[1],
      v2rayng: FETCH_UAS[2], surge: FETCH_UAS[3], browser: FETCH_UAS[4],
    };
    const ua = uaPresets[body.ua] !== undefined ? uaPresets[body.ua] : '';
    const { nodes } = await resolveTextContent(content, ua);
    let deduped = body.dedupe === false ? nodes : dedupeNodes(nodes);
    if (body.filterInfo) {
      deduped = applyCleanupRules(deduped, '排除剩余流量和官网和到期和重置', {});
    }
    if (body.sort === 'name') {
      deduped = [...deduped].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh'));
    }
    return json({
      result: FORMATS[target].produce(deduped, PROFILE_TITLE),
      count: deduped.length,
      format: target,
    });
  }

  if (path === '/api/short-links' && method === 'POST') {
    const body = await readJson(request);
    const longUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!longUrl) throw new HttpError(400, '请填写长链接');
    validateUrlContent(longUrl);
    let code = typeof body.code === 'string' ? body.code.trim() : '';
    if (code) {
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(code)) {
        throw new HttpError(400, '自定义后缀只能用字母、数字、- 和 _，最长 32 个字符');
      }
      if (RESERVED_CODES.has(code.toLowerCase())) throw new HttpError(400, '这个后缀不能用，换一个');
      const existing = await env.DB.prepare('SELECT id FROM short_links WHERE code = ?').bind(code).first();
      if (existing) throw new HttpError(400, '这个后缀已被占用，换一个');
    } else {
      for (let attempt = 0; attempt < 10 && !code; attempt++) {
        const candidate = randomCode();
        const existing = await env.DB.prepare('SELECT id FROM short_links WHERE code = ?').bind(candidate).first();
        if (!existing) code = candidate;
      }
      if (!code) throw new HttpError(500, '生成短链接失败，请重试');
    }
    const inserted = await env.DB.prepare(
      'INSERT INTO short_links (code, url, clicks, created_at) VALUES (?, ?, 0, ?)',
    ).bind(code, longUrl, Date.now()).run();
    let id = inserted.meta && inserted.meta.last_row_id;
    if (!id) {
      const last = await env.DB.prepare('SELECT id FROM short_links ORDER BY id DESC LIMIT 1').first();
      id = last && last.id;
    }
    return json({
      shortLink: { id, code, url: longUrl, clicks: 0, shortUrl: `${origin}/s/${code}` },
    }, 201);
  }

  const shortMatch = path.match(/^\/api\/short-links\/(\d+)$/);
  if (shortMatch && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM short_links WHERE id = ?').bind(Number(shortMatch[1])).run();
    return json({ ok: true });
  }

  if (path === '/api/sources' && method === 'POST') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const kind = body.kind;
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const prefix = typeof body.prefix === 'string' ? body.prefix.trim() : '';
    const userAgent = typeof body.userAgent === 'string' ? body.userAgent.trim() : '';
    const cleanup = {
      rules: typeof body.rules === 'string' ? body.rules.trim() : '',
      excludeRegex: typeof body.excludeRegex === 'string' ? body.excludeRegex.trim() : '',
      includeRegex: typeof body.includeRegex === 'string' ? body.includeRegex.trim() : '',
      renameRules: typeof body.renameRules === 'string' ? body.renameRules.trim() : '',
    };
    validateCleanupFields(cleanup);
    if (!name) throw new HttpError(400, '请填写名称');
    if (kind !== 'url' && kind !== 'text') throw new HttpError(400, '来源类型不正确');
    if (!content) throw new HttpError(400, kind === 'url' ? '请填写订阅链接' : '请粘贴节点内容');

    let parsed = [];
    let parsedStatus = 'ok';
    let parsedFlow = null;
    if (kind === 'url') validateUrlContent(content);
    else {
      const resolved = await resolveTextContent(content, userAgent);
      parsed = resolved.nodes;
      parsedStatus = resolved.status;
      parsedFlow = resolved.flow;
    }

    const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM sources').first();
    const now = Date.now();
    const inserted = await env.DB.prepare(
      `INSERT INTO sources (name, kind, content, prefix, user_agent, enabled, sort, created_at,
        last_fetch_at, last_status, last_count, parsed_nodes, content_hash,
        rules, exclude_regex, include_regex, rename_rules, flow_info, token)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
    ).bind(
      name, kind, content, prefix, userAgent, (maxRow ? maxRow.m : 0) + 1, now,
      kind === 'text' ? now : null, kind === 'text' ? parsedStatus : null,
      parsed.length, JSON.stringify(parsed),
      cleanup.rules, cleanup.excludeRegex, cleanup.includeRegex, cleanup.renameRules,
      parsedFlow ? JSON.stringify(parsedFlow) : '', randomToken(),
    ).run();
    let id = inserted.meta && inserted.meta.last_row_id;
    if (!id) {
      const last = await env.DB.prepare('SELECT id FROM sources ORDER BY id DESC LIMIT 1').first();
      id = last && last.id;
    }
    let row = id ? await getSource(env, id) : null;
    if (id) {
      const firstSub = (await listSubscriptions(env))[0];
      if (firstSub) {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO subscription_sources (subscription_id, source_id) VALUES (?, ?)',
        ).bind(firstSub.id, id).run();
      }
    }
    if (kind === 'url' && row) {
      await fetchSource(env, row);
      row = await getSource(env, id);
    }
    return json({ source: sourceToApi(row, origin) }, 201);
  }

  const sourceMatch = path.match(/^\/api\/sources\/(\d+)$/);
  if (sourceMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(sourceMatch[1]);
    const row = await getSource(env, id);
    if (!row) return json({ error: '来源不存在' }, 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM subscription_sources WHERE source_id = ?').bind(id).run();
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
    if (body.rules !== undefined) next.rules = typeof body.rules === 'string' ? body.rules.trim() : '';
    if (body.excludeRegex !== undefined) next.exclude_regex = typeof body.excludeRegex === 'string' ? body.excludeRegex.trim() : '';
    if (body.includeRegex !== undefined) next.include_regex = typeof body.includeRegex === 'string' ? body.includeRegex.trim() : '';
    if (body.renameRules !== undefined) next.rename_rules = typeof body.renameRules === 'string' ? body.renameRules.trim() : '';
    if (body.options !== undefined && body.options && typeof body.options === 'object') {
      const o = body.options;
      next.options = JSON.stringify({
        regions: Array.isArray(o.regions) ? o.regions.filter((x) => typeof x === 'string').slice(0, 30) : [],
        protocols: Array.isArray(o.protocols) ? o.protocols.filter((x) => typeof x === 'string').slice(0, 30) : [],
        flag: !!o.flag, udp: !!o.udp, skipCert: !!o.skipCert,
      });
    }
    validateCleanupFields({
      rules: next.rules || '',
      excludeRegex: next.exclude_regex || '',
      includeRegex: next.include_regex || '',
      renameRules: next.rename_rules || '',
    });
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
    let parsedStatus = 'ok';
    let parsedFlow = null;
    if (contentChanged && row.kind === 'url') validateUrlContent(next.content);
    if (row.kind === 'text' && (contentChanged || (uaChanged && hasSubscriptionLinks(next)))) {
      const resolved = await resolveTextContent(next.content, next.user_agent);
      parsed = resolved.nodes;
      parsedStatus = resolved.status;
      parsedFlow = resolved.flow;
    }

    await env.DB.prepare(
      'UPDATE sources SET name = ?, content = ?, prefix = ?, user_agent = ?, enabled = ?, sort = ?, rules = ?, exclude_regex = ?, include_regex = ?, rename_rules = ?, options = ? WHERE id = ?',
    ).bind(
      next.name, next.content, next.prefix || '', next.user_agent || '', next.enabled, next.sort || 0,
      next.rules || '', next.exclude_regex || '', next.include_regex || '', next.rename_rules || '',
      next.options || '', id,
    ).run();

    if (parsed) {
      await env.DB.prepare(
        'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ?, flow_info = ? WHERE id = ?',
      ).bind(JSON.stringify(parsed), Date.now(), parsedStatus, parsed.length,
        parsedFlow ? JSON.stringify(parsedFlow) : (row.flow_info || ''), id).run();
    } else if (row.kind === 'url' && (contentChanged || uaChanged)) {
      await fetchSource(env, await getSource(env, id));
    }
    return json({ source: sourceToApi(await getSource(env, id), origin) });
  }

  const browserFetchMatch = path.match(/^\/api\/sources\/(\d+)\/browser-fetch$/);
  if (browserFetchMatch) {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const row = await getSource(env, Number(browserFetchMatch[1]));
    if (!row) return json({ error: '来源不存在' }, 404);
    const body = await readJson(request);
    const content = typeof body.content === 'string' ? body.content : '';
    if (!content) throw new HttpError(400, '浏览器没有拉到内容');
    if (content.length > MAX_FETCH_BYTES) throw new HttpError(400, '订阅内容过大（超过 4MB）');
    let nodes;
    let status = 'ok';
    if (row.kind === 'text') {
      const resolved = await resolveTextContent(
        row.content.replace(/https?:\/\/\S+/g, '').trim() + '\n' + content,
        row.user_agent,
      ).catch(() => null);
      if (resolved) {
        nodes = resolved.nodes;
        status = resolved.status;
      }
    }
    if (!nodes) {
      nodes = parseAny(content).nodes || [];
    }
    if (!nodes.length) throw new HttpError(400, '浏览器拉到的内容里没有解析到节点');
    await env.DB.prepare(
      'UPDATE sources SET parsed_nodes = ?, last_fetch_at = ?, last_status = ?, last_count = ? WHERE id = ?',
    ).bind(JSON.stringify(nodes), Date.now(), status, nodes.length, row.id).run();
    return json({ source: sourceToApi(await getSource(env, row.id), origin) });
  }

  const previewMatch = path.match(/^\/api\/sources\/(\d+)\/nodes$/);
  if (previewMatch) {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const row = await getSource(env, Number(previewMatch[1]));
    if (!row) return json({ error: '来源不存在' }, 404);
    const original = storedNodes(row);
    const kept = processedNodes(row);
    const keptNames = new Map();
    for (const n of kept) keptNames.set(n.name, (keptNames.get(n.name) || 0) + 1);
    const filtered = [];
    for (const n of original) {
      const count = keptNames.get(n.name) || 0;
      if (count > 0) keptNames.set(n.name, count - 1);
      else filtered.push(n);
    }
    const brief = (list) => list.slice(0, 300).map((n) => ({
      name: n.name || '', type: n.type || '', server: n.server || '', port: n.port || '',
    }));
    return json({ kept: brief(kept), filtered: brief(filtered), keptTotal: kept.length, filteredTotal: filtered.length });
  }

  if (path === '/api/refresh') {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const rows = await listSources(env);
    await Promise.allSettled(rows.filter(needsRefresh).map((r) => refreshSource(env, r)));
    return json(await buildState(env, origin));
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

  if (path === '/api/sources' || sourceMatch || path === '/api/subscriptions' || subMatch
    || path === '/api/short-links' || shortMatch) return json({ error: 'method not allowed' }, 405);
  return json({ error: 'not found' }, 404);
}

/* ---------------- subscription output ---------------- */

const FORMATS = {
  base64: { produce: produceBase64, file: 'sub.txt', ext: 'txt', type: 'text/plain; charset=utf-8' },
  plain: { produce: producePlain, file: 'sub.txt', ext: 'txt', type: 'text/plain; charset=utf-8' },
  clash: { produce: produceClash, file: 'clash.yaml', ext: 'yaml', type: 'text/plain; charset=utf-8' },
  singbox: { produce: produceSingbox, file: 'singbox.json', ext: 'json', type: 'application/json; charset=utf-8' },
  surge: { produce: produceSurge, file: 'surge.conf', ext: 'conf', type: 'text/plain; charset=utf-8' },
  quantumultx: { produce: produceQuantumultX, file: 'quantumultx.txt', ext: 'txt', type: 'text/plain; charset=utf-8' },
  loon: { produce: produceLoon, file: 'loon.conf', ext: 'conf', type: 'text/plain; charset=utf-8' },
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

async function handleOutput(request, env, url, opts) {
  opts = opts || {};
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 2 || !(parts[1] in PATH_FORMATS)) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('method not allowed', { status: 405, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE token = ?')
    .bind(parts[0]).first();
  let sourceRow = null;
  if (!sub) {
    sourceRow = await env.DB.prepare('SELECT * FROM sources WHERE token = ?')
      .bind(parts[0]).first();
    if (!sourceRow || !constantTimeEqual(parts[0], sourceRow.token)) return null;
    if (!sourceRow.enabled && !opts.allowDisabled) return null;
  } else if (!constantTimeEqual(parts[0], sub.token) || (!sub.enabled && !opts.allowDisabled)) {
    return null;
  }

  let format = PATH_FORMATS[parts[1]];
  const target = url.searchParams.get('target');
  if (target) {
    if (!(target in FORMATS)) {
      return new Response('unsupported target', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    format = target;
  }
  const spec = FORMATS[format];
  const remark = sourceRow ? (sourceRow.name || PROFILE_TITLE) : remarkOf(sub);
  let nodes = sourceRow
    ? await mergedNodes(env, [sourceRow.id], 'connection', 'original', opts.allowDisabled)
    : await mergedNodes(env, await subscriptionSourceIds(env, sub.id), sub.dedupe, sub.sort_nodes, opts.allowDisabled);
  nodes = applyNodeFilter(nodes, opts.nodeFilter);
  const body = spec.produce(nodes, remark);
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': spec.type,
      'Cache-Control': 'no-store',
      'Profile-Title': `base64:${utf8B64(remark)}`,
      'Content-Disposition': `attachment; filename="${spec.file}"; filename*=UTF-8''${encodeURIComponent(`${remark}.${spec.ext}`)}`,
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
      if (url.pathname === '/manifest.webmanifest') {
        return json({
          name: PROFILE_TITLE,
          short_name: PROFILE_TITLE,
          start_url: '/admin',
          display: 'standalone',
          background_color: '#f2f2f7',
          theme_color: '#007aff',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
          ],
        });
      }
      const iconRoute = {
        '/favicon.ico': 64, '/favicon.png': 64, '/apple-touch-icon.png': 180,
        '/icon-192.png': 192, '/icon-512.png': 512,
      }[url.pathname];
      if (iconRoute) {
        const bin = atob(ICONS[iconRoute]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, {
          headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
        });
      }
      if (url.pathname === '/icon.svg') {
        return new Response(ICON_SVG, {
          headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
        });
      }
      await ensureSchema(env);

      if (url.pathname === '/') {
        return new Response('服务正常', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (url.pathname === '/admin') {
        return new Response(adminHtml(), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      if (url.pathname.startsWith('/api/')) {
        return await handleApi(request, env, url);
      }
      const shortMatch = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{1,32})$/);
      if (shortMatch && (request.method === 'GET' || request.method === 'HEAD')) {
        const row = await env.DB.prepare('SELECT * FROM short_links WHERE code = ?')
          .bind(shortMatch[1]).first();
        if (row) {
          await env.DB.prepare('UPDATE short_links SET clicks = clicks + 1 WHERE id = ?')
            .bind(row.id).run();
          return new Response(null, {
            status: 302,
            headers: { Location: row.url, 'Cache-Control': 'no-store' },
          });
        }
        return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      const filePub = url.pathname.match(/^\/file\/([A-Za-z0-9_-]+)\/(.+)$/);
      if (filePub && (request.method === 'GET' || request.method === 'HEAD')) {
        const row = await env.DB.prepare('SELECT * FROM hosted_files WHERE token = ?')
          .bind(filePub[1]).first();
        if (!row || !constantTimeEqual(filePub[1], row.token)) {
          return new Response('not found', { status: 404 });
        }
        const type = /\.ya?ml$/i.test(row.name) ? 'text/yaml; charset=utf-8'
          : /\.json$/i.test(row.name) ? 'application/json; charset=utf-8'
          : 'text/plain; charset=utf-8';
        return new Response(request.method === 'HEAD' ? null : row.content, {
          headers: { 'Content-Type': type, 'Cache-Control': 'no-store' },
        });
      }
      const sharePub = url.pathname.match(/^\/share\/([A-Za-z0-9_-]+)\/([A-Za-z0-9._-]+)$/);
      if (sharePub && (request.method === 'GET' || request.method === 'HEAD')) {
        const sh = await env.DB.prepare('SELECT * FROM shares WHERE token = ?')
          .bind(sharePub[1]).first();
        if (!sh || !constantTimeEqual(sharePub[1], sh.token) || shareStopped(sh)) {
          return new Response('分享链接已过期、流量用尽或不存在', {
            status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
        let out = null;
        if (sh.kind === 'custom') {
          const fmtName = PATH_FORMATS[sharePub[2]];
          if (!fmtName) return new Response('not found', { status: 404 });
          const spec = FORMATS[fmtName];
          let nodes = (await resolveTextContent(sh.custom_content || '', '')).nodes;
          nodes = applyNodeFilter(nodes, sh.node_filter);
          const remark = sh.custom_name || '粘贴分享';
          out = new Response(request.method === 'HEAD' ? null : spec.produce(nodes, remark), {
            headers: {
              'Content-Type': spec.type,
              'Cache-Control': 'no-store',
              'Profile-Title': `base64:${utf8B64(remark)}`,
              'Content-Disposition': `attachment; filename="${spec.file}"`,
            },
          });
        } else {
          const target = sh.kind === 'source'
            ? await getSource(env, sh.target_id)
            : await getSubscription(env, sh.target_id);
          if (!target) return new Response('not found', { status: 404 });
          const inner = new URL(url.origin + '/' + target.token + '/' + sharePub[2]);
          inner.search = url.search;
          out = await handleOutput(request, env, inner,
            { allowDisabled: true, nodeFilter: sh.node_filter || '' });
        }
        if (out && request.method === 'GET') {
          const text = await out.clone().text();
          const bytes = new TextEncoder().encode(text).length;
          await env.DB.prepare(
            'UPDATE shares SET used_bytes = ?, hits = ?, month_used_bytes = ?, month_key = ? WHERE id = ?',
          ).bind((sh.used_bytes || 0) + bytes, (sh.hits || 0) + 1,
            shareMonthUsed(sh) + bytes, bjMonthKey(Date.now(), sh.reset_day), sh.id).run();
        }
        if (out) return out;
        return new Response('not found', { status: 404 });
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
