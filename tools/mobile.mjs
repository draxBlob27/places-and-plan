// Compile the reviewed catalogue, aliases, icons and city metadata for native
// Android. Nothing in this step needs the network or the server's API key.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { icon } from '../web/icons.js';
import { artFor, artForSight, cities } from '../web/guide.js';

const root = process.argv[2];
if (!root?.startsWith('.cache/android-')) throw Error('Expected a private build directory');
const dir = root + '/assets/';
fs.mkdirSync(dir + 'icons', { recursive: true });
fs.cpSync('android/fonts', dir + 'fonts', { recursive: true });
fs.copyFileSync('catalog/india.bin', dir + 'india.bin');
fs.copyFileSync('THIRD_PARTY_NOTICES.txt', dir + 'notices.txt');
for (const name of ['ghats', 'posters', 'coasts', 'food', 'snacks', 'specials', 'sights'])
  fs.copyFileSync('web/images/' + name + '.webp', dir + name + '.webp');
const catalogue = JSON.parse(fs.readFileSync('.cache/guide.json'));
function write(name, rows) {
  const text = rows
    .map((row) => row.map((v) => String(v ?? '').replace(/[\n\t\r]/g, ' ')).join('\t'))
    .join('\n');
  fs.writeFileSync(dir + name + '.tsv', text + '\n');
}
const towns = cities(catalogue);
write(
  'towns',
  towns.map((t) => [t.id, t.name, t.state, ...t.pos, t.node, +t.large, +t.primary, +t.full, ...t.terms]),
);
write(
  'places',
  [...catalogue.eats, ...catalogue.sights].map((p) => [
    p.id,
    p.name,
    p.city,
    p.address,
    p.dishes?.join('|'),
    ...(p.pos || [0, 0]),
    p.note,
    p.source,
    p.publisher,
    p.guide,
    p.area ? 1 : 0,
    p.dishes ? (artFor(p.dishes[0]) ?? -1) : artForSight(p.name),
    p.menu,
  ]),
);
write('alternatives', catalogue.alternatives);
write(
  'popular',
  catalogue.features.map((t) => [t.from, t.to, t.poster, t.km, t.seconds, t.stops]),
);
const host = process.env.RAASTA_ROUTE_ORIGIN || '';
if (host && (!host.startsWith('https://') || new URL(host).origin !== host))
  throw Error('Use an HTTPS origin');
fs.writeFileSync(dir + 'routing.txt', host ? host + '/route' : '');
function raster(name, text, width) {
  const bytes = new Resvg(text, { fitTo: { mode: 'width', value: width } }).render().asPng();
  fs.writeFileSync(dir + 'icons/' + name + '.png', bytes);
}
raster('brand', fs.readFileSync('web/icon.svg', 'utf8'), 200);
for (const name of [
  'Heart',
  'Menu',
  'MapPin',
  'CircleDot',
  'ArrowUpDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUpRight',
  'Route',
  'Clock3',
  'Utensils',
  'Landmark',
  'BookOpen',
  'X',
  'Check',
  'Plus',
  'Milestone',
  'SlidersHorizontal',
  'ChevronLeft',
  'ChevronRight',
  'ChevronDown',
  'Search',
  'Trash2',
  'Soup',
  'Trees',
  'Coffee',
  'Compass',
  'ShieldCheck',
  'Navigation',
  'Camera',
  'Map',
  'CarFront',
  'Share2',
]) {
  const svg = icon(name, 80)
    .replace('currentColor', '#143b31')
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  raster(name, svg, 88);
  if (name === 'Heart') raster('Saved', svg.replace('fill="none"', 'fill="#143b31"'), 88);
}
