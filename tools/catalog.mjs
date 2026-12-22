import fs from 'node:fs';
import assert from 'node:assert/strict';
import { unpack, route, foodStops, distance } from '../web/roads.js';

function rows(name) {
  return fs
    .readFileSync('catalog/' + name + '.tsv', 'utf8')
    .trimEnd()
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map((line) => line.split('\t').map((s) => s.trim()));
}
function sourceName(url, fallback) {
  const host = new URL(url).hostname;
  if (host === 'www.tasteatlas.com') return 'TasteAtlas';
  if (host === 'www.cntraveller.in') return 'Condé Nast Traveller India';
  if (host === 'www.incredibleindia.gov.in') return 'Incredible India';
  if (host === 'www.mptourism.com') return 'Madhya Pradesh Tourism';
  if (host === 'karnatakatourism.org') return 'Karnataka Tourism';
  if (host === 'www.maa-kamakhya.com') return 'Kamakhya Temple';
  if (host === 'maharashtratourism.gov.in') return 'Maharashtra Tourism';
  if (host === 'whc.unesco.org') return 'UNESCO World Heritage';
  if (host === 'www.keralatourism.org') return 'Kerala Tourism';
  if (host === 'chandigarhtourism.gov.in') return 'Chandigarh Tourism';
  if (host.endsWith('.nic.in') || host.endsWith('.gov.in')) return 'District tourism';
  return fallback || host.replace(/^www\./, '');
}
const slug = (str) =>
  str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
function eat([city, name, dishes, address, y, x, url, note, menu], atlas) {
  const source = atlas ? 'https://www.tasteatlas.com/' + url : url;
  if (menu) {
    const location = new URL(source);
    const official = new URL(menu);
    assert(
      !atlas && official.protocol === 'https:' && official.hostname === location.hostname,
      name,
    );
  }
  return {
    id: 'eat-' + slug(city + ' ' + name),
    city,
    name,
    dishes: dishes.split(' | '),
    address,
    pos: [+y, +x],
    source,
    publisher: sourceName(source, 'Restaurant website'),
    ...(atlas
      ? { guide: 'https://www.tasteatlas.com/' + note + '/restaurants' }
      : note
        ? { note }
        : {}),
    ...(menu ? { menu } : {}),
    area: !atlas && ((y.split('.')[1] || '').length < 4 || (x.split('.')[1] || '').length < 4),
  };
}
const eats = [
  ...rows('tasteatlas').map((r) => eat(r, true)),
  ...rows('field-notes').map((r) => eat(r, false)),
];
const sights = rows('sights').map(([city, name, note, source]) => ({
  id: 'see-' + slug(city + ' ' + name),
  city,
  name,
  note,
  source,
  publisher: sourceName(source),
}));
const ids = new Set();
for (const p of [...eats, ...sights]) {
  assert(!ids.has(p.id), 'Duplicate: ' + p.id);
  ids.add(p.id);
  assert(p.city && p.name && p.source.startsWith('https://'), p.name);
  if (p.dishes)
    assert(
      p.dishes.every(Boolean) &&
        p.address &&
        p.pos[0] > 6 &&
        p.pos[0] < 38 &&
        p.pos[1] > 66 &&
        p.pos[1] < 99,
      p.name,
    );
}
const graph = unpack(fs.readFileSync('catalog/india.bin'));
const towns = JSON.parse(fs.readFileSync('catalog/towns-compact.json'));
const rename = {
  Gurgaon: 'Gurugram',
  Bhubaneshwar: 'Bhubaneswar',
  Udhagamandalam: 'Ooty',
  Hubli: 'Hubballi',
  Sainagar: 'Shirdi',
  'Sohra (Cherrapunji)': 'Cherrapunji',
};
for (const t of towns) {
  t[0] = rename[t[0]] || t[0];
  if (t[0] === 'Bhiwadi') t[1] = 'Rajasthan';
}
// Put the Karjat on the Mumbai–Pune route before its namesake in Ahilyanagar.
const karjat = towns.findIndex((t) => t[0] === 'Karjat' && t[3] < 74);
if (karjat >= 0)
  towns.splice(
    towns.findIndex((t) => t[0] === 'Karjat'),
    0,
    ...towns.splice(karjat, 1),
  );
