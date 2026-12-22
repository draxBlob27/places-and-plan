import fs from 'node:fs';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';

const dest = 'dist/';
const copy = (src, out) => fs.copyFileSync(src, dest + out);
fs.mkdirSync(dest + 'images', { recursive: true });
fs.mkdirSync('out', { recursive: true });
for (const f of ['index.html', 'style.css', 'icon.svg', 'app.webmanifest']) copy('web/' + f, f);
for (const f of fs.readdirSync('web/images')) copy('web/images/' + f, 'images/' + f);
copy('catalog/india.bin', 'india.bin');
// The route server accepts only the centre points published in this guide.
const issued = JSON.parse(fs.readFileSync('.cache/guide.json')).towns.map((t) => t.slice(2, 4));
fs.writeFileSync(dest + 'route-points.json', JSON.stringify(issued));
copy('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', 'dm.woff2');
for (const style of ['normal', 'italic']) {
  copy(
    'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-standard-' + style + '.woff2',
    style === 'normal' ? 'serif.woff2' : 'italic.woff2',
  );
}
// The web edition discovers live routing only on its own server. The
// standalone file and static hosts always use the offline planner.
fs.writeFileSync(dest + 'routing.js', 'window.RAASTA_ROUTING="";');
await build({
  entryPoints: ['web/app.js'],
  bundle: true,
  loader: { '.txt': 'text' },
  minify: true,
  target: 'chrome89',
  outfile: dest + 'app.js',
  legalComments: 'inline',
});
const sw = fs.readFileSync('web/sw.js', 'utf8');
const files = fs
  .readdirSync(dest, { recursive: true })
  .filter((f) => fs.statSync(dest + f).isFile() && f !== 'sw.js' && f !== 'route-points.json');
const hash = createHash('sha256').update(sw);
for (const f of files) hash.update(f).update(fs.readFileSync(dest + f));
fs.writeFileSync(
  dest + 'sw.js',
  sw
    .replace('BUILD_HASH', JSON.stringify(hash.digest('hex').slice(0, 14)))
    .replace('PRECACHE', JSON.stringify(['./', ...files])),
);

// A double-clickable edition for private file transfers and offline desktops.
const text = (path) => fs.readFileSync(dest + path, 'utf8');
const b64 = (path) => fs.readFileSync(dest + path, 'base64');
const uri = (f, mime) => 'data:' + mime + ';base64,' + b64(f);
const icon = uri('icon.svg', 'image/svg+xml');
const css = text('style.css').replace(
  /url\(\s*['"]?([\w./-]+)['"]?\s*\)/g,
  (_, f) => 'url(' + uri(f, f.endsWith('.woff2') ? 'font/woff2' : 'image/webp') + ')',
);
const js = text('app.js')
  .replaceAll('src="icon.svg"', 'src="' + icon + '"')
  .replace(/<\/script/gi, '<\\/script');
const inline = text('index.html')
  .replace('href="icon.svg"', 'href="' + icon + '"')
  .replace(/<link rel="apple-touch-icon".*?>/, '')
  .replace(/<link rel="manifest".*?>/, '')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + css + '</style>')
  .replace(/<script src=".*?<\/script>/g, '')
  .replace(
    '</body>',
    () =>
      '<script>window.RAASTA_BYTES="' +
      b64('india.bin') +
      '";window.RAASTA_ROUTING="";' +
      js +
      '</script></body>',
  );
fs.writeFileSync('out/Raasta.html', inline);
