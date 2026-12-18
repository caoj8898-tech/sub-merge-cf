import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUri, isNodeUri } from '../src/parse/uri.js';

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');

test('ss SIP002 with plugin', () => {
  const uri = `ss://${b64url('aes-128-gcm:pass123')}@example.com:8388/?plugin=${encodeURIComponent('obfs-local;obfs=http;obfs-host=example.com')}#SS%E8%8A%82%E7%82%B9`;
  const n = parseUri(uri);
  assert.equal(n.type, 'ss');
  assert.equal(n.server, 'example.com');
  assert.equal(n.port, 8388);
  assert.equal(n.method, 'aes-128-gcm');
  assert.equal(n.password, 'pass123');
  assert.equal(n.plugin, 'obfs-local');
  assert.equal(n.pluginOpts.obfs, 'http');
  assert.equal(n.name, 'SS节点');
});

test('ss legacy base64', () => {
  const n = parseUri(`ss://${b64('chacha20-ietf-poly1305:pw@example.com:443')}#legacy`);
  assert.equal(n.type, 'ss');
  assert.equal(n.method, 'chacha20-ietf-poly1305');
  assert.equal(n.port, 443);
});

test('ssr', () => {
  const inner = `example.com:443:auth_aes128_md5:aes-128-cfb:tls1.2_ticket_auth:${b64url('ssrpw')}/?remarks=${b64url('SSR节点')}&protoparam=${b64url('12345:abc')}&obfsparam=${b64url('example.com')}`;
  const n = parseUri(`ssr://${b64url(inner)}`);
  assert.equal(n.type, 'ssr');
  assert.equal(n.server, 'example.com');
  assert.equal(n.port, 443);
  assert.equal(n.ssrProtocol, 'auth_aes128_md5');
  assert.equal(n.method, 'aes-128-cfb');
  assert.equal(n.ssrObfs, 'tls1.2_ticket_auth');
  assert.equal(n.password, 'ssrpw');
  assert.equal(n.ssrProtocolParam, '12345:abc');
  assert.equal(n.name, 'SSR节点');
});

test('vmess base64 JSON ws+tls', () => {
  const json = JSON.stringify({
    v: '2', ps: 'VMess节点', add: 'example.com', port: '443',
    id: '11111111-2222-3333-4444-555555555555', aid: '0', scy: 'auto',
    net: 'ws', type: 'none', host: 'cdn.example.com', path: '/ws',
    tls: 'tls', sni: 'example.com', alpn: 'h2,http/1.1', fp: 'chrome',
  });
  const n = parseUri(`vmess://${b64(json)}`);
  assert.equal(n.type, 'vmess');
  assert.equal(n.uuid, '11111111-2222-3333-4444-555555555555');
  assert.equal(n.network, 'ws');
  assert.equal(n.wsPath, '/ws');
  assert.equal(n.wsHost, 'cdn.example.com');
  assert.equal(n.tls, true);
  assert.equal(n.sni, 'example.com');
  assert.deepEqual(n.alpn, ['h2', 'http/1.1']);
});

test('vless reality grpc', () => {
  const uri = 'vless://11111111-2222-3333-4444-555555555555@example.com:443?encryption=none&security=reality&type=grpc&serviceName=grpc-svc&sni=www.example.com&fp=chrome&pbk=PUBKEY123&sid=ab12&flow=xtls-rprx-vision#VLESS';
  const n = parseUri(uri);
  assert.equal(n.type, 'vless');
  assert.equal(n.network, 'grpc');
  assert.equal(n.grpcServiceName, 'grpc-svc');
  assert.equal(n.tls, true);
  assert.equal(n.realityPublicKey, 'PUBKEY123');
  assert.equal(n.realityShortId, 'ab12');
  assert.equal(n.flow, 'xtls-rprx-vision');
  assert.equal(n.fingerprint, 'chrome');
});

test('trojan ws', () => {
  const n = parseUri('trojan://trojpw@example.com:443?sni=example.com&type=ws&path=%2Ftrojan&host=cdn.example.com#Trojan');
  assert.equal(n.type, 'trojan');
  assert.equal(n.password, 'trojpw');
  assert.equal(n.network, 'ws');
  assert.equal(n.wsPath, '/trojan');
  assert.equal(n.tls, true);
});

test('hysteria v1', () => {
  const n = parseUri('hysteria://example.com:443?auth=hy1pw&peer=example.com&alpn=h3&insecure=1&upmbps=50&downmbps=100#HY1');
  assert.equal(n.type, 'hysteria');
  assert.equal(n.password, 'hy1pw');
  assert.equal(n.sni, 'example.com');
  assert.equal(n.insecure, true);
  assert.equal(n.upMbps, 50);
  assert.equal(n.downMbps, 100);
});

