import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAny } from '../src/parse/detect.js';
import { parseClash } from '../src/parse/clash.js';
import { parseSingbox } from '../src/parse/singbox.js';
import { parseSurge } from '../src/parse/surge.js';
import { parseQuantumultX } from '../src/parse/quantumultx.js';
import { parseLoon } from '../src/parse/loon.js';
import { producePlain, produceBase64 } from '../src/produce/links.js';
import { produceClash } from '../src/produce/clash.js';
import { produceSingbox } from '../src/produce/singbox.js';
import { produceSurge } from '../src/produce/surge.js';
import { produceQuantumultX } from '../src/produce/quantumultx.js';
import { produceLoon } from '../src/produce/loon.js';
import { dedupeNodes, applyPrefix } from '../src/model.js';

const UUID = '11111111-2222-3333-4444-555555555555';
const NODES = [
  { type: 'ss', name: 'SS', server: 'example.com', port: 8388, method: 'aes-128-gcm', password: 'pass123', udp: true },
  { type: 'ssr', name: 'SSR', server: 'example.com', port: 443, method: 'aes-128-cfb', password: 'ssrpw', ssrProtocol: 'auth_aes128_md5', ssrProtocolParam: '12345:abc', ssrObfs: 'tls1.2_ticket_auth', ssrObfsParam: 'example.com' },
  { type: 'vmess', name: 'VMess', server: 'example.com', port: 443, uuid: UUID, method: 'auto', network: 'ws', wsPath: '/ws', wsHost: 'cdn.example.com', tls: true, sni: 'example.com' },
  { type: 'vless', name: 'VLESS', server: 'example.com', port: 443, uuid: UUID, network: 'grpc', grpcServiceName: 'grpc-svc', tls: true, sni: 'www.example.com', fingerprint: 'chrome', realityPublicKey: 'PUBKEY123', realityShortId: 'ab12', flow: 'xtls-rprx-vision' },
  { type: 'trojan', name: 'Trojan', server: 'example.com', port: 443, password: 'trojpw', tls: true, sni: 'example.com' },
  { type: 'hysteria', name: 'HY1', server: 'example.com', port: 443, password: 'hy1pw', tls: true, sni: 'example.com', upMbps: 50, downMbps: 100 },
  { type: 'hysteria2', name: 'HY2', server: 'example.com', port: 443, password: 'hy2pw', tls: true, sni: 'example.com', obfs: 'salamander', obfsPassword: 'obfspw' },
  { type: 'tuic', name: 'TUIC', server: 'example.com', port: 443, uuid: UUID, password: 'tuicpw', tls: true, sni: 'example.com', congestionControl: 'bbr', alpn: ['h3'] },
  { type: 'anytls', name: 'AnyTLS', server: 'example.com', port: 443, password: 'anypw', tls: true, sni: 'example.com' },
  { type: 'socks5', name: 'Socks', server: 'example.com', port: 1080, username: 'user', password: 'pass' },
  { type: 'http', name: 'HTTP', server: 'example.com', port: 8080, username: 'user', password: 'pass' },
  { type: 'https', name: 'HTTPS', server: 'example.com', port: 8443, username: 'user', password: 'pass', tls: true },
  { type: 'wireguard', name: 'WG', server: 'example.com', port: 51820, privateKey: 'aGVsbG8td29ybGQtd2lyZWd1YXJkLXByaXZhdGUta2V5MDE=', peerPublicKey: 'aGVsbG8td29ybGQtd2lyZWd1YXJkLXB1YmxpYy1rZXkwMTI=', reserved: [1, 2, 3], mtu: 1280, localAddress: ['172.16.0.2/32'] },
  { type: 'snell', name: 'Snell', server: 'example.com', port: 443, psk: 'snellpsk', snellVersion: 4, obfs: 'http', obfsHost: 'example.com' },
  { type: 'juicity', name: 'Juicity', server: 'example.com', port: 443, uuid: UUID, password: 'juipw', tls: true, sni: 'example.com', congestionControl: 'bbr' },
  { type: 'naive', name: 'Naive', server: 'example.com', port: 443, username: 'user', password: 'pass', tls: true },
];

