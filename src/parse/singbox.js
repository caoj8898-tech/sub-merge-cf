// Parser for sing-box JSON configs (`outbounds` list).
// Clean-room mapping from the public sing-box outbound field conventions.

import { normalizeNode } from '../model.js';

const TYPE_MAP = {
  shadowsocks: 'ss',
  shadowsocksr: 'ssr',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria: 'hysteria',
  hysteria2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  socks: 'socks5',
  http: 'http',
  wireguard: 'wireguard',
  naive: 'naive',
};

const SKIP_TYPES = new Set(['selector', 'urltest', 'direct', 'block', 'dns']);

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function str(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

/** "k=v;k2=v2;flag" -> { k: 'v', k2: 'v2', flag: true } */
function parsePluginOpts(s) {
  const opts = {};
  for (const part of String(s).split(';')) {
    const t = part.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    if (eq === -1) opts[t] = true;
    else opts[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
  return Object.keys(opts).length ? opts : undefined;
}

function headerValue(headers, name) {
  if (!isObj(headers)) return '';
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === name.toLowerCase()) return str(Array.isArray(v) ? v[0] : v);
  }
  return '';
}

function cleanHeaders(headers) {
  if (!isObj(headers)) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'host') continue;
    const val = Array.isArray(v) ? v.join(', ') : str(v);
    if (val) out[k] = val;
  }
  return Object.keys(out).length ? out : undefined;
}

