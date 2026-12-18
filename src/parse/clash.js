// Parser for Clash / Clash Meta YAML configs (top-level `proxies:` list).
// Clean-room mapping from the public Clash proxy field conventions.

import yaml from 'js-yaml';
import { normalizeNode } from '../model.js';

const TYPE_MAP = {
  ss: 'ss',
  ssr: 'ssr',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria: 'hysteria',
  hysteria2: 'hysteria2',
  hy2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  socks5: 'socks5',
  socks: 'socks5',
  http: 'http',
  https: 'https',
  wireguard: 'wireguard',
  wg: 'wireguard',
  snell: 'snell',
  juicity: 'juicity',
  naive: 'naive',
};

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function str(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

/** "100 Mbps" / "100" / 100 -> 100 (undefined when unparseable). */
function mbps(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).match(/[\d.]+/)?.[0]);
  return Number.isFinite(n) ? n : undefined;
}

function headerValue(headers, name) {
  if (!isObj(headers)) return '';
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === name.toLowerCase()) return str(Array.isArray(v) ? v[0] : v);
  }
  return '';
}

function cleanHeaders(headers, dropHost) {
  if (!isObj(headers)) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (dropHost && k.toLowerCase() === 'host') continue;
    const val = Array.isArray(v) ? v.join(', ') : str(v);
    if (val) out[k] = val;
  }
  return Object.keys(out).length ? out : undefined;
}

