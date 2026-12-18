import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectFormat, parseAny } from '../src/parse/detect.js';
import { parseClash } from '../src/parse/clash.js';
import { parseSingbox } from '../src/parse/singbox.js';
import { parseSurge } from '../src/parse/surge.js';
import { parseQuantumultX } from '../src/parse/quantumultx.js';
import { parseLoon } from '../src/parse/loon.js';

const CLASH = `
mixed-port: 7890
mode: rule
proxies:
  - name: "SS节点"
    type: ss
    server: example.com
    port: 8388
    cipher: aes-128-gcm
    password: "pass123"
    udp: true
  - name: VMess-WS
    type: vmess
    server: example.com
    port: 443
    uuid: 11111111-2222-3333-4444-555555555555
    alterId: 0
    cipher: auto
    network: ws
    tls: true
    servername: example.com
    ws-opts:
      path: /ws
      headers:
        Host: cdn.example.com
  - name: VLESS-Reality
    type: vless
    server: example.com
    port: 443
    uuid: 11111111-2222-3333-4444-555555555555
    network: grpc
    tls: true
    flow: xtls-rprx-vision
    client-fingerprint: chrome
    reality-opts:
      public-key: PUBKEY123
      short-id: ab12
    grpc-opts:
      grpc-service-name: grpc-svc
  - name: Trojan节点
    type: trojan
    server: example.com
    port: 443
    password: trojpw
    sni: example.com
    alpn: [h2, http/1.1]
  - name: HY2
    type: hysteria2
    server: example.com
    port: 443
    password: hy2pw
    sni: example.com
    skip-cert-verify: true
    obfs: salamander
    obfs-password: obfspw
    ports: 20000-30000
  - name: TUIC
    type: tuic
    server: example.com
    port: 443
    uuid: 11111111-2222-3333-4444-555555555555
    password: tuicpw
    congestion-controller: bbr
    alpn: [h3]
  - name: WG
    type: wireguard
    server: example.com
    port: 51820
    private-key: aGVsbG8td29ybGQtd2lyZWd1YXJkLXByaXZhdGUta2V5MDE=
    public-key: aGVsbG8td29ybGQtd2lyZWd1YXJkLXB1YmxpYy1rZXkwMTI=
    ip: 172.16.0.2
    reserved: [1, 2, 3]
    mtu: 1280
  - name: Snell
    type: snell
    server: example.com
    port: 443
    psk: snellpsk
    version: 4
    obfs-opts:
      mode: http
      host: example.com
proxy-groups:
  - name: PROXY
    type: select
    proxies: [SS节点]
rules:
  - MATCH,PROXY
`;

test('parseClash fixture', () => {
  const nodes = parseClash(CLASH);
  assert.equal(nodes.length, 8);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(byName['SS节点'].method, 'aes-128-gcm');
  assert.equal(byName['VMess-WS'].network, 'ws');
  assert.equal(byName['VMess-WS'].wsHost, 'cdn.example.com');
  assert.equal(byName['VLESS-Reality'].realityPublicKey, 'PUBKEY123');
  assert.equal(byName['VLESS-Reality'].grpcServiceName, 'grpc-svc');
  assert.deepEqual(byName['Trojan节点'].alpn, ['h2', 'http/1.1']);
  assert.equal(byName['HY2'].obfsPassword, 'obfspw');
  assert.equal(byName['HY2'].insecure, true);
  assert.equal(byName['TUIC'].congestionControl, 'bbr');
  assert.deepEqual(byName['WG'].reserved, [1, 2, 3]);
  assert.equal(byName['Snell'].psk, 'snellpsk');
  assert.equal(detectFormat(CLASH), 'clash');
});

const SINGBOX = JSON.stringify({
  outbounds: [
    { type: 'selector', tag: 'PROXY', outbounds: ['SS', 'VLESS'] },
    { type: 'shadowsocks', tag: 'SS', server: 'example.com', server_port: 8388, method: 'aes-128-gcm', password: 'pass123' },
    {
      type: 'vless', tag: 'VLESS', server: 'example.com', server_port: 443,
      uuid: '11111111-2222-3333-4444-555555555555', flow: 'xtls-rprx-vision',
      tls: { enabled: true, server_name: 'www.example.com', utls: { enabled: true, fingerprint: 'chrome' }, reality: { enabled: true, public_key: 'PUBKEY123', short_id: 'ab12' } },
    },
    {
      type: 'hysteria2', tag: 'HY2', server: 'example.com', server_port: 443, password: 'hy2pw',
      obfs: { type: 'salamander', password: 'obfspw' }, server_ports: ['20000:30000'],
      tls: { enabled: true, server_name: 'example.com', insecure: true, alpn: ['h3'] },
    },
    {
      type: 'tuic', tag: 'TUIC', server: 'example.com', server_port: 443,
      uuid: '11111111-2222-3333-4444-555555555555', password: 'tuicpw',
      congestion_control: 'bbr', zero_rtt_handshake: true,
      tls: { enabled: true, server_name: 'example.com', alpn: ['h3'] },
    },
    { type: 'direct', tag: 'direct' },
    { type: 'block', tag: 'block' },
  ],
});

test('parseSingbox fixture', () => {
  const nodes = parseSingbox(SINGBOX);
  assert.equal(nodes.length, 4);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(byName.SS.type, 'ss');
  assert.equal(byName.VLESS.realityPublicKey, 'PUBKEY123');
  assert.equal(byName.HY2.obfsPassword, 'obfspw');
  assert.equal(byName.TUIC.reduceRtt, true);
  assert.equal(detectFormat(SINGBOX), 'singbox');
});

