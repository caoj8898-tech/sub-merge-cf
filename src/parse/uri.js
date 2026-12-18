// Parser for single-node share URIs (ss/ssr/vmess/vless/trojan/hysteria/
// hysteria2/tuic/anytls/socks5/http(s)/wireguard/snell/juicity/naive).
// Clean-room implementation from the public URI format conventions.
// Worker-safe: no Node Buffer, base64 via atob + TextDecoder.

import { normalizeNode } from '../model.js';

const SCHEMES = new Set([
  'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2', 'hy2',
  'tuic', 'anytls', 'socks5', 'socks', 'http', 'https', 'wireguard', 'wg',
  'snell', 'juicity', 'naive', 'naive+https', 'naive+http', 'naive+quic',
]);

export function isNodeUri(line) {
  if (typeof line !== 'string') return false;
  const m = line.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  return !!m && SCHEMES.has(m[1].toLowerCase());
}

// ---------- low-level helpers ----------

function b64DecodeUtf8(input) {
  let s = String(input).trim().replace(/\s+/g, '');
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function safeDecode(s) {
  if (s === undefined || s === null) return '';
  try {
    return decodeURIComponent(String(s));
  } catch {
    return String(s);
  }
}

function truthy(v) {
  return v === true || v === 1 || v === '1' || v === 'true' || v === 'True' || v === 'TRUE';
}

/** Split "scheme://rest#name" into rest (without fragment) and decoded name. */
function splitFragment(rest) {
  const i = rest.indexOf('#');
  if (i === -1) return { body: rest, name: '' };
  return { body: rest.slice(0, i), name: safeDecode(rest.slice(i + 1)).trim() };
}

/** Split body into authority and query params (URLSearchParams). */
function splitQuery(body) {
  const i = body.indexOf('?');
  if (i === -1) return { authority: body, query: new URLSearchParams() };
  // A literal '+' in proxy URIs is almost always base64/path data, not a
  // space, so protect it from form-style decoding.
  const qs = body.slice(i + 1).replace(/\+/g, '%2B');
  return { authority: body.slice(0, i), query: new URLSearchParams(qs) };
}

function qget(query, ...names) {
  for (const n of names) {
    const v = query.get(n);
    if (v !== null && v !== '') return v;
  }
  return '';
}

/**
 * Split "host:portSpec" where host may be [IPv6] or a bare IPv6 literal.
 * portSpec may be "443", "443,8443" or "20000-30000" (hysteria2 hopping).
 * Returns { host, port (first number), portSpec }.
 */
function splitHostPort(s) {
  let host = '';
  let portSpec = '';
  if (s.startsWith('[')) {
    const close = s.indexOf(']');
    if (close === -1) return { host: s, port: NaN, portSpec: '' };
    host = s.slice(1, close);
    const rest = s.slice(close + 1);
    if (rest.startsWith(':')) portSpec = rest.slice(1);
  } else {
    const i = s.lastIndexOf(':');
    if (i === -1) {
      host = s;
    } else {
      host = s.slice(0, i);
      portSpec = s.slice(i + 1);
    }
  }
  // Strip a trailing path slash some clients append ("host:443/").
  portSpec = portSpec.replace(/\/.*$/, '');
  const first = portSpec.match(/\d+/);
  return { host: safeDecode(host).trim(), port: first ? Number(first[0]) : NaN, portSpec };
}

/**
 * Split an authority "[userinfo@]host:port" using the LAST '@' so passwords
 * containing a raw '@' still parse. userinfo is returned still encoded.
 */
function splitAuthority(authority) {
  const clean = authority.replace(/\/$/, '');
  const at = clean.lastIndexOf('@');
  if (at === -1) return { userinfo: '', ...splitHostPort(clean) };
  return { userinfo: clean.slice(0, at), ...splitHostPort(clean.slice(at + 1)) };
}

/** userinfo -> { username, password } (split on first ':', both decoded). */
function splitUserPass(userinfo) {
  const i = userinfo.indexOf(':');
  if (i === -1) return { username: safeDecode(userinfo), password: '' };
  return {
    username: safeDecode(userinfo.slice(0, i)),
    password: safeDecode(userinfo.slice(i + 1)),
  };
}

function parseAlpn(v) {
  if (!v) return undefined;
  const arr = String(v).split(',').map((s) => s.trim()).filter(Boolean);
  return arr.length ? arr : undefined;
}

const NETWORK_ALIASES = {
  websocket: 'ws',
  splithttp: 'xhttp',
  httpupgrade: 'ws',
  'grpc': 'grpc',
  'ws': 'ws',
  'tcp': 'tcp',
  'http': 'http',
  'h2': 'h2',
  'quic': 'quic',
  'kcp': 'kcp',
  'xhttp': 'xhttp',
  'raw': 'tcp',
  'none': '',
};

/** Assign network + per-transport path/host fields on a node. */
function applyNetwork(node, network, path, host) {
  const net = NETWORK_ALIASES[String(network || '').trim().toLowerCase()];
  if (!net) return;
  node.network = net;
  if (net === 'ws') {
    if (path) node.wsPath = path;
    if (host) node.wsHost = host;
  } else if (net === 'grpc') {
    if (path) node.grpcServiceName = path;
  } else if (net === 'h2') {
    if (path) node.h2Path = path;
    if (host) node.h2Host = host;
  } else if (net === 'http' || net === 'xhttp') {
    if (path) node.httpPath = path;
    if (host) node.httpHost = host;
  }
}

/** Common query params shared by vmess/vless/trojan-style URIs. */
function applyCommonQuery(node, query) {
  const security = qget(query, 'security').toLowerCase();
  if (security === 'tls' || security === 'reality') node.tls = true;
  const sni = qget(query, 'sni', 'peer', 'servername', 'serverName', 'server_name');
  if (sni) node.sni = sni;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  const fp = qget(query, 'fp', 'fingerprint', 'client-fingerprint');
  if (fp) node.fingerprint = fp;
  if (truthy(qget(query, 'allowInsecure', 'allow_insecure', 'insecure', 'skip-cert-verify'))) {
    node.insecure = true;
  }
  const network = qget(query, 'type', 'network', 'net');
  const path = qget(query, 'path');
  const host = qget(query, 'host');
  const serviceName = qget(query, 'serviceName', 'service_name', 'grpc-service-name');
  if (network) {
    applyNetwork(node, network, serviceName || path, host);
  } else if (serviceName) {
    applyNetwork(node, 'grpc', serviceName, '');
  }
}

// ---------- per-protocol parsers ----------

function parseSs(body, name) {
  const { authority, query } = splitQuery(body);
  const node = { type: 'ss', name };
  let method = '';
  let password = '';
  let host = '';
  let port = NaN;

  if (authority.includes('@')) {
    const a = splitAuthority(authority);
    host = a.host;
    port = a.port;
    const ui = a.userinfo;
    if (ui.includes(':')) {
      // Plain form: ss://method:password@host:port
      const i = ui.indexOf(':');
      method = safeDecode(ui.slice(0, i));
      password = safeDecode(ui.slice(i + 1));
    } else {
      // SIP002: ss://base64(method:password)@host:port
      const decoded = b64DecodeUtf8(safeDecode(ui));
      const i = decoded.indexOf(':');
      if (i === -1) return null;
      method = decoded.slice(0, i);
      password = decoded.slice(i + 1);
    }
  } else {
    // Legacy: ss://base64(method:password@host:port)
    const decoded = b64DecodeUtf8(safeDecode(authority.replace(/\/$/, '')));
    const at = decoded.lastIndexOf('@');
    if (at === -1) return null;
    const cred = decoded.slice(0, at);
    const i = cred.indexOf(':');
    if (i === -1) return null;
    method = cred.slice(0, i);
    password = cred.slice(i + 1);
    ({ host, port } = splitHostPort(decoded.slice(at + 1)));
  }

  node.server = host;
  node.port = port;
  node.method = method;
  node.password = password;

  const pluginStr = qget(query, 'plugin');
  if (pluginStr) {
    const parts = pluginStr.split(';').filter(Boolean);
    if (parts.length) {
      node.plugin = parts[0];
      const opts = {};
      for (const part of parts.slice(1)) {
        const eq = part.indexOf('=');
        if (eq === -1) opts[part] = true;
        else opts[part.slice(0, eq)] = part.slice(eq + 1);
      }
      if (Object.keys(opts).length) node.pluginOpts = opts;
    }
  }
  if (truthy(qget(query, 'udp'))) node.udp = true;
  return node;
}

function parseSsr(body, name) {
  const { body: noFrag } = splitFragment(body);
  const decoded = b64DecodeUtf8(safeDecode(noFrag));
  const qIndex = decoded.indexOf('/?');
  const main = qIndex === -1 ? decoded.split('?')[0] : decoded.slice(0, qIndex);
  const qs = qIndex === -1
    ? (decoded.includes('?') ? decoded.slice(decoded.indexOf('?') + 1) : '')
    : decoded.slice(qIndex + 2);
  const query = new URLSearchParams(qs.replace(/\+/g, '%2B'));

  // host:port:protocol:method:obfs:base64url(password)
  // Split from the right so a bare IPv6 host survives.
  const parts = main.split(':');
  if (parts.length < 6) return null;
  const passwordB64 = parts.pop();
  const obfs = parts.pop();
  const method = parts.pop();
  const protocol = parts.pop();
  const port = Number(parts.pop());
  const host = parts.join(':');

  const node = {
    type: 'ssr',
    name,
    server: host,
    port,
    method,
    password: b64DecodeUtf8(passwordB64),
    ssrProtocol: protocol,
    ssrObfs: obfs,
  };
  const remarks = qget(query, 'remarks');
  if (remarks) {
    try { node.name = b64DecodeUtf8(remarks) || node.name; } catch { /* keep */ }
  }
  if (name) node.name = name;
  const protoparam = qget(query, 'protoparam');
  if (protoparam) {
    try { node.ssrProtocolParam = b64DecodeUtf8(protoparam); } catch { /* skip */ }
  }
  const obfsparam = qget(query, 'obfsparam');
  if (obfsparam) {
    try { node.ssrObfsParam = b64DecodeUtf8(obfsparam); } catch { /* skip */ }
  }
  return node;
}

function parseVmess(body, name) {
  const { authority, query } = splitQuery(body);
  if (authority.includes('@')) {
    // v2rayN URI style: vmess://uuid@host:port?security=tls&type=ws&...
    const a = splitAuthority(authority);
    const node = {
      type: 'vmess',
      name,
      server: a.host,
      port: a.port,
      uuid: safeDecode(a.userinfo),
    };
    const encryption = qget(query, 'encryption', 'scy', 'cipher');
    if (encryption) node.method = encryption;
    applyCommonQuery(node, query);
    return node;
  }
  // Classic: vmess://base64(JSON)
  const json = JSON.parse(b64DecodeUtf8(safeDecode(authority.replace(/\/$/, ''))));
  const node = {
    type: 'vmess',
    name: name || json.ps || '',
    server: json.add,
    port: Number(json.port),
    uuid: json.id,
  };
  if (json.scy) node.method = json.scy;
  if (json.tls === 'tls' || json.tls === true || json.tls === 'reality') node.tls = true;
  if (json.sni) node.sni = json.sni;
  const alpn = parseAlpn(Array.isArray(json.alpn) ? json.alpn.join(',') : json.alpn);
  if (alpn) node.alpn = alpn;
  if (json.fp) node.fingerprint = json.fp;
  if (truthy(json.allowInsecure) || truthy(json.insecure)) node.insecure = true;
  const aid = Number(json.aid);
  if (Number.isFinite(aid) && aid > 0) node.extras = { alterId: aid };
  applyNetwork(node, json.net || 'tcp', json.path || '', json.host || '');
  return node;
}

function parseVless(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'vless',
    name,
    server: a.host,
    port: a.port,
    uuid: safeDecode(a.userinfo),
  };
  applyCommonQuery(node, query);
  const security = qget(query, 'security').toLowerCase();
  if (security === 'reality') {
    node.tls = true;
    const pbk = qget(query, 'pbk', 'publicKey', 'public-key');
    if (pbk) node.realityPublicKey = pbk;
    const sid = qget(query, 'sid', 'shortId', 'short-id');
    if (sid) node.realityShortId = sid;
  }
  const flow = qget(query, 'flow');
  if (flow) node.flow = flow;
  const pe = qget(query, 'packetEncoding', 'packet_encoding', 'packet-encoding');
  if (pe) node.packetEncoding = pe;
  return node;
}

