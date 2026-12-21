// Training charts rendered as SVG at build time from small JSON snapshots in races/charts/
// (made by scripts/weekly_elevation.py and scripts/run_charts.py). Used in posts through a paragraph
// reading exactly one of (see src/plugins/nutrition-plan.mjs and src/middleware.ts):
//   [elevation-chart: tbt-2026]          races/charts/tbt-2026-elevation.json   weekly bars
//   [weekly-chart: training-2024-distance] races/charts/training-2024-distance.json weekly bars
//   [run-chart: training-2024 rpe]        races/charts/training-2024-runs.json   rpe | feel | hr-pace
import fs from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DAY = 86400000;
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtMonth = (d) => new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const num = (n) => n.toLocaleString('en-GB');
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const load = (file, root) => JSON.parse(fs.readFileSync(path.join(root, 'races', 'charts', file), 'utf8'));
const niceStep = (max, n = 4) => {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw);
};

// Shared frame: a time axis from t0 to t1, month ticks and race markers above the plot.
function frame({ t0, t1, W = 640, L = 34, R = 8, TOP, BOTTOM, races }) {
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const every = t1 - t0 > 400 * DAY ? 3 : 1;
  const months = [];
  const d = new Date(t0); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
  for (; d.getTime() < t1; d.setUTCMonth(d.getUTCMonth() + 1)) {
    if (d.getUTCMonth() % every === 0) months.push(`<line x1="${x(d.getTime())}" x2="${x(d.getTime())}" y1="${BOTTOM}" y2="${BOTTOM + 5}" class="ec-tick"/><text x="${x(d.getTime())}" y="${BOTTOM + 19}" class="ec-xl">${fmtMonth(d.getTime())}</text>`);
  }
  // Horizontal race labels, each on the lowest row where it doesn't overlap a label already placed.
  const rowsEnd = [];
  const marks = races.map((r) => {
    const rx = x(Date.parse(r.date) + DAY / 2);
    const width = r.name.length * 5.6 + 8;
    const flip = rx + width > W - 4; // near the right edge: put the label left of its line
    const [a, b] = flip ? [rx - width, rx] : [rx, rx + width];
    let row = rowsEnd.findIndex((end) => a > end);
    if (row === -1) row = rowsEnd.push(-Infinity) - 1;
    rowsEnd[row] = b;
    const ty = TOP - 14 - row * 15;
    return `<line x1="${rx}" x2="${rx}" y1="${ty - 9}" y2="${BOTTOM}" class="ec-race"/><text x="${flip ? rx - 4 : rx + 4}" y="${ty}" class="ec-rl"${flip ? ' text-anchor="end"' : ''}>${esc(r.name)}<title>${esc(r.name)}, ${fmtDay(Date.parse(r.date))}</title></text>`;
  });
  return { x, W, L, R, axis: months.join(''), races: marks.join('') };
}

function figure({ title, subtitle, legend, svg, wide = 600 }) {
  return `<figure class="elevation-chart">
    <figcaption class="ec-title">${esc(title)}<span>${esc(subtitle ?? '')}</span></figcaption>
    <p class="ec-legend">${legend.map(([cls, label]) => `<span><span class="ec-key ${cls}"></span>${esc(label)}</span>`).join('')}</p>
    <div class="ec-scroll"><div class="ec-wide" style="min-width:${wide}px">${svg}</div></div>
  </figure>`;
}

// Weekly totals as bars (elevation gain in m, distance in km, ...).
function renderWeekly(data) {
  const unit = data.unit ?? 'm';
  const weeks = data.weeks.map(([d, v]) => [Date.parse(d), v]);
  const t0 = weeks[0][0], t1 = weeks.at(-1)[0] + 7 * DAY;
  const highlight = data.highlight ? Date.parse(data.highlight.from) : Infinity;
  const TOP = 120, BOTTOM = 290;
  const f = frame({ t0, t1, TOP, BOTTOM, races: data.races });
  const max = Math.max(...weeks.map((w) => w[1]));
  const step = niceStep(max), yMax = Math.ceil(max / step) * step;
  const y = (v) => BOTTOM - (v / yMax) * (BOTTOM - TOP);
  const bw = f.x(t0 + 7 * DAY) - f.x(t0);
  const tick = (v) => (v >= 1000 ? `${num(v / 1000)}k` : num(v));
  const grid = [];
  for (let v = 0; v <= yMax; v += step) grid.push(`<line x1="${f.L}" x2="${f.W - f.R}" y1="${y(v)}" y2="${y(v)}" class="ec-grid"/><text x="${f.L - 6}" y="${y(v) + 4}" class="ec-yl">${tick(v)}</text>`);
  const bars = weeks.map(([t, v]) => `<rect x="${(f.x(t) + 0.8).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw - 1.6).toFixed(1)}" height="${(BOTTOM - y(v)).toFixed(1)}" class="${t >= highlight ? 'ec-bar ec-hi' : 'ec-bar'}"><title>Week of ${fmtDay(t)}: ${num(Math.round(v))} ${unit}</title></rect>`);
  const top = weeks.reduce((a, w) => (w[1] > a[1] ? w : a));
  const svg = `<svg viewBox="0 0 ${f.W} ${BOTTOM + 28}" class="ec-chart" role="img" aria-label="${esc(`${data.title} from ${fmtMonth(t0)} to ${fmtMonth(t1 - DAY)}; biggest week ${num(Math.round(top[1]))} ${unit} (week of ${fmtDay(top[0])})`)}">
    ${grid.join('')}${bars.join('')}${f.races}${f.axis}
    <text x="${f.x(top[0]) + bw + 4}" y="${y(top[1]) + 10}" class="ec-peak">${num(Math.round(top[1]))} ${unit}</text>
  </svg>`;
  const legend = [['', `${data.title} (${unit})`]];
  if (data.highlight) legend.push(['ec-hi', data.highlight.label]);
  legend.push(['ec-racekey', 'Race']);
  return figure({ title: data.title, subtitle: data.subtitle, legend, svg });
}

