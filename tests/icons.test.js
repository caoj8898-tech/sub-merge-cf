import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

// Icon/manifest routes are static: they must answer with no DB binding at all,
// so nav pages and phones can fetch them without login or D1 quota cost.
const env = {};
const get = (path) => worker.fetch(new Request('https://example.com' + path), env, {});

test('png icon routes serve real PNGs without login or DB', async () => {
  for (const path of ['/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('content-type'), 'image/png', path);
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], path + ' PNG magic');
  }
});

test('icon sizes match their routes', async () => {
  const sizeOf = async (path) => {
    const bytes = new Uint8Array(await (await get(path)).arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    return [view.getUint32(16), view.getUint32(20)]; // IHDR width/height
  };
  assert.deepEqual(await sizeOf('/favicon.png'), [64, 64]);
  assert.deepEqual(await sizeOf('/apple-touch-icon.png'), [180, 180]);
  assert.deepEqual(await sizeOf('/icon-192.png'), [192, 192]);
  assert.deepEqual(await sizeOf('/icon-512.png'), [512, 512]);
});

test('manifest lists png icons plus svg', async () => {
  const res = await get('/manifest.webmanifest');
  assert.equal(res.status, 200);
  const manifest = await res.json();
  const srcs = manifest.icons.map((i) => i.src);
  assert.ok(srcs.includes('/icon-192.png'));
  assert.ok(srcs.includes('/icon-512.png'));
  assert.ok(srcs.includes('/icon.svg'));
});

test('svg icon still served', async () => {
  const res = await get('/icon.svg');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
});
