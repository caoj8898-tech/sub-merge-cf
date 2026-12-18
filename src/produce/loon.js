// Produce a Loon profile snippet from canonical nodes.
// Supports: ss, ssr, vmess, vless, trojan, hysteria2, tuic, anytls,
// socks5, http, https, wireguard.

const SUPPORTED = new Set([
  'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria2', 'tuic', 'anytls',
  'socks5', 'http', 'https', 'wireguard',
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

function quoted(v) {
  return `"${String(v ?? '').replace(/"/g, '\\"')}"`;
}

// "key=value" pairs, skipping absent values.
function kv(pairs) {
  return pairs
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${v}`);
}

function toLine(node, name) {
  const base = (typeName) => `${name} = ${typeName}, ${node.server}, ${node.port}`;
  let parts;

  switch (node.type) {
    case 'ss': {
      parts = [node.method || '', quoted(node.password)];
      const pairs = [['udp', node.udp ? 'true' : '']];
      if (node.plugin) {
        pairs.push(['plugin', node.plugin]);
        if (node.pluginOpts) {
          for (const [k, v] of Object.entries(node.pluginOpts)) {
            if (v !== undefined && v !== null) pairs.push([k, v === true ? 'true' : v]);
          }
        }
      }
      parts.push(...kv(pairs));
      return `${base('Shadowsocks')}, ${parts.join(', ')}`;
    }
    case 'ssr':
      parts = [
        node.method || '',
        quoted(node.password),
        node.ssrProtocol || 'origin',
        quoted(node.ssrProtocolParam),
        node.ssrObfs || 'plain',
        quoted(node.ssrObfsParam),
      ];
      return `${base('ShadowsocksR')}, ${parts.join(', ')}`;
    case 'vmess': {
      const pairs = [];
      if (node.network && node.network !== 'tcp') pairs.push(['transport', node.network]);
      pairs.push(['host', node.wsHost || node.h2Host || node.httpHost]);
      pairs.push(['path', node.wsPath || node.grpcServiceName || node.h2Path || node.httpPath]);
      if (node.tls) pairs.push(['over-tls', 'true']);
      pairs.push(['tls-name', node.sni]);
      if (node.insecure) pairs.push(['skip-cert-verify', 'true']);
      if (node.alpn && node.alpn.length) pairs.push(['alpn', node.alpn.join(',')]);
      parts = [node.method || 'auto', quoted(node.uuid), ...kv(pairs)];
      return `${base('vmess')}, ${parts.join(', ')}`;
    }
    case 'vless': {
      const pairs = [];
      if (node.network && node.network !== 'tcp') pairs.push(['transport', node.network]);
      pairs.push(['host', node.wsHost || node.h2Host || node.httpHost]);
      pairs.push(['path', node.wsPath || node.grpcServiceName || node.h2Path || node.httpPath]);
      if (node.tls || node.realityPublicKey) pairs.push(['over-tls', 'true']);
      pairs.push(['tls-name', node.sni]);
      if (node.insecure) pairs.push(['skip-cert-verify', 'true']);
      pairs.push(['flow', node.flow]);
      pairs.push(['public-key', node.realityPublicKey]);
      pairs.push(['short-id', node.realityShortId]);
      pairs.push(['fingerprint', node.fingerprint]);
      parts = [quoted(node.uuid), ...kv(pairs)];
      return `${base('vless')}, ${parts.join(', ')}`;
    }
    case 'trojan': {
      const pairs = [];
      if (node.network && node.network !== 'tcp') pairs.push(['transport', node.network]);
      pairs.push(['host', node.wsHost]);
      pairs.push(['path', node.wsPath]);
      pairs.push(['tls-name', node.sni]);
      if (node.insecure) pairs.push(['skip-cert-verify', 'true']);
      parts = [quoted(node.password), ...kv(pairs)];
      return `${base('trojan')}, ${parts.join(', ')}`;
    }
    case 'hysteria2': {
      const pairs = [
        ['tls-name', node.sni],
        ['skip-cert-verify', node.insecure ? 'true' : ''],
        ['download-bandwidth', node.downMbps],
        ['upload-bandwidth', node.upMbps],
        ['obfs-password', node.obfsPassword],
      ];
      parts = [quoted(node.password), ...kv(pairs)];
      return `${base('Hysteria2')}, ${parts.join(', ')}`;
    }
    case 'tuic': {
      const pairs = [
        ['uuid', node.uuid],
        ['password', node.password],
        ['alpn', (node.alpn && node.alpn.length ? node.alpn : ['h3']).join(',')],
        ['tls-name', node.sni],
        ['skip-cert-verify', node.insecure ? 'true' : ''],
      ];
      return `${base('tuic')}, ${kv(pairs).join(', ')}`;
    }
    case 'anytls': {
      const pairs = [
        ['tls-name', node.sni],
        ['skip-cert-verify', node.insecure ? 'true' : ''],
      ];
      parts = [quoted(node.password), ...kv(pairs)];
      return `${base('anytls')}, ${parts.join(', ')}`;
    }
    case 'socks5':
    case 'http':
    case 'https': {
      const pairs = [
        ['username', node.username],
        ['password', node.password],
      ];
      const rest = kv(pairs);
      return rest.length ? `${base(node.type)}, ${rest.join(', ')}` : base(node.type);
    }
    case 'wireguard': {
      const pairs = [
        ['private-key', node.privateKey],
        ['public-key', node.peerPublicKey],
        ['preshared-key', node.preSharedKey],
        ['reserved', Array.isArray(node.reserved) && node.reserved.length
          ? quoted(node.reserved.join(',')) : ''],
        ['mtu', node.mtu],
        ['ip', Array.isArray(node.localAddress) && node.localAddress.length
          ? node.localAddress[0] : ''],
        ['allowed-ips', Array.isArray(node.allowedIps) && node.allowedIps.length
          ? quoted(node.allowedIps.join(',')) : ''],
      ];
      return `${base('WireGuard')}, ${kv(pairs).join(', ')}`;
    }
    default:
      return null;
  }
}

export function produceLoon(nodes) {
  const supported = (nodes || []).filter(
    (n) => n && SUPPORTED.has(n.type) && n.server && n.port,
  );
  const names = uniqueNames(supported);
  const lines = supported.map((n, i) => toLine(n, names[i])).filter(Boolean);

  const groupMembers = names.length ? names.join(', ') : 'DIRECT';
  return [
    '[Proxy]',
    ...lines,
    '',
    '[Proxy Group]',
    `合并订阅 = select, ${groupMembers}`,
    '',
    '[Rule]',
    'FINAL,合并订阅',
    '',
  ].join('\n');
}
