// Renders a race nutrition plan (races/<slug>-nutrition.yml) as HTML at build time:
// a "fuel map" (course profile, aid stations, the food for each section, phases with their
// own plan underneath) followed by the full plan as a real table.
// Used by the Markdown plugin src/plugins/nutrition-plan.mjs.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// "h:mm" or "h:mm:ss" -> seconds
const secs = (t) => {
  const [h, m = 0, sec = 0] = String(t).split(':').map(Number);
  return h * 3600 + m * 60 + sec;
};
const hm = (s) => `${Math.floor(s / 3600)}:${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
const band = (gph, target) => (gph >= target ? 'good' : gph >= target - 15 ? 'ok' : 'low');

// Icon shapes, 16 x 24. The colour comes from the plan's items.
const SHAPES = {
  bottle: (c) => `<path fill="${c}" d="M6 0h4v3H6zM4.5 4h7l1.5 3v15.5c0 .8-.7 1.5-1.5 1.5h-7C3.7 24 3 23.3 3 22.5V7z"/><rect x="3" y="11" width="10" height="5" fill="#fff" opacity=".55"/>`,
  gel: (c) => `<path fill="${c}" d="M3 1h10l-1.5 4L13 21l-5 3-5-3 1.5-16z"/><path d="M5 9h6" stroke="#fff" stroke-width="1.6" opacity=".7"/>`,
  pouch: (c) => `<path fill="${c}" d="M6 0h4v4H6zM2.5 7C6 4.5 10 4.5 13.5 7L15 21c-4.5 4-9.5 4-14 0z"/><circle cx="8" cy="14" r="2.4" fill="#fff" opacity=".6"/>`,
  flask: (c) => `<path fill="${c}" d="M6 0h4v3l2.5 2.5C14.4 7.4 15 9.5 15 12v9.5c0 1.4-1.1 2.5-2.5 2.5h-9C2.1 24 1 22.9 1 21.5V12c0-2.5.6-4.6 2.5-6.5L6 3z"/><path d="M4 13h8" stroke="#fff" stroke-width="1.6" opacity=".6"/>`,
  can: (c) => `<path fill="${c}" d="M4 1h8l1.5 2.5v17L12 23H4l-1.5-2.5v-17z"/><path d="M3 10c3 2 7-2 10 0" stroke="#fff" stroke-width="1.5" fill="none"/>`,
};

export function loadPlan(slug, root = process.cwd()) {
  const plan = YAML.parse(fs.readFileSync(path.join(root, 'races', `${slug}-nutrition.yml`), 'utf8'));
  const profile = JSON.parse(fs.readFileSync(path.join(root, plan.profile), 'utf8'));
  const hasClock = plan.start.clock != null;
  const startClock = hasClock ? secs(plan.start.clock) : 0;
  const target = plan.target_gph ?? 80;
  // Climb between two points of the profile, when the plan doesn't list D+.
  const gain = (a, b) => {
    let up = 0, last = null;
    for (const [km, e] of profile) {
      if (km < a || km > b) continue;
      if (last !== null && e > last) up += e - last;
      last = e;
    }
    return Math.round(up / 10) * 10;
  };

  let prevArrive = 0;
  const sections = plan.aid_stations.map((a, i) => {
    const prev = plan.aid_stations[i - 1];
    const fromKm = prev ? prev.km : 0;
    // Each aid station gives either the elapsed time on arrival or the split for its section.
    const arrive = a.arrive != null ? secs(a.arrive) : prevArrive + secs(a.split);
    const split = arrive - prevArrive;
    prevArrive = arrive;
    // carbs from the fuel list, unless the plan states its own number for the section
    const carbs = a.carbs ?? Object.entries(a.fuel).reduce((s, [k, n]) => s + plan.items[k].g * n, 0);
    return {
      ...a, n: i + 1, from: prev ? prev.name : plan.start.name, fromKm, arrive, split, carbs,
      dplus: a.dplus ?? gain(fromKm, a.km), gph: carbs / (split / 3600),
    };
  });
  const raceKm = sections.at(-1).km;
  const kmAt = (t) => {
    let pk = 0, pt = 0;
    for (const s of sections) {
      if (t <= s.arrive) return pk + ((t - pt) / (s.arrive - pt)) * (s.km - pk);
      pk = s.km; pt = s.arrive;
    }
    return raceKm;
  };
  let fromKm = 0;
  // Phases end at a planned elapsed time (until) or at a km (until_km); the last runs to the finish.
  const phases = (plan.phases ?? []).map((p) => {
    const to = p.until_km ?? (p.until ? kmAt(secs(p.until)) : raceKm);
    const inside = sections.filter((s) => (s.fromKm + s.km) / 2 >= fromKm && (s.fromKm + s.km) / 2 < to + 1e-9);
    const fuel = {};
    for (const s of inside) for (const [k, n] of Object.entries(s.fuel)) fuel[k] = (fuel[k] ?? 0) + n;
    const carbs = inside.reduce((a, s) => a + s.carbs, 0), time = inside.reduce((a, s) => a + s.split, 0);
    const water = Object.entries(fuel).reduce((a, [k, n]) => a + (plan.items[k].water_l ?? 0) * n, 0);
    const out = { ...p, from: fromKm, to, fuel, carbs, gph: time ? carbs / (time / 3600) : 0, water };
    fromKm = to;
    return out;
  });
  const total = {
    dplus: sections.reduce((a, s) => a + s.dplus, 0),
    time: sections.at(-1).arrive,
    carbs: sections.reduce((a, s) => a + s.carbs, 0),
  };
  total.gph = total.carbs / (total.time / 3600);
  const clock = (elapsed) => {
    if (!hasClock) return hm(elapsed);
    const t = startClock + elapsed, day = Math.floor(t / 86400);
    return `${String(Math.floor((t % 86400) / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}${day ? ` <small>+${day}</small>` : ''}`;
  };
  return { plan, profile, sections, phases, total, raceKm, target, clock, hasClock };
}

export function renderNutritionPlan(slug, root) {
  const { plan, profile, sections, phases, total, raceKm, target, clock, hasClock } = loadPlan(slug, root);
  const id = (k) => `np-${slug}-${k}`;
  const icon = (k, attrs = 'class="np-i"') => `<svg ${attrs} viewBox="0 0 16 24" aria-hidden="true"><use href="#${id(k)}"/></svg>`;
  const expand = (fuel) => Object.entries(fuel).flatMap(([k, n]) => Array(n).fill(k));
  const fuelText = (fuel) => Object.entries(fuel).map(([k, n]) => `${n}× ${esc(plan.items[k].label)}`).join(', ');

  // ---------- fuel map ----------
  const W = 1000, L = 40, TOP = 140, BOTTOM = 270;
  const R = 20 + Math.min(90, plan.aid_stations.at(-1).name.length * 5);
  const x = (km) => L + (km / raceKm) * (W - L - R);
  const maxEle = Math.ceil(Math.max(...profile.map((p) => p[1])) / 500) * 500;
  const y = (e) => BOTTOM - (e / maxEle) * (BOTTOM - TOP);
  const line = profile.map(([km, e], i) => `${i ? 'L' : 'M'}${x(km).toFixed(1)},${y(e).toFixed(1)}`).join('');
  const stations = [{ name: plan.start.name, km: 0 }, ...sections];
  const ticks = []; for (let k = 0; k <= raceKm; k += raceKm > 120 ? 20 : 10) ticks.push(k);
  const eleTicks = []; for (let e = 500; e < maxEle; e += 500) eleTicks.push(e);

  const symbols = Object.entries(plan.items).map(([k, it]) => `<symbol id="${id(k)}" viewBox="0 0 16 24">${SHAPES[it.icon](esc(it.color))}</symbol>`).join('');
  const svg = `<svg viewBox="0 0 ${W} 300" class="np-chart" role="img" aria-label="${esc(`${plan.name}: elevation profile with aid stations and the food planned for each section`)}">
    ${eleTicks.map((e) => `<line x1="${L}" x2="${W - R}" y1="${y(e)}" y2="${y(e)}" class="np-grid"/><text x="${L - 4}" y="${y(e) + 4}" class="np-ele">${e}</text>`).join('')}
    ${stations.map((s) => `<text class="np-st" transform="translate(${x(s.km) + 2},${TOP - 46}) rotate(-38)">${esc(s.name)}</text><line x1="${x(s.km)}" x2="${x(s.km)}" y1="${TOP - 42}" y2="${BOTTOM}" class="np-stl"/>`).join('')}
    ${sections.map((s) => {
      const icons = expand(s.fuel), mid = (x(s.fromKm) + x(s.km)) / 2;
      return icons.map((k, i) => `<use href="#${id(k)}" x="${(mid - icons.length * 6 + i * 12).toFixed(1)}" y="${TOP - 34}" width="11" height="17"/>`).join('');
    }).join('')}
    <path d="${line}L${x(raceKm)},${BOTTOM}L${x(0)},${BOTTOM}Z" class="np-area"/>
    <path d="${line}" class="np-line"/>
    ${ticks.map((k) => `<text x="${x(k)}" y="${BOTTOM + 16}" class="np-axis">${k} km</text>`).join('')}
    ${phases.map((p) => `<rect x="${x(p.from)}" y="${BOTTOM + 24}" width="${x(p.to) - x(p.from)}" height="6" fill="${esc(p.color)}"/>`).join('')}
  </svg>`;
  const cols = [L, ...phases.map((p) => x(p.to) - x(p.from)), R].map((w) => `${(w / 10).toFixed(2)}fr`).join(' ');
  const phaseHtml = !phases.length ? '' : `<div class="np-phases" style="grid-template-columns:${cols}"><span></span>${phases.map((p) => `
    <div class="np-phase">
      <h4 style="background:${esc(p.color)}">${esc(p.label)} <small>${esc(p.range ?? '')}</small></h4>
      <p><strong>${Math.round(p.gph)} g/h</strong> · ${p.carbs} g carbs${p.water ? ` · ~${p.water} L from the mix` : ''}</p>
      <p class="np-icons">${expand(p.fuel).map((k) => icon(k)).join('')}</p>
      <p>${fuelText(p.fuel)}</p>
      ${p.note ? `<p class="np-note">${esc(p.note)}</p>` : ''}
    </div>`).join('')}<span></span></div>`;

  // ---------- table ----------
  const flags = (s) => `${s.drop ? '<span class="np-flag">Drop bag</span>' : ''}${s.crew ? '<span class="np-flag">Crew</span>' : ''}`;
  const pill = (g) => `<span class="np-gph np-${band(g, target)}">${g.toFixed(1)}</span>`;
  const table = `<table class="np-table">
    <thead><tr><th>Aid station</th><th>km</th><th>D+</th><th>${hasClock ? 'Arrive' : 'Elapsed'}</th><th>Split</th><th>Fuel for the section</th><th>Carbs</th><th>g/h</th></tr></thead>
    <tbody>
      <tr class="np-start"><td>${esc(plan.start.name)} <small>start</small></td><td>0</td><td>–</td><td>${clock(0)}</td><td>–</td><td>–</td><td>–</td><td>–</td></tr>
      ${sections.map((s) => `<tr>
        <td data-l="Aid station"><strong>${esc(s.name)}</strong>${flags(s)}</td>
        <td data-l="km">${s.km}</td><td data-l="D+">${s.dplus}</td><td data-l="${hasClock ? 'Arrive' : 'Elapsed'}">${clock(s.arrive)}</td><td data-l="Split">${hm(s.split)}</td>
        <td data-l="Fuel" class="np-fuel"><div>${Object.entries(s.fuel).map(([k, n]) => `<span class="np-chip">${icon(k)}${n}× ${esc(plan.items[k].label)}</span>`).join('')}</div></td>
        <td data-l="Carbs">${s.carbs} g</td><td data-l="g/h">${pill(s.gph)}</td>
      </tr>`).join('')}
    </tbody>
    <tfoot><tr><td>Total</td><td>${raceKm}</td><td>${total.dplus}</td><td>${clock(total.time)}</td><td>${hm(total.time)}</td><td></td><td>${total.carbs} g</td><td>${pill(total.gph)}</td></tr></tfoot>
  </table>`;

  const legend = `<ul class="np-legend">${Object.entries(plan.items).map(([k, it]) => `<li>${icon(k)}<strong>${esc(it.label)}</strong> ${it.g} g</li>`).join('')}
    <li class="np-key"><span class="np-gph np-good">≥${target}</span><span class="np-gph np-ok">${target - 15}–${target}</span> g/h</li></ul>`;

  return `<figure class="nutrition-plan">
    <svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols}</svg>
    <figcaption class="np-title">Nutrition plan<span>${esc(plan.name)} · ${total.carbs} g carbs · ${Math.round(total.gph)} g/h on average</span></figcaption>
    ${legend}
    <div class="np-scroll"><div class="np-wide">${svg}${phaseHtml}</div></div>
    ${table}
  </figure>`;
}
