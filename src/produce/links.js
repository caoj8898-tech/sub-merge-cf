// Produce share-link URIs from canonical nodes. All 16 types.
// No Node Buffer: base64 of UTF-8 via TextEncoder + btoa.

function b64Bytes(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function b64url(str) {
  return b64Bytes(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hostPart(server) {
  const s = String(server);
  return s.includes(':') && !s.startsWith('[') ? `[${s}]` : s;
}

function enc(v) {
  return encodeURIComponent(String(v));
}

function frag(name) {
  return name ? `#${enc(name)}` : '';
}

// Build "?a=b&c=d" from [key, value] pairs, skipping null/undefined/''.
function query(pairs) {
  const parts = [];
  for (const [k, v] of pairs) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${k}=${enc(v)}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export function nodeToUri(node) {
  if (!node || !node.type || !node.server || !node.port) return null;
  const host = hostPart(node.server);
  const port = node.port;
  const name = node.name || '';

  switch (node.type) {
    case 'ss': {
      const userinfo = b64url(`${node.method || ''}:${node.password || ''}`);
      let pluginPart = '';
      if (node.plugin) {
        let p = node.plugin;
        if (node.pluginOpts && typeof node.pluginOpts === 'object') {
          for (const [k, v] of Object.entries(node.pluginOpts)) {
            if (v === undefined || v === null) continue;
            p += v === true ? `;${k}` : `;${k}=${v}`;
          }
        }
        pluginPart = `/?plugin=${enc(p)}`;
      }
      return `ss://${userinfo}@${host}:${port}${pluginPart}${frag(name)}`;
    }

    case 'ssr': {
      const main = [
        node.server,
        port,
        node.ssrProtocol || 'origin',
        node.method || '',
        node.ssrObfs || 'plain',
        b64url(node.password || ''),
      ].join(':');
      const params = [];
      if (name) params.push(`remarks=${b64url(name)}`);
      if (node.ssrProtocolParam) params.push(`protoparam=${b64url(node.ssrProtocolParam)}`);
      if (node.ssrObfsParam) params.push(`obfsparam=${b64url(node.ssrObfsParam)}`);
      const inner = params.length ? `${main}/?${params.join('&')}` : main;
      return `ssr://${b64url(inner)}`;
    }

    case 'vmess': {
      // URI form with the name in the fragment, like vless/trojan.
      // The old base64-JSON "ps" form left a leading flag emoji
      // visible in Shadowrocket (it strips the emoji into the
      // node icon only from fragment names), so VMess was the
      // only node showing the flag in its name. Verified on
      // device 2026-12-31.
      const q = query([
        ['encryption', node.method || 'auto'],
        ['security', node.tls ? 'tls' : 'none'],
        ['type', node.network || 'tcp'],
        ['path', node.wsPath || node.httpPath || node.h2Path],
        ['host', node.wsHost || node.httpHost || node.h2Host],
        ['serviceName', node.grpcServiceName],
        ['sni', node.sni],
        ['alpn', (node.alpn || []).join(',')],
        ['fp', node.fingerprint],
        ['allowInsecure', node.insecure ? '1' : ''],
      ]);
      return `vmess://${enc(node.uuid || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'vless': {
      const security = node.realityPublicKey ? 'reality' : node.tls ? 'tls' : 'none';
      const q = query([
        ['encryption', 'none'],
        ['security', security],
        ['type', node.network || 'tcp'],
        ['path', node.wsPath || node.httpPath || node.h2Path],
        ['host', node.wsHost || node.httpHost || node.h2Host],
        ['serviceName', node.grpcServiceName],
        ['sni', node.sni],
        ['alpn', (node.alpn || []).join(',')],
        ['fp', node.fingerprint],
        ['pbk', node.realityPublicKey],
        ['sid', node.realityShortId],
        ['flow', node.flow],
        ['packetEncoding', node.packetEncoding],
        ['allowInsecure', node.insecure ? '1' : ''],
      ]);
      return `vless://${enc(node.uuid || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'trojan': {
      const net = node.network && node.network !== 'tcp' ? node.network : '';
      const q = query([
        ['sni', node.sni],
        ['alpn', (node.alpn || []).join(',')],
        ['type', net],
        ['path', node.wsPath],
        ['host', node.wsHost],
        ['serviceName', node.grpcServiceName],
        ['allowInsecure', node.insecure ? '1' : ''],
      ]);
      return `trojan://${enc(node.password || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'hysteria': {
      const q = query([
        ['auth', node.password],
        ['peer', node.sni],
        ['alpn', (node.alpn || []).join(',')],
        ['insecure', node.insecure ? '1' : ''],
        ['upmbps', node.upMbps],
        ['downmbps', node.downMbps],
        ['obfsParam', node.obfs],
      ]);
      return `hysteria://${host}:${port}${q}${frag(name)}`;
    }

    case 'hysteria2': {
      const q = query([
        ['sni', node.sni],
        ['insecure', node.insecure ? '1' : ''],
        ['obfs', node.obfsPassword ? (node.obfs || 'salamander') : node.obfs],
        ['obfs-password', node.obfsPassword],
        ['mport', node.ports],
        ['hop-interval', node.hopInterval],
      ]);
      const auth = node.password ? `${enc(node.password)}@` : '';
      return `hysteria2://${auth}${host}:${port}${q}${frag(name)}`;
    }

    case 'tuic': {
      const q = query([
        ['congestion_control', node.congestionControl],
        ['udp_relay_mode', node.udpRelayMode],
        ['alpn', (node.alpn || []).join(',')],
        ['sni', node.sni],
        ['allow_insecure', node.insecure ? '1' : ''],
        ['reduce_rtt', node.reduceRtt ? '1' : ''],
        ['heartbeat', node.heartbeat],
      ]);
      const auth = node.password
        ? `${enc(node.uuid || '')}:${enc(node.password)}@`
        : `${enc(node.uuid || '')}@`;
      return `tuic://${auth}${host}:${port}${q}${frag(name)}`;
    }

    case 'anytls': {
      const q = query([
        ['sni', node.sni],
        ['insecure', node.insecure ? '1' : ''],
        ['alpn', (node.alpn || []).join(',')],
      ]);
      return `anytls://${enc(node.password || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'socks5':
    case 'http':
    case 'https': {
      let auth = '';
      if (node.username || node.password) {
        auth = node.password
          ? `${enc(node.username || '')}:${enc(node.password)}@`
          : `${enc(node.username || '')}@`;
      }
      return `${node.type}://${auth}${host}:${port}${frag(name)}`;
    }

    case 'wireguard': {
      const q = query([
        ['publickey', node.peerPublicKey],
        ['presharedkey', node.preSharedKey],
        ['reserved', Array.isArray(node.reserved) ? node.reserved.join(',') : ''],
        ['mtu', node.mtu],
        ['address', Array.isArray(node.localAddress) ? node.localAddress.join(',') : ''],
      ]);
      return `wireguard://${enc(node.privateKey || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'snell': {
      const q = query([
        ['version', node.snellVersion],
        ['obfs', node.obfs],
        ['obfs-host', node.obfsHost],
      ]);
      return `snell://${enc(node.psk || node.password || '')}@${host}:${port}${q}${frag(name)}`;
    }

    case 'juicity': {
      const q = query([
        ['congestion_control', node.congestionControl],
        ['sni', node.sni],
        ['allow_insecure', node.insecure ? '1' : ''],
      ]);
      const auth = node.password
        ? `${enc(node.uuid || '')}:${enc(node.password)}@`
        : `${enc(node.uuid || '')}@`;
      return `juicity://${auth}${host}:${port}${q}${frag(name)}`;
    }

    case 'naive': {
      const scheme = node.quic ? 'naive+quic' : 'naive+https';
      let auth = '';
      if (node.username || node.password) {
        auth = node.password
          ? `${enc(node.username || '')}:${enc(node.password)}@`
          : `${enc(node.username || '')}@`;
      }
      return `${scheme}://${auth}${host}:${port}${frag(name)}`;
    }

    default:
      return null;
  }
}

export function produceLinks(nodes) {
  const out = [];
  for (const node of nodes || []) {
    const uri = nodeToUri(node);
    if (uri) out.push(uri);
  }
  return out;
}

export function producePlain(nodes, title) {
  return `#profile-title: ${title || '合并订阅'}\n${produceLinks(nodes).join('\n')}\n`;
}

export function produceBase64(nodes, title) {
  return b64Bytes(producePlain(nodes, title));
}
