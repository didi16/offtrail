/**
 * Race explorer: an interactive map + elevation profile + plan-vs-reality view for a race.
 *
 * In a post, write:   <div class="race-explorer" data-track="/tracks/utsf-2026.json"></div>
 * The JSON comes from scripts/fit_to_track.py. Leaflet is only downloaded on pages that use this.
 *
 * Interactions
 * - Move over the profile (or drag a finger along it): a marker follows on the map and the
 *   readout shows km, altitude, elapsed time, pace and heart rate at that point.
 * - Move over the track on the map: the profile follows.
 * - Tap a section in "Plan vs reality": it is highlighted on the map and the profile.
 */

type Point = [km: number, lat: number, lon: number, ele: number | null, s: number, hr: number | null];
interface Aid { name: string; km: number; lat: number; lon: number; planned?: number; arrive: number; leave: number; dnf?: boolean }
interface Race { name: string; track: Point[]; aid: Aid[] }

const SVG = 'http://www.w3.org/2000/svg';
const css = getComputedStyle(document.documentElement);
const COLOR = {
  forest: css.getPropertyValue('--forest').trim() || '#16221c',
  accent: css.getPropertyValue('--accent').trim() || '#ff5a1f',
  muted: css.getPropertyValue('--muted').trim() || '#5f675f',
  line: css.getPropertyValue('--paper-2').trim() || '#e9e3d6',
  hr: '#c2185b',
  pace: '#1e6fd9',
};

