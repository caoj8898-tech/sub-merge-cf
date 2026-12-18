// Quantumult X [server_local] parser -> canonical nodes (see src/model.js).
// Clean-room implementation from the public Quantumult X format docs.
import { normalizeNode } from '../model.js';

const TYPE_ALIASES = {
  shadowsocks: 'ss',
  shadowsocksr: 'ssr',
  ss: 'ss',
  ssr: 'ssr',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria2: 'hysteria2',
  hy2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  http: 'http',
  https: 'https',
  socks5: 'socks5',
};

const COMMA_VALUE_KEYS = new Set(['alpn']);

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

function parseAlpn(value) {
  const list = unquote(value).split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : undefined;
}

// "host:port", "[ipv6]:port", or bare ipv6 with the port after the last colon.
function parseHostPort(raw) {
  const s = unquote(raw);
  if (!s) return null;
  if (s.startsWith('[')) {
    const close = s.indexOf(']');
    if (close < 0) return null;
    const server = s.slice(1, close);
    const port = Number.parseInt(s.slice(close + 1).replace(/^:/, ''), 10);
    return server && Number.isFinite(port) ? { server, port } : null;
  }
  const idx = s.lastIndexOf(':');
  if (idx <= 0) return null;
  const server = s.slice(0, idx).trim();
  const port = Number.parseInt(s.slice(idx + 1), 10);
  return server && Number.isFinite(port) ? { server, port } : null;
}

function collectParams(tokens) {
  const params = {};
  let lastKey = null;
  for (const token of tokens) {
    const t = token.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    const key = eq > 0 ? t.slice(0, eq).trim().toLowerCase() : null;
    if (key && /^[a-z][a-z0-9_-]*$/.test(key)) {
      params[key] = t.slice(eq + 1).trim(); // values may contain '='
      lastKey = key;
    } else if (lastKey && COMMA_VALUE_KEYS.has(lastKey)) {
      params[lastKey] += ',' + t;
    }
  }
  return params;
}

