import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../server.mjs';
import fs from 'node:fs';

const example = { from: [28.6139, 77.20901], to: [26.91546, 75.81898] };
const key = 'test-value-must-remain-on-server';
async function serve(t, opts) {
  const handler = app({ key, ...opts });
  handler.listen(0, '127.0.0.1');
  await once(handler, 'listening');
  t.after(() => {
    handler.closeAllConnections();
    handler.close();
  });
  const url = 'http://127.0.0.1:' + handler.address().port;
  const get = (path = '/') => fetch(url + path);
  const post = (data = example, origin = url, options = {}) =>
    fetch(url + '/route', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      ...options,
    });
  return { get, post, url };
}
test('offline server exposes only built resources, no identifier, log or API key', async (t) => {
  const { get, post } = await serve(t, { key: '' });
  const home = await get();
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('set-cookie'), null);
  assert.equal(home.headers.get('referrer-policy'), 'no-referrer');
  assert.match(home.headers.get('permissions-policy'), /geolocation=\(\)/);
  assert.match(await home.text(), /Raasta/);
  assert.equal((await post()).status, 503);
  for (const privateFile of [
    '/package.json',
    '/server.mjs',
    '/.git/config',
    '/catalog/field-notes.tsv',
    '/.env',
  ])
    assert.equal((await get(privateFile)).status, 404);
  const config = await (await get('/routing.js')).text();
  assert.ok(!config.includes(key));
  const graph = await get('/india.bin');
  assert.equal((await graph.arrayBuffer()).byteLength, fs.statSync('catalog/india.bin').size);
});
test('only server sends key to Google, only two coordinates from the request reach Google', async (t) => {
  let sent;
  const sample = {
    distanceMeters: 294555,
    duration: '14322s',
    polyline: { encodedPolyline: 'example' },
  };
  const { get, post } = await serve(t, {
    send: async (url, opts) => {
      sent = { url, opts };
      return Response.json({ routes: [{ ...sample, unexpected: 'ignored' }], extra: 'ignored' });
    },
  });
  assert.equal(await (await get('/routing.js')).text(), 'window.RAASTA_ROUTING="/route";');
  const res = await post({ ...example, extraneous: 'ignored' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.deepEqual(await res.json(), sample);
  assert.equal(sent.url, 'https://routes.googleapis.com/directions/v2:computeRoutes');
  const opts = sent.opts;
  assert.equal(opts.headers['X-Goog-Api-Key'], key);
  assert.equal(opts.method, 'POST');
  assert.equal(opts.redirect, 'error');
  assert.ok(!opts.body.includes('ignored') && !opts.body.includes(key));
  const request = JSON.parse(opts.body);
  assert.equal(request.travelMode, 'DRIVE');
  assert.ok(!request.intermediates);
  assert.equal(request.routingPreference, 'TRAFFIC_AWARE');
  assert.deepEqual(request.origin.location.latLng, {
    latitude: example.from[0],
    longitude: example.from[1],
  });
  assert.deepEqual(request.destination.location.latLng, {
    latitude: example.to[0],
    longitude: example.to[1],
  });
});
test('limit usage without IP records and refuse malformed or foreign requests', async (t) => {
  let calls = 0;
  const { post, url } = await serve(t, {
    limit: 1,
    send: async () => {
      calls++;
      return Response.json({ routes: [] });
    },
  });
  assert.equal((await post(example, 'https://unknown.invalid')).status, 403);
  assert.equal((await post(example, url, { body: '{' })).status, 400);
  assert.equal((await post(example, url, { body: 'x'.repeat(601) })).status, 413);
  assert.equal(
    (await post(example, url, { headers: { origin: url, 'Content-Type': 'text/plain' } })).status,
    415,
  );
  for (const input of [
    null,
    {},
    { from: [0, 0], to: example.to },
    { from: ['Delhi', 'India'], to: example.to },
    { ...example, to: [35, 42] },
    { ...example, to: [26, 75, 5] },
  ])
    assert.equal((await post(input)).status, 400);
  assert.equal(calls, 0);
  const mobile = 'https://appassets.androidplatform.net';
  const preflight = await fetch(url + '/route', { method: 'OPTIONS', headers: { Origin: mobile } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), mobile);
  assert.equal((await post(example, mobile)).status, 404);
  assert.equal((await post()).status, 429);
  assert.equal(calls, 1);
});
test('Google errors are never echoed to the client', async (t) => {
  let errors = 0;
  const { post } = await serve(t, {
    send: async () => {
      if (errors++ === 0) return new Response(key, { status: 403 });
      throw Error(key);
    },
  });
  for (let n = 0; n < 2; n++) {
    const res = await post();
    assert.equal(res.status, 502);
    assert.equal(await res.text(), '');
  }
});

test('optional town must belong to the bundled catalogue and stays in route order', async (t) => {
  let body;
  const { post } = await serve(t, {
    send: async (url, opts) => {
      body = JSON.parse(opts.body);
      return Response.json({
        routes: [{ duration: '12000s', distanceMeters: 265000, polyline: { encodedPolyline: 'test' } }],
      });
    },
  });
  for (const bad of [
    { via: example.from },
    { via: example.to },
    { to: example.from },
    { from: [26, 72] },
    { via: [26, 72] },
    { via: null },
  ]) {
    assert.equal((await post({ ...example, ...bad })).status, 400);
    assert.ok(!body);
  }
  const via = [27.89007, 76.28582];
  assert.equal((await post({ ...example, via })).status, 200);
  assert.deepEqual(body.intermediates, [
    { location: { latLng: { latitude: via[0], longitude: via[1] } } },
  ]);
});
