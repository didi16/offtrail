// Multi-day trip map: every day's recorded route in its own colour, with a day list to highlight one.
// Markup: <div class="trip-map" data-trip="/tracks/<trip>.json"></div>  (data from scripts/trip_from_strava.py)

interface Day { day: number; title: string; anchor?: string; color: string; date: string; strava: number; km: number; dplus: number; time: string; route: [number, number][] }
interface Trip { name: string; days: Day[]; total: { km: number; dplus: number; days: number } }

const fmt = (n: number) => n.toLocaleString('en-GB');
const el = (tag: string, cls: string, html = '') => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });

async function build(root: HTMLElement) {
  const trip: Trip = await (await fetch(root.dataset.trip!)).json();
  const L = (await import('leaflet')).default;
  await import('leaflet/dist/leaflet.css');

  root.innerHTML = '';
  const head = el('div', 'tm-head', `<p class="tm-title">${trip.name}</p><p class="tm-total">${fmt(trip.total.km)} km · ${fmt(trip.total.dplus)} m D+ · ${trip.total.days} days</p>`);
  const mapBox = el('div', 'tm-map');
  const list = el('ol', 'tm-days');
  const hint = el('p', 'tm-hint', 'Tap a day to see it on the map.');
  root.append(head, mapBox, hint, list);

  const touch = matchMedia('(hover: none)').matches;
  const map = L.map(mapBox, { scrollWheelZoom: false, dragging: !touch, tapHold: false, zoomSnap: 0.25 });
  L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: 'Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
  }).addTo(map);

  const lines = trip.days.map((d) => {
    const casing = L.polyline(d.route, { color: '#fff', weight: 7, opacity: 0.85 }).addTo(map);
    const line = L.polyline(d.route, { color: d.color, weight: 4.5 }).addTo(map);
    line.bindTooltip(`Day ${d.day}: ${d.title}`, { sticky: true });
    line.on('click', () => select(d.day - 1));
    return { casing, line };
  });
  // Numbered markers where each day starts; a flag where the loop closes.
  trip.days.forEach((d) => {
    L.marker(d.route[0], { icon: L.divIcon({ className: 'tm-pin', html: `<span style="background:${d.color}">${d.day}</span>`, iconSize: [24, 24] }), title: `Day ${d.day} starts here` })
      .addTo(map).on('click', () => select(d.day - 1));
  });
  const last = trip.days.at(-1)!;
  L.marker(last.route.at(-1)!, { icon: L.divIcon({ className: 'tm-pin tm-finish', html: '<span>🏁</span>', iconSize: [24, 24] }), title: 'Finish' }).addTo(map);

  const all = L.featureGroup(lines.map((l) => l.line));
  const fitAll = () => map.fitBounds(all.getBounds(), { padding: [16, 16] });
  fitAll();

  const allBtn = el('li', 'tm-all', '<button type="button">All days</button>');
  list.append(allBtn);
  const items = trip.days.map((d, i) => {
    const li = el('li', 'tm-day', `
      <button type="button" style="--c:${d.color}">
        <span class="tm-n">${d.day}</span>
        <span class="tm-name">${d.title}</span>
        <span class="tm-stats">${d.km.toFixed(1)} km · ${fmt(d.dplus)} m D+ · ${d.time}</span>
      </button>`);
    li.querySelector('button')!.addEventListener('click', () => select(i));
    list.append(li);
    return li;
  });
  allBtn.querySelector('button')!.addEventListener('click', () => select(-1));

  let selected = -1;
  function select(i: number) {
    selected = i === selected ? -1 : i;
    lines.forEach(({ line, casing }, j) => {
      const on = selected < 0 || j === selected;
      line.setStyle({ opacity: on ? 1 : 0.25, weight: j === selected ? 6 : 4.5 });
      casing.setStyle({ opacity: on ? 0.85 : 0.2 });
      if (j === selected) { casing.bringToFront(); line.bringToFront(); }
    });
    items.forEach((li, j) => li.classList.toggle('active', j === selected));
    allBtn.classList.toggle('active', selected < 0);
    if (selected < 0) fitAll();
    else map.fitBounds(lines[selected].line.getBounds(), { padding: [30, 30], maxZoom: 14 });
  }
  select(-1);
}

document.querySelectorAll<HTMLElement>('.trip-map[data-trip]').forEach((root) => {
  // Build when the map comes near the screen, so it doesn't slow the page down.
  new IntersectionObserver((entries, obs) => {
    if (entries.some((e) => e.isIntersecting)) {
      obs.disconnect();
      build(root).catch((err) => { root.innerHTML = '<p class="re-error">The trip map could not be loaded.</p>'; console.error(err); });
    }
  }, { rootMargin: '400px' }).observe(root);
});
