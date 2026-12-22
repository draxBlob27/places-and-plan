import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { artFor, artForSight, cities, guideFor } from '../web/guide.js';

const data = JSON.parse(fs.readFileSync('.cache/guide.json'));
const places = cities(data);
const restaurants = new Set([
  'maddurtiffanys.com',
  'muruganidlishop.com',
  'www.brijwasi.com',
  'www.havelimurthal.com',
  'www.hotelhighwayking.com',
  'paakashala.com',
  'www.paradisefoodcourt.in',
  'thelazydog.in',
  'chotiwalarestaurant.com',
  'www.mapro.com',
  'www.cghearth.com',
  'thalappakatti.com',
  'aabsweets.com',
  'www.sagarratna.com',
  'karnalhaveli.com',
  'bikanervala.com',
]);
const guides = new Set([
  'www.mptourism.com',
  'www.cntraveller.in',
  'www.incredibleindia.gov.in',
  'www.tasteatlas.com',
]);
const attractions = new Set([
  'whc.unesco.org',
  'www.mehrangarh.org',
  'www.citypalacemuseum.org',
  'csmvs.in',
  'www.victoriamemorial-cal.org',
  'indianmuseumkolkata.org',
  'www.sriaurobindoashram.org',
  'auroville.org',
  'akshardham.com',
  'biharmuseum.org',
  'www.maa-kamakhya.com',
  'karnatakatourism.org',
]);
test('every recommendation has a reviewed publisher, a city match and a stable reference', () => {
  assert.ok(data.guideNames.length >= 133);
  assert.ok(data.sights.length >= 320);
  assert.ok(data.eats.length >= 380);
  for (const p of [...data.eats, ...data.sights]) {
    const url = new URL(p.source),
      host = url.hostname;
    assert.ok(!url.username && !url.password && !/utm_|fbclid/i.test(url.search));
    if (p.dishes) {
      assert.ok(guides.has(host) || restaurants.has(host), 'Review food source ' + host);
      assert.equal(p.publisher === 'Restaurant website', restaurants.has(host));
      const dish = artFor(p.dishes[0]);
      assert.ok(dish == null || (Number.isInteger(dish) && dish >= 0 && dish < 48));
      assert.equal(typeof p.area, 'boolean');
      if (p.menu) {
        const menu = new URL(p.menu);
        assert.equal(menu.origin, url.origin);
        assert.ok(restaurants.has(menu.hostname) && menu.protocol === 'https:');
      }
    } else {
      assert.ok(
        attractions.has(host) || /\.(nic|gov)\.in$/.test(host),
        'Review sight source ' + host,
      );
      const art = artForSight(p.name);
      assert.ok(art >= 48 && art < 64, p.name);
    }
    const city = places.find((c) => c.name === p.city && c.primary);
    assert.equal(guideFor(city, [p]).length, 1, p.name + ' matched to wrong city');
  }
});
test('each official or editorial source stays linked to its correct listing', () => {
  const list = (name) =>
    fs
      .readFileSync('catalog/' + name + '.tsv', 'utf8')
      .trimEnd()
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.split('\t'));
  for (const [file, collection, index] of [
    ['field-notes', data.eats, 6],
    ['sights', data.sights, 3],
    ['tasteatlas', data.eats, 6],
  ]) {
    for (const row of list(file)) {
      const entry = collection.find((p) => p.name === row[1].trim() && p.city === row[0]);
      assert.ok(entry, row[1]);
      assert.equal(
        entry.source,
        (file === 'tasteatlas' ? 'https://www.tasteatlas.com/' : '') + row[index],
      );
      if (file === 'field-notes') assert.equal(entry.menu, row[8] || undefined);
      if (file !== 'sights') assert.deepEqual(entry.dishes, row[2].split(' | '));
    }
  }
});
test('offline web file contains the guide, fonts, image sheets and no dynamic script dependencies', () => {
  const html = fs.readFileSync('out/Raasta.html', 'utf8');
  assert.ok(!/<(?:script src|link rel="stylesheet")/i.test(html));
  assert.ok(!/url\(\s*['"]?(?!data:)(?:images\/|[a-z]+\.woff2)/i.test(html));
  assert.ok(html.includes('data:image/webp;base64,') && html.includes('data:font/woff2;base64,'));
  assert.ok(html.includes('SIL OPEN FONT LICENSE') && html.includes('OpenStreetMap contributors'));
  assert.ok(html.includes('window.RAASTA_ROUTING="";'));
  assert.ok(
    html.includes('window.RAASTA_BYTES="' + fs.readFileSync('catalog/india.bin', 'base64') + '"'),
  );
});

test('published coverage and precision totals match the reviewed files', () => {
  const docs = fs.readFileSync('DATA.md', 'utf8');
  const readme = fs.readFileSync('README.md', 'utf8');
  const all = [...data.eats, ...data.sights];
  const areaCount = data.eats.filter((p) => p.area).length;
  for (const term of [
    data.towns.length.toLocaleString('en-IN') + ' searchable',
    data.eats.length + ' food',
    data.sights.length + ' sights',
    data.guideNames.length + ' destinations',
  ]) {
    assert.ok(docs.includes(term) && readme.includes(term), 'Update coverage notes for ' + term);
  }
  for (const term of [
    all.length + ' recommendations',
    new Set(all.map((p) => p.source)).size + ' distinct',
    new Set(data.eats.map((p) => p.city)).size + ' localities',
    data.eats.flatMap((p) => p.dishes).length + ' dish or drink suggestions',
    areaCount + ' entries as area estimates',
    data.eats.length - areaCount + ' have venue-level map points',
    data.alternatives.length + ' popular pairs',
  ])
    assert.ok(docs.includes(term), 'Update DATA.md for ' + term);
});
