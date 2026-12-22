import notices from '../THIRD_PARTY_NOTICES.txt';
import data from '../.cache/guide.json';
import { icon as i } from './icons.js';
import { cities, norm, matches, guideFor, roadTime, artFor, artForSight } from './guide.js';
import {
  unpack,
  route,
  foodStops,
  viaIdeas,
  orderedStops,
  directions,
  googleRoute,
  distance,
} from './roads.js';
import { planner, connectForm, esc } from './planner.js';
import { drawRoute } from './map.js';

const $ = (selector, scope = document) => scope.querySelector(selector);
const all = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const main = $('main'),
  dialog = $('dialog'),
  topBar = $('header');
const places = cities(data);
const city = (name) => places.find((c) => c.name === name);
const find = (id) => places.find((p) => p.id === id);
const guides = data.guideNames.map(city).sort((a, b) => a.name.localeCompare(b.name));
const library = [...data.eats, ...data.sights];
const place = (id) => library.find((p) => p.id === id);
const brand = `<button class="brand" data-do="home" aria-label="Raasta home"><img src="icon.svg" alt="">Raasta</button>`;
const tabLabels = ['On the way', 'Where to eat', 'What to see'];
const storageKey = 'raasta-bookmarks-v1';
const external = (href, text, cls = 'text-btn', name = 'ArrowUpRight') =>
  `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${text} ${i(name, 17)}</a>`;
let saved = [];
const itineraries = new Map();
try {
  const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
  const keys = Array.isArray(raw) ? raw : raw?.keys;
  if (Array.isArray(keys))
    saved = keys.filter((x) => typeof x === 'string' && (place(x) || validTrip(x)));
  for (const key of saved.filter(validTrip)) {
    const stops = raw?.stops?.[key];
    if (Array.isArray(stops))
      itineraries.set(key, [...new Set(stops.filter((id) => place(id)?.dishes))].slice(0, 3));
  }
} catch {}
function validTrip(key) {
  const [t, a, b, v, extra] = key.split(':');
  return (
    t === 'trip' &&
    extra === undefined &&
    a !== b &&
    find(a) &&
    find(b) &&
    (v === undefined || (v !== a && v !== b && find(v)))
  );
}
const savedId = (from, to, via) => 'trip:' + from.id + ':' + to.id + (via ? ':' + via.id : '');
let state = { view: 'home' },
  notifyTimeout,
  lastFocus,
  graphPromise;
let pages = [state],
  cursor = 0;