test('hysteria2 obfs + port hopping', () => {
  const n = parseUri('hysteria2://hy2pw@example.com:20000-30000?sni=example.com&insecure=1&obfs=salamander&obfs-password=obfspw&hop-interval=30#HY2');
  assert.equal(n.type, 'hysteria2');
  assert.equal(n.port, 20000);
  assert.equal(n.ports, '20000-30000');
  assert.equal(n.obfs, 'salamander');
  assert.equal(n.obfsPassword, 'obfspw');
  assert.equal(n.password, 'hy2pw');
});

test('tuic', () => {
  const n = parseUri('tuic://11111111-2222-3333-4444-555555555555:tuicpw@example.com:443?congestion_control=bbr&udp_relay_mode=native&alpn=h3&sni=example.com&allow_insecure=1#TUIC');
  assert.equal(n.type, 'tuic');
  assert.equal(n.uuid, '11111111-2222-3333-4444-555555555555');
  assert.equal(n.password, 'tuicpw');
  assert.equal(n.congestionControl, 'bbr');
  assert.equal(n.udpRelayMode, 'native');
  assert.equal(n.insecure, true);
});

test('anytls', () => {
  const n = parseUri('anytls://anypw@example.com:443?sni=example.com&insecure=1#AnyTLS');
  assert.equal(n.type, 'anytls');
  assert.equal(n.password, 'anypw');
  assert.equal(n.tls, true);
});

test('socks5 / http / https', () => {
  const s = parseUri('socks5://user:pass@example.com:1080#Socks');
  assert.equal(s.type, 'socks5');
  assert.equal(s.username, 'user');
  assert.equal(s.password, 'pass');
  const h = parseUri('http://user:pass@example.com:8080#HTTP');
  assert.equal(h.type, 'http');
  const hs = parseUri('https://user:pass@example.com:8443#HTTPS');
  assert.equal(hs.type, 'https');
  assert.equal(hs.tls, true);
});

test('wireguard', () => {
  const priv = 'aGVsbG8td29ybGQtd2lyZWd1YXJkLXByaXZhdGUta2V5MDE=';
  const pub = 'aGVsbG8td29ybGQtd2lyZWd1YXJkLXB1YmxpYy1rZXkwMTI=';
  const uri = `wireguard://${encodeURIComponent(priv)}@example.com:51820?publickey=${encodeURIComponent(pub)}&reserved=1,2,3&mtu=1280&address=${encodeURIComponent('172.16.0.2/32')}#WG`;
  const n = parseUri(uri);
  assert.equal(n.type, 'wireguard');
  assert.equal(n.privateKey, priv);
  assert.equal(n.peerPublicKey, pub);
  assert.deepEqual(n.reserved, [1, 2, 3]);
  assert.equal(n.mtu, 1280);
  assert.deepEqual(n.localAddress, ['172.16.0.2/32']);
});

test('snell / juicity / naive', () => {
  const sn = parseUri('snell://snellpsk@example.com:443?version=4&obfs=http&obfs-host=example.com#Snell');
  assert.equal(sn.type, 'snell');
  assert.equal(sn.psk, 'snellpsk');
  assert.equal(sn.snellVersion, 4);
  assert.equal(sn.obfs, 'http');
  const ju = parseUri('juicity://11111111-2222-3333-4444-555555555555:juipw@example.com:443?congestion_control=bbr&sni=example.com#Juicity');
  assert.equal(ju.type, 'juicity');
  assert.equal(ju.password, 'juipw');
  const na = parseUri('naive+https://user:pass@example.com:443#Naive');
  assert.equal(na.type, 'naive');
  assert.equal(na.username, 'user');
  const nq = parseUri('naive+quic://user:pass@example.com:443#NaiveQUIC');
  assert.equal(nq.type, 'naive');
  assert.equal(nq.quic, true);
});

test('IPv6 host', () => {
  const n = parseUri('trojan://pw@[2001:db8::1]:443?sni=example.com#V6');
  assert.equal(n.server, '2001:db8::1');
  assert.equal(n.port, 443);
});

test('isNodeUri / garbage', () => {
  assert.equal(isNodeUri('vless://uuid@example.com:443#x'), true);
  assert.equal(isNodeUri('https://example.com/sub?token=abc'), true);
  assert.equal(isNodeUri('not a link'), false);
  assert.equal(parseUri('hello world'), null);
  assert.equal(parseUri(''), null);
});
