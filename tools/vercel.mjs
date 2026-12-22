import { buildSync } from 'esbuild';
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { securityHeaders } from '../server.mjs';

// Vercel Build Output API v3. Only public assets enter static/. The client
// learns a route path, never the value of the server environment variable.
const assets = [
  'index.html',
  'app.js',
  'app.webmanifest',
  'style.css',
  'dm.woff2',
  'italic.woff2',
  'serif.woff2',
  'india.bin',
  'routing.js',
  'sw.js',
  'icon.svg',
  ...[
    'coasts.webp',
    'food.webp',
    'ghats.webp',
    'icon192.png',
    'icon512.png',
    'posters.webp',
    'sights.webp',
    'snacks.webp',
    'specials.webp',
  ].map((f) => 'images/' + f),
];

export function buildVercel(output, connected) {
  const dest = join(output, 'static');
  fs.mkdirSync(join(dest, 'images'), { recursive: true });
  for (const name of assets) fs.copyFileSync(join('dist', name), join(dest, name));
  fs.copyFileSync('downloads/Raasta.apk', join(dest, 'Raasta.apk'));
  const routes = [
    {
      src: '/Raasta[.]apk',
      headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="Raasta.apk"',
        'Cache-Control': 'public, max-age=0, must-revalidate',
      },
      continue: true,
    },
    { src: '/(.*)', headers: securityHeaders, continue: true },
    { src: '/', dest: '/index.html' },
    { handle: 'filesystem' },
  ];
  fs.writeFileSync(join(output, 'config.json'), JSON.stringify({ version: 3, routes }));
  const visits = join(output, 'functions', 'visits.func');
  fs.mkdirSync(visits, { recursive: true });
  buildSync({
    stdin: {
      contents: "import handler from './visits.mjs'; module.exports = handler;",
      resolveDir: process.cwd(),
    },
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    bundle: true,
    outfile: join(visits, 'index.cjs'),
  });
  fs.writeFileSync(
    join(visits, '.vc-config.json'),
    JSON.stringify({
      runtime: 'nodejs22.x',
      handler: 'index.cjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      maxDuration: 10,
    }),
  );
  if (!connected) return;
  // Vercel passes the same raw Node request and response used by the local
  // server. Include only the town allowlist in the function's private dist/.
  const fn = join(output, 'functions', 'route.func');
  fs.mkdirSync(join(fn, 'dist'), { recursive: true });
  fs.copyFileSync('dist/route-points.json', join(fn, 'dist', 'route-points.json'));
  fs.copyFileSync('server.mjs', join(fn, 'server.mjs'));
  fs.writeFileSync(
    join(fn, 'index.mjs'),
    "import {createHandler} from './server.mjs';\nexport default createHandler();\n",
  );
  fs.writeFileSync(
    join(fn, '.vc-config.json'),
    JSON.stringify({
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      maxDuration: 15,
    }),
  );
  fs.writeFileSync(join(dest, 'routing.js'), 'window.RAASTA_ROUTING="/route";');
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const output = '.vercel/output';
  // A fresh bundle prevents an earlier connected deployment's function from
  // surviving a keyless rebuild. Preserve the CLI's sibling project settings.
  fs.mkdirSync('.vercel', { recursive: true });
  const staging = fs.mkdtempSync('.vercel/raasta-');
  buildVercel(staging, Boolean(process.env.GOOGLE_MAPS_API_KEY));
  if (fs.existsSync(output)) {
    const previous = fs.mkdtempSync('.cache/previous-vercel-');
    fs.renameSync(output, join(previous, 'output'));
  }
  fs.renameSync(staging, output);
}