function mapProxy(p) {
  if (!isObj(p)) return null;
  let type = TYPE_MAP[str(p.type).toLowerCase()];
  if (!type) return null;
  if (type === 'http' && p.tls === true) type = 'https';

  const node = {
    type,
    name: str(p.name),
    server: str(p.server),
    port: p.port,
  };

  if (p.uuid) node.uuid = str(p.uuid);
  if (p.password !== undefined && p.password !== null && p.password !== '') {
    node.password = String(p.password);
  }
  if (p.username) node.username = str(p.username);
  if (p.cipher) node.method = str(p.cipher);
  if (typeof p.udp === 'boolean') node.udp = p.udp;
  if (p.tls === true) node.tls = true;
  const sni = str(p.sni) || str(p.servername) || str(p['server-name']);
  if (sni) node.sni = sni;
  if (Array.isArray(p.alpn) && p.alpn.length) node.alpn = p.alpn.map(String);
  else if (typeof p.alpn === 'string' && p.alpn) {
    node.alpn = p.alpn.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const fp = str(p['client-fingerprint']) || str(p.fingerprint) || str(p.fp);
  if (fp) node.fingerprint = fp;
  if (p['skip-cert-verify'] === true) node.insecure = true;
  if (p.flow) node.flow = str(p.flow);
  if (p['packet-encoding']) node.packetEncoding = str(p['packet-encoding']);

  // Transport
  const network = str(p.network).toLowerCase();
  const wsOpts = isObj(p['ws-opts']) ? p['ws-opts'] : null;
  const grpcOpts = isObj(p['grpc-opts']) ? p['grpc-opts'] : null;
  const h2Opts = isObj(p['h2-opts']) ? p['h2-opts'] : null;
  const httpOpts = isObj(p['http-opts']) ? p['http-opts'] : null;
  const xhttpOpts = isObj(p['xhttp-opts']) ? p['xhttp-opts'] : null;

  if (network) node.network = network === 'websocket' ? 'ws' : network;
  if (wsOpts) {
    if (!node.network) node.network = 'ws';
    if (wsOpts.path) node.wsPath = str(wsOpts.path);
    const host = headerValue(wsOpts.headers, 'Host') || str(wsOpts.host);
    if (host) node.wsHost = host;
    const headers = cleanHeaders(wsOpts.headers, true);
    if (headers) node.headers = headers;
  }
  if (grpcOpts) {
    if (!node.network) node.network = 'grpc';
    const svc = str(grpcOpts['grpc-service-name']) || str(grpcOpts.serviceName);
    if (svc) node.grpcServiceName = svc;
  }
  if (h2Opts) {
    if (!node.network) node.network = 'h2';
    if (h2Opts.path) node.h2Path = str(Array.isArray(h2Opts.path) ? h2Opts.path[0] : h2Opts.path);
    const host = Array.isArray(h2Opts.host) ? str(h2Opts.host[0]) : str(h2Opts.host);
    if (host) node.h2Host = host;
  }
  if (httpOpts) {
    if (!node.network) node.network = 'http';
    if (httpOpts.path) {
      node.httpPath = str(Array.isArray(httpOpts.path) ? httpOpts.path[0] : httpOpts.path);
    }
    const host = headerValue(httpOpts.headers, 'Host') || str(httpOpts.host);
    if (host) node.httpHost = host;
    const headers = cleanHeaders(httpOpts.headers, true);
    if (headers && !node.headers) node.headers = headers;
  }
  if (xhttpOpts) {
    if (!node.network) node.network = 'xhttp';
    // Canonical model has no xhttpPath/xhttpHost; reuse httpPath/httpHost,
    // the network field keeps the distinction.
    if (xhttpOpts.path) node.httpPath = str(xhttpOpts.path);
    if (xhttpOpts.host) node.httpHost = str(xhttpOpts.host);
  }

  const reality = isObj(p['reality-opts']) ? p['reality-opts'] : null;
  if (reality) {
    node.tls = true;
    if (reality['public-key']) node.realityPublicKey = str(reality['public-key']);
    if (reality['short-id']) node.realityShortId = str(reality['short-id']);
  }

  // Per-type fields
  if (type === 'ss') {
    if (p.plugin) node.plugin = str(p.plugin);
    if (isObj(p['plugin-opts']) && Object.keys(p['plugin-opts']).length) {
      node.pluginOpts = { ...p['plugin-opts'] };
    }
  }
  if (type === 'ssr') {
    if (p.protocol) node.ssrProtocol = str(p.protocol);
    if (p['protocol-param']) node.ssrProtocolParam = str(p['protocol-param']);
    if (p.obfs) node.ssrObfs = str(p.obfs);
    if (p['obfs-param']) node.ssrObfsParam = str(p['obfs-param']);
  }
  if (type === 'hysteria') {
    node.tls = true;
    const auth = str(p['auth-str']) || str(p.auth);
    if (auth) node.password = auth;
    const up = mbps(p.up);
    if (up !== undefined) node.upMbps = up;
    const down = mbps(p.down);
    if (down !== undefined) node.downMbps = down;
    if (p.obfs) node.obfs = str(p.obfs);
    if (p['obfs-password']) node.obfsPassword = str(p['obfs-password']);
    if (p.protocol) node.extras = { protocol: str(p.protocol) };
  }
  if (type === 'hysteria2') {
    node.tls = true;
    if (p.obfs) node.obfs = str(p.obfs);
    if (p['obfs-password']) node.obfsPassword = str(p['obfs-password']);
    if (p.ports) node.ports = String(p.ports);
    if (p['hop-interval'] !== undefined && p['hop-interval'] !== '') {
      node.hopInterval = Number(p['hop-interval']) || p['hop-interval'];
    }
    const up = mbps(p.up);
    if (up !== undefined) node.upMbps = up;
    const down = mbps(p.down);
    if (down !== undefined) node.downMbps = down;
  }
  if (type === 'tuic') {
    node.tls = true;
    const cc = str(p['congestion-controller']) || str(p['congestion-control']);
    if (cc) node.congestionControl = cc;
    if (p['udp-relay-mode']) node.udpRelayMode = str(p['udp-relay-mode']);
    if (p['reduce-rtt'] === true) node.reduceRtt = true;
    if (p['heartbeat-interval'] !== undefined && p['heartbeat-interval'] !== '') {
      node.heartbeat = Number(p['heartbeat-interval']) || p['heartbeat-interval'];
    }
  }
  if (type === 'anytls' || type === 'juicity' || type === 'naive' || type === 'trojan') {
    node.tls = true;
  }
  if (type === 'juicity') {
    const cc = str(p['congestion-controller']) || str(p['congestion-control']);
    if (cc) node.congestionControl = cc;
  }
  if (type === 'naive' && typeof p.quic === 'boolean') node.quic = p.quic;
  if (type === 'wireguard') {
    if (p['private-key']) node.privateKey = str(p['private-key']);
    if (p['public-key']) node.peerPublicKey = str(p['public-key']);
    if (p['pre-shared-key']) node.preSharedKey = str(p['pre-shared-key']);
    if (Array.isArray(p.reserved) && p.reserved.length) {
      node.reserved = p.reserved.map(Number);
    }
    if (p.mtu !== undefined && p.mtu !== '') node.mtu = Number(p.mtu);
    const local = [];
    if (p.ip) local.push(str(p.ip));
    if (p.ipv6) local.push(str(p.ipv6));
    if (Array.isArray(p['local-address'])) local.push(...p['local-address'].map(String));
    if (local.length) node.localAddress = local;
    if (Array.isArray(p['allowed-ips']) && p['allowed-ips'].length) {
      node.allowedIps = p['allowed-ips'].map(String);
    } else if (typeof p['allowed-ips'] === 'string' && p['allowed-ips']) {
      node.allowedIps = p['allowed-ips'].split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  if (type === 'snell') {
    if (p.psk) node.psk = String(p.psk);
    if (p.version !== undefined && p.version !== '') node.snellVersion = Number(p.version);
    const obfsOpts = isObj(p['obfs-opts']) ? p['obfs-opts'] : null;
    if (obfsOpts) {
      if (obfsOpts.mode) node.obfs = str(obfsOpts.mode);
      if (obfsOpts.host) node.obfsHost = str(obfsOpts.host);
    } else if (p.obfs) {
      node.obfs = str(p.obfs);
    }
  }

  return normalizeNode(node);
}

/**
 * Parse a Clash YAML config into canonical nodes.
 * Throws on hard YAML failure; entries that are not usable proxies are skipped.
 */
export function parseClash(text) {
  let doc;
  try {
    doc = yaml.load(String(text));
  } catch (e) {
    throw new Error(`Clash YAML 解析失败: ${e.message || e}`);
  }
  if (!isObj(doc) || !Array.isArray(doc.proxies)) return [];
  const nodes = [];
  for (const p of doc.proxies) {
    const node = mapProxy(p);
    if (node) nodes.push(node);
  }
  return nodes;
}