const hms = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
const delta = (s: number) => `${s < 0 ? '−' : '+'}${Math.floor(Math.abs(s) / 3600) ? `${Math.floor(Math.abs(s) / 3600)}h` : ''}${String(Math.round((Math.abs(s) % 3600) / 60)).padStart(Math.abs(s) >= 3600 ? 2 : 1, '0')}m`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const svg = (tag: string, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

/** Pace in min/km around point i, over roughly ±0.5 km (null when barely moving). */
function paceMin(track: Point[], i: number): number | null {
  const a = track[Math.max(0, i - 10)], b = track[Math.min(track.length - 1, i + 10)];
  const km = b[0] - a[0];
  return km < 0.05 ? null : (b[4] - a[4]) / km / 60;
}
function paceAt(track: Point[], i: number): string {
  const p = paceMin(track, i);
  if (p === null) return '–';
  const m = Math.floor(p), sec = Math.round((p % 1) * 60);
  return p > 60 ? 'stopped' : `${sec === 60 ? m + 1 : m}:${String(sec % 60).padStart(2, '0')} /km`;
}

async function build(root: HTMLElement) {
  const race: Race = await (await fetch(root.dataset.track!)).json();
  const { track, aid } = race;
  const hasPlan = aid.some((a) => a.planned != null); // races run without a plan show no plan-vs-reality section
  const L = (await import('leaflet')).default;
  await import('leaflet/dist/leaflet.css');

  // ---------- Layout ----------
  root.innerHTML = '';
  const head = el('div', 're-head', `<p class="re-title">${race.name}</p>`);
  const toggles = el('div', 're-toggles');
  const hrToggle = el('label', 're-toggle hr', '<input type="checkbox" checked /> <span>Heart rate</span>');
  const paceToggle = el('label', 're-toggle pace', '<input type="checkbox" checked /> <span>Pace</span>');
  const hasHr = track.some((p) => p[5]);
  toggles.append(paceToggle, ...(hasHr ? [hrToggle] : []));
  head.append(toggles);
  const mapBox = el('div', 're-map');
  const readout = el('div', 're-readout');
  const profileBox = el('div', 're-profile');
  const hint = el('p', 're-hint', 'Move along the profile or the route to follow the race. The blue pace line is higher when faster.' + (hasPlan ? ' Tap a section below to highlight it.' : ''));
  const plan = el('div', 're-plan');
  root.append(head, mapBox, readout, profileBox, hint, ...(hasPlan ? [plan] : []));

  // ---------- Map ----------
  const touch = matchMedia('(hover: none)').matches;
  const map = L.map(mapBox, { scrollWheelZoom: false, dragging: !touch, tapHold: false, zoomSnap: 0.25 });
  L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: 'Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
  }).addTo(map);
  const latlngs = track.map((p) => [p[1], p[2]] as [number, number]);
  L.polyline(latlngs, { color: '#fff', weight: 7, opacity: 0.9 }).addTo(map);
  const route = L.polyline(latlngs, { color: COLOR.forest, weight: 4 }).addTo(map);
  const sectionLine = L.polyline([], { color: COLOR.accent, weight: 6 }).addTo(map);
  map.fitBounds(route.getBounds(), { padding: [20, 20] });
  aid.forEach((a, i) => {
    L.marker([a.lat, a.lon], {
      icon: L.divIcon({ className: 're-aid-icon', html: `<span${a.dnf ? ' class="dnf"' : ''}>${a.dnf ? '✕' : a.km > track[track.length - 1][0] - 0.5 ? '🏁' : i + 1}</span>`, iconSize: [26, 26] }),
      title: a.name,
    }).addTo(map).bindTooltip(`${i + 1}. ${a.name}`, { direction: 'top', offset: [0, -12] });
  });
  const cursor = L.circleMarker(latlngs[0], { radius: 8, color: '#fff', weight: 3, fillColor: COLOR.accent, fillOpacity: 1 }).addTo(map);

  // ---------- Profile ----------
  const maxKm = track[track.length - 1][0];
  const eles = track.map((p) => p[3] ?? 0), hrs = track.map((p) => p[5] ?? 0).filter(Boolean);
  const eMin = Math.floor(Math.min(...eles) / 100) * 100, eMax = Math.ceil(Math.max(...eles) / 100) * 100;
  const hMin = hrs.length ? Math.min(...hrs) - 5 : 0, hMax = hrs.length ? Math.max(...hrs) + 5 : 1;
  // Pace scale: ignore the extremes (aid-station stops, the odd GPS jump) so the line stays readable.
  const paces = track.map((_, i) => paceMin(track, i));
  const sorted = paces.filter((p): p is number => p !== null).sort((a, b) => a - b);
  const pFast = Math.floor(sorted[Math.floor(sorted.length * 0.01)]);
  const pSlow = Math.ceil(sorted[Math.floor(sorted.length * 0.97)]);
  let x = (km: number) => km, y = (e: number) => e, yh = (h: number) => h, yp = (p: number) => p, W = 0;
  const H = 230, PAD = { l: 44, r: 12, t: 26, b: 26 };
  let crossLine: SVGElement, crossDot: SVGElement, shade: SVGElement, hrPath: SVGElement, pacePath: SVGElement;
  const checked = (t: HTMLElement) => (t.querySelector('input') as HTMLInputElement).checked;

  function drawProfile() {
    W = profileBox.clientWidth;
    x = (km) => PAD.l + (km / maxKm) * (W - PAD.l - PAD.r);
    y = (e) => PAD.t + (1 - (e - eMin) / (eMax - eMin)) * (H - PAD.t - PAD.b);
    yh = (h) => PAD.t + (1 - (h - hMin) / (hMax - hMin)) * (H - PAD.t - PAD.b);
    yp = (p) => PAD.t + ((Math.min(pSlow, Math.max(pFast, p)) - pFast) / (pSlow - pFast)) * (H - PAD.t - PAD.b); // faster = higher
    const s = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Elevation profile, ${Math.round(maxKm)} km, from ${eMin} to ${eMax} m` });
    const grad = svg('linearGradient', { id: 're-grad', x1: 0, x2: 0, y1: 0, y2: 1 });
    grad.append(svg('stop', { offset: '0%', 'stop-color': COLOR.forest, 'stop-opacity': 0.55 }), svg('stop', { offset: '100%', 'stop-color': COLOR.forest, 'stop-opacity': 0.08 }));
    const defs = svg('defs'); defs.append(grad); s.append(defs);
    for (let e = eMin; e <= eMax; e += eMax - eMin > 800 ? 200 : 100) {
      s.append(svg('line', { x1: PAD.l, x2: W - PAD.r, y1: y(e), y2: y(e), stroke: COLOR.line }));
      const t = svg('text', { x: PAD.l - 6, y: y(e) + 4, 'text-anchor': 'end', class: 're-axis' }); t.textContent = `${e}`; s.append(t);
    }
    const step = W < 500 ? 20 : 10;
    for (let k = 0; k <= maxKm; k += step) {
      const t = svg('text', { x: x(k), y: H - 6, 'text-anchor': 'middle', class: 're-axis' }); t.textContent = `${k} km`; s.append(t);
    }
    shade = svg('rect', { x: 0, y: PAD.t, width: 0, height: H - PAD.t - PAD.b, fill: COLOR.accent, opacity: 0.12 });
    s.append(shade);
    const line = track.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[3] ?? eMin).toFixed(1)}`).join('');
    s.append(svg('path', { d: `${line}L${x(maxKm)},${y(eMin)}L${x(0)},${y(eMin)}Z`, fill: 'url(#re-grad)' }));
    s.append(svg('path', { d: line, fill: 'none', stroke: COLOR.forest, 'stroke-width': 1.6 }));
    hrPath = svg('path', {
      d: track.filter((p) => p[5]).map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${yh(p[5]!).toFixed(1)}`).join(''),
      fill: 'none', stroke: COLOR.hr, 'stroke-width': 1, opacity: 0.55,
    });
    hrPath.style.display = hasHr && checked(hrToggle) ? '' : 'none';
    let d = '', pen = false;
    paces.forEach((p, i) => {
      if (p === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(track[i][0]).toFixed(1)},${yp(p).toFixed(1)}`;
      pen = true;
    });
    pacePath = svg('path', { d, fill: 'none', stroke: COLOR.pace, 'stroke-width': 1.3, opacity: 0.8, 'stroke-linejoin': 'round' });
    pacePath.style.display = checked(paceToggle) ? '' : 'none';
    s.append(hrPath, pacePath);
    aid.forEach((a, i) => {
      s.append(svg('line', { x1: x(a.km), x2: x(a.km), y1: PAD.t - 4, y2: H - PAD.b, stroke: COLOR.accent, 'stroke-dasharray': '3 3', opacity: 0.7 }));
      const c = svg('circle', { cx: x(a.km), cy: PAD.t - 13, r: 9, fill: COLOR.accent });
      const t = svg('text', { x: x(a.km), y: PAD.t - 9.5, 'text-anchor': 'middle', class: 're-aid-num' });
      t.textContent = a.dnf ? '✕' : i === aid.length - 1 ? '⚑' : `${i + 1}`;
      s.append(c, t);
    });
    crossLine = svg('line', { y1: PAD.t, y2: H - PAD.b, stroke: COLOR.forest, 'stroke-width': 1.2, opacity: 0 });
    crossDot = svg('circle', { r: 5, fill: COLOR.accent, stroke: '#fff', 'stroke-width': 2, opacity: 0 });
    s.append(crossLine, crossDot);
    profileBox.replaceChildren(s);
  }

  // ---------- Shared cursor ----------
  function show(i: number) {
    const p = track[i];
    cursor.setLatLng([p[1], p[2]]);
    crossLine.setAttribute('x1', String(x(p[0]))); crossLine.setAttribute('x2', String(x(p[0]))); crossLine.setAttribute('opacity', '0.6');
    crossDot.setAttribute('cx', String(x(p[0]))); crossDot.setAttribute('cy', String(y(p[3] ?? eMin))); crossDot.setAttribute('opacity', '1');
    readout.innerHTML = [
      ['km', p[0].toFixed(1)], ['altitude', `${p[3] ?? '–'} m`], ['elapsed', hms(p[4])], ['pace', paceAt(track, i)], ...(hasHr ? [['heart rate', p[5] ? `${p[5]} bpm` : '–']] : []),
    ].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('');
  }
  const nearestByKm = (km: number) => {
    let lo = 0, hi = track.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (track[mid][0] < km) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const onProfile = (clientX: number) => {
    const r = profileBox.getBoundingClientRect();
    const km = ((clientX - r.left - PAD.l) / (W - PAD.l - PAD.r)) * maxKm;
    show(nearestByKm(Math.min(maxKm, Math.max(0, km))));
  };
  profileBox.addEventListener('pointermove', (e) => onProfile(e.clientX));
  profileBox.addEventListener('pointerdown', (e) => onProfile(e.clientX));
  profileBox.style.touchAction = 'pan-y'; // vertical swipes still scroll the page
  route.on('mousemove', (e: L.LeafletMouseEvent) => {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < track.length; i++) {
      const d = (track[i][1] - e.latlng.lat) ** 2 + (track[i][2] - e.latlng.lng) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    show(best);
  });
  hrToggle.addEventListener('change', () => { hrPath.style.display = checked(hrToggle) ? '' : 'none'; });
  paceToggle.addEventListener('change', () => { pacePath.style.display = checked(paceToggle) ? '' : 'none'; });

  // ---------- Plan vs reality ----------
  const rows = (hasPlan ? aid : []).map((a, i) => {
    const prev = aid[i - 1];
    return {
      ...a, n: i + 1,
      fromKm: prev ? prev.km : 0,
      plannedSplit: a.planned! - (prev ? prev.planned! : 0),
      actualSplit: a.arrive - (prev ? prev.arrive : 0),
      stop: a.leave - a.arrive,
    };
  });
  const maxSplit = Math.max(...rows.flatMap((r) => [r.plannedSplit, r.actualSplit]));
  plan.innerHTML = `<h4>Plan vs reality</h4>
    <div class="re-legend"><span><span class="re-key planned"></span>Planned split</span><span><span class="re-key actual"></span>Actual split</span><span><span class="re-key ahead"></span><span class="re-key behind"></span>Ahead / behind plan on arrival</span></div>`;
  const list = el('ol', 're-sections');
  rows.forEach((r, i) => {
    const li = el('li');
    const btn = el('button', 're-section');
    btn.type = 'button';
    const diff = r.arrive - r.planned!;
    btn.innerHTML = `
      <span class="re-n${r.dnf ? ' dnf' : ''}">${r.dnf ? '✕' : i === rows.length - 1 ? '⚑' : r.n}</span>
      <span class="re-name"><strong>${r.name}</strong><small>km ${r.fromKm.toFixed(1)} → ${r.km.toFixed(1)}${r.stop >= 60 ? ` · ${Math.round(r.stop / 60)} min stop` : ''}</small></span>
      <span class="re-bars">
        <span class="re-bar planned" style="width:${(r.plannedSplit / maxSplit) * 100}%"><em>${hms(r.plannedSplit)}</em></span>
        <span class="re-bar actual" style="width:${(r.actualSplit / maxSplit) * 100}%"><em>${hms(r.actualSplit)}</em></span>
      </span>
      <span class="re-delta ${diff > 0 ? 'behind' : 'ahead'}">${delta(diff)}</span>`;
    btn.addEventListener('click', () => select(i, btn));
    li.append(btn);
    list.append(li);
  });
  plan.append(list);

  let selected = -1;
  function select(i: number, btn: HTMLElement) {
    list.querySelectorAll('.re-section').forEach((b) => b.classList.remove('active'));
    if (selected === i) {
      selected = -1; sectionLine.setLatLngs([]); shade.setAttribute('width', '0');
      map.fitBounds(route.getBounds(), { padding: [20, 20] });
      return;
    }
    selected = i;
    btn.classList.add('active');
    const r = rows[i];
    const pts = track.filter((p) => p[0] >= r.fromKm && p[0] <= r.km).map((p) => [p[1], p[2]] as [number, number]);
    sectionLine.setLatLngs(pts);
    map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
    shade.setAttribute('x', String(x(r.fromKm)));
    shade.setAttribute('width', String(x(r.km) - x(r.fromKm)));
    show(nearestByKm(r.km));
    mapBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  drawProfile();
  show(0);
  new ResizeObserver(() => { const keep = selected; drawProfile(); if (keep >= 0) { shade.setAttribute('x', String(x(rows[keep].fromKm))); shade.setAttribute('width', String(x(rows[keep].km) - x(rows[keep].fromKm))); } }).observe(profileBox);
}

document.querySelectorAll<HTMLElement>('.race-explorer[data-track]').forEach((root) => {
  // Build when the explorer comes near the screen, so the map and data don't slow the page down.
  new IntersectionObserver((entries, obs) => {
    if (entries.some((e) => e.isIntersecting)) {
      obs.disconnect();
      build(root).catch((err) => { root.innerHTML = '<p class="re-error">The race explorer could not be loaded.</p>'; console.error(err); });
    }
  }, { rootMargin: '400px' }).observe(root);
});