export const renderElevationChart = (slug, root = process.cwd()) => renderWeekly({ title: 'Weekly elevation gain', ...load(`${slug}-elevation.json`, root) });
export const renderWeeklyChart = (slug, root = process.cwd()) => renderWeekly(load(`${slug}.json`, root));

// Centred moving average over +-days, for trend lines.
function trend(points, days = 14) {
  return points.map(([t]) => {
    const near = points.filter(([u]) => Math.abs(u - t) <= days * DAY);
    return [t, near.reduce((s, p) => s + p[1], 0) / near.length];
  });
}
const line = (pts, x, y) => pts.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join('');

const FEEL = { 100: ['Great', 'ec-great'], 75: ['Good', 'ec-good'], 50: ['Average', 'ec-avg'], 25: ['Bad', 'ec-bad'] };

// Per-run charts: kind = rpe | feel | hr-pace.
export function renderRunChart(spec, root = process.cwd()) {
  const [slug, kind] = spec.split(':');
  const data = load(`${slug}-runs.json`, root);
  const t0 = Date.parse(data.from), t1 = Date.parse(data.to) + DAY;
  const TOP = 80, BOTTOM = 270;
  const dual = kind === 'hr-pace';
  const f = frame({ t0, t1, TOP, BOTTOM, races: data.races, L: dual ? 38 : kind === 'feel' ? 62 : 34, R: dual ? 40 : kind === 'rpe' ? 70 : 8 });
  const runs = data.runs.map((r) => ({ ...r, t: Date.parse(r.date) + DAY / 2 }));
  const when = (r) => `${fmtDay(r.t)} · ${num(r.km)} km`;
  const hgrid = (vals, y, label, side = 'left') => vals.map((v) => `<line x1="${f.L}" x2="${f.W - f.R}" y1="${y(v)}" y2="${y(v)}" class="ec-grid"/>${side === 'left' ? `<text x="${f.L - 6}" y="${y(v) + 4}" class="ec-yl">${label(v)}</text>` : ''}`).join('');
  let body = '', legend = [], title = '', subtitle = '', aria = '';

  if (kind === 'rpe') {
    const pts = runs.filter((r) => r.rpe != null);
    const y = (v) => BOTTOM - ((v - 0.5) / 10) * (BOTTOM - TOP);
    const bands = [[1, 3, 'Light'], [4, 6, 'Moderate'], [7, 8, 'Hard'], [9, 10, 'Max']];
    body = bands.map(([a, b, name], i) => `<rect x="${f.L}" y="${y(b + 0.5)}" width="${f.W - f.L - f.R}" height="${y(a - 0.5) - y(b + 0.5)}" class="ec-band${i % 2 ? ' ec-band-alt' : ''}"/><text x="${f.W - f.R + 6}" y="${(y(b + 0.5) + y(a - 0.5)) / 2 + 4}" class="ec-bandl">${name}</text>`).join('')
      + hgrid([2, 4, 6, 8, 10], y, num)
      + pts.map((r) => `<circle cx="${f.x(r.t).toFixed(1)}" cy="${y(r.rpe / 10).toFixed(1)}" r="4" class="ec-dot ec-rpe"><title>${when(r)} · effort ${r.rpe / 10}/10</title></circle>`).join('');
    const light = pts.filter((r) => r.rpe <= 30).length;
    title = 'Rate of perceived effort'; subtitle = 'How hard each run felt, 1–10';
    legend = [['ec-dotkey ec-rpe', 'One run'], ['ec-racekey', 'Race']];
    aria = `Perceived effort per run; ${light} of ${pts.length} runs were light (3 or less out of 10)`;
  } else if (kind === 'feel') {
    const pts = runs.filter((r) => FEEL[r.feel]);
    const y = (v) => BOTTOM - ((v - 12.5) / 100) * (BOTTOM - TOP);
    body = hgrid([25, 50, 75, 100], y, (v) => FEEL[v][0])
      + pts.map((r) => `<circle cx="${f.x(r.t).toFixed(1)}" cy="${y(r.feel).toFixed(1)}" r="4" class="ec-dot ${FEEL[r.feel][1]}"><title>${when(r)} · felt ${FEEL[r.feel][0].toLowerCase()}</title></circle>`).join('');
    const counts = Object.fromEntries(Object.keys(FEEL).map((k) => [k, pts.filter((r) => r.feel === +k).length]));
    title = 'Workout feel'; subtitle = 'How strong or weak I felt during each run';
    legend = [100, 75, 50, 25].map((k) => [`ec-dotkey ${FEEL[k][1]}`, `${FEEL[k][0]} (${counts[k]})`]).concat([['ec-racekey', 'Race']]);
    aria = `How each run felt: ${[100, 75, 50, 25].map((k) => `${counts[k]} ${FEEL[k][0].toLowerCase()}`).join(', ')}`;
  } else if (dual) {
    const hr = runs.filter((r) => r.hr).map((r) => [r.t, r.hr, r]);
    const pace = runs.filter((r) => r.pace).map((r) => [r.t, r.pace, r]);
    const hrMin = Math.floor(Math.min(...hr.map((p) => p[1])) / 10) * 10, hrMax = Math.ceil(Math.max(...hr.map((p) => p[1])) / 10) * 10;
    const pMin = Math.floor(Math.min(...pace.map((p) => p[1])) / 30) * 30, pMax = Math.ceil(Math.max(...pace.map((p) => p[1])) / 30) * 30;
    const yh = (v) => BOTTOM - ((v - hrMin) / (hrMax - hrMin)) * (BOTTOM - TOP);
    const yp = (v) => TOP + ((v - pMin) / (pMax - pMin)) * (BOTTOM - TOP); // faster pace higher up
    const hrTicks = []; for (let v = hrMin; v <= hrMax; v += 10) hrTicks.push(v);
    const pTicks = []; for (let v = pMin; v <= pMax; v += 30) pTicks.push(v);
    body = hgrid(hrTicks, yh, num)
      + pTicks.map((v) => `<text x="${f.W - f.R + 6}" y="${yp(v) + 4}" class="ec-yl ec-yr">${mmss(v)}</text>`).join('')
      + `<text x="${f.L - 6}" y="${TOP - 6}" class="ec-yl ec-hrc">bpm</text><text x="${f.W - f.R + 6}" y="${TOP - 6}" class="ec-yl ec-yr ec-pacec">/km</text>`
      + hr.map(([t, v, r]) => `<circle cx="${f.x(t).toFixed(1)}" cy="${yh(v).toFixed(1)}" r="3.5" class="ec-dot ec-hrd"><title>${when(r)} · ${v} bpm · ${r.pace ? mmss(r.pace) + '/km' : ''}</title></circle>`).join('')
      + pace.map(([t, v, r]) => `<circle cx="${f.x(t).toFixed(1)}" cy="${yp(v).toFixed(1)}" r="3.5" class="ec-dot ec-paced"><title>${when(r)} · ${mmss(v)}/km${r.hr ? ` · ${r.hr} bpm` : ''}</title></circle>`).join('')
      + `<path d="${line(trend(hr), f.x, yh)}" class="ec-trend ec-hrc"/><path d="${line(trend(pace), f.x, yp)}" class="ec-trend ec-pacec"/>`;
    const avg = (a) => a.reduce((s, p) => s + p[1], 0) / a.length;
    const first = hr.slice(0, 15), last = hr.slice(-15);
    title = 'Heart rate vs pace'; subtitle = 'Average heart rate and pace per run, with 4-week trend lines';
    legend = [['ec-dotkey ec-hrd', 'Heart rate (bpm, left)'], ['ec-dotkey ec-paced', 'Pace (min/km, right)'], ['ec-racekey', 'Race']];
    aria = `Average heart rate and pace per run; the first 15 runs averaged ${Math.round(avg(first))} bpm, the last 15 ${Math.round(avg(last))} bpm`;
  } else {
    throw new Error(`run-chart: unknown kind "${kind}" in [run-chart: ${spec}]`);
  }

  const svg = `<svg viewBox="0 0 ${f.W} ${BOTTOM + 28}" class="ec-chart" role="img" aria-label="${esc(aria)}">${body}${f.races}${f.axis}</svg>`;
  return figure({ title, subtitle, legend, svg });
}
