// Produce Quantumult X [server_local] lines from canonical nodes.
// Supports: ss, ssr, vmess, vless, trojan, hysteria2, tuic, socks5, http, https.

const SUPPORTED = new Set([
  'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria2', 'tuic',
  'socks5', 'http', 'https',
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

function hostPart(server) {
  const s = String(server);
  return s.includes(':') && !s.startsWith('[') ? `[${s}]` : s;
}

// Join "key=value" pairs, skipping absent values. Values with commas are
// left as-is except where the caller quotes them.
function params(pairs) {
  return pairs
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${v}`);
}

function toLine(node, name) {
  const hp = `${hostPart(node.server)}:${node.port}`;
  let typeName;
  let pairs = [];

  switch (node.type) {
    case 'ss': {
      typeName = 'shadowsocks';
      pairs = [
        ['method', node.method],
        ['password', node.password],
      ];
      if (node.network === 'ws' || node.wsPath || node.wsHost) {
        pairs.push(['obfs', node.tls ? 'wss' : 'ws']);
        pairs.push(['obfs-host', node.wsHost]);
        pairs.push(['obfs-uri', node.wsPath]);
      } else if (node.plugin) {
        // Best-effort plugin mapping: obfs-local style plugins.
        const opts = node.pluginOpts || {};
        if (opts.obfs) pairs.push(['obfs', opts.obfs]);
        pairs.push(['obfs-host', opts['obfs-host']]);
        pairs.push(['obfs-uri', opts.path]);
      }
      if (node.insecure) pairs.push(['tls-verification', 'false']);
      break;
    }
    case 'ssr':
      typeName = 'shadowsocksr';
      pairs = [
        ['method', node.method],
        ['password', node.password],
        ['ssr-protocol', node.ssrProtocol],
        ['ssr-protocol-param', node.ssrProtocolParam],
        ['obfs', node.ssrObfs],
        ['obfs-param', node.ssrObfsParam],
      ];
      break;
    case 'vmess': {
      typeName = 'vmess';
      let obfs = '';
      if (node.network === 'ws') obfs = node.tls ? 'wss' : 'ws';
      else if (node.tls) obfs = 'over-tls';
      pairs = [
        ['method', node.method || 'auto'],
        ['password', node.uuid],
        ['obfs', obfs],
        ['obfs-host', node.wsHost],
        ['obfs-uri', node.wsPath],
        ['tls-verification', node.insecure ? 'false' : ''],
        ['tls-host', node.sni],
      ];
      break;
    }
    case 'vless': {
      typeName = 'vless';
      let obfs = '';
      if (node.network === 'ws') obfs = node.tls || node.realityPublicKey ? 'wss' : 'ws';
      else if (node.tls || node.realityPublicKey) obfs = 'over-tls';
      pairs = [
        ['method', 'none'],
        ['password', node.uuid],
        ['obfs', obfs],
        ['obfs-host', node.wsHost],
        ['obfs-uri', node.wsPath],
        ['tls-verification', node.insecure ? 'false' : ''],
        ['tls-host', node.sni],
        ['reality-base64-pubkey', node.realityPublicKey],
        ['reality-hex-shortid', node.realityShortId],
        ['vless-flow', node.flow],
      ];
      break;
    }
    case 'trojan': {
      typeName = 'trojan';
      pairs = [
        ['password', node.password],
        ['over-tls', 'true'],
        ['tls-host', node.sni],
        ['tls-verification', node.insecure ? 'false' : ''],
      ];
      if (node.network === 'ws') {
        pairs.push(['obfs', 'ws']);
        pairs.push(['obfs-host', node.wsHost]);
        pairs.push(['obfs-uri', node.wsPath]);
      }
      break;
    }
    case 'hysteria2':
      typeName = 'hysteria2';
      pairs = [
        ['password', node.password],
        ['obfs', node.obfsPassword ? (node.obfs || 'salamander') : node.obfs],
        ['obfs-password', node.obfsPassword],
        ['tls-host', node.sni],
        ['tls-verification', node.insecure ? 'false' : ''],
      ];
      break;
    case 'tuic':
      typeName = 'tuic';
      pairs = [
        ['uuid', node.uuid],
        ['password', node.password],
        ['alpn', (node.alpn && node.alpn.length ? node.alpn : ['h3']).join(',')],
        ['tls-host', node.sni],
        ['tls-verification', node.insecure ? 'false' : ''],
      ];
      break;
    case 'socks5':
    case 'http':
    case 'https':
      typeName = node.type;
      pairs = [
        ['username', node.username],
        ['password', node.password],
        ['over-tls', node.type === 'https' ? 'true' : ''],
      ];
      break;
    default:
      return null;
  }

  pairs.push(['tag', name]);
  return `${typeName}=${hp}, ${params(pairs).join(', ')}`;
}

export function produceQuantumultX(nodes) {
  const supported = (nodes || []).filter(
    (n) => n && SUPPORTED.has(n.type) && n.server && n.port,
  );
  const names = uniqueNames(supported);
  const lines = supported.map((n, i) => toLine(n, names[i])).filter(Boolean);
  return `[server_local]\n${lines.join('\n')}${lines.length ? '\n' : ''}`;
}