function parseTrojan(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'trojan',
    name,
    server: a.host,
    port: a.port,
    password: safeDecode(a.userinfo),
    tls: true,
  };
  applyCommonQuery(node, query);
  node.tls = true;
  return node;
}

function parseHysteria(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'hysteria',
    name,
    server: a.host,
    port: a.port,
    tls: true,
  };
  const auth = qget(query, 'auth', 'auth-str', 'auth_str') || safeDecode(a.userinfo);
  if (auth) node.password = auth;
  const sni = qget(query, 'peer', 'sni', 'servername');
  if (sni) node.sni = sni;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  if (truthy(qget(query, 'insecure', 'allowInsecure', 'allow_insecure'))) node.insecure = true;
  const up = qget(query, 'upmbps', 'up_mbps', 'upMbps', 'up');
  if (up) node.upMbps = Number(up);
  const down = qget(query, 'downmbps', 'down_mbps', 'downMbps', 'down');
  if (down) node.downMbps = Number(down);
  const obfs = qget(query, 'obfs');
  if (obfs) node.obfs = obfs;
  const obfsParam = qget(query, 'obfsParam', 'obfs-param', 'obfs_password', 'obfs-password');
  if (obfsParam) node.obfsPassword = obfsParam;
  const protocol = qget(query, 'protocol');
  if (protocol) node.extras = { protocol };
  return node;
}

