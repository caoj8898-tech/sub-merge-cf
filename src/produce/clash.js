// Produce a Clash / Clash Meta YAML config from canonical nodes.
// Supports all types except juicity and naive (skipped).

import yaml from 'js-yaml';

const SUPPORTED = new Set([
  'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2',
  'tuic', 'anytls', 'socks5', 'http', 'https', 'wireguard', 'snell',
]);

function uniqueNames(nodes) {
  const seen = new Map();
  return nodes.map((n) => {
    const base = n.name || `${n.type}-${n.server}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} ${count}`;
  });
}

function set(obj, key, value) {
  if (value !== undefined && value !== null && value !== '') obj[key] = value;
}

function stripPrefix(addr) {
  return String(addr).split('/')[0];
}

function toProxy(node, name) {
  const p = { name, type: node.type, server: node.server, port: node.port };

  // Common identity fields
  set(p, 'uuid', node.uuid);
  // snell uses psk instead of password
  if (node.type !== 'snell') set(p, 'password', node.password);
  set(p, 'username', node.username);
  if (['ss', 'ssr', 'vmess'].includes(node.type)) {
    p.cipher = node.method || (node.type === 'vmess' ? 'auto' : undefined);
    if (!p.cipher) delete p.cipher;
  }
  if (node.udp) p.udp = true;

  // TLS-ish
  if (node.tls) p.tls = true;
  set(p, 'sni', node.sni);
  if (node.alpn && node.alpn.length) p.alpn = [...node.alpn];
  set(p, 'client-fingerprint', node.fingerprint);
  if (node.insecure) p['skip-cert-verify'] = true;
  set(p, 'flow', node.flow);
  set(p, 'packet-encoding', node.packetEncoding);

  if (node.realityPublicKey) {
    p.tls = true;
    p['reality-opts'] = { 'public-key': node.realityPublicKey };
    set(p['reality-opts'], 'short-id', node.realityShortId);
  }

  // Transport
  const net = node.network;
  if (net && net !== 'tcp') p.network = net;
  if (net === 'ws') {
    const headers = { ...(node.headers || {}) };
    if (node.wsHost && !headers.Host) headers.Host = node.wsHost;
    p['ws-opts'] = {};
    set(p['ws-opts'], 'path', node.wsPath);
    if (Object.keys(headers).length) p['ws-opts'].headers = headers;
    if (!Object.keys(p['ws-opts']).length) delete p['ws-opts'];
  } else if (net === 'grpc') {
    if (node.grpcServiceName) {
      p['grpc-opts'] = { 'grpc-service-name': node.grpcServiceName };
    }
  } else if (net === 'h2') {
    p['h2-opts'] = {};
    set(p['h2-opts'], 'path', node.h2Path);
    if (node.h2Host) p['h2-opts'].host = [node.h2Host];
    if (!Object.keys(p['h2-opts']).length) delete p['h2-opts'];
  } else if (net === 'http') {
    p['http-opts'] = {};
    if (node.httpPath) p['http-opts'].path = [node.httpPath];
    const headers = { ...(node.headers || {}) };
    if (node.httpHost && !headers.Host) headers.Host = [node.httpHost];
    if (Object.keys(headers).length) p['http-opts'].headers = headers;
    if (!Object.keys(p['http-opts']).length) delete p['http-opts'];
  }

  // Per-type extras
  switch (node.type) {
    case 'ss':
      set(p, 'plugin', node.plugin);
      if (node.pluginOpts && Object.keys(node.pluginOpts).length) {
        p['plugin-opts'] = { ...node.pluginOpts };
      }
      break;
    case 'ssr':
      set(p, 'protocol', node.ssrProtocol);
      set(p, 'protocol-param', node.ssrProtocolParam);
      set(p, 'obfs', node.ssrObfs);
      set(p, 'obfs-param', node.ssrObfsParam);
      break;
    case 'hysteria':
      // Clash Meta hysteria: auth-str, up/down as numbers (Mbps)
      if (node.password) {
        p['auth-str'] = node.password;
        delete p.password;
      }
      set(p, 'up', node.upMbps);
      set(p, 'down', node.downMbps);
      set(p, 'obfs', node.obfs);
      if (!p.alpn) p.alpn = ['h3'];
      break;
    case 'hysteria2':
      set(p, 'obfs', node.obfsPassword ? (node.obfs || 'salamander') : node.obfs);
      set(p, 'obfs-password', node.obfsPassword);
      set(p, 'ports', node.ports);
      set(p, 'hop-interval', node.hopInterval);
      set(p, 'up', node.upMbps);
      set(p, 'down', node.downMbps);
      break;
    case 'tuic':
      set(p, 'congestion-controller', node.congestionControl);
      set(p, 'udp-relay-mode', node.udpRelayMode);
      if (node.reduceRtt) p['reduce-rtt'] = true;
      set(p, 'heartbeat-interval', node.heartbeat);
      if (!p.alpn) p.alpn = ['h3'];
      break;
    case 'wireguard': {
      delete p.password;
      delete p.username;
      set(p, 'private-key', node.privateKey);
      set(p, 'public-key', node.peerPublicKey);
      set(p, 'pre-shared-key', node.preSharedKey);
      if (Array.isArray(node.reserved) && node.reserved.length) {
        p.reserved = [...node.reserved];
      }
      set(p, 'mtu', node.mtu);
      if (Array.isArray(node.localAddress)) {
        for (const addr of node.localAddress) {
          if (String(addr).includes(':')) {
            if (!p.ipv6) p.ipv6 = stripPrefix(addr);
          } else if (!p.ip) {
            p.ip = stripPrefix(addr);
          }
        }
      }
      if (Array.isArray(node.allowedIps) && node.allowedIps.length) {
        p['allowed-ips'] = [...node.allowedIps];
      }
      p.udp = true;
      break;
    }
    case 'snell': {
      set(p, 'psk', node.psk || node.password);
      set(p, 'version', node.snellVersion);
      if (node.obfs || node.obfsHost) {
        p['obfs-opts'] = {};
        set(p['obfs-opts'], 'mode', node.obfs);
        set(p['obfs-opts'], 'host', node.obfsHost);
      }
      break;
    }
    case 'https':
      p.type = 'http';
      p.tls = true;
      break;
    case 'socks5':
      p.type = 'socks5';
      break;
    default:
      break;
  }

  return p;
}

export function produceClash(nodes) {
  const supported = (nodes || []).filter(
    (n) => n && SUPPORTED.has(n.type) && n.server && n.port,
  );
  const names = uniqueNames(supported);
  const proxies = supported.map((n, i) => toProxy(n, names[i]));

  const config = {
    'mixed-port': 7890,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'info',
    proxies,
    'proxy-groups': [
      {
        name: '合并订阅',
        type: 'select',
        proxies: names.length ? names : ['DIRECT'],
      },
    ],
    rules: ['MATCH,合并订阅'],
  };

  return yaml.dump(config, { lineWidth: -1, noRefs: true });
}
