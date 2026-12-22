import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const dir = fileURLToPath(new URL('./dist/', import.meta.url));
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  woff2: 'font/woff2',
  bin: 'application/octet-stream',
};
export const securityHeaders = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Content-Security-Policy':
    "default-src 'self'; connect-src 'self'; script-src 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
const mobile = 'https://appassets.androidplatform.net';
const coords = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  p[0] > 6 &&
  p[0] < 38 &&
  p[1] > 66 &&
  p[1] < 99;
function answer(res, status, body = '', type = 'text/plain') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
const waypoint = ([latitude, longitude]) => ({ location: { latLng: { latitude, longitude } } });
export function createHandler({
  key = process.env.GOOGLE_MAPS_API_KEY,
  send = fetch,
  limit = Number(process.env.ROUTES_PER_MINUTE || 30),
} = {}) {
  const allowed = new Map();
  const towns = new Set(
    JSON.parse(fs.readFileSync(dir + 'route-points.json')).map((p) => p.join(',')),
  );
  const known = (p) => coords(p) && towns.has(p.join(','));
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    if (fs.statSync(dir + f).isFile() && types[f.split('.').pop()]) allowed.set('/' + f, f);
  }
  let remaining = limit,
    reset = Date.now() + 60000;
  return async (req, res) => {
    for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
    const url = req.url.split('?')[0];
    if (url === '/route') {
      const origin = req.headers.origin;
      if (origin === mobile) {
        res.setHeader('Access-Control-Allow-Origin', mobile);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'POST');
      } else if (
        !origin ||
        ![`https://${req.headers.host}`, `http://${req.headers.host}`].includes(origin)
      )
        return answer(res, 403);
      if (req.method === 'OPTIONS') return answer(res, 204);
      if (req.method !== 'POST') return answer(res, 405);
      if (!key) return answer(res, 503);
      if (Number(req.headers['content-length']) > 512) return answer(res, 413);
      if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return answer(res, 415);
      let payload = '';
      try {
        for await (const chunk of req) {
          payload += chunk;
          if (payload.length > 512) return answer(res, 413);
        }
        payload = JSON.parse(payload);
      } catch {
        return answer(res, 400);
      }
      if (!known(payload?.from) || !known(payload?.to)) return answer(res, 400);
      const { from, to, via } = payload;
      if (
        (via !== undefined && !known(via)) ||
        new Set([String(from), String(to), String(via)]).size !== 3
      )
        return answer(res, 400);
      if (Date.now() > reset) {
        remaining = limit;
        reset = Date.now() + 60000;
      }
      if (!(remaining > 0)) return answer(res, 429);
      remaining--;
      try {
        const reply = await send('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask':
              'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
          },
          body: JSON.stringify({
            origin: waypoint(from),
            destination: waypoint(to),
            ...(via ? { intermediates: [waypoint(via)] } : {}),
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
            polylineQuality: 'HIGH_QUALITY',
            computeAlternativeRoutes: false,
            languageCode: 'en-IN',
            units: 'METRIC',
          }),
        });
        if (!reply.ok) return answer(res, 502);
        const first = (await reply.json()).routes?.[0];
        if (!first?.polyline?.encodedPolyline) return answer(res, 404);
        return answer(
          res,
          200,
          JSON.stringify({
            distanceMeters: first.distanceMeters,
            duration: first.duration,
            polyline: { encodedPolyline: first.polyline.encodedPolyline },
          }),
          'application/json',
        );
      } catch {
        return answer(res, 502);
      }
    }
    if (!['GET', 'HEAD'].includes(req.method)) return answer(res, 405);
    if (url === '/routing.js' && key)
      return answer(res, 200, 'window.RAASTA_ROUTING="/route";', 'text/javascript');
    const file = allowed.get(url === '/' ? '/index.html' : url);
    if (!file) return answer(res, 404);
    res.setHeader('Content-Type', types[file.split('.').pop()]);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(dir + file)
      .on('error', () => res.destroy())
      .pipe(res);
  };
}

export function app(options) {
  return http.createServer(createHandler(options));
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  app().listen(port, process.env.HOST || '0.0.0.0', () =>
    console.log('Raasta listening on port', port),
  );
}
