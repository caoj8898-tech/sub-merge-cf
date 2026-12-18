// Canonical node model helpers for sub-merge-cf.
// A node is a plain object: required type, name, server, port (number),
// plus optional fields that are omitted when absent.

const NUMERIC_FIELDS = ['upMbps', 'downMbps', 'mtu', 'snellVersion'];
const ARRAY_FIELDS = ['alpn', 'localAddress', 'allowedIps'];
const BOOL_FIELDS = [
  'tls', 'insecure', 'udp', 'reduceRtt', 'quic',
];
// Boolean flags that carry no information when false and are dropped.
// `udp` is kept even when false because some clients distinguish
// "explicitly off" from "unspecified".
const DROP_FALSE_FIELDS = new Set(['tls', 'insecure', 'reduceRtt', 'quic']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function cleanObject(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') continue;
      out[k] = t;
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else if (Array.isArray(v)) {
      const arr = v
        .map((x) => (typeof x === 'string' ? x.trim() : x))
        .filter((x) => x !== '' && x !== null && x !== undefined);
      if (arr.length) out[k] = arr;
    } else if (isPlainObject(v)) {
      const sub = cleanObject(v);
      if (Object.keys(sub).length) out[k] = sub;
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Coerce/validate a raw node into canonical form.
 * Returns null when type, server or a valid port is missing.
 */
export function normalizeNode(node) {
  if (!isPlainObject(node)) return null;

  const type = typeof node.type === 'string' ? node.type.trim().toLowerCase() : '';
  let server = typeof node.server === 'string' ? node.server.trim() : '';
  // Canonical server has no IPv6 brackets.
  if (server.startsWith('[') && server.endsWith(']')) {
    server = server.slice(1, -1).trim();
  }
  const port = Number(node.port);
  if (!type || !server) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') continue;
      out[k] = t;
    } else if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      out[k] = v;
    } else if (typeof v === 'boolean') {
      if (v === false && DROP_FALSE_FIELDS.has(k)) continue;
      out[k] = v;
    } else if (Array.isArray(v)) {
      const arr = v
        .map((x) => (typeof x === 'string' ? x.trim() : x))
        .filter((x) => x !== '' && x !== null && x !== undefined);
      if (arr.length) out[k] = arr;
    } else if (isPlainObject(v)) {
      const sub = cleanObject(v);
      if (Object.keys(sub).length) out[k] = sub;
    }
    // Other types (functions, symbols, ...) are dropped.
  }

  out.type = type;
  out.server = server;
  out.port = port;

  if (typeof out.network === 'string') {
    out.network = out.network.trim().toLowerCase();
    if (out.network === '') delete out.network;
  }

  for (const f of NUMERIC_FIELDS) {
    if (out[f] !== undefined) {
      const n = Number(out[f]);
      if (Number.isFinite(n)) out[f] = n;
      else delete out[f];
    }
  }
  for (const f of ARRAY_FIELDS) {
    if (typeof out[f] === 'string') {
      const arr = out[f].split(',').map((s) => s.trim()).filter(Boolean);
      if (arr.length) out[f] = arr;
      else delete out[f];
    }
  }
  for (const f of BOOL_FIELDS) {
    if (out[f] !== undefined && typeof out[f] !== 'boolean') {
      const v = out[f];
      if (v === 1 || v === '1' || v === 'true' || v === 'True' || v === 'TRUE') out[f] = true;
      else if (v === 0 || v === '0' || v === 'false' || v === 'False' || v === 'FALSE') {
        if (DROP_FALSE_FIELDS.has(f)) delete out[f];
        else out[f] = false;
      } else delete out[f];
    }
  }
  if (Array.isArray(out.reserved)) {
    const r = out.reserved.map((x) => Number(x)).filter((x) => Number.isFinite(x));
    if (r.length) out.reserved = r;
    else delete out.reserved;
  }

  if (!out.name || typeof out.name !== 'string') {
    out.name = `${type}-${server}-${port}`;
  }
  return out;
}

/**
 * Identity of a node for deduplication: everything that decides where and
 * how it connects, ignoring the display name.
 */
export function dedupeKey(node) {
  if (!node || typeof node !== 'object') return '';
  const credential =
    node.uuid || node.password || node.psk || node.privateKey || '';
  const parts = [
    node.type || '',
    node.server || '',
    node.port ?? '',
    credential,
    // Secondary credentials that change the connection identity.
    node.username || '',
    node.peerPublicKey || '',
    node.method || '',
    node.network || '',
    node.tls ? 'tls' : '',
    node.sni || '',
    node.realityPublicKey || '',
    node.realityShortId || '',
    node.wsPath || '',
    node.grpcServiceName || '',
    node.httpPath || '',
    node.h2Path || '',
    node.flow || '',
    node.plugin || '',
    node.obfs || '',
    node.ssrProtocol || '',
    node.ssrObfs || '',
  ];
  return JSON.stringify(parts);
}

/** Remove duplicates (by dedupeKey), keeping the first occurrence. */
export function dedupeNodes(nodes) {
  const seen = new Set();
  const out = [];
  for (const node of nodes || []) {
    if (!node) continue;
    const key = dedupeKey(node);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(node);
  }
  return out;
}

/**
 * Return a NEW node whose name carries `[prefix] ` unless it already does.
 * Empty prefix returns a shallow copy unchanged.
 */
export function applyPrefix(node, prefix) {
  const copy = { ...node };
  const p = typeof prefix === 'string' ? prefix.trim() : '';
  if (!p) return copy;
  const name = typeof copy.name === 'string' ? copy.name : '';
  if (name.startsWith(`[${p}]`)) return copy;
  copy.name = name ? `[${p}] ${name}` : `[${p}]`;
  return copy;
}
