// Loon [Proxy] parser -> canonical nodes (see src/model.js).
// Clean-room implementation from the public Loon profile format docs.
import { normalizeNode } from '../model.js';

const TYPE_ALIASES = {
  ss: 'ss',
  shadowsocks: 'ss',
  ssr: 'ssr',
  shadowsocksr: 'ssr',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria2: 'hysteria2',
  hy2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  snell: 'snell',
  socks5: 'socks5',
  http: 'http',
  https: 'https',
  wireguard: 'wireguard',
};

// Params whose unquoted value may itself contain commas; following bare
// tokens are folded back into the value.
const COMMA_VALUE_KEYS = new Set(['alpn', 'reserved', 'allowed-ips', 'ip', 'ipv6', 'local-address']);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function splitTopLevel(text) {
  const parts = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      cur += ch;
      if (ch === '\\' && i + 1 < text.length) cur += text[++i];
      else if (ch === '"') inQuote = false;
    } else if (ch === '"') {
      inQuote = true;
      cur += ch;
    } else if (ch === ',') {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts;
}

function unquote(value) {
  if (value == null) return value;
  let v = String(value).trim();
  if (v.length >= 2 && ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'"))) {
    v = v.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return v.trim();
}

function toBool(value) {
  if (typeof value === 'boolean') return value;
  const v = unquote(value).toLowerCase();
  if (['true', '1', 'yes'].includes(v)) return true;
  if (['false', '0', 'no'].includes(v)) return false;
  return undefined;
}

function toNumber(value) {
  const n = Number.parseFloat(unquote(value));
  return Number.isFinite(n) ? n : undefined;
}

function parseList(value) {
  return unquote(value).split(',').map((s) => s.trim()).filter(Boolean);
}

function stripBrackets(host) {
  const h = unquote(host);
  return h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h;
}

// Tokens after server/port: positionals first, then key=value params.
// A quoted token is always positional (passwords may contain '=').
function splitArgs(tokens) {
  const positionals = [];
  const params = {};
  let lastKey = null;
  for (const token of tokens) {
    const t = token.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    const key = eq > 0 && !t.startsWith('"') ? t.slice(0, eq).trim().toLowerCase() : null;
    if (key && /^[a-z][a-z0-9-]*$/.test(key)) {
      params[key] = t.slice(eq + 1).trim();
      lastKey = key;
    } else if (lastKey && COMMA_VALUE_KEYS.has(lastKey)) {
      params[lastKey] += ',' + t;
    } else if (lastKey) {
      // Bare token after params started and not a comma-value: ignore.
      continue;
    } else {
      positionals.push(unquote(t));
    }
  }
  return { positionals, params };
}

function parsePluginOpts(raw) {
  // "obfs=http;obfs-host=example.com" style
  const opts = {};
  for (const seg of unquote(raw).split(/[;]/)) {
    const eq = seg.indexOf('=');
    if (eq > 0) opts[seg.slice(0, eq).trim()] = seg.slice(eq + 1).trim();
    else if (seg.trim()) opts[seg.trim()] = true;
  }
  return Object.keys(opts).length ? opts : undefined;
}

function parseLine(name, rest) {
  const tokens = splitTopLevel(rest);
  if (tokens.length < 3) return null;
  const type = TYPE_ALIASES[unquote(tokens[0]).toLowerCase()];
  if (!type) return null; // DIRECT / REJECT / unknown
  const server = stripBrackets(tokens[1]);
  const port = Number.parseInt(unquote(tokens[2]), 10);
  if (!server || !Number.isFinite(port)) return null;

  const { positionals: pos, params: p } = splitArgs(tokens.slice(3));
  const has = (k) => p[k] !== undefined && unquote(p[k]) !== '';
  const str = (k) => (has(k) ? unquote(p[k]) : undefined);

  const node = { type, name: name || `${server}:${port}`, server, port };

  // ---- Positional credentials, per type. Params below may override. ----
  if (type === 'ss') {
    if (pos[0]) node.method = pos[0];
    if (pos[1]) node.password = pos[1];
  } else if (type === 'ssr') {
    // method, password, protocol, protocol-param, obfs, obfs-param
    if (pos[0]) node.method = pos[0];
    if (pos[1]) node.password = pos[1];
    if (pos[2]) node.ssrProtocol = pos[2];
    if (pos[3]) node.ssrProtocolParam = pos[3];
    if (pos[4]) node.ssrObfs = pos[4];
    if (pos[5]) node.ssrObfsParam = pos[5];
  } else if (type === 'vmess') {
    if (pos.length >= 2) {
      if (pos[0] && pos[0].toLowerCase() !== 'none') node.method = pos[0];
      node.uuid = pos[1];
    } else if (pos[0]) {
      node.uuid = pos[0];
    }
  } else if (type === 'vless') {
    if (pos.length >= 2) {
      // encryption positional (usually "none") before the uuid
      if (pos[0] && pos[0].toLowerCase() !== 'none' && !UUID_RE.test(pos[0])) node.method = pos[0];
      node.uuid = UUID_RE.test(pos[1]) || pos[1] ? pos[1] : pos[0];
    } else if (pos[0]) {
      node.uuid = pos[0];
    }
  } else if (type === 'trojan' || type === 'hysteria2' || type === 'anytls') {
    if (pos[0]) node.password = pos[0];
  } else if (type === 'snell') {
    if (pos[0]) node.psk = pos[0];
  } else if (type === 'tuic') {
    if (pos.length >= 2) {
      node.uuid = pos[0];
      node.password = pos[1];
    } else if (pos[0]) {
      if (UUID_RE.test(pos[0])) node.uuid = pos[0];
      else node.password = pos[0];
    }
  } else if (type === 'socks5' || type === 'http' || type === 'https') {
    if (pos[0]) node.username = pos[0];
    if (pos[1]) node.password = pos[1];
  } else if (type === 'wireguard') {
    if (pos[0]) node.privateKey = pos[0];
  }

  // ---- Named params (override positionals). ----
  if (str('method') || str('encrypt-method')) {
    const m = str('method') || str('encrypt-method');
    if (m.toLowerCase() !== 'none') node.method = m;
  }
  if (str('password')) {
    if (type === 'vmess' || type === 'vless') node.uuid = str('password');
    else if (type === 'snell') node.psk = str('password');
    else node.password = str('password');
  }
  if (str('uuid')) node.uuid = str('uuid');
  if (str('username')) {
    if (type === 'vmess') node.uuid = str('username');
    else node.username = str('username');
  }
  if (type === 'ssr') {
    if (str('protocol')) node.ssrProtocol = str('protocol');
    if (str('protocol-param')) node.ssrProtocolParam = str('protocol-param');
    if (str('obfs')) node.ssrObfs = str('obfs');
    if (str('obfs-param')) node.ssrObfsParam = str('obfs-param');
  }
  if (type === 'snell') {
    if (str('psk')) node.psk = str('psk');
    const version = has('version') ? toNumber(p.version) : undefined;
    if (version !== undefined) node.snellVersion = Math.trunc(version);
    if (str('obfs-name') || str('obfs')) node.obfs = str('obfs-name') || str('obfs');
    if (str('obfs-host')) node.obfsHost = str('obfs-host');
  }

  // Shadowsocks plugin / obfs.
  if (type === 'ss') {
    const plugin = str('plugin');
    const obfsName = str('obfs-name') || (plugin ? str('obfs') : undefined);
    if (plugin || obfsName || str('obfs-host')) {
      node.plugin = plugin || 'obfs-local';
      node.pluginOpts = has('plugin-opts') ? parsePluginOpts(p['plugin-opts']) || {} : {};
      if (obfsName && node.pluginOpts.obfs === undefined) node.pluginOpts.obfs = obfsName;
      if (str('obfs-host') && node.pluginOpts['obfs-host'] === undefined) {
        node.pluginOpts['obfs-host'] = str('obfs-host');
      }
      if (str('obfs-uri') && node.pluginOpts.path === undefined) node.pluginOpts.path = str('obfs-uri');
      if (!Object.keys(node.pluginOpts).length) delete node.pluginOpts;
    }
  }

  // Hysteria2 obfs / bandwidth / port hopping.
  if (type === 'hysteria2') {
    if (str('obfs-name') || str('obfs')) node.obfs = str('obfs-name') || str('obfs');
    if (str('obfs-password')) node.obfsPassword = str('obfs-password');
  }
  if (has('download-bandwidth')) {
    const v = toNumber(p['download-bandwidth']);
    if (v !== undefined) node.downMbps = v;
  }
  if (has('upload-bandwidth')) {
    const v = toNumber(p['upload-bandwidth']);
    if (v !== undefined) node.upMbps = v;
  }
  if (str('ports')) node.ports = str('ports');
  if (str('port-hopping')) node.ports = str('port-hopping');
  if (has('port-hopping-interval')) {
    const v = toNumber(p['port-hopping-interval']);
    if (v !== undefined) node.hopInterval = v;
  }

  // TUIC extras.
  const cc = str('congestion-controller') || str('congestion-control');
  if (cc) node.congestionControl = cc;
  if (str('udp-relay-mode')) node.udpRelayMode = str('udp-relay-mode');
  if (has('reduce-rtt')) {
    const v = toBool(p['reduce-rtt']);
    if (v !== undefined) node.reduceRtt = v;
  }
  if (has('heartbeat')) {
    const v = toNumber(p.heartbeat);
    if (v !== undefined) node.heartbeat = v;
  }

  // WireGuard.
  if (type === 'wireguard') {
    if (str('private-key')) node.privateKey = str('private-key');
    if (str('public-key')) node.peerPublicKey = str('public-key');
    if (str('preshared-key')) node.preSharedKey = str('preshared-key');
    if (has('reserved')) {
      const nums = parseList(p.reserved).map((s) => Number.parseInt(s, 10)).filter(Number.isFinite);
      if (nums.length === 3) node.reserved = nums;
    }
    if (has('mtu')) {
      const v = toNumber(p.mtu);
      if (v !== undefined) node.mtu = Math.trunc(v);
    }
    const local = [
      ...(has('ip') ? parseList(p.ip) : []),
      ...(has('ipv6') ? parseList(p.ipv6) : []),
      ...(has('local-address') ? parseList(p['local-address']) : []),
    ];
    if (local.length) node.localAddress = local;
    if (has('allowed-ips')) {
      const list = parseList(p['allowed-ips']);
      if (list.length) node.allowedIps = list;
    }
  }

  // ---- Transport. ----
  const transport = (str('transport') || '').toLowerCase();
  const host = str('host');
  const path = str('path');
  if (transport === 'ws' || transport === 'websocket') {
    node.network = 'ws';
    if (host) node.wsHost = host;
    if (path) node.wsPath = path;
  } else if (transport === 'grpc') {
    node.network = 'grpc';
    if (path) node.grpcServiceName = path;
    if (host) node.headers = { Host: host };
  } else if (transport === 'http') {
    node.network = 'http';
    if (host) node.httpHost = host;
    if (path) node.httpPath = path;
  } else if (transport === 'h2') {
    node.network = 'h2';
    if (host) node.h2Host = host;
    if (path) node.h2Path = path;
  } else if (['tcp', 'quic', 'kcp', 'xhttp'].includes(transport)) {
    node.network = transport;
  }
  // Explicit ws params (Surge-style lines sometimes appear in Loon profiles).
  if (has('ws') && toBool(p.ws)) node.network = 'ws';
  if (str('ws-path')) { node.network = 'ws'; node.wsPath = str('ws-path'); }
  if (str('ws-host')) { node.network = 'ws'; node.wsHost = str('ws-host'); }
  if (str('grpc-service-name')) { node.network = 'grpc'; node.grpcServiceName = str('grpc-service-name'); }

  // ---- TLS / reality. ----
  if (has('over-tls')) {
    const v = toBool(p['over-tls']);
    if (v !== undefined) node.tls = v;
  }
  if (has('tls')) {
    const v = toBool(p.tls);
    if (v !== undefined) node.tls = v;
  }
  if (['trojan', 'hysteria2', 'tuic', 'anytls', 'https'].includes(type) && node.tls === undefined) {
    node.tls = true;
  }
  if (str('tls-name')) node.sni = str('tls-name');
  if (str('sni')) node.sni = str('sni');
  if (has('skip-cert-verify')) {
    const v = toBool(p['skip-cert-verify']);
    if (v !== undefined) node.insecure = v;
  }
  if (has('alpn')) {
    const alpn = parseList(p.alpn);
    if (alpn.length) node.alpn = alpn;
  }
  if (str('flow')) node.flow = str('flow');
  if (str('public-key') && type !== 'wireguard') node.realityPublicKey = str('public-key');
  if (str('short-id')) node.realityShortId = str('short-id');
  if (str('fingerprint') || str('client-fingerprint')) {
    node.fingerprint = str('fingerprint') || str('client-fingerprint');
  }
  if (str('packet-encoding')) node.packetEncoding = str('packet-encoding');

  if (has('udp')) {
    const v = toBool(p.udp);
    if (v !== undefined) node.udp = v;
  }
  if (has('udp-relay')) {
    const v = toBool(p['udp-relay']);
    if (v !== undefined) node.udp = v;
  }

  return normalizeNode(node);
}

export function parseLoon(text) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const hasProxySection = lines.some((l) => /^\s*\[proxy\]\s*$/i.test(l));

  const nodes = [];
  let inProxy = !hasProxySection;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) continue;
    const section = line.match(/^\[([^\]]+)\]/);
    if (section) {
      inProxy = hasProxySection && section[1].trim().toLowerCase() === 'proxy';
      continue;
    }
    if (!inProxy) continue;
    const eq = hasProxySection ? line.indexOf('=') : line.indexOf(' = ');
    if (eq < 0) continue;
    const name = unquote(line.slice(0, eq));
    const rest = line.slice(eq + (hasProxySection ? 1 : 3));
    const node = parseLine(name, rest);
    if (node) nodes.push(node);
  }
  return nodes;
}