function mapOutbound(o) {
  if (!isObj(o)) return null;
  const rawType = str(o.type).toLowerCase();
  if (SKIP_TYPES.has(rawType)) return null;
  let type = TYPE_MAP[rawType];
  if (!type) return null;

  const tlsObj = isObj(o.tls) ? o.tls : null;
  if (type === 'http' && tlsObj?.enabled) type = 'https';

  const node = {
    type,
    name: str(o.tag),
    server: str(o.server),
    port: o.server_port,
  };

  if (o.uuid) node.uuid = str(o.uuid);
  if (o.password !== undefined && o.password !== null && o.password !== '') {
    node.password = String(o.password);
  }
  if (o.username) node.username = str(o.username);
  if (o.method) node.method = str(o.method);
  if (o.flow) node.flow = str(o.flow);
  if (o.packet_encoding) node.packetEncoding = str(o.packet_encoding);
  if (o.network === 'udp') node.udp = true;

  // TLS block
  if (tlsObj) {
    if (tlsObj.enabled) node.tls = true;
    if (tlsObj.server_name) node.sni = str(tlsObj.server_name);
    if (Array.isArray(tlsObj.alpn) && tlsObj.alpn.length) {
      node.alpn = tlsObj.alpn.map(String);
    } else if (typeof tlsObj.alpn === 'string' && tlsObj.alpn) {
      node.alpn = tlsObj.alpn.split(',').map((s) => s.trim()).filter(Boolean);
    }
    if (tlsObj.insecure) node.insecure = true;
    if (isObj(tlsObj.utls) && tlsObj.utls.fingerprint) {
      node.fingerprint = str(tlsObj.utls.fingerprint);
    }
    if (isObj(tlsObj.reality) && tlsObj.reality.enabled !== false) {
      if (tlsObj.reality.public_key) {
        node.tls = true;
        node.realityPublicKey = str(tlsObj.reality.public_key);
      }
      if (tlsObj.reality.short_id) node.realityShortId = str(tlsObj.reality.short_id);
    }
  }

  // Transport block: ws | grpc | http
  const transport = isObj(o.transport) ? o.transport : null;
  if (transport) {
    const t = str(transport.type).toLowerCase();
    if (t === 'ws') {
      node.network = 'ws';
      if (transport.path) node.wsPath = str(transport.path);
      const host = headerValue(transport.headers, 'Host') || str(transport.host);
      if (host) node.wsHost = host;
      const headers = cleanHeaders(transport.headers);
      if (headers) node.headers = headers;
    } else if (t === 'grpc') {
      node.network = 'grpc';
      if (transport.service_name) node.grpcServiceName = str(transport.service_name);
    } else if (t === 'http') {
      node.network = 'http';
      if (transport.path) node.httpPath = str(transport.path);
      const host = headerValue(transport.headers, 'Host')
        || (Array.isArray(transport.host) ? str(transport.host[0]) : str(transport.host));
      if (host) node.httpHost = host;
      const headers = cleanHeaders(transport.headers);
      if (headers) node.headers = headers;
    } else if (t) {
      node.network = t;
    }
  }

  // Per-type fields
  if (type === 'ss') {
    if (o.plugin) node.plugin = str(o.plugin);
    if (o.plugin_opts) {
      node.pluginOpts = isObj(o.plugin_opts)
        ? { ...o.plugin_opts }
        : parsePluginOpts(o.plugin_opts);
    }
  }
  if (type === 'hysteria') {
    node.tls = true;
    const auth = str(o.auth_str) || str(o.auth);
    if (auth) node.password = auth;
    if (o.up_mbps !== undefined) node.upMbps = Number(o.up_mbps);
    if (o.down_mbps !== undefined) node.downMbps = Number(o.down_mbps);
    if (typeof o.obfs === 'string' && o.obfs) node.obfs = o.obfs;
    if (o.obfs_password) node.obfsPassword = str(o.obfs_password);
  }
  if (type === 'hysteria2') {
    node.tls = true;
    if (isObj(o.obfs)) {
      if (o.obfs.type) node.obfs = str(o.obfs.type);
      if (o.obfs.password) node.obfsPassword = String(o.obfs.password);
    } else if (typeof o.obfs === 'string' && o.obfs) {
      node.obfs = o.obfs;
    }
    if (Array.isArray(o.server_ports) && o.server_ports.length) {
      // sing-box uses "start:end" ranges; canonical ports uses "start-end".
      node.ports = o.server_ports
        .map((s) => String(s).trim().replace(':', '-'))
        .filter(Boolean)
        .join(',');
      if (node.port === undefined || node.port === null) {
        const first = node.ports.match(/\d+/);
        if (first) node.port = Number(first[0]);
      }
    } else if (typeof o.server_ports === 'string' && o.server_ports) {
      node.ports = o.server_ports.replace(':', '-');
    }
    if (o.hop_interval !== undefined && o.hop_interval !== '') {
      node.hopInterval = o.hop_interval;
    }
    if (o.up_mbps !== undefined) node.upMbps = Number(o.up_mbps);
    if (o.down_mbps !== undefined) node.downMbps = Number(o.down_mbps);
  }
  if (type === 'tuic') {
    node.tls = true;
    if (o.congestion_control) node.congestionControl = str(o.congestion_control);
    if (o.udp_relay_mode) node.udpRelayMode = str(o.udp_relay_mode);
    if (o.zero_rtt_handshake) node.reduceRtt = true;
    if (o.heartbeat !== undefined && o.heartbeat !== '') node.heartbeat = o.heartbeat;
  }
  if (type === 'anytls' || type === 'trojan' || type === 'naive') {
    node.tls = true;
  }
  if (type === 'naive' && typeof o.quic === 'boolean') node.quic = o.quic;
  if (type === 'wireguard') {
    if (o.private_key) node.privateKey = str(o.private_key);
    if (o.peer_public_key) node.peerPublicKey = str(o.peer_public_key);
    if (o.pre_shared_key) node.preSharedKey = str(o.pre_shared_key);
    if (Array.isArray(o.reserved) && o.reserved.length) {
      node.reserved = o.reserved.map(Number);
    }
    if (o.mtu !== undefined && o.mtu !== '') node.mtu = Number(o.mtu);
    if (Array.isArray(o.local_address) && o.local_address.length) {
      node.localAddress = o.local_address.map(String);
    } else if (typeof o.local_address === 'string' && o.local_address) {
      node.localAddress = [o.local_address];
    }
    if (Array.isArray(o.allowed_ips) && o.allowed_ips.length) {
      node.allowedIps = o.allowed_ips.map(String);
    }
    // Newer sing-box puts peer info in a peers[] array.
    if (Array.isArray(o.peers) && o.peers.length && isObj(o.peers[0])) {
      const peer = o.peers[0];
      if (!node.server && peer.address) node.server = str(peer.address);
      if ((node.port === undefined || node.port === null) && peer.port) node.port = peer.port;
      if (!node.peerPublicKey && peer.public_key) node.peerPublicKey = str(peer.public_key);
      if (!node.preSharedKey && peer.pre_shared_key) {
        node.preSharedKey = str(peer.pre_shared_key);
      }
      if (!node.allowedIps && Array.isArray(peer.allowed_ips) && peer.allowed_ips.length) {
        node.allowedIps = peer.allowed_ips.map(String);
      }
      if (!node.reserved && Array.isArray(peer.reserved) && peer.reserved.length) {
        node.reserved = peer.reserved.map(Number);
      }
    }
    if (Array.isArray(o.address) && o.address.length && !node.localAddress) {
      node.localAddress = o.address.map(String);
    }
  }

  return normalizeNode(node);
}

/**
 * Parse a sing-box JSON config into canonical nodes.
 * Accepts { outbounds: [...] } or a bare top-level array of outbounds.
 * Throws on JSON syntax failure.
 */
export function parseSingbox(text) {
  let doc;
  try {
    doc = JSON.parse(String(text));
  } catch (e) {
    throw new Error(`sing-box JSON 解析失败: ${e.message || e}`);
  }
  const list = Array.isArray(doc) ? doc : (Array.isArray(doc?.outbounds) ? doc.outbounds : []);
  const nodes = [];
  for (const o of list) {
    const node = mapOutbound(o);
    if (node) nodes.push(node);
  }
  return nodes;
}
