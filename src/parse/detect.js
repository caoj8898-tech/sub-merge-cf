// Format detection + dispatch for pasted/fetched subscription text.
// Worker-safe: base64 via atob + TextDecoder (no Node Buffer).

import { parseUri, isNodeUri } from './uri.js';
import { parseClash } from './clash.js';
import { parseSingbox } from './singbox.js';
import { parseSurge } from './surge.js';
import { parseQuantumultX } from './quantumultx.js';
import { parseLoon } from './loon.js';

function b64DecodeUtf8(input) {
  let s = String(input).trim().replace(/\s+/g, '');
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

const QX_LINE = /^(shadowsocks|shadowsocksr|vmess|vless|trojan|hysteria2|tuic|http|https|socks5|anytls)=/i;

/**
 * Detect the format of subscription text.
 * Returns 'singbox' | 'clash' | 'quantumultx' | 'surge' | 'loon' |
 *         'base64' | 'plain' | 'unknown'.
 */
export function detectFormat(text) {
  const raw = String(text ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return 'unknown';

  // sing-box JSON: { "outbounds": [...] }
  if (trimmed.startsWith('{')) {
    try {
      const doc = JSON.parse(trimmed);
      if (doc && Array.isArray(doc.outbounds)) return 'singbox';
    } catch { /* not JSON, keep detecting */ }
  }

  if (/^proxies\s*:/m.test(raw)) return 'clash';
  if (raw.includes('[server_local]')) return 'quantumultx';

  if (raw.includes('[Proxy]')) {
    if (/encrypt-method=|udp-relay=|ws=true|username=/.test(raw)) return 'surge';
    if (/over-tls=|transport=|tls-name=|skip-cert-verify=/.test(raw)
      || /(Shadowsocks|Hysteria2|WireGuard)/.test(raw)) return 'loon';
    return 'surge';
  }

  // Whole-text base64 (standard or urlsafe, padding optional) that decodes
  // to text containing node URIs.
  const stripped = trimmed.replace(/\s+/g, '');
  if (stripped.length >= 16 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(stripped)) {
    try {
      if (b64DecodeUtf8(stripped).includes('://')) return 'base64';
    } catch { /* not valid base64 */ }
  }

  const lines = raw.split(/\r?\n/);
  if (lines.some((l) => isNodeUri(l))) return 'plain';
  if (lines.some((l) => QX_LINE.test(l.trim()))) return 'quantumultx';
  return 'unknown';
}

function parsePlain(text) {
  const nodes = [];
  const errors = [];
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const node = parseUri(line);
    if (node) nodes.push(node);
    else if (errors.length < 20) errors.push(line.slice(0, 80));
  }
  return { nodes, errors };
}

/**
 * Parse subscription text in any supported format.
 * Returns { nodes, format, errors }.
 */
export function parseAny(text) {
  const format = detectFormat(text);
  try {
    switch (format) {
      case 'base64': {
        const decoded = b64DecodeUtf8(String(text).trim());
        const { nodes, errors } = parsePlain(decoded);
        return { nodes, format, errors };
      }
      case 'plain': {
        const { nodes, errors } = parsePlain(text);
        return { nodes, format, errors };
      }
      case 'clash':
        return { nodes: parseClash(text), format, errors: [] };
      case 'singbox':
        return { nodes: parseSingbox(text), format, errors: [] };
      case 'surge':
        return { nodes: parseSurge(text), format, errors: [] };
      case 'quantumultx':
        return { nodes: parseQuantumultX(text), format, errors: [] };
      case 'loon':
        return { nodes: parseLoon(text), format, errors: [] };
      default:
        return { nodes: [], format, errors: ['无法识别的格式'] };
    }
  } catch (e) {
    return { nodes: [], format, errors: [String(e?.message || e)] };
  }
}

/**
 * A line that is a subscription link rather than a proxy node link:
 * http/https URL with a path or query and no userinfo. A bare
 * http://host:port (optionally user:pass@) is an HTTP proxy node.
 */
export function isSubscriptionUrl(line) {
  const t = String(line || '').trim();
  if (!/^https?:\/\/\S+$/.test(t)) return false;
  let url;
  try { url = new URL(t); } catch { return false; }
  if (url.username || url.password) return false;
  return (url.pathname && url.pathname !== '/') || !!url.search;
}

/**
 * Split mixed pasted content into subscription links and the rest
 * (node links / base64 / config text), so both can be pasted together.
 */
export function splitMixedContent(text) {
  const subscriptionUrls = [];
  const rest = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (isSubscriptionUrl(line)) subscriptionUrls.push(line.trim());
    else rest.push(line);
  }
  return { subscriptionUrls, restText: rest.join('\n') };
}
