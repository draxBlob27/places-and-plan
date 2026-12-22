import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cities, matches, guideFor, parseTrip, roadTime } from '../web/guide.js';
import {
  route,
  unpack,
  projection,
  foodStops,
  decodePolyline,
  googleRoute,
  orderedStops,
  viaIdeas,
  directions,
  distance,
} from '../web/roads.js';

const guide = JSON.parse(fs.readFileSync('.cache/guide.json'));
const places = cities(guide);
const city = (q) => matches(places, q)[0];
const encoded = fs.readFileSync('catalog/india.bin');
const graph = unpack(encoded);

test('endpoints are unique and connected to a real road, with aliases and regional names', () => {
  assert.equal(places.length, new Set(places.map((p) => p.id)).size);
  assert.ok(places.length > 4000);
  for (const p of places) {
    assert.ok(p.node >= 0 && p.node < graph.lat.length && p.name && p.state, p.name);
    assert.ok(distance([graph.lat[p.node] / 1e5, graph.lon[p.node] / 1e5], p.pos) < 12, p.name);
  }
  for (const [input, name] of [
    ['नई दिल्ली', 'Delhi'],
    ['Bangalore', 'Bengaluru'],
    ['mysore', 'Mysuru'],
    ['Bombay', 'Mumbai'],
    ['cochin', 'Kochi'],
    ['Pondicherry', 'Puducherry'],
    ['Panjim', 'Goa'],
    ['gurgaon', 'Gurugram'],
    ['baroda', 'Vadodara'],
    ['BLR', 'Bengaluru'],
    ['Bodh Gaya', 'Bodhgaya'],
    ['Vaishno Devi', 'Katra'],
    ['Periyar National Park', 'Thekkady'],
    ['Kaziranga National Park', 'Kaziranga'],
    ['Brindavan', 'Vrindavan'],
    ['Attari Border', 'Wagah'],
    ['Auli Ski Resort', 'Auli'],
    ['Ulundurpet', 'Ulundurpettai'],
  ]) {
    assert.equal(city(input).name, name);
  }
  assert.equal(matches(places, 'not-a-real-city').length, 0);
  assert.deepEqual(parseTrip('Bengaluru → Mysuru'), ['Bengaluru', 'Mysuru']);
  assert.deepEqual(parseTrip('New Delhi TO Jaipur'), ['New Delhi', 'Jaipur']);
  assert.equal(parseTrip('A to B to C'), null);
  assert.equal(parseTrip('Toronto'), null);
});
test('guides, dishes, sources and coordinates stay attached to the correct city', () => {
  assert.ok(guide.guideNames.length >= 50);
  const ids = new Set();
  for (const p of [...guide.eats, ...guide.sights]) {
    assert(!ids.has(p.id));
    ids.add(p.id);
    const link = new URL(p.source);
    assert.equal(link.protocol, 'https:');
    assert.ok(p.publisher && p.name && p.city);
    if (p.dishes) {
      assert.ok(p.dishes.length && p.dishes.every((s) => s.trim()) && p.address, p.name);
      if (p.guide) assert.match(p.guide, /^https:\/\/www\.tasteatlas\.com\/[\w-]+\/restaurants$/);
    } else assert.ok(p.note.length > 10, p.name);
  }
  for (const name of guide.guideNames) {
    const dest = city(name);
    assert.equal(dest.name, name);
    assert(dest.full);
    assert.ok(guideFor(dest, guide.eats).length, name);
    assert.ok(guideFor(dest, guide.sights).length, name);
  }
  const twin = places.find((p) => p.state === 'Uttarakhand' && p.name === 'Srinagar');
  assert.ok(twin && !twin.primary);
  assert.equal(guideFor(twin, guide.sights).length, 0);
});
test('every featured drive is computed from roads and has ordered, traceable food stops', () => {
  assert.ok(guide.features.length >= 8);
  for (const feature of guide.features) {
    const a = city(feature.from),
      b = city(feature.to);
    const leg = route(graph, a, b);
    assert.equal(leg.google, false);
    assert.equal(Math.round(leg.km), feature.km);
    assert.deepEqual(leg.points.at(0), a.pos);
    assert.deepEqual(leg.points.at(-1), b.pos);
    assert.equal(leg.progress.at(-1), leg.km);
    assert.ok(leg.points.length > 5 && leg.seconds > 0);
    assert.ok(leg.progress.every((v, j) => !j || v >= leg.progress[j - 1]));
    const food = foodStops(leg, a, b, guide.eats);
    assert.equal(food.filter((p) => p.off <= 10).length, feature.stops);
    assert.ok(
      food.length &&
        food.every(
          (p, j) =>
            p.city !== a.name &&
            p.city !== b.name &&
            p.off <= 25 &&
            (!j || p.along >= food[j - 1].along),
        ),
    );
  }
});
test('intercity and reverse drives cover several regions beyond the example cards', () => {
  for (const [from, to, min, max] of [
    ['Jaipur', 'Delhi', 225, 360],
    ['Chennai', 'Bengaluru', 270, 440],
    ['Hyderabad', 'Bengaluru', 500, 650],
    ['Kolkata', 'Bhubaneswar', 380, 570],
    ['Guwahati', 'Shillong', 70, 150],
    ['Leh', 'Kargil', 155, 280],
    ['Mangaluru', 'Kochi', 330, 540],
  ]) {
    const r = route(graph, city(from), city(to));
    assert.ok(r.km > min && r.km < max, from + ' to ' + to + ' ' + r.km);
    assert.ok(r.seconds / r.km > 30 && r.seconds / r.km < 300);
  }
  assert.equal(roadTime(7200), '2 hr');
  assert.equal(roadTime(7430), '2 hr 5 min');
});
test('project to the closest road segment, including repeated vertices and clamped ends', () => {
  const trip = {
    points: [
      [20, 76],
      [20, 76],
      [20, 77],
      [21, 77],
    ],
    progress: [0, 0, 120, 258],
  };
  const p = projection(trip, [20.05, 76.5]);
  assert.ok(Math.abs(p.along - 60) < 0.001);
  assert.ok(Math.abs(p.off - 5.56) < 0.01);
  assert.equal(projection(trip, [19, 75]).along, 0);
  assert.equal(projection(trip, [22, 78]).along, 258);
});
test('decoder validates Google polyline, distance, duration and malformed inputs', () => {
  const polyline = { encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' };
  const points = decodePolyline(polyline.encodedPolyline);
  assert.deepEqual(points, [
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ]);
  const g = googleRoute({ polyline, duration: '123.5s', distanceMeters: 456000 });
  assert.equal(g.seconds, 123.5);
  assert.equal(g.km, 456);
  assert.equal(g.google, true);
  assert.equal(g.progress.at(-1), 456);
  assert.throws(() => googleRoute({ polyline, duration: 'NaNs', distanceMeters: 1 }));
  assert.throws(() =>
    googleRoute({ polyline: { encodedPolyline: '????' }, duration: '12s', distanceMeters: 1 }),
  );
  assert.throws(() => decodePolyline('_p~~'));
  assert.throws(() => unpack(new Uint8Array()));
  assert.throws(() => unpack(encoded.subarray(0, encoded.length - 1)));
});
test('directions include coordinates, ordered escaped waypoints and no user identifiers', () => {
  const a = city('Mumbai'),
    b = city('Goa');
  const url = new URL(
    directions(a, b, [
      { name: 'Tea & Tiffin', address: 'Road #6' },
      { name: 'Chai', address: 'Near hill' },
    ]),
  );
  assert.equal(url.host, 'www.google.com');
  assert.equal(url.searchParams.get('origin'), a.pos.join(','));
  assert.equal(url.searchParams.get('destination'), b.pos.join(','));
  assert.equal(
    url.searchParams.get('waypoints'),
    'Tea & Tiffin, Road #6, India|Chai, Near hill, India',
  );
  assert.equal(url.searchParams.get('travelmode'), 'driving');
  assert.ok(!new URL(directions(a, b)).searchParams.has('waypoints'));
});

test('Delhi to Jaipur via Behror takes the food corridor, including route-ordered waypoints', () => {
  const a = city('Delhi'),
    b = city('Jaipur'),
    v = city('Behror');
  const drive = route(graph, a, b, v);
  assert.ok(drive.km > 240 && drive.km < 288);
  assert.ok(drive.points.includes(v.pos));
  assert.equal(drive.progress.at(-1), drive.km);
  assert.equal(drive.points.length, drive.progress.length);
  assert.ok(drive.progress.every((d, i) => !i || d >= drive.progress[i - 1]));
  const places = foodStops(drive, a, b, guide.eats).filter((p) => p.off < 10);
  const rao = places.find((p) => p.name === 'Old Rao Hotel');
  assert.ok(rao && rao.along > 45 && rao.along < 80);
  const chosen = orderedStops(drive, [rao], v);
  const url = new URL(directions(a, b, chosen));
  assert.equal(chosen.length, 2);
  assert.equal(chosen[1].name, 'Behror');
  assert.ok(url.searchParams.get('waypoints').endsWith('|' + v.pos.join(',')));
  assert.throws(() => route(graph, a, b, a));
});

test('highway branch pages and menu references are distinct on the road to Madurai', () => {
  const a = city('Chennai'),
    b = city('Madurai');
  const path = route(graph, a, b);
  const stops = foodStops(path, a, b, guide.eats).filter((p) => p.off <= 10);
  const branch = stops.find(
    (p) => p.city === 'Ulundurpettai' && p.name === 'Dindigul Thalappakatti',
  );
  assert.ok(stops.length >= 3 && branch);
  assert.match(branch.source, /store-locator.+ulundurpet/);
  assert.equal(branch.menu, 'https://thalappakatti.com/');
  assert.ok(branch.dishes.includes('Naidu mutton biryani'));
  assert.ok(new Set(guide.sights.map((p) => p.city)).size === guide.guideNames.length);
});

test('optional food towns are distinct from food matches on the original drive', () => {
  const a = city('Lucknow'),
    b = city('Varanasi'),
    via = city('Ayodhya');
  const direct = route(graph, a, b);
  const stops = foodStops(direct, a, b, guide.eats);
  const options = viaIdeas(direct, a, b, undefined, places, guide);
  const pick = options.find((p) => p.town === via);
  assert.ok(pick && pick.off > 25 && pick.off < 50 && pick.food.dishes.includes('Dahi jalebi'));
  assert.equal(
    stops.some((s) => s.id === pick.food.id),
    false,
  );
  const leg = route(graph, a, b, via);
  assert.ok(leg.seconds > direct.seconds);
  assert.ok(foodStops(leg, a, b, guide.eats).some((s) => s.id === pick.food.id && s.off < 10));
  assert.ok(!viaIdeas(leg, a, b, via, places, guide).some((p) => [a, b, via].includes(p.town)));
  const x = city('Delhi'),
    y = city('Jaipur');
  assert.deepEqual(
    viaIdeas(route(graph, x, y), x, y, null, places, guide).map((p) => p.town.name),
    ['Behror', 'Neemrana', 'Sidhrawali'],
  );
});

test('direct routes include recent food additions in driving order', () => {
  for (const [start, end, town, name] of [
    ['Delhi', 'Jaipur', 'Ferozepur Jhirka', 'Bikanervala'],
    ['Delhi', 'Vrindavan', 'Noida', 'Sagar Ratna'],
    ['Delhi', 'Chandigarh', 'Karnal', 'Karnal Haveli'],
    ['Hyderabad', 'Chennai', 'Nellore', 'Adyar Ananda Bhavan'],
    ['Coimbatore', 'Ooty', 'Mettupalayam', 'Adyar Ananda Bhavan'],
  ]) {
    const a = city(start),
      b = city(end);
    const matches = foodStops(route(graph, a, b), a, b, guide.eats);
    assert.ok(
      matches.some((p) => p.off <= 10 && p.city === town && p.name === name),
      start + ' to ' + end,
    );
  }
  const a = city('Chennai'),
    b = city('Madurai');
  const spots = foodStops(route(graph, a, b), a, b, guide.eats).filter((s) => s.off <= 10);
  assert.ok(new Set(spots.map((s) => s.name)).size >= 2);
  assert.ok(spots.every((p, i) => i === 0 || spots[i - 1].along <= p.along));
});