function addTown(name, state, y, x) {
  if (towns.some((t) => t[0] === name && t[1] === state)) return;
  let min = Infinity,
    node;
  for (let i = 0; i < graph.lat.length; i++) {
    const d = (graph.lat[i] / 1e5 - y) ** 2 + (graph.lon[i] / 1e5 - x) ** 2;
    if (d < min) {
      min = d;
      node = i;
    }
  }
  assert(min < 0.01, name);
  towns.push([name, state, y, x, node, 0]);
}
for (const [name, state, y, x] of rows('additional-towns')) addTown(name, state, +y, +x);
const choices = [
  'Delhi|Jaipur',
  'Mumbai|Goa',
  'Bengaluru|Mysuru',
  'Mumbai|Pune',
  'Delhi|Agra',
  'Delhi|Amritsar',
  'Chennai|Puducherry',
  'Kozhikode|Kochi',
];
const features = choices.map((s, poster) => {
  const [from, dest] = s.split('|').map((name) => {
    const t = towns.find((t) => t[0] === name);
    return { name, node: t[4], pos: t.slice(2, 4) };
  });
  const trip = route(graph, from, dest);
  const stops = foodStops(trip, from, dest, eats).filter((s) => s.off <= 10);
  assert(stops.length, 'No stops on ' + s);
  assert(
    eats.some((p) => p.city === dest.name) && sights.some((p) => p.city === dest.name),
    'Incomplete ' + s,
  );
  return {
    from: from.name,
    to: dest.name,
    poster,
    km: Math.round(trip.km),
    seconds: Math.round(trip.seconds),
    stops: stops.length,
  };
});
// Suggested alternatives are town centres, never claims about live traffic.
// These take priority over towns discovered from the shape of the route.
const alternatives = [
  ['Delhi', 'Jaipur', 'Behror', 'Neemrana', 'Sidhrawali'],
  ['Delhi', 'Amritsar', 'Murthal', 'Ludhiana', 'Jalandhar'],
  ['Delhi', 'Agra', 'Mathura', 'Vrindavan'],
  ['Delhi', 'Chandigarh', 'Murthal', 'Ambala'],
  ['Delhi', 'Rishikesh', 'Modinagar', 'Khatauli', 'Haridwar'],
  ['Delhi', 'Dehradun', 'Modinagar', 'Khatauli'],
  ['Delhi', 'Nainital', 'Hapur', 'Haldwani'],
  ['Delhi', 'Manali', 'Murthal', 'Chandigarh'],
  ['Mumbai', 'Goa', 'Kolhapur', 'Sawantwadi', 'Pune'],
  ['Mumbai', 'Pune', 'Lonavala', 'Kamshet', 'Karjat'],
  ['Mumbai', 'Ahmedabad', 'Surat', 'Vadodara'],
  ['Mumbai', 'Mahabaleshwar', 'Panchgani', 'Pune'],
  ['Bengaluru', 'Mysuru', 'Kanakapura', 'Maddur', 'Ramanagara'],
  ['Bengaluru', 'Madikeri', 'Mysuru', 'Hassan'],
  ['Bengaluru', 'Mangaluru', 'Hassan', 'Madikeri'],
  ['Bengaluru', 'Goa', 'Davanagere', 'Chitradurga', 'Dharwad'],
  ['Bengaluru', 'Chennai', 'Kolar', 'Vellore', 'Krishnagiri'],
  ['Bengaluru', 'Hyderabad', 'Anantapur', 'Kurnool'],
  ['Chennai', 'Puducherry', 'Mahabalipuram', 'Auroville'],
  ['Chennai', 'Madurai', 'Tiruchirappalli', 'Puducherry'],
  ['Kozhikode', 'Kochi', 'Thrissur', 'Ponnani'],
  ['Pune', 'Goa', 'Kolhapur', 'Sawantwadi'],
  ['Kolkata', 'Puri', 'Bhubaneswar', 'Cuttack'],
];
for (const list of alternatives)
  for (const name of list)
    assert(
      towns.some((t) => t[0] === name),
      'Missing ' + name,
    );
const guideNames = [...new Set(sights.map((p) => p.city))].filter((city) =>
  eats.some((p) => p.city === city),
);
for (const city of guideNames) {
  const t = towns.find((t) => t[0] === city);
  assert(t, city + ' missing');
  assert(
    eats.some((p) => p.city === city && distance(p.pos, t.slice(2)) < 40),
    'Mismatch: ' + city,
  );
}
fs.mkdirSync('.cache', { recursive: true });
fs.writeFileSync(
  '.cache/guide.json',
  JSON.stringify({ towns, eats, sights, features, guideNames, alternatives }),
);
console.log(
  towns.length,
  'places,',
  eats.length,
  'food stops,',
  sights.length,
  'sights,',
  guideNames.length,
  'complete guides',
);
