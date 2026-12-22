// Coordinate pairs are [latitude, longitude]. This is an intercity planner,
// not a turn-by-turn navigation engine. See DATA.md for the road model.
const rad = Math.PI / 180;
const kmPerDegree = 111.195;
export function distance([lat, lon], [y, x]) {
  return Math.hypot(lat - y, (lon - x) * Math.cos(((lat + y) * rad) / 2)) * kmPerDegree;
}

export function unpack(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 3)) !== 'RS1') throw Error('Invalid road file');
  let offset = 3;
  function number() {
    let n = 0;
    for (let bits = 0; bits < 32 && offset < bytes.length; bits += 7) {
      const c = bytes[offset++];
      n |= (c & 127) << bits;
      if (c < 128) return n;
    }
    throw Error('Truncated road file');
  }
  function delta() {
    const n = number();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }
  const n = number(),
    m = number();
  if (n < 1 || n > bytes.length || m < 1 || m > bytes.length) throw Error('Bad network size');
  const lat = new Int32Array(n),
    lon = new Int32Array(n),
    first = new Uint32Array(n + 1);
  const to = new Uint32Array(m),
    metres = new Uint32Array(m),
    seconds = new Uint32Array(m);
  let y = 0,
    x = 0,
    edge = 0;
  for (let i = 0; i < n; i++) {
    lat[i] = y += delta();
    lon[i] = x += delta();
    first[i] = edge;
    const stop = edge + number();
    for (; edge < stop; edge++) {
      to[edge] = i + delta();
      metres[edge] = number();
      seconds[edge] = number();
      if (to[edge] >= n || !metres[edge] || !seconds[edge]) throw Error('Bad road link');
    }
  }
  first[n] = edge;
  if (offset !== bytes.length || edge !== m) throw Error('Incomplete network');
  return { lat, lon, first, to, metres, seconds };
}

class Queue {
  ids = [];
  costs = [];
  push(id, cost) {
    let i = this.ids.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.costs[p] <= cost) break;
      this.ids[i] = this.ids[p];
      this.costs[i] = this.costs[p];
      i = p;
    }
    this.ids[i] = id;
    this.costs[i] = cost;
  }
  take() {
    const top = this.ids[0],
      id = this.ids.pop(),
      cost = this.costs.pop();
    if (!this.ids.length) return top;
    const n = this.ids.length;
    let i = 0;
    while (i * 2 + 1 < n) {
      let j = i * 2 + 1;
      if (j + 1 < n && this.costs[j + 1] < this.costs[j]) j++;
      if (this.costs[j] >= cost) break;
      this.ids[i] = this.ids[j];
      this.costs[i] = this.costs[j];
      i = j;
    }
    this.ids[i] = id;
    this.costs[i] = cost;
    return top;
  }
}

export function route(graph, from, dest, via) {
  if (!via) return leg(graph, from, dest);
  if (via.node === from.node || via.node === dest.node) throw Error('Repeated town');
  const a = leg(graph, from, via),
    b = leg(graph, via, dest);
  return {
    points: a.points.concat(b.points.slice(1)),
    progress: a.progress.concat(b.progress.slice(1).map((d) => d + a.km)),
    km: a.km + b.km,
    seconds: a.seconds + b.seconds,
    google: false,
  };
}

function leg(graph, from, dest) {
  const { lat, lon, first, to, metres, seconds } = graph;
  const start = from.node,
    end = dest.node;
  if (!Number.isInteger(start) || !Number.isInteger(end) || !first[start + 1] || !first[end + 1])
    throw Error('Unknown endpoint');
  const n = lat.length;
  const time = new Float64Array(n).fill(Infinity),
    prev = new Int32Array(n).fill(-1),
    km = new Float64Array(n);
  const final = new Uint8Array(n);
  const queue = new Queue();
  const point = (i) => [lat[i] / 1e5, lon[i] / 1e5];
  const connector = distance(from.pos, point(start));
  km[start] = connector;
  time[start] = connector * 144;
  queue.push(start, 0);
  // A* with a conservative longitudinal scale for Indian latitudes.
  while (queue.ids.length) {
    const u = queue.take();
    if (final[u]) continue;
    final[u] = 1;
    if (u === end) break;
    for (let e = first[u]; e < first[u + 1]; e++) {
      const v = to[e];
      if (final[v]) continue;
      const cost = time[u] + seconds[e] + (metres[e] < 220 ? 1 : 0);
      if (cost >= time[v]) continue;
      time[v] = cost;
      prev[v] = u;
      km[v] = km[u] + metres[e] / 1e3;
      const dx = (lon[v] - lon[end]) * 0.78,
        dy = lat[v] - lat[end];
      queue.push(v, cost + Math.sqrt(dx * dx + dy * dy) * 0.039);
    }
  }
  if (!final[end]) throw Error('No road connection');
  const points = [],
    progress = [];
  for (let i = end; i !== -1; i = prev[i]) {
    points.push(point(i));
    progress.push(km[i]);
  }
  points.push(from.pos);
  progress.push(0);
  points.reverse();
  progress.reverse();
  const finish = distance(point(end), dest.pos);
  const length = km[end] + finish;
  points.push(dest.pos);
  progress.push(length);
  // Allow briefly for entering/leaving towns. This is not live traffic.
  return {
    points,
    progress,
    km: length,
    seconds: time[end] + finish * 144 + Math.min(length * 42, 1200),
    google: false,
  };
}

