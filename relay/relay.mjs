// sub-merge relay: tiny fetch relay for subscription links that the
// Cloudflare edition cannot fetch directly (e.g. airport domains behind
// Cloudflare on non-standard ports like 5555, which Workers cannot reach).
//
// Protocol: POST /fetch with JSON { iv, data } (base64), AES-256-GCM
// encrypted with key = SHA-256(secret). Plaintext request: { url, ua }.
// Plaintext response: { status, body } or { error }. Encryption keeps the
// subscription link and node credentials safe over plain http transport.
// GET /health returns "ok".
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 18081);
const HOST = process.env.HOST || '0.0.0.0';
const SECRET_FILE = process.env.SECRET_FILE || new URL('./secret', import.meta.url).pathname;
let secret = process.env.RELAY_SECRET || '';
if (!secret && fs.existsSync(SECRET_FILE)) secret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
if (!secret) {
  console.error('RELAY_SECRET not set and no secret file found');
  process.exit(1);
}
const key = crypto.createHash('sha256').update(secret).digest();
const MAX_BYTES = 4 * 1024 * 1024;

function decrypt(ivB64, dataB64) {
  const iv = Buffer.from(ivB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const tag = data.subarray(data.length - 16);
  const ciphertext = data.subarray(0, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function encrypt(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const data = Buffer.concat([ciphertext, cipher.getAuthTag()]);
  return { iv: iv.toString('base64'), data: data.toString('base64') };
}

function isPrivateHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h === '::1') return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || a === 0
    || (a === 192 && b === 168)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 169 && b === 254);
}

const server = http.createServer(async (req, res) => {
  const send = (status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }
    if (req.method !== 'POST' || req.url !== '/fetch') {
      send(404, { error: 'not found' });
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 64 * 1024) { send(413, { error: 'too large' }); return; }
      chunks.push(chunk);
    }
    let payload;
    try {
      const { iv, data } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      payload = JSON.parse(decrypt(iv, data));
    } catch {
      send(401, { error: 'unauthorized' });
      return;
    }
    let target;
    try {
      target = new URL(payload.url);
    } catch {
      send(200, encrypt(JSON.stringify({ error: '链接不正确' })));
      return;
    }
    if ((target.protocol !== 'http:' && target.protocol !== 'https:')
      || isPrivateHost(target.hostname)) {
      send(200, encrypt(JSON.stringify({ error: '这个链接不允许中转' })));
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let upstream;
    try {
      upstream = await fetch(target, {
        headers: { 'User-Agent': payload.ua || 'v2rayNG/1.8.19', Accept: '*/*' },
        redirect: 'follow',
        signal: controller.signal,
      });
    } catch (e) {
      send(200, encrypt(JSON.stringify({
        error: e && e.name === 'AbortError' ? '中转拉取超时' : '中转拉取失败',
      })));
      return;
    } finally {
      clearTimeout(timer);
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      send(200, encrypt(JSON.stringify({ error: '订阅内容过大（超过 4MB）' })));
      return;
    }
    send(200, encrypt(JSON.stringify({
      status: upstream.status,
      body: buf.toString('utf8'),
    })));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(500, { error: 'internal' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`sub-merge relay listening on http://${HOST}:${PORT}`);
});
