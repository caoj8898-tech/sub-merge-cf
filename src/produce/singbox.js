// Produce a sing-box JSON config from canonical nodes.
// Supports all types except ssr, snell, juicity (skipped).

const TYPE_MAP = {
  ss: 'shadowsocks',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria: 'hysteria',
  hysteria2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  socks5: 'socks',
  http: 'http',
  https: 'http',
  wireguard: 'wireguard',
  naive: 'naive',
};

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

function toOutbound(node, name) {
  const o = {
    type: TYPE_MAP[node.type],
    tag: name,
    server: node.server,
    server_port: node.port,
  };

  set(o, 'uuid', node.uuid);
  if (!['wireguard'].includes(node.type)) set(o, 'password', node.password);
  set(o, 'username', node.username);
  if (node.type === 'ss' || node.type === 'vmess') {
    set(o, 'method', node.method || (node.type === 'vmess' ? 'auto' : undefined));
  }
  set(o, 'flow', node.flow);
  set(o, 'packet_encoding', node.packetEncoding);

  // Shadowsocks plugin: plugin_opts is a "k=v;k=v" string in sing-box.
  if (node.type === 'ss' && node.plugin) {
    o.plugin = node.plugin;
    if (node.pluginOpts && Object.keys(node.pluginOpts).length) {
      o.plugin_opts = Object.entries(node.pluginOpts)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => (v === true ? k : `${k}=${v}`))
        .join(';');
    }
  }

  // TLS
  const wantTls =
    node.tls ||
    node.type === 'https' ||
    node.type === 'trojan' ||
    node.type === 'hysteria' ||
    node.type === 'hysteria2' ||
    node.type === 'tuic' ||
    node.type === 'anytls' ||
    node.type === 'naive' ||
    !!node.realityPublicKey;
  if (wantTls && node.type !== 'wireguard' && node.type !== 'ss') {
    const tls = { enabled: true };
    set(tls, 'server_name', node.sni);
    if (node.alpn && node.alpn.length) tls.alpn = [...node.alpn];
    else if (['hysteria', 'hysteria2', 'tuic'].includes(node.type)) tls.alpn = ['h3'];
    if (node.insecure) tls.insecure = true;
    if (node.fingerprint) {
      tls.utls = { enabled: true, fingerprint: node.fingerprint };
    }
    if (node.realityPublicKey) {
      tls.reality = { enabled: true, public_key: node.realityPublicKey };
      set(tls.reality, 'short_id', node.realityShortId);
    }
    o.tls = tls;
  }

  // Transport
  const net = node.network;
  if (net === 'ws') {
    const headers = { ...(node.headers || {}) };
    if (node.wsHost && !headers.Host) headers.Host = node.wsHost;
    o.transport = { type: 'ws' };
    set(o.transport, 'path', node.wsPath);
    if (Object.keys(headers).length) o.transport.headers = headers;
  } else if (net === 'grpc') {
    o.transport = { type: 'grpc' };
    set(o.transport, 'service_name', node.grpcServiceName);
  } else if (net === 'http' || net === 'h2') {
    const headers = { ...(node.headers || {}) };
    const host = node.httpHost || node.h2Host;
    if (host && !headers.Host) headers.Host = host;
    o.transport = { type: 'http' };
    set(o.transport, 'path', node.httpPath || node.h2Path);
    if (Object.keys(headers).length) o.transport.headers = headers;
  }

  // Per-type extras
  switch (node.type) {
    case 'hysteria':
      if (node.password) {
        o.auth_str = node.password;
        delete o.password;
      }
      set(o, 'obfs', node.obfs);
      set(o, 'up_mbps', node.upMbps);
      set(o, 'down_mbps', node.downMbps);
      break;
    case 'hysteria2':
      if (node.obfsPassword) {
        o.obfs = { type: node.obfs || 'salamander', password: node.obfsPassword };
      }
      if (node.ports) o.server_ports = [String(node.ports)];
      set(o, 'hop_interval', node.hopInterval);
      set(o, 'up_mbps', node.upMbps);
      set(o, 'down_mbps', node.downMbps);
      break;
    case 'tuic':
      set(o, 'congestion_control', node.congestionControl);
      set(o, 'udp_relay_mode', node.udpRelayMode);
      if (node.reduceRtt) o.zero_rtt_handshake = true;
      set(o, 'heartbeat', node.heartbeat);
      break;
    case 'wireguard': {
      delete o.username;
      set(o, 'private_key', node.privateKey);
      set(o, 'peer_public_key', node.peerPublicKey);
      set(o, 'pre_shared_key', node.preSharedKey);
      if (Array.isArray(node.reserved) && node.reserved.length) {
        o.reserved = [...node.reserved];
      }
      set(o, 'mtu', node.mtu);
      if (Array.isArray(node.localAddress) && node.localAddress.length) {
        o.local_address = [...node.localAddress];
      }
      if (Array.isArray(node.allowedIps) && node.allowedIps.length) {
        o.allowed_ips = [...node.allowedIps];
      }
      break;
    }
    case 'naive':
      if (node.quic) o.quic = true;
      break;
    default:
      break;
  }

  return o;
}

export function produceSingbox(nodes) {
  const supported = (nodes || []).filter(
    (n) => n && TYPE_MAP[n.type] && n.server && n.port,
  );
  const names = uniqueNames(supported);
  const nodeOutbounds = supported.map((n, i) => toOutbound(n, names[i]));

  const config = {
    log: { level: 'info' },
    dns: {
      servers: [
        {
          tag: 'dns-remote',
          address: 'https://1.1.1.1/dns-query',
          detour: '合并订阅',
        },
      ],
      final: 'dns-remote',
    },
    inbounds: [
      {
        type: 'mixed',
        tag: 'mixed-in',
        listen: '127.0.0.1',
        listen_port: 2080,
      },
    ],
    outbounds: [
      {
        type: 'selector',
        tag: '合并订阅',
        outbounds: [...names, 'direct'],
      },
      ...nodeOutbounds,
      { type: 'direct', tag: 'direct' },
      { type: 'block', tag: 'block' },
    ],
    route: { final: '合并订阅', auto_detect_interface: true },
  };

  return JSON.stringify(config, null, 2);
}