function parseHysteria2(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'hysteria2',
    name,
    server: a.host,
    port: a.port,
    password: safeDecode(a.userinfo),
    tls: true,
  };
  // Port hopping in the authority: host:443,8443 or host:20000-30000.
  if (a.portSpec && /[,-]/.test(a.portSpec)) node.ports = a.portSpec;
  const mport = qget(query, 'mport', 'ports');
  if (mport) {
    node.ports = mport;
    if (!Number.isFinite(node.port)) {
      const first = mport.match(/\d+/);
      if (first) node.port = Number(first[0]);
    }
  }
  const hop = qget(query, 'hop-interval', 'hopInterval', 'hop_interval');
  if (hop) node.hopInterval = Number(hop) || hop;
  const sni = qget(query, 'sni', 'peer');
  if (sni) node.sni = sni;
  if (truthy(qget(query, 'insecure', 'allowInsecure', 'allow_insecure'))) node.insecure = true;
  const obfs = qget(query, 'obfs');
  if (obfs) node.obfs = obfs;
  const obfsPassword = qget(query, 'obfs-password', 'obfs_password', 'obfsPassword');
  if (obfsPassword) node.obfsPassword = obfsPassword;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  const up = qget(query, 'upmbps', 'up');
  if (up) node.upMbps = Number(up);
  const down = qget(query, 'downmbps', 'down');
  if (down) node.downMbps = Number(down);
  return node;
}

