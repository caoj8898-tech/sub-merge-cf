// Produce a Surge profile snippet from canonical nodes.
// Supports: ss, vmess, trojan, hysteria2, tuic, snell, socks5, http, https.

const SUPPORTED = new Set([
  'ss', 'vmess', 'trojan', 'hysteria2', 'tuic', 'snell', 'socks5', 'http', 'https',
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

// Quote values containing commas/spaces (or quotes) with double quotes.
function q(v) {
  const s = String(v);
  return /[,\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

function kv(pairs) {
  return pairs
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${q(v)}`);
}

function toLine(node, name) {
  let params = [];

  switch (node.type) {
    case 'ss':
      params = kv([
        ['encrypt-method', node.method],
        ['password', node.password],
        ['udp-relay', node.udp ? 'true' : ''],
      ]);
      break;
    case 'vmess': {
      const pairs = [['username', node.uuid]];
      if (node.network === 'ws') {
        pairs.push(['ws', 'true']);
        pairs.push(['ws-path', node.wsPath]);
        if (node.wsHost) pairs.push(['ws-headers', `Host:${node.wsHost}`]);
      }
      if (node.tls) pairs.push(['tls', 'true']);
      pairs.push(['sni', node.sni]);
      if (node.insecure) pairs.push(['skip-cert-verify', 'true']);
      params = kv(pairs);
      break;
    }
    case 'trojan': {
      const pairs = [
        ['password', node.password],
        ['sni', node.sni],
      ];
      if (node.network === 'ws') {
        pairs.push(['ws', 'true']);
        pairs.push(['ws-path', node.wsPath]);
        if (node.wsHost) pairs.push(['ws-headers', `Host:${node.wsHost}`]);
      }
      if (node.insecure) pairs.push(['skip-cert-verify', 'true']);
      params = kv(pairs);
      break;
    }
    case 'hysteria2':
      params = kv([
        ['password', node.password],
        ['sni', node.sni],
        ['download-bandwidth', node.downMbps],
        ['upload-bandwidth', node.upMbps],
        ['port-hopping', node.ports],
        ['skip-cert-verify', node.insecure ? 'true' : ''],
      ]);
      break;
    case 'tuic':
      params = kv([
        ['uuid', node.uuid],
        ['password', node.password],
        ['alpn', (node.alpn && node.alpn.length ? node.alpn : ['h3']).join(',')],
        ['sni', node.sni],
        ['skip-cert-verify', node.insecure ? 'true' : ''],
      ]);
      break;
    case 'snell':
      params = kv([
        ['psk', node.psk || node.password],
        ['version', node.snellVersion],
        ['obfs', node.obfs],
        ['obfs-host', node.obfsHost],
        ['udp-relay', node.udp ? 'true' : ''],
      ]);
      break;
    case 'socks5':
    case 'http':
    case 'https':
      params = kv([
        ['username', node.username],
        ['password', node.password],
        ['udp-relay', node.type === 'socks5' && node.udp ? 'true' : ''],
      ]);
      break;
    default:
      return null;
  }

  // Name itself is before " = ", so don't quote it as a value.
  const left = `${name} = ${node.type}, ${node.server}, ${node.port}`;
  return params.length ? `${left}, ${params.join(', ')}` : left;
}

export function produceSurge(nodes) {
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