// Local files and privacy-focused browsers may disallow the History API.
let useHistory = true;
try {
  history.replaceState({ cursor }, '');
} catch {
  useHistory = false;
}
function go(next) {
  if (dialog.open) dialog.close();
  state.scroll = window.scrollY;
  pages.splice(cursor + 1);
  pages.push(next);
  cursor++;
  if (useHistory)
    try {
      history.pushState({ cursor }, '');
    } catch {
      useHistory = false;
    }
  state = next;
  render();
}
window.onpopstate = (e) => {
  if (dialog.open) dialog.close();
  state.scroll = window.scrollY;
  cursor = e.state?.cursor || 0;
  if (!pages[cursor]) cursor = 0;
  state = pages[cursor];
  render(true);
};
function back() {
  if (cursor === 0) return;
  if (useHistory) history.back();
  else {
    state = pages[--cursor];
    render(true);
  }
}
function toast(message) {
  const box = $('.toast');
  box.textContent = message;
  box.classList.add('visible');
  clearTimeout(notifyTimeout);
  notifyTimeout = setTimeout(() => box.classList.remove('visible'), 3000);
}
function modal(body, cls = '') {
  lastFocus = document.activeElement;
  dialog.className = cls;
  dialog.innerHTML = `<button class="circle close-modal" data-do="close" aria-label="Close">${i('X', 21)}</button>${body}`;
  dialog.showModal();
  dialog.scrollTop = 0;
  document.body.classList.add('modal-open');
}
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  document.body.classList.remove('modal-open');
  dialog.innerHTML = '';
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
});
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)
      dialog.close();
  }
};
function heart(key, name, large = false) {
  const on = saved.includes(key);
  return `<button class="heart ${large ? 'btn outline' : 'circle'}${on ? ' saved' : ''}" data-do="save" data-key="${esc(key)}" data-name="${esc(name)}" aria-label="${on ? 'Unsave' : 'Save'} ${esc(name)}" aria-pressed="${on}">${i('Heart', large ? 19 : 18)}${large ? '<span>' + (on ? 'Saved' : 'Save') + '</span>' : ''}</button>`;
}
function persist() {
  try {
    if (saved.length)
      localStorage.setItem(
        storageKey,
        JSON.stringify({ keys: saved, stops: Object.fromEntries(itineraries) }),
      );
    else localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}
function toggle(key) {
  const on = !saved.includes(key);
  saved = on ? [key, ...saved] : saved.filter((k) => k !== key);
  if (!on) itineraries.delete(key);
  else if (state.view === 'trip' && key === savedId(state.a, state.b, state.via))
    itineraries.set(key, [...state.stops]);
  const persisted = persist();
  for (const btn of all('.heart')) {
    if (btn.dataset.key !== key) continue;
    btn.classList.toggle('saved', on);
    btn.setAttribute('aria-pressed', on);
    btn.setAttribute('aria-label', (on ? 'Unsave ' : 'Save ') + btn.dataset.name);
    if ($('span', btn)) $('span', btn).textContent = on ? 'Saved' : 'Save';
  }
  nav();
  if (state.view === 'saved') savedPage();
  toast(
    persisted
      ? on
        ? 'Saved on this device'
        : 'Removed from saved'
      : 'Storage is unavailable. Changes last for this session.',
  );
}
function nav() {
  const mode = state.view;
  topBar.innerHTML = `<div class="navbar wrap">${brand}
   <nav aria-label="Main navigation">
   ${[
     ['home', 'Plan a trip'],
     ['explore', 'Explore'],
     ['about', 'How it works'],
   ]
     .map(([act, title]) => {
       const on =
         mode === act ||
         (mode === 'trip' && act === 'home') ||
         (mode === 'guide' && act === 'explore');
       return `<button class="navlink${on ? ' active' : ''}" data-do="${act}" ${on ? 'aria-current="page"' : ''}>${title}</button>`;
     })
     .join('')}</nav>
   <div class="nav-actions">
    <a class="btn primary pill download-apk" href="https://places-and-plan.vercel.app/Raasta.apk" download="Raasta.apk" title="Raasta for Android 8+ · 13.4 MB">${i('Download', 17)} Download APK</a>
    <button class="btn outline pill ${mode === 'saved' ? 'selected' : ''}" data-do="saved" aria-label="Saved">${i('Heart', 18)} <span class="saved-label">Saved</span>${saved.length ? '<span class="counter">' + saved.length + '</span>' : ''}</button>
    <button class="circle" data-do="menu" aria-label="Menu">${i('Menu', 23)}</button>
   </div></div>`;
}
$('footer').innerHTML =
  `<div class="wrap row">${brand}<small>Roads © ${external('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors', 'osm')} · ODbL</small>
<div class="line"><button data-do="explore">Explore</button><button data-do="about">Sources & privacy</button></div></div>`;

// Count a document load once, outside the planner's render cycle.
if (location.origin === 'https://places-and-plan.vercel.app') {
  const count = document.createElement('small');
  count.className = 'visits';
  count.textContent = 'App + web visits · …';
  $('footer .row').before(count);
  fetch('/visits', {
    method: 'POST',
    headers: { 'X-Raasta-Visit': '1' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: globalThis.AbortSignal?.timeout?.(7000),
  })
    .then(async (response) => {
      const value = Number(await response.text());
      if (!response.ok || !Number.isSafeInteger(value) || value < 1) throw new Error();
      count.textContent = 'App + web visits · ' + value.toLocaleString('en-IN');
    })
    .catch(() => {
      count.textContent = 'App + web visits unavailable';
    });
}

function poster(n, cls = 'poster') {
  const pos = (n % 2 ? '100%' : '0') + ' ' + (n % 4 > 1 ? '100%' : '0');
  return `<span aria-hidden="true" class="${cls}${n >= 4 ? ' second' : ''}" style="--pos:${pos}"></span>`;
}
function metric(km, seconds, stops) {
  return `<span class="meta"><span>${i('Route', 16)} ${Math.round(km).toLocaleString('en-IN')} km</span><i></i>
 <span>${i('Clock3', 16)} ${roadTime(seconds)}</span>${stops != null ? `<i></i><span>${i('Utensils', 15)} ${stops} stop${stops === 1 ? '' : 's'}</span>` : ''}</span>`;
}
function tripCard(a, b, feature, via) {
  const name = esc(a.name) + ' to ' + esc(b.name);
  const image = feature || data.features.find((f) => f.to === b.name);
  return `<article class="trip-card">
  <button class="trip-main" aria-label="Plan ${name}" data-do="plan" data-a="${a.id}" data-b="${b.id}" data-via="${via?.id || ''}">
    ${image ? poster(image.poster) : '<span class="poster generic"></span>'}
    <span class="trip-info"><span class="trip-name">${esc(a.name)} ${i('ArrowRight', 21)} ${esc(b.name)}</span>
      ${via ? '<span class="meta">Via ' + esc(via.name) + '</span>' : feature ? metric(feature.km, feature.seconds, feature.stops) : '<span class="meta">Plan this trip ' + i('ChevronRight', 16) + '</span>'}
    </span>
  </button>${heart(savedId(a, b, via), a.name + ' to ' + b.name)}
 </article>`;
}
function home() {
  main.innerHTML = `<section class="hero" aria-label="India road trip planner"><div class="hero-art"></div>
  <div class="wrap hero-content"><div class="eyebrow">India by road</div>
  <h1><span>Road trips<svg class="rays" viewBox="0 0 55 55" fill="none" stroke="currentColor" stroke-width="4.4" stroke-linecap="round" aria-hidden="true"><path d="M7 23l6-17M21 31L40 12M28 44l20-5"/></svg></span><br><em>worth tasting.</em></h1>
  <p>Find great food along your route and local favourites when you arrive.</p>
 </div></section>
 <div class="wrap planner-space">${planner()}</div>
 <section class="wrap popular" aria-label="Popular road trips">
  <div class="section-title row"><h2>Popular road trips</h2>
   <div class="controls"><button class="circle" aria-label="Previous trips" data-do="prev">${i('ChevronLeft', 21)}</button>
   <button class="circle" aria-label="Next trips" data-do="next">${i('ChevronRight', 21)}</button></div>
  </div>
  <div class="carousel">${data.features.map((f) => tripCard(city(f.from), city(f.to), f)).join('')}</div>
 </section>
 <div class="source-strip wrap"><div class="line">${i('BookOpen', 22)}<p>Hand-picked from TasteAtlas, Condé Nast Traveller India and local tourism boards.</p></div>
 <button class="text-btn" data-do="about">Our sources ${i('ArrowRight', 18)}</button></div>`;
  connectForm($('.planner'), places, plan, state.a, state.b);
  const carousel = $('.carousel');
  carousel.scrollLeft = state.left || 0;
  const update = () => {
    if (!carousel.isConnected) {
      observer?.disconnect();
      return;
    }
    state.left = carousel.scrollLeft;
    $('[data-do=prev]').disabled = state.left < 2;
    $('[data-do=next]').disabled = state.left + carousel.clientWidth >= carousel.scrollWidth - 3;
  };
  carousel.onscroll = update;
  const observer = new ResizeObserver(update);
  observer.observe(carousel);
  update();
}
function about() {
  const google = Boolean(window.RAASTA_ROUTING);
  modal(`<div class="modal-body"><div class="label">About Raasta</div><h2 id="modal-title">How it works</h2>
 <div class="explainer"><h3>${i('Route')} Choose your drive</h3>
 <p>Start with two Indian towns or type a route like “Delhi to Jaipur”. The guide symbol marks destinations with both places to eat and things to see.</p>
 <p>${google ? 'Google Maps is connected. We send the coordinates of the towns you choose to Google through the route server for a driving route. If it is unavailable, we use the offline planner.' : 'This edition calculates driving routes on your device using OpenStreetMap. It works without a Google Maps key. Use “Open in Google Maps” for live directions.'}</p>
 <p>Distances and times are estimates between city centres. Offline routes use major roads and typical speeds, without traffic, closures, turn restrictions or road access updates.</p></div>
 <div class="explainer"><h3>${i('Utensils')} Follow the food</h3>
 <p>Stops appear in driving order. The distance from your route is a straight-line estimate, sometimes to the locality. Service roads and expressway exits may make the drive longer. Check opening hours and the right exit before setting out.</p></div>
 <div class="explainer"><h3>${i('BookOpen')} Read the sources</h3>
 <p>Restaurant picks and dishes come from ${external('https://www.tasteatlas.com/india/restaurants', 'TasteAtlas', 'intext')}, ${external('https://www.cntraveller.in/', 'Condé Nast Traveller India', 'intext')}, ${external('https://www.incredibleindia.gov.in/', 'Incredible India', 'intext')}, state tourism guides and selected venues’ own sites. For sights, we use ${external('https://whc.unesco.org/en/statesparties/in', 'UNESCO', 'intext')}, tourism departments and the places themselves. Open any entry for its source.</p>
 <p>The December 2026 edition covers ${guides.length} destinations with food and sights. Across India, it has ${data.eats.length} food stops and ${data.sights.length} sights. Coverage varies by route. Illustrations represent food and sight categories. Menus and access can change.</p></div>
 <div class="explainer"><h3>${i('ShieldCheck')} Your trip is yours</h3>
 <p>No sign-in, GPS, AI or search history. The live website and Android app count online opens together. Raasta stores only the total, without visitor IDs or trip details. Only bookmarked places and saved trips, including changes to their food stops, are stored on this device. You can clear them in Saved. The app also caches its own files for offline use.</p>
 <p>Links open external sites with their own privacy practices. Opening Google Maps shares your chosen places with Google. ${external('https://policies.google.com/privacy', 'Google Privacy Policy', 'intext')} · ${external('https://maps.google.com/help/terms_maps/', 'Google Maps terms', 'intext')}</p></div>
 <p class="small">Offline roads © ${external('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors', 'intext')} (ODbL), via Geofabrik. ${external('https://opendatacommons.org/licenses/odbl/1-0/', 'Licence', 'intext')}</p>
 <details class="notices"><summary>Credits and licences</summary><pre>${esc(notices)}</pre></details>
 </div>`);
}
function menu() {
  modal(
    `<div class="modal-body"><h2 id="modal-title">Raasta</h2><nav class="phone-menu">${[
      ['home', 'Route', 'Plan a trip'],
      ['explore', 'Compass', 'Explore'],
      ['saved', 'Heart', 'Saved'],
      ['about', 'BookOpen', 'How it works'],
    ]
      .map(
        ([key, ic, name]) =>
          `<button class="row" data-do="${key}"><span class="line">${i(ic)}${name}</span>${i('ChevronRight')}</button>`,
      )
      .join('')}</nav></div>`,
    'phone-pop',
  );
}

async function getGraph() {
  if (!graphPromise)
    graphPromise = (async () => {
      if (window.RAASTA_BYTES) {
        const raw = atob(window.RAASTA_BYTES);
        const bytes = new Uint8Array(raw.length);
        for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
        return unpack(bytes);
      }
      const result = await fetch('india.bin');
      if (!result.ok) throw Error('No road file');
      return unpack(new Uint8Array(await result.arrayBuffer()));
    })().catch((e) => {
      graphPromise = null;
      throw e;
    });
  return graphPromise;
}
function viaPicker() {
  const { a, b, via } = state;
  const allowed = (p) => p && p.node !== a.node && p.node !== b.node && p.node !== via?.node;
  const options = state.ideas;
  modal(`<div class="modal-body via-picker"><div class="label">Route options</div><h2 id="modal-title">Drive via a town</h2>
 <p>Plan a new route through a town centre, with room for two food stops. ${state.stops.length ? 'Save the current trip first to keep its stops.' : ''}</p>
 <label class="search-field line">${i('Search', 20)}<input type="search" placeholder="Search towns and cities" aria-label="Intermediate town" autocomplete="off" spellcheck="false"></label>
 ${via ? ' <button class="text-btn reset-route" data-do="via-reset">' + i('X', 16) + ' Remove ' + esc(via.name) + '</button>' : ''}
 <div class="via-options"></div></div>`);
  const input = $('.via-picker input'),
    box = $('.via-options');
  input.oninput = () => {
    const term = input.value.trim();
    const list = term
      ? matches(places, term, 10)
          .filter(allowed)
          .slice(0, 7)
          .map((town) => ({ town }))
      : options;
    box.innerHTML =
      (list.length && !term ? '<div class="caption">Try a route via</div>' : '') +
      (list
        .map(
          ({ town, food, off }) =>
            `<button class="row" data-do="via-town" data-key="${town.id}"><span>${esc(town.name)}
            <small>${esc(town.state)}${term ? '' : ' · ' + offsetLabel({ off }) + ' in a straight line'}</small>
            ${food ? '<small class="via-meal">' + esc(food.dishes[0]) + ' at ' + esc(food.name) + '</small>' : ''}</span>${i('ArrowRight', 18)}</button>`,
        )
        .join('') || (term ? '<p>Choose a different town from the start or destination.</p>' : ''));
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') $('button', box)?.click();
  };
  input.oninput();
  if (!options.length) input.focus();
}
function plan(a, b, via) {
  if (!a || !b || a.node === b.node) return toast('Choose two different cities');
  if (state.view === 'home') {
    state.a = a;
    state.b = b;
  }
  go({ view: 'trip', a, b, via, tab: 0, radius: 10, stops: [] });
}
async function calculate(s) {
  const { a, b } = s;
  main.innerHTML = `<div class="loading wrap center" role="status"><span class="wheel"></span> Finding your route…</div>`;
  let trip;
  if (window.RAASTA_ROUTING) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    try {
      const reply = await fetch(window.RAASTA_ROUTING, {
        method: 'POST',
        body: JSON.stringify({ from: a.pos, to: b.pos, via: s.via?.pos }),
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (reply.ok) trip = googleRoute(await reply.json());
    } catch {
      /* Retain all features offline. */
    } finally {
      clearTimeout(timer);
    }
  }
  if (!trip) {
    try {
      trip = route(await getGraph(), a, b, s.via);
    } catch {
      if (state === s)
        main.innerHTML = `<div class="wrap empty"><h2>We couldn’t load the route</h2><p>Check your connection or try a nearby city.</p><div class="center"><button class="btn outline" data-do="edit">Edit cities</button><button class="btn primary" data-do="retry">Try again</button></div></div>`;
      return;
    }
  }
  if (state !== s) return;
  s.trip = trip;
  s.food = foodStops(trip, a, b, data.eats);
  s.ideas = viaIdeas(trip, a, b, s.via, places, data);
  const previous = itineraries.get(savedId(a, b, s.via)) || [];
  s.stops = previous.filter((id) => s.food.some((p) => p.id === id)).slice(0, s.via ? 2 : 3);
  if (s.stops.length < previous.length) toast('Some saved stops are outside this route.');
  if (!s.food.some((p) => p.off <= 10) && s.food.length) s.radius = 25;
  result();
}
function photo(p, large = false) {
  const j = p.dishes ? artFor(p.dishes[0]) : artForSight(p.name);
  if (j == null) return `<span class="thumb center cat-food">${i('Soup', large ? 55 : 39)}</span>`;
  const sheet = ['food', 'snacks', 'specials', 'sights'][Math.floor(j / 16)];
  return `<span class="thumb dish ${sheet}" aria-hidden="true" style="--pos:${((j % 4) * 100) / 3}% ${(Math.floor((j % 16) / 4) * 100) / 3}%"></span>`;
}
function placeCard(p, onWay = false) {
  const chosen = state.stops?.includes(p.id);
  const title = esc(p.name);
  return `<article class="place-card${chosen ? ' picked' : ''}" id="item-${p.id}">
   ${onWay ? `<div class="progress"><span>${i('Milestone', 15)}${Math.round(p.along)} km in</span><span>${offsetLabel(p)}</span></div>` : ''}
   <div class="place-body">
     <button class="place-content" data-do="details" data-key="${p.id}">
      ${photo(p)}
      <span class="place-text">
       <span class="place-city">${esc(p.city)}<i></i>${esc(p.publisher)}</span>
       <span class="place-name">${title}</span>
       ${p.dishes ? `<span class="order"><b>Try</b> ${esc(p.dishes.join(' · '))}</span>` : `<span class="place-tip">${esc(p.note)}</span>`}
      </span>
     </button>
     ${heart(p.id, p.name)}
   </div>
   <div class="place-actions">
     <button class="text-btn" data-do="details" data-key="${p.id}">Details ${i('ChevronRight', 16)}</button>
     ${onWay ? addStop(p) : external(searchLink(p), 'View on Maps', 'text-btn')}
   </div>
 </article>`;
}
function offsetLabel(p) {
  return (
    (p.off < 1 ? 'Under 1' : Math.round(p.off)) +
    ' km from route' +
    (p.area ? ' · area estimate' : '')
  );
}
function addStop(p) {
  const selected = state.stops.includes(p.id);
  return `<button class="text-btn add${selected ? ' selected' : ''}" data-do="add" data-key="${p.id}" aria-pressed="${selected}">${i(selected ? 'Check' : 'Plus', 17)} ${selected ? 'Added' : 'Add stop'}</button>`;
}
function searchLink(p) {
  const query = [p.name, p.address || p.city, 'India'].join(', ');
  return 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: 1, query });
}
function details(id) {
  const stop = state.food?.find((p) => p.id === id);
  const p = stop || place(id);
  const isStop = stop && state.tab === 0;
  modal(`<div class="modal-body details">${photo(p, true)}<div class="label">${esc(p.city)} · ${p.dishes ? 'Food stop' : 'Place to visit'}</div>
 <h2 id="modal-title">${esc(p.name)}</h2>
 ${
   p.dishes
     ? `<div class="address line">${i('MapPin', 17)}${esc(p.address)}</div>
 <div class="orders"><h3>What to order</h3><div class="dish-list">${p.dishes.map((d) => `<span>${esc(d)}</span>`).join('')}</div></div>`
     : ''
 }
 ${p.note ? `<p>${esc(p.note)}</p>` : ''}
 ${p.area ? '<p class="detour">This location is approximate. Confirm the branch and entrance before driving.</p>' : ''}
 ${isStop ? `<p class="detour">${Math.round(stop.along)} km into the drive · ${offsetLabel(stop)}. Check the nearest exit. Driving distance may be longer.</p>` : ''}
 <div class="cite"><span class="caption">Source</span>${external(p.source, esc(p.publisher))}
 ${p.guide ? external(p.guide, 'Regional restaurant list', 'sub-link') : ''}
 ${p.menu ? external(p.menu, 'Official menu', 'sub-link') : ''}</div>
 <div class="detail-actions line">${external(searchLink(p), 'View on Maps', 'btn primary')} ${isStop ? addStop(stop) : ''} ${heart(id, p.name)}</div></div>`);
}
function guideSummary(b) {
  return `<button data-do="guide" data-key="${b.id}" class="guide-button"><span class="guide-inside"><span class="caption">${esc(b.state)}</span><span class="guide-name">${esc(b.name)}</span><span class="meta">${i('Utensils', 15)} ${guideFor(b, data.eats).length} to eat <i></i> ${i('Landmark', 16)} ${guideFor(b, data.sights).length} to see</span></span><span class="circle">${i('ArrowUpRight', 19)}</span></button>`;
}
function explore() {
  main.innerHTML = `<section class="wrap subpage">
 <div class="label">Destination guides</div>
 <div class="row sub-heading"><h1>Explore India</h1>
   <label class="search-field line">${i('Search', 20)}<input aria-label="Find a destination guide" placeholder="Search by city or state" type="search" autocomplete="off" value="${esc(state.query)}"></label>
 </div>
 <p class="muted">Discover what to eat and see in ${guides.length} destinations.</p>
 <div class="grid directories"></div></section>`;
  const input = $('.search-field input');
  input.oninput = () => {
    state.query = input.value;
    const hits = guides.filter((p) => p.terms.some((t) => t.includes(norm(state.query))));
    $('.directories').innerHTML =
      hits.map(guideSummary).join('') ||
      `<div class="empty"><h3>No matching guide yet</h3><p>You can still plan drives between ${places.length.toLocaleString('en-IN')} towns and cities.</p><button data-do="home" class="btn primary">Plan a trip</button></div>`;
  };
  input.oninput();
}
function savedPage() {
  const trips = saved.filter(validTrip),
    items = saved.map(place).filter(Boolean);
  main.innerHTML = `<section class="wrap subpage"><div class="label">Only on this device</div>
 <div class="row sub-heading"><h1>Saved</h1>${saved.length ? `<button data-do="clear" class="text-btn">${i('Trash2', 17)} Clear all</button>` : ''}</div>
 ${
   !saved.length
     ? `<div class="empty"><div class="big-icon center">${i('Heart', 36)}</div><h2>Save a little inspiration</h2>
 <p>Tap the heart on any trip or place to find it here later.</p><button class="btn primary" data-do="home">Plan a trip ${i('ArrowRight')}</button></div>`
     : ''
 }
 ${
   trips.length
     ? `<h2 class="sub-title">Road trips</h2><div class="grid">${trips
         .map((k) => {
           const [, a, b, v] = k.split(':');
           const x = find(a),
             y = find(b);
           return tripCard(
             x,
             y,
             data.features.find((f) => f.from === x.name && f.to === y.name),
             find(v),
           );
         })
         .join('')}</div>`
     : ''
 }
 ${items.length ? `<h2 class="sub-title">Places</h2><div class="grid two">${items.map((p) => placeCard(p)).join('')}</div>` : ''}</section>`;
}
function result() {
  const { a, b, trip, tab } = state;
  const road = Boolean(a);
  const title = road ? `${esc(a.name)} ${i('ArrowRight', 38)} ${esc(b.name)}` : esc(b.name);
  main.innerHTML = `<section class="wrap result">
 <div class="row back-row"><button class="text-btn" data-do="${road ? 'edit' : 'back'}">${i('ArrowLeft', 18)} ${road ? 'Edit route' : 'Back'}</button>
 ${road ? heart(savedId(a, b, state.via), a.name + ' to ' + b.name, true) : `<button data-do="use-guide" class="btn primary">Plan a trip here ${i('ArrowRight', 17)}</button>`}</div>
 <div class="result-heading"><h1>${title}</h1>
 ${road ? metric(trip.km, trip.seconds) : `<span class="muted">${esc(b.state)}, India</span>`}
 </div>
 ${
   road
     ? `<div class="route-options"><p class="route-source">${trip.google ? 'Route from <b>Google Maps</b>' : (window.RAASTA_ROUTING ? 'Google Maps unavailable · ' : '') + 'Offline estimate · OpenStreetMap · No live traffic'}</p>
 <button class="text-btn" data-do="choose-via">${i(state.via ? 'Route' : 'Plus', 16)} ${state.via ? 'Via ' + esc(state.via.name) : 'Go via a town'} ${i('ChevronDown', 15)}</button></div>`
     : ''
 }
 <div class="result-layout">
   <aside id="overview"></aside><div class="guide-content"><div class="tabs" aria-label="Trip sections"></div><div id="list"></div></div>
 </div></section>`;
  updateList();
}
function overview() {
  const { a, b, trip, stops } = state;
  const panel = $('#overview');
  const art = data.features.find((f) => f.to === b.name);
  const image = art
    ? poster(art.poster, 'destination-art')
    : '<div class="destination-art generic"></div>';
  if (!a) {
    panel.innerHTML = `<div class="summary">${image}<div class="summary-body"><h3>${esc(b.name)}</h3>
   <p>Local dishes, places to eat and sights to make time for.</p><button class="text-btn" data-do="use-guide">Drive here ${i('ArrowRight', 18)}</button></div></div>`;
    return;
  }
  const chosen = orderedStops(
    trip,
    state.food.filter((p) => stops.includes(p.id)),
    state.via,
  );
  panel.innerHTML = `<div class="summary">
  ${trip.google ? image : '<div id="map"></div>'}
  <div class="summary-body">
    <div class="row"><h3>Your drive</h3><span class="caption">${chosen.length}/3 stops</span></div>
    <ol class="itinerary"><li>${esc(a.name)}</li>
      ${chosen.map((p) => (p.viaTown ? `<li class="via town">${esc(p.name)} <button class="center" aria-label="Remove ${esc(p.name)}" data-do="via-reset">${i('X', 15)}</button></li>` : `<li class="via">${esc(p.name)} <button class="center" aria-label="Remove ${esc(p.name)}" data-do="add" data-key="${p.id}">${i('X', 15)}</button></li>`)).join('')}
      <li>${esc(b.name)}</li></ol>
    ${external(directions(a, b, chosen), 'Open in Google Maps', 'btn primary')}
    <p class="small">${chosen.length ? 'Google Maps will recalculate the drive with your stops. Times above exclude detours.' : 'Add up to three food stops to take with you into Google Maps.'}</p>
  </div></div>`;
  if (!trip.google) {
    const map = $('#map');
    getGraph().then((graph) => {
      if (map.isConnected) drawRoute(map, graph, trip, a, b, chosen);
    });
  }
}
function emptyRoad(b, food, radius, destinationFood, ideas) {
  const intro = `<div class="empty"><div class="big-icon center">${i('Coffee', 32)}</div><h3>No listed stops within ${radius} km</h3>`;
  if (food.length)
    return (
      intro +
      '<p>Widen the search to include more of our picks.</p><button data-do="widen" class="btn outline">Search within 25 km</button></div>'
    );
  const suggestion = ideas.find((p) => p.food);
  const alternative = suggestion
    ? `<p>For ${esc(suggestion.food.dishes[0])} at ${esc(suggestion.food.name)}, try driving via ${esc(suggestion.town.name)}. This can add time to your drive.</p>
       <button data-do="choose-via" class="btn outline">Explore route options ${i('Route', 17)}</button>`
    : '<p>We haven’t found a sourced recommendation on this stretch yet.</p>';
  return (
    intro +
    alternative +
    `<button class="text-btn destination-link" data-do="tab" data-n="1">${destinationFood ? 'See food in ' + esc(b.name) : 'Browse nearby guides'} ${i('ArrowRight', 17)}</button></div>`
  );
}
function updateList() {
  const { a, b, food, radius, tab } = state;
  const stops = food?.filter((p) => p.off <= radius || state.stops.includes(p.id)) || [];
  const groups = [stops, guideFor(b, data.eats), guideFor(b, data.sights)];
  $('.tabs').innerHTML = tabLabels
    .map((t, k) =>
      !k && !a
        ? ''
        : `<button data-do="tab" data-n="${k}" class="${tab === k ? 'current' : ''}" aria-pressed="${tab === k}">${t} <small>${groups[k].length}</small></button>`,
    )
    .join('');
  const nearby = guides
    .filter((g) => g !== b)
    .map((g) => ({ g, d: distance(b.pos, g.pos) }))
    .sort((u, v) => u.d - v.d);
  const group = groups[tab];
  const nothing =
    tab === 0
      ? emptyRoad(b, food, radius, groups[1].length, state.ideas)
      : `<div class="empty"><h3>We haven’t covered ${esc(b.name)} yet</h3><p>We only list places with a source. The closest complete guides are below.</p>
 ${nearby
   .slice(0, 3)
   .map(
     ({ g, d }) =>
       `<button data-do="guide" data-key="${g.id}" class="nearby row">${esc(g.name)}<small>${Math.round(d)} km away · straight line</small>${i('ChevronRight', 17)}</button>`,
   )
   .join('')}</div>`;
  $('#list').innerHTML = `<div class="list-intro"><div class="row">
 <h2>${tab === 0 ? 'Food stops' : (tab === 1 ? 'Eat in ' : 'Explore ') + esc(b.name)}</h2>
 ${tab === 0 ? `<label class="radius">${i('SlidersHorizontal', 16)} Within ${radius} km ${i('ChevronDown', 15)}<select aria-label="Distance from route">${[5, 10, 25].map((n) => `<option value="${n}" ${radius === n ? 'selected' : ''}>Within ${n} km</option>`).join('')}</select></label>` : ''}</div>
 ${tab === 0 && group.length ? '<p>In driving order. Distances from the route are straight-line estimates. Detours can be longer.</p>' : ''}</div>
 <div class="places-list">${group.length ? group.map((p) => placeCard(p, tab === 0)).join('') : nothing}</div>
 ${group.length ? '<p class="small disclaimer">Check opening hours, menus and access before visiting. Illustrations represent food and sight categories.</p>' : ''}`;
  if ($('.radius select'))
    $('.radius select').onchange = (e) => {
      state.radius = Number(e.target.value);
      updateList();
    };
  overview();
}
function render(back = false) {
  nav();
  main.focus({ preventScroll: true });
  switch (state.view) {
    case 'home':
      home();
      break;
    case 'explore':
      explore();
      break;
    case 'saved':
      savedPage();
      break;
    case 'guide':
      result();
      break;
    case 'trip':
      if (state.trip) result();
      else calculate(state);
      break;
  }
  window.scrollTo(0, back ? state.scroll || 0 : 0);
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (!el) return;
  const { do: action, key, n, a, b } = el.dataset;
  if (dialog.open && action !== 'save') dialog.close();
  switch (action) {
    case 'menu':
      menu();
      break;
    case 'home':
    case 'saved':
    case 'explore':
      go({ view: action });
      break;
    case 'plan':
      plan(find(a), find(b), find(el.dataset.via));
      break;
    case 'choose-via':
      viaPicker();
      break;
    case 'via-town':
      plan(state.a, state.b, find(key));
      break;
    case 'via-reset':
      plan(state.a, state.b);
      break;
    case 'edit':
      go({ view: 'home', a: state.a, b: state.b });
      break;
    case 'retry':
      calculate(state);
      break;
    case 'back':
      back();
      break;
    case 'use-guide':
      go({ view: 'home', b: state.b });
      $('#from').focus();
      break;
    case 'about':
      about();
      break;
    case 'guide':
      go({ view: 'guide', b: find(key), tab: 1 });
      break;
    case 'save':
      toggle(key);
      break;
    case 'details':
      details(key);
      break;
    case 'tab':
      state.tab = Number(n);
      updateList();
      break;
    case 'widen':
      state.radius = 25;
      updateList();
      break;
    case 'add': {
      const list = state.stops;
      if (list.includes(key)) list.splice(list.indexOf(key), 1);
      else if (list.length >= (state.via ? 2 : 3)) {
        toast('Remove a stop before adding another.');
        break;
      } else list.push(key);
      const tripKey = savedId(state.a, state.b, state.via);
      if (saved.includes(tripKey)) {
        itineraries.set(tripKey, [...list]);
        if (!persist()) toast('Storage is unavailable. Stops are kept for this session.');
      }
      updateList();
      toast(list.includes(key) ? 'Added to your Google Maps directions' : 'Stop removed');
      break;
    }
    case 'next':
    case 'prev': {
      const c = $('.carousel');
      const cards = all('.trip-card', c);
      c.scrollBy({
        left: (cards[1].offsetLeft - cards[0].offsetLeft) * (action === 'next' ? 1 : -1),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
      break;
    }
    case 'clear':
      modal(
        `<div class="modal-body"><h2 id="modal-title">Clear saved items?</h2><p>This removes all saved trips and places from this device.</p><div class="line"><button class="btn outline" data-do="close">Cancel</button><button class="btn orange" data-do="confirm-clear">Clear all</button></div></div>`,
      );
      break;
    case 'confirm-clear':
      saved = [];
      itineraries.clear();
      render();
      toast(persist() ? 'Saved items cleared' : 'Storage is unavailable');
      break;
  }
});
render();
if (
  !window.RAASTA_BYTES &&
  'serviceWorker' in navigator &&
  /^https?:$/.test(location.protocol) &&
  location.hostname !== 'appassets.androidplatform.net'
)
  navigator.serviceWorker.register('./sw.js').catch(() => {});
