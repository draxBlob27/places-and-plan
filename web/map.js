// Small route overview drawn from the same local OSM roads as the planner.
// Google results are always attributed and never plotted on this map.
export function drawRoute(element, graph, trip, from, to, selected) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 534;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Road overview from ' + from.name + ' to ' + to.name);
  element.append(canvas);
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const w = 450,
    h = 267;
  const xs = trip.points.map((p) => p[1]),
    ys = trip.points.map((p) => p[0]);
  for (const p of selected) {
    xs.push(p.pos[1]);
    ys.push(p.pos[0]);
  }
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const lat = (minY + maxY) / 2,
    lon = (minX + maxX) / 2;
  const cos = Math.cos((lat * Math.PI) / 180);
  const zoom = Math.min((w - 102) / ((maxX - minX) * cos || 0.001), (h - 86) / (maxY - minY || 0.001));
  const coords = (y, x) => [(x - lon) * zoom * cos + w / 2, (lat - y) * zoom + h / 2 + 5];
  ctx.fillStyle = '#e9edda';
  ctx.fillRect(0, 0, w, h);
  const { first, lat: ys5, lon: xs5, to: target, metres, seconds } = graph;
  const skip = zoom < 75 ? 55 : zoom < 140 ? 45 : 25;
  const boundX = ((w * 0.62) / (zoom * cos)) * 1e5,
    boundY = ((h * 0.75) / zoom) * 1e5;
  for (let layer = 0; layer < 2; layer++) {
    ctx.beginPath();
    for (let j = 0; j < xs5.length; j++) {
      if (Math.abs(ys5[j] - lat * 1e5) > boundY || Math.abs(xs5[j] - lon * 1e5) > boundX) continue;
      const [x, y] = coords(ys5[j] / 1e5, xs5[j] / 1e5);
      for (let e = first[j]; e < first[j + 1]; e++) {
        const speed = (metres[e] * 3.6) / seconds[e];
        if (speed < skip || Number(speed >= 65) !== layer) continue;
        const k = target[e];
        ctx.moveTo(x, y);
        ctx.lineTo(...coords(ys5[k] / 1e5, xs5[k] / 1e5));
      }
    }
    ctx.strokeStyle = layer ? '#d4d1b9' : '#fdfcf4';
    ctx.lineWidth = layer ? 2.8 : 1.65;
    ctx.stroke();
    if (layer) {
      ctx.strokeStyle = '#fff8e6';
      ctx.lineWidth = 1.55;
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const p of trip.points) ctx.lineTo(...coords(...p));
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#fffef4';
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#29664f';
  ctx.stroke();
  const ink = '#153c32';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function dot(x, y, color, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'white';
    ctx.stroke();
  }
  selected.forEach((p, index) => {
    const [x, y] = coords(...p.pos);
    dot(x, y, '#d54b1b', 12);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(String(index + 1), x, y);
  });
  for (const endpoint of [from, to]) {
    const [x, y] = coords(...endpoint.pos);
    dot(x, y, endpoint === from ? ink : '#e35325', 8);
    const label = endpoint.name;
    ctx.font = 'bold 16px "DM Sans", sans-serif';
    const width = Math.min(w - 12, ctx.measureText(label).width + 20);
    const l = Math.min(w - width - 6, Math.max(6, x - width / 2)),
      t = y > h / 2 ? y + 12 : y - 40;
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(l, t, width, 28, 7);
    else ctx.rect(l, t, width, 28);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(label, l + width / 2, t + 14, width - 10);
  }
  element.insertAdjacentHTML(
    'beforeend',
    '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
  );
}