const SURGE = `
[General]
loglevel = notify

[Proxy]
SS节点 = ss, example.com, 8388, encrypt-method=aes-128-gcm, password=pass123, udp-relay=true
VMess-WS = vmess, example.com, 443, username=11111111-2222-3333-4444-555555555555, ws=true, ws-path=/ws, ws-headers=Host:cdn.example.com, tls=true, sni=example.com
Trojan节点 = trojan, example.com, 443, password=trojpw, sni=example.com
HY2 = hysteria2, example.com, 443, password=hy2pw, sni=example.com, download-bandwidth=100
Snell = snell, example.com, 443, psk=snellpsk, version=4, obfs=http, obfs-host=example.com
DIRECT = direct

[Proxy Group]
PROXY = select, SS节点, VMess-WS

[Rule]
FINAL,PROXY
`;

test('parseSurge fixture', () => {
  const nodes = parseSurge(SURGE);
  assert.equal(nodes.length, 5);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(byName['SS节点'].method, 'aes-128-gcm');
  assert.equal(byName['VMess-WS'].uuid, '11111111-2222-3333-4444-555555555555');
  assert.equal(byName['VMess-WS'].wsHost, 'cdn.example.com');
  assert.equal(byName['HY2'].downMbps, 100);
  assert.equal(byName.Snell.psk, 'snellpsk');
  assert.equal(detectFormat(SURGE), 'surge');
});

const QX = `
[server_local]
shadowsocks=example.com:8388, method=aes-128-gcm, password=pass123, tag=SS节点
vmess=example.com:443, method=auto, password=11111111-2222-3333-4444-555555555555, obfs=wss, obfs-host=cdn.example.com, obfs-uri=/ws, tls-host=example.com, tag=VMess-WS
vless=example.com:443, method=none, password=11111111-2222-3333-4444-555555555555, obfs=over-tls, tls-host=www.example.com, reality-base64-pubkey=PUBKEY123, reality-hex-shortid=ab12, vless-flow=xtls-rprx-vision, tag=VLESS-Reality
trojan=example.com:443, password=trojpw, over-tls=true, tls-host=example.com, tag=Trojan节点
hysteria2=example.com:443, password=hy2pw, obfs=salamander, obfs-password=obfspw, tls-host=example.com, tag=HY2

[filter_local]
final, proxy
`;

test('parseQuantumultX fixture', () => {
  const nodes = parseQuantumultX(QX);
  assert.equal(nodes.length, 5);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(byName['SS节点'].method, 'aes-128-gcm');
  assert.equal(byName['VMess-WS'].network, 'ws');
  assert.equal(byName['VMess-WS'].tls, true);
  assert.equal(byName['VLESS-Reality'].realityPublicKey, 'PUBKEY123');
  assert.equal(byName['HY2'].obfsPassword, 'obfspw');
  assert.equal(detectFormat(QX), 'quantumultx');
});

const LOON = `
[Proxy]
SS节点 = Shadowsocks, example.com, 8388, aes-128-gcm, "pass123", udp=true
VMess-WS = vmess, example.com, 443, auto, "11111111-2222-3333-4444-555555555555", transport=ws, host=cdn.example.com, path=/ws, over-tls=true, tls-name=example.com
VLESS = vless, example.com, 443, "11111111-2222-3333-4444-555555555555", transport=grpc, path=grpc-svc, over-tls=true, tls-name=www.example.com, public-key=PUBKEY123, short-id=ab12
Trojan节点 = trojan, example.com, 443, "trojpw", tls-name=example.com
HY2 = Hysteria2, example.com, 443, "hy2pw", tls-name=example.com, download-bandwidth=100

[Proxy Group]
PROXY = select, SS节点, VMess-WS

[Rule]
FINAL,PROXY
`;

test('parseLoon fixture', () => {
  const nodes = parseLoon(LOON);
  assert.equal(nodes.length, 5);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(byName['SS节点'].method, 'aes-128-gcm');
  assert.equal(byName['SS节点'].password, 'pass123');
  assert.equal(byName['VMess-WS'].uuid, '11111111-2222-3333-4444-555555555555');
  assert.equal(byName['VMess-WS'].wsHost, 'cdn.example.com');
  assert.equal(byName.VLESS.realityPublicKey, 'PUBKEY123');
  assert.equal(byName.HY2.downMbps, 100);
  assert.equal(detectFormat(LOON), 'loon');
});

const PLAIN = [
  '#profile-title: 合并订阅',
  'trojan://trojpw@example.com:443?sni=example.com#Trojan%E8%8A%82%E7%82%B9',
  'vless://11111111-2222-3333-4444-555555555555@example.com:443?security=tls&type=ws&path=%2Fws&host=cdn.example.com&sni=example.com#VLESS',
  '',
  'this is garbage',
].join('\n');

test('plain subscription + errors', () => {
  assert.equal(detectFormat(PLAIN), 'plain');
  const { nodes, format, errors } = parseAny(PLAIN);
  assert.equal(format, 'plain');
  assert.equal(nodes.length, 2);
  assert.equal(errors.length, 1);
});

test('base64 subscription', () => {
  const b64 = Buffer.from(PLAIN, 'utf8').toString('base64');
  assert.equal(detectFormat(b64), 'base64');
  const { nodes, format } = parseAny(b64);
  assert.equal(format, 'base64');
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].name, 'Trojan节点');
});

test('parseAny dispatch all formats + unknown', () => {
  assert.equal(parseAny(CLASH).nodes.length, 8);
  assert.equal(parseAny(SINGBOX).nodes.length, 4);
  assert.equal(parseAny(SURGE).nodes.length, 5);
  assert.equal(parseAny(QX).nodes.length, 5);
  assert.equal(parseAny(LOON).nodes.length, 5);
  const bad = parseAny('hello world, no nodes here');
  assert.equal(bad.nodes.length, 0);
  assert.ok(bad.errors.length > 0);
});