function parseTuic(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const { username, password } = splitUserPass(a.userinfo);
  const node = {
    type: 'tuic',
    name,
    server: a.host,
    port: a.port,
    uuid: username,
    password,
    tls: true,
  };
  const cc = qget(query, 'congestion_control', 'congestion-controller', 'congestionControl');
  if (cc) node.congestionControl = cc;
  const urm = qget(query, 'udp_relay_mode', 'udp-relay-mode', 'udpRelayMode');
  if (urm) node.udpRelayMode = urm;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  const sni = qget(query, 'sni', 'peer');
  if (sni) node.sni = sni;
  if (truthy(qget(query, 'allow_insecure', 'allowInsecure', 'insecure'))) node.insecure = true;
  if (truthy(qget(query, 'reduce_rtt', 'reduce-rtt', 'zero_rtt_handshake'))) node.reduceRtt = true;
  const hb = qget(query, 'heartbeat', 'heartbeat_interval', 'heartbeat-interval');
  if (hb) node.heartbeat = Number(hb) || hb;
  return node;
}

function parseAnytls(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'anytls',
    name,
    server: a.host,
    port: a.port,
    password: safeDecode(a.userinfo),
    tls: true,
  };
  const sni = qget(query, 'sni', 'peer');
  if (sni) node.sni = sni;
  if (truthy(qget(query, 'insecure', 'allowInsecure', 'allow_insecure'))) node.insecure = true;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  const fp = qget(query, 'fp', 'fingerprint');
  if (fp) node.fingerprint = fp;
  return node;
}

function parseSocksHttp(scheme, body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const type = scheme === 'socks' ? 'socks5' : scheme;
  const node = { type, name, server: a.host, port: a.port };
  if (type === 'https') node.tls = true;
  if (a.userinfo) {
    const { username, password } = splitUserPass(a.userinfo);
    if (username) node.username = username;
    if (password) node.password = password;
  }
  const sni = qget(query, 'sni');
  if (sni) node.sni = sni;
  if (truthy(qget(query, 'udp'))) node.udp = true;
  if (truthy(qget(query, 'insecure', 'allowInsecure'))) node.insecure = true;
  return node;
}

