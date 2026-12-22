import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildVercel } from '../tools/vercel.mjs';

function bundle(t, connected) {
  fs.mkdirSync('.cache', { recursive: true });
  const root = fs.mkdtempSync('.cache/test-vercel-');
  t.after(() => fs.rmSync(root, { recursive: true }));
  buildVercel(root, connected);
  assert.equal(JSON.parse(fs.readFileSync(root + '/config.json')).version, 3);
  assert.equal(fs.existsSync(root + '/static/route-points.json'), false);
  return root;
}
test('offline Vercel output serves only public assets', (t) => {
  const root = bundle(t, false);
  for (const file of ['index.html', 'india.bin', 'routing.js'])
    assert.deepEqual(fs.readFileSync(root + '/static/' + file), fs.readFileSync('dist/' + file));
  assert.deepEqual(fs.readFileSync(root + '/static/Raasta.apk'), fs.readFileSync('downloads/Raasta.apk'));
  assert.equal(fs.existsSync(root + '/functions/route.func'), false);
});
test('Vercel route handler loads its private town list and fails closed without a key', async (t) => {
  const root = bundle(t, true);
  assert.match(fs.readFileSync(root + '/static/routing.js', 'utf8'), /\/route/);
  const saved = process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
  t.after(() => {
    if (saved !== undefined) process.env.GOOGLE_MAPS_API_KEY = saved;
  });
  const handler = await import(pathToFileURL(resolve(root, 'functions/route.func/index.mjs')).href);
  const server = http.createServer(handler.default).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal(
    (await fetch(origin + '/route', { method: 'POST', headers: { origin } })).status,
    503,
  );
});

import { counter } from '../visits.mjs';
test('visit counter accepts empty web and native posts only and does not cache or echo errors', async (t) => {
  let total = 0;
  const server = http
    .createServer(
      counter(async () => {
        if (total === 2) throw Error('private');
        return ++total;
      }),
    )
    .listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const url = 'http://' + host + '/visits';
  const post = (headers = {}, body) =>
    fetch(url, { method: 'POST', headers: { 'X-Raasta-Visit': '1', ...headers }, body });
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await post({ origin: 'https://example.org' })).status, 403);
  assert.equal((await post({}, 'ignored')).status, 403);
  assert.equal((await fetch(url, { method: 'POST' })).status, 403);
  const web = await post({ origin: 'https://' + host });
  assert.equal(web.headers.get('cache-control'), 'no-store');
  assert.equal(web.headers.get('set-cookie'), null);
  assert.equal(await web.text(), '1');
  assert.equal(await (await post()).text(), '2');
  const unavailable = await post();
  assert.equal(unavailable.status, 503);
  assert.equal(await unavailable.text(), '');
});