function credential(n) {
  return n.uuid || n.password || n.psk || n.privateKey || n.username || '';
}

function assertRoundTrip(original, reparsed, label) {
  const byName = new Map(reparsed.map((n) => [n.name, n]));
  for (const orig of original) {
    const got = byName.get(orig.name);
    assert.ok(got, `${label}: missing node ${orig.name} (${orig.type})`);
    assert.equal(got.type, orig.type, `${label}: ${orig.name} type`);
    assert.equal(got.server, orig.server, `${label}: ${orig.name} server`);
    assert.equal(got.port, orig.port, `${label}: ${orig.name} port`);
    assert.equal(credential(got), credential(orig), `${label}: ${orig.name} credential`);
  }
}

const pick = (types) => NODES.filter((n) => types.includes(n.type));

test('round-trip plain links (all 16)', () => {
  const { nodes } = parseAny(producePlain(NODES));
  assert.equal(nodes.length, 16);
  assertRoundTrip(NODES, nodes, 'plain');
});

test('round-trip base64 (all 16)', () => {
  const { nodes, format } = parseAny(produceBase64(NODES));
  assert.equal(format, 'base64');
  assert.equal(nodes.length, 16);
  assertRoundTrip(NODES, nodes, 'base64');
});

test('round-trip clash (minus juicity/naive)', () => {
  const supported = pick(NODES.map((n) => n.type).filter((t) => !['juicity', 'naive'].includes(t)));
  const nodes = parseClash(produceClash(NODES));
  assert.equal(nodes.length, supported.length);
  assertRoundTrip(supported, nodes, 'clash');
});

test('round-trip singbox (minus ssr/snell/juicity)', () => {
  const supported = pick(NODES.map((n) => n.type).filter((t) => !['ssr', 'snell', 'juicity'].includes(t)));
  const nodes = parseSingbox(produceSingbox(NODES));
  assert.equal(nodes.length, supported.length);
  assertRoundTrip(supported, nodes, 'singbox');
});

test('round-trip surge (9 types)', () => {
  const supported = pick(['ss', 'vmess', 'trojan', 'hysteria2', 'tuic', 'snell', 'socks5', 'http', 'https']);
  const nodes = parseSurge(produceSurge(NODES));
  assert.equal(nodes.length, supported.length);
  assertRoundTrip(supported, nodes, 'surge');
});

test('round-trip quantumultx (10 types)', () => {
  const supported = pick(['ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria2', 'tuic', 'socks5', 'http', 'https']);
  const nodes = parseQuantumultX(produceQuantumultX(NODES));
  assert.equal(nodes.length, supported.length);
  assertRoundTrip(supported, nodes, 'quantumultx');
});

test('round-trip loon (12 types)', () => {
  const supported = pick(['ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria2', 'tuic', 'anytls', 'socks5', 'http', 'https', 'wireguard']);
  const nodes = parseLoon(produceLoon(NODES));
  assert.equal(nodes.length, supported.length);
  assertRoundTrip(supported, nodes, 'loon');
});

test('merge dedupe ignores name, prefix applied once', () => {
  const a = { type: 'trojan', name: '机场A节点', server: 'example.com', port: 443, password: 'pw', tls: true, sni: 'example.com' };
  const b = { ...a, name: '自建同节点' };
  const c = { ...a, name: '另一个', password: 'other' };
  const merged = dedupeNodes([applyPrefix(a, '机场A'), applyPrefix(b, '自建'), c]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, '[机场A] 机场A节点');
  const again = applyPrefix(merged[0], '机场A');
  assert.equal(again.name, '[机场A] 机场A节点');
  assert.equal(applyPrefix(c, '').name, '另一个');
});

test('duplicate names uniquified in clash output', () => {
  const dup = [
    { type: 'ss', name: '同名', server: 'a.example.com', port: 8388, method: 'aes-128-gcm', password: 'p1' },
    { type: 'ss', name: '同名', server: 'b.example.com', port: 8388, method: 'aes-128-gcm', password: 'p2' },
  ];
  const nodes = parseClash(produceClash(dup));
  assert.deepEqual(nodes.map((n) => n.name).sort(), ['同名', '同名 2']);
});
