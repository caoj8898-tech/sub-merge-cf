// Surge [Proxy] parser -> canonical nodes (see src/model.js).
// Clean-room implementation from the public Surge profile format docs.
import { normalizeNode } from '../model.js';

const TYPE_ALIASES = {
  ss: 'ss',
  shadowsocks: 'ss',
  vmess: 'vmess',
  trojan: 'trojan',
  hysteria2: 'hysteria2',
  hy2: 'hysteria2',
  tuic: 'tuic',
  snell: 'snell',
  socks5: 'socks5',
  http: 'http',
  https: 'https',
};

// Params whose unquoted value may itself contain commas (alpn=h2,http/1.1);
// following bare tokens are folded back into the value.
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

function stripBrackets(host) {
  const h = unquote(host);
  return h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h;
}

// ws-headers=Host:example.com|User-Agent:foo  (pairs separated by | or ;)
function parseWsHeaders(value, node) {
  const raw = unquote(value);
  if (!raw) return;
  const pairs = raw.split(/[|;]/).flatMap((seg) => seg.split(/,(?=[A-Za-z][A-Za-z0-9-]*:)/));
  const headers = {};
  for (const pair of pairs) {
    const idx = pair.indexOf(':');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key || !val) continue;
    headers[key] = val;
    if (key.toLowerCase() === 'host') node.wsHost = val;
  }
  if (Object.keys(headers).length) node.headers = { ...(node.headers || {}), ...headers };
}

function collectParams(tokens) {
  const params = {};
  let lastKey = null;
  for (const token of tokens) {
    const t = token.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    const key = eq > 0 ? t.slice(0, eq).trim().toLowerCase() : null;
    if (key && /^[a-z][a-z0-9-]*$/.test(key)) {
      params[key] = t.slice(eq + 1).trim();
      lastKey = key;
    } else if (lastKey && COMMA_VALUE_KEYS.has(lastKey)) {
      params[lastKey] += ',' + t;
    }
    // other bare tokens are not valid Surge params; ignore
  }
  return params;
}

function parseLine(name, rest) {
  const tokens = splitTopLevel(rest);
  if (tokens.length < 3) return null;
  const type = TYPE_ALIASES[unquote(tokens[0]).toLowerCase()];
  if (!type) return null; // DIRECT / REJECT / unknown
  const server = stripBrackets(tokens[1]);
  const port = Number.parseInt(unquote(tokens[2]), 10);
  if (!server || !Number.isFinite(port)) return null;

  const p = collectParams(tokens.slice(3));
  const node = { type, name: name || `${server}:${port}`, server, port };
  const has = (k) => p[k] !== undefined && unquote(p[k]) !== '';
  const str = (k) => (has(k) ? unquote(p[k]) : undefined);

  // Credentials / cipher, per type.
  if (type === 'vmess') {
    if (str('username')) node.uuid = str('username');
    if (str('uuid')) node.uuid = str('uuid');
    const method = str('encrypt-method');
    if (method && method.toLowerCase() !== 'none') node.method = method;
  } else if (type === 'tuic') {
    if (str('uuid')) node.uuid = str('uuid');
    if (str('password')) node.password = str('password');
  } else if (type === 'snell') {
    if (str('psk')) node.psk = str('psk');
    if (str('password') && !node.psk) node.psk = str('password');
    const version = toNumber(p.version ?? '');
    if (version !== undefined) node.snellVersion = Math.trunc(version);
  } else {
    if (str('password')) node.password = str('password');
    if (str('username')) node.username = str('username');
    if (type === 'ss' && str('encrypt-method')) node.method = str('encrypt-method');
  }

  // Obfuscation: snell carries obfs/obfs-host natively; for ss it is the
  // obfs-local plugin in Surge clothing.
  if (type === 'snell') {
    if (str('obfs')) node.obfs = str('obfs');
    if (str('obfs-host')) node.obfsHost = str('obfs-host');
  } else if (type === 'ss' && (str('obfs') || str('obfs-host'))) {
    node.plugin = 'obfs-local';
    node.pluginOpts = {};
    if (str('obfs')) node.pluginOpts.obfs = str('obfs');
    if (str('obfs-host')) node.pluginOpts['obfs-host'] = str('obfs-host');
  } else if (type === 'hysteria2') {
    if (str('obfs')) node.obfs = str('obfs');
    if (str('obfs-password')) node.obfsPassword = str('obfs-password');
  }

  // TLS.
  const tlsParam = has('tls') ? toBool(p.tls) : undefined;
  if (tlsParam !== undefined) node.tls = tlsParam;
  if (['trojan', 'hysteria2', 'tuic', 'https'].includes(type) && node.tls === undefined) node.tls = true;
  if (str('sni')) node.sni = str('sni');
  if (has('skip-cert-verify')) {
    const v = toBool(p['skip-cert-verify']);
    if (v !== undefined) node.insecure = v;
  }
  if (has('alpn')) {
    const alpn = parseAlpn(p.alpn);
    if (alpn) node.alpn = alpn;
  }
  if (str('fingerprint')) node.fingerprint = str('fingerprint');

  // WebSocket transport.
  if (has('ws') && toBool(p.ws)) {
    node.network = 'ws';
    if (str('ws-path')) node.wsPath = str('ws-path');
    if (has('ws-headers')) parseWsHeaders(p['ws-headers'], node);
    if (str('ws-host')) node.wsHost = str('ws-host');
  }

  if (has('udp-relay')) {
    const v = toBool(p['udp-relay']);
    if (v !== undefined) node.udp = v;
  }

  // Hysteria2 bandwidth / port hopping.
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

  return normalizeNode(node);
}

export function parseSurge(text) {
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
    // Without a [Proxy] section, only consider "Name = ..." lines.
    const eq = hasProxySection ? line.indexOf('=') : line.indexOf(' = ');
    if (eq < 0) continue;
    const name = unquote(line.slice(0, eq));
    const rest = line.slice(eq + (hasProxySection ? 1 : 3));
    const node = parseLine(name, rest);
    if (node) nodes.push(node);
  }
  return nodes;
}
