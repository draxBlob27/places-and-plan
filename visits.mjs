import Redis from 'ioredis';

let client;
async function increment() {
  const url = process.env.REDIS_URL || process.env.KV_URL;
  if (!url || process.env.VERCEL_ENV !== 'production') throw new Error('Unavailable');
  if (!client || client.status === 'end') {
    client = new Redis(url, {
      connectTimeout: 2500,
      commandTimeout: 4000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
      autoResendUnfulfilledCommands: false,
    });
    // Never print connection details or incoming requests.
    client.on('error', () => {});
  }
  return client.incr('raasta:visits:v1');
}

export function counter(add = increment) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      res.writeHead(405).end();
      return;
    }
    // Custom header prevents simple cross-site form submissions. Native
    // Android requests have no Origin. No CORS permissions are granted.
    if (
      req.headers['x-raasta-visit'] !== '1' ||
      (req.headers.origin && req.headers.origin !== 'https://' + req.headers.host) ||
      req.headers['transfer-encoding'] ||
      Number(req.headers['content-length'] || 0) !== 0
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      const total = await add();
      res.end(String(total));
    } catch {
      res.writeHead(503).end();
    }
  };
}

export default counter();