function parseWireguard(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'wireguard',
    name,
    server: a.host,
    port: a.port,
    privateKey: safeDecode(a.userinfo),
  };
  const pub = qget(query, 'publickey', 'publicKey', 'public-key', 'peerPublicKey', 'peer_public_key');
  if (pub) node.peerPublicKey = pub;
  const psk = qget(query, 'presharedkey', 'preSharedKey', 'pre-shared-key', 'presharedKey');
  if (psk) node.preSharedKey = psk;
  const reserved = qget(query, 'reserved');
  if (reserved) {
    const arr = reserved.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
    if (arr.length) node.reserved = arr;
  }
  const mtu = qget(query, 'mtu');
  if (mtu) node.mtu = Number(mtu);
  const address = qget(query, 'address', 'localAddress', 'local_address', 'ip');
  if (address) {
    node.localAddress = address.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const allowed = qget(query, 'allowedips', 'allowedIps', 'allowed-ips', 'allowed_ips');
  if (allowed) {
    node.allowedIps = allowed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return node;
}

function parseSnell(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const node = {
    type: 'snell',
    name,
    server: a.host,
    port: a.port,
    psk: safeDecode(a.userinfo),
  };
  const version = qget(query, 'version', 'snellVersion');
  if (version) node.snellVersion = Number(version);
  const obfs = qget(query, 'obfs');
  if (obfs) node.obfs = obfs;
  const obfsHost = qget(query, 'obfs-host', 'obfsHost', 'obfs_host');
  if (obfsHost) node.obfsHost = obfsHost;
  if (truthy(qget(query, 'udp'))) node.udp = true;
  return node;
}

function parseJuicity(body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const { username, password } = splitUserPass(a.userinfo);
  const node = {
    type: 'juicity',
    name,
    server: a.host,
    port: a.port,
    uuid: username,
    password,
    tls: true,
  };
  const cc = qget(query, 'congestion_control', 'congestion-controller');
  if (cc) node.congestionControl = cc;
  const sni = qget(query, 'sni', 'peer');
  if (sni) node.sni = sni;
  if (truthy(qget(query, 'allow_insecure', 'allowInsecure', 'insecure'))) node.insecure = true;
  const alpn = parseAlpn(qget(query, 'alpn'));
  if (alpn) node.alpn = alpn;
  return node;
}

function parseNaive(scheme, body, name) {
  const { authority, query } = splitQuery(body);
  const a = splitAuthority(authority);
  const { username, password } = splitUserPass(a.userinfo);
  const node = {
    type: 'naive',
    name,
    server: a.host,
    port: a.port,
    username,
    password,
    tls: true,
  };
  if (scheme === 'naive+quic' || truthy(qget(query, 'quic'))) node.quic = true;
  const sni = qget(query, 'sni');
  if (sni) node.sni = sni;
  return node;
}

// ---------- entry point ----------

/** Parse one share URI into a canonical node, or null if unrecognized/invalid. */
export function parseUri(line) {
  if (typeof line !== 'string') return null;
  const text = line.trim();
  const m = text.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/s);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  if (!SCHEMES.has(scheme)) return null;

  try {
    let node = null;
    if (scheme === 'ssr') {
      // SSR carries remarks inside the base64 payload; an outer #fragment
      // is rare but wins when present.
      const { body, name } = splitFragment(m[2]);
      node = parseSsr(body, name);
    } else {
      const { body, name } = splitFragment(m[2]);
      switch (scheme) {
        case 'ss': node = parseSs(body, name); break;
        case 'vmess': node = parseVmess(body, name); break;
        case 'vless': node = parseVless(body, name); break;
        case 'trojan': node = parseTrojan(body, name); break;
        case 'hysteria': node = parseHysteria(body, name); break;
        case 'hysteria2':
        case 'hy2': node = parseHysteria2(body, name); break;
        case 'tuic': node = parseTuic(body, name); break;
        case 'anytls': node = parseAnytls(body, name); break;
        case 'socks5':
        case 'socks':
        case 'http':
        case 'https': node = parseSocksHttp(scheme, body, name); break;
        case 'wireguard':
        case 'wg': node = parseWireguard(body, name); break;
        case 'snell': node = parseSnell(body, name); break;
        case 'juicity': node = parseJuicity(body, name); break;
        case 'naive':
        case 'naive+https':
        case 'naive+http':
        case 'naive+quic': node = parseNaive(scheme, body, name); break;
        default: node = null;
      }
    }
    return node ? normalizeNode(node) : null;
  } catch {
    return null;
  }
}
