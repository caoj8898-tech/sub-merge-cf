// sub-merge VPS edition: runs the exact same worker code as the
// Cloudflare edition, with a local SQLite database instead of D1.
// Requires Node.js 22.5+ (built-in node:sqlite).
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';

const PORT = Number(process.env.PORT || 18080);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || new URL('./data.db', import.meta.url).pathname;

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');

// Minimal D1-compatible shim: prepare(sql).bind(...).run()/first()/all()
function prepare(sql) {
  const stmt = db.prepare(sql);
  const make = (args) => ({
    async run() {
      const info = stmt.run(...args.map((a) => (a === undefined ? null : a)));
      return { meta: { last_row_id: Number(info.lastInsertRowid), changes: Number(info.changes) } };
    },
    async first() {
      const row = stmt.get(...args.map((a) => (a === undefined ? null : a)));
      return row === undefined ? null : row;
    },
    async all() {
      return { results: stmt.all(...args.map((a) => (a === undefined ? null : a))) };
    },
  });
  return {
    bind: (...args) => make(args),
    ...make([]),
  };
}

const env = {
  DB: { prepare },
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
};

const server = http.createServer(async (req, res) => {
  try {
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers.host || `127.0.0.1:${PORT}`;
    const url = `${proto}://${host}${req.url}`;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) || body.length === 0 ? undefined : body,
    });
    const response = await worker.fetch(request, env, {});
    const headers = {};
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') headers[key] = value;
    });
    let cookies = [];
    if (typeof response.headers.getSetCookie === 'function') {
      cookies = response.headers.getSetCookie();
    } else if (response.headers.get('set-cookie')) {
      cookies = [response.headers.get('set-cookie')];
    }
    // Plain-http access (http://IP:port): browsers drop Secure cookies,
    // which would loop the login. Strip Secure unless behind https proxy.
    if (proto !== 'https') {
      cookies = cookies.map((c) => c.replace(/;\s*Secure/i, ''));
    }
    if (cookies.length) headers['Set-Cookie'] = cookies;
    res.writeHead(response.status, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const buf = Buffer.from(await response.arrayBuffer());
    res.end(buf);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('服务器内部错误');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`sub-merge VPS edition listening on http://${HOST}:${PORT}/admin`);
  console.log(`database: ${DB_PATH}`);
});