function parseLine(line) {
  const tokens = splitTopLevel(line);
  if (!tokens.length) return null;
  const first = tokens[0].trim();
  const eq = first.indexOf('=');
  if (eq <= 0) return null;
  const type = TYPE_ALIASES[first.slice(0, eq).trim().toLowerCase()];
  if (!type) return null;
  const hostPort = parseHostPort(first.slice(eq + 1));
  if (!hostPort) return null;
  const { server, port } = hostPort;

  const p = collectParams(tokens.slice(1));
  const has = (k) => p[k] !== undefined && unquote(p[k]) !== '';
  const str = (k) => (has(k) ? unquote(p[k]) : undefined);

  const node = {
    type,
    name: str('tag') || `${type} ${server}:${port}`,
    server,
    port,
  };

  const method = str('method');
  const password = str('password');
  const obfs = str('obfs')?.toLowerCase();

  // Credentials / cipher, per type.
  if (type === 'ss') {
    if (method) node.method = method;
    if (password) node.password = password;
  } else if (type === 'ssr') {
    if (method) node.method = method;
    if (password) node.password = password;
    if (str('ssr-protocol')) node.ssrProtocol = str('ssr-protocol');
    if (str('ssr-protocol-param')) node.ssrProtocolParam = str('ssr-protocol-param');
    if (str('obfs')) node.ssrObfs = str('obfs');
    if (str('obfs-param')) node.ssrObfsParam = str('obfs-param');
  } else if (type === 'vmess' || type === 'vless') {
    if (password) node.uuid = password;
    if (str('uuid')) node.uuid = str('uuid');
    if (method && method.toLowerCase() !== 'none') node.method = method;
  } else if (type === 'tuic') {
    if (str('uuid')) node.uuid = str('uuid');
    if (password) node.password = password;
  } else if (type === 'http' || type === 'https' || type === 'socks5') {
    if (str('username')) node.username = str('username');
    if (password) node.password = password;
  } else {
    // trojan / hysteria2 / anytls
    if (password) node.password = password;
  }

  // Transport / obfuscation.
  const obfsHost = str('obfs-host');
  const obfsUri = str('obfs-uri');
  if (type === 'vmess' || type === 'vless') {
    if (obfs === 'ws') {
      node.network = 'ws';
      node.tls = false;
    } else if (obfs === 'wss') {
      node.network = 'ws';
      node.tls = true;
    } else if (obfs === 'over-tls') {
      node.network = 'tcp';
      node.tls = true;
    } else if (obfs === 'grpc') {
      node.network = 'grpc';
      if (obfsUri) node.grpcServiceName = obfsUri;
    }
    if (node.network === 'ws') {
      if (obfsUri) node.wsPath = obfsUri;
      if (obfsHost) node.wsHost = obfsHost;
    }
  } else if (type === 'trojan') {
    node.tls = true;
    if (obfs === 'ws' || obfs === 'wss') {
      node.network = 'ws';
      if (obfsUri) node.wsPath = obfsUri;
      if (obfsHost) node.wsHost = obfsHost;
    }
  } else if (type === 'ss') {
    if (obfs === 'ws' || obfs === 'wss') {
      node.network = 'ws';
      if (obfsUri) node.wsPath = obfsUri;
      if (obfsHost) node.wsHost = obfsHost;
      if (obfs === 'wss') node.tls = true;
    } else if (obfs) {
      // http / tls obfuscation is the obfs-local plugin.
      node.plugin = 'obfs-local';
      node.pluginOpts = { obfs };
      if (obfsHost) node.pluginOpts['obfs-host'] = obfsHost;
      if (obfsUri) node.pluginOpts.path = obfsUri;
    }
  } else if (type === 'hysteria2') {
    if (str('obfs')) node.obfs = str('obfs');
    if (str('obfs-password')) node.obfsPassword = str('obfs-password');
  }

  // TLS (explicit over-tls wins over transport-derived defaults).
  if (has('over-tls')) {
    const v = toBool(p['over-tls']);
    if (v !== undefined) node.tls = v;
  }
  if (['trojan', 'hysteria2', 'tuic', 'anytls', 'https'].includes(type) && node.tls === undefined) {
    node.tls = true;
  }
  if (str('tls-host')) node.sni = str('tls-host');
  if (str('sni')) node.sni = str('sni');
  if (has('tls-verification')) {
    const v = toBool(p['tls-verification']);
    if (v !== undefined) node.insecure = !v;
  }
  if (has('alpn')) {
    const alpn = parseAlpn(p.alpn);
    if (alpn) node.alpn = alpn;
  }
  if (str('fingerprint') || str('tls-fingerprint')) {
    node.fingerprint = str('fingerprint') || str('tls-fingerprint');
  }

  // Reality / flow (vless).
  if (str('reality-base64-pubkey')) node.realityPublicKey = str('reality-base64-pubkey');
  if (str('reality-hex-shortid')) node.realityShortId = str('reality-hex-shortid');
  if (str('vless-flow')) node.flow = str('vless-flow');
  if (str('flow')) node.flow = str('flow');
  if (str('packet-encoding')) node.packetEncoding = str('packet-encoding');

  if (has('udp-relay')) {
    const v = toBool(p['udp-relay']);
    if (v !== undefined) node.udp = v;
  }

  // Hysteria2 / TUIC extras.
  if (has('download-bandwidth')) {
    const v = toNumber(p['download-bandwidth']);
    if (v !== undefined) node.downMbps = v;
  }
  if (has('upload-bandwidth')) {
    const v = toNumber(p['upload-bandwidth']);
    if (v !== undefined) node.upMbps = v;
  }
  if (str('port-hopping')) node.ports = str('port-hopping');
  if (str('ports')) node.ports = str('ports');
  const cc = str('congestion-controller') || str('congestion-control');
  if (cc) node.congestionControl = cc;
  if (str('udp-relay-mode')) node.udpRelayMode = str('udp-relay-mode');
  if (has('reduce-rtt')) {
    const v = toBool(p['reduce-rtt']);
    if (v !== undefined) node.reduceRtt = v;
  }

  return normalizeNode(node);
}

export function parseQuantumultX(text) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const hasSection = lines.some((l) => /^\s*\[server_local\]\s*$/i.test(l));

  const nodes = [];
  let inSection = !hasSection;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) continue;
    const section = line.match(/^\[([^\]]+)\]/);
    if (section) {
      inSection = hasSection && section[1].trim().toLowerCase() === 'server_local';
      continue;
    }
    if (!inSection) continue;
    const node = parseLine(line);
    if (node) nodes.push(node);
  }
  return nodes;
}