export function decodePolyline(str) {
  let at = 0,
    y = 0,
    x = 0;
  const points = [];
  function read() {
    let total = 0;
    for (let i = 0; i <= 30 && at < str.length; i += 5) {
      const code = str.charCodeAt(at++) - 63;
      if (code < 0 || code > 63) break;
      total |= (code & 31) << i;
      if (code < 32) return total & 1 ? ~(total >> 1) : total >> 1;
    }
    throw Error('Invalid Google Maps route');
  }
  while (at < str.length) {
    y += read();
    x += read();
    if (Math.abs(y) > 9000000 || Math.abs(x) > 18000000) throw Error('Bad coordinates');
    points.push([y / 1e5, x / 1e5]);
  }
  return points;
}

export function googleRoute(data) {
  const points = decodePolyline(data.polyline.encodedPolyline);
  const km = data.distanceMeters / 1000,
    seconds = Number(data.duration.replace(/s$/, ''));
  if (
    points.length < 2 ||
    !Number.isFinite(km) ||
    !Number.isFinite(seconds) ||
    km <= 0 ||
    seconds <= 0
  )
    throw Error('Incomplete Google Maps route');
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const total = lengths[lengths.length - 1];
  if (total === 0) throw Error('Empty Google Maps route');
  return { points, progress: lengths.map((d) => (d * km) / total), km, seconds, google: true };
}

// Project onto segments, not the nearest vertex. The distance off the line is
// a lower bound and never presented as a driving detour.
export function projection({ points, progress }, [y, x]) {
  const scale = Math.cos(y * rad);
  let best = Infinity,
    along = 0,
    index = 0;
  let ax = (points[0][1] - x) * scale,
    ay = points[0][0] - y;
  for (let i = 1; i < points.length; i++) {
    const bx = (points[i][1] - x) * scale,
      by = points[i][0] - y;
    const dx = bx - ax,
      dy = by - ay;
    const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const d = (ax + dx * t) ** 2 + (ay + dy * t) ** 2;
    if (d < best) {
      best = d;
      along = progress[i - 1] + (progress[i] - progress[i - 1]) * t;
      index = i;
    }
    ax = bx;
    ay = by;
  }
  return { off: Math.sqrt(best) * kmPerDegree, along, index };
}

export function foodStops(trip, from, dest, restaurants) {
  const buffer = Math.min(7, trip.km * 0.12);
  return restaurants
    .filter(
      (p) =>
        (p.city !== dest.name || dest.primary === false) &&
        (p.city !== from.name || from.primary === false),
    )
    .map((p) => ({ ...p, ...projection(trip, p.pos) }))
    .filter((p) => p.off <= 25 && p.along >= buffer && p.along <= trip.km - buffer)
    .sort((a, b) => a.along - b.along);
}

// A suggested town is a route change, never a match on the current road.
// These hints use the catalogue and line geometry only. Selecting a town is
// the first action that can trigger a new routing request.
export function viaIdeas(trip, from, dest, via, towns, guide) {
  const byName = new Map(towns.filter((t) => t.primary).map((t) => [t.name, t]));
  const allowed = (town) =>
    town && town.node !== from.node && town.node !== dest.node && town.node !== via?.node;
  const venues = new Map();
  for (const food of guide.eats) {
    const town = byName.get(food.city);
    if (allowed(town) && !venues.has(town) && distance(town.pos, food.pos) <= 8)
      venues.set(town, food);
  }
  const describe = (town) => ({ town, food: venues.get(town), ...projection(trip, town.pos) });
  const preset = guide.alternatives.find(
    ([u, v]) =>
      from.primary &&
      dest.primary &&
      ((from.name === u && dest.name === v) || (from.name === v && dest.name === u)),
  );
  const picks = (preset?.slice(2) || []).map((name) => byName.get(name)).filter(allowed);
  if (picks.length) return picks.map(describe);
  const endMargin = Math.min(18, trip.km * 0.2);
  const range = Math.min(70, trip.km * 0.28);
  return [...venues.keys()]
    .map(describe)
    .filter((p) => p.off <= range && p.along >= endMargin && p.along <= trip.km - endMargin)
    .sort((u, v) => u.off - v.off)
    .slice(0, 3);
}

// Insert the requested town in route order, including when Google selects a
// different road from the offline planner. Maps supports 3 mobile waypoints.
export function orderedStops(trip, chosen, via) {
  if (!via) return chosen;
  return chosen
    .concat({ ...via, viaTown: true, ...projection(trip, via.pos) })
    .sort((a, b) => a.along - b.along);
}
export function directions(from, dest, stops = []) {
  const params = new URLSearchParams({
    api: '1',
    origin: from.pos.join(','),
    destination: dest.pos.join(','),
    travelmode: 'driving',
  });
  if (stops.length)
    params.set(
      'waypoints',
      stops
        .map((p) => (p.viaTown ? p.pos.join(',') : p.name + ', ' + p.address + ', India'))
        .join('|'),
    );
  return 'https://www.google.com/maps/dir/?' + params;
}
