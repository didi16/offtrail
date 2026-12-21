// Course charts for a race, rendered at build time from races/<race>-course.yml and its profile.
// Used in posts through a paragraph reading exactly (see src/plugins/nutrition-plan.mjs):
//   [course-plan: <race> treadmill]  a treadmill simulation of the course: its climb drawn over the
//                                    real course profile, the incline of every section, and the table
//   [course-plan: <race> pacing]     the course profile split into the blocks of the pacing strategy
//   [course-plan: <race> attempts]   the treadmill runs of the simulation as cards linking to Strava,
//                                    each compared with the planned main-set time
// Same card, profile and table style as the nutrition plan.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const secs = (t) => String(t).split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const hms = (s) => `${Math.floor(s / 3600)}:${mmss(s % 3600).padStart(5, '0')}`;
const num = (n) => Math.round(n).toLocaleString('en-GB');
// Incline bands, in the colours of the nutrition plan's pills.
const band = (incl) => (incl < 0 ? 'down' : incl <= 10 ? 'easy' : incl <= 20 ? 'steep' : 'wall');
const BANDS = [['down', 'Downhill'], ['easy', 'Up to 10%'], ['steep', '11–20%'], ['wall', 'Over 20%']];

function load(race, root) {
  const course = YAML.parse(fs.readFileSync(path.join(root, 'races', `${race}-course.yml`), 'utf8'));
  const profile = JSON.parse(fs.readFileSync(path.join(root, course.profile), 'utf8'));
  return { course, profile, km: profile.at(-1)[0] };
}

// The profile as an SVG area, on a 1000-wide canvas; x maps km on the chart.
function profileSvg({ profile, x, y, top, bottom, eleStep = 200 }) {
  const eMin = Math.min(...profile.map((p) => p[1])), eMax = Math.max(...profile.map((p) => p[1]));
  const grid = [];
  for (let e = Math.ceil(eMin / eleStep) * eleStep; e <= eMax + eleStep / 2; e += eleStep) {
    grid.push(`<line x1="${x(0)}" x2="${x(profile.at(-1)[0])}" y1="${y(e)}" y2="${y(e)}" class="np-grid"/><text x="${x(0) - 6}" y="${y(e) + 4}" class="np-ele">${e}</text>`);
  }
  const line = profile.map(([k, e], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(e).toFixed(1)}`).join('');
  return `${grid.join('')}<path d="${line}L${x(profile.at(-1)[0])},${bottom}L${x(0)},${bottom}Z" class="np-area cp-area"/><path d="${line}" class="np-line"/>`;
}

const kmTicks = (km, x, yAt) => {
  const out = [];
  for (let k = 0; k <= km + 1e-9; k += 1) out.push(`<text x="${x(k)}" y="${yAt}" class="np-axis">${k} km</text>`);
  return out.join('');
};

function card(title, subtitle, body, aria) {
  return `<figure class="course-plan" aria-label="${esc(aria)}">
    <figcaption class="np-title">${esc(title)}<span>${esc(subtitle)}</span></figcaption>
    ${body}
  </figure>`;
}

function renderTreadmill(race, root) {
  const { course, profile, km } = load(race, root);
  const t = course.treadmill;
  let mark = 0;
  const segs = t.segments.map(([from, to, incl, kmh, dur, at], i) => {
    const d = secs(dur), expect = ((to - from) / kmh) * 3600;
    if (Math.abs(expect - d) > 2) throw new Error(`course-plan ${race}: section ${i + 1} lasts ${dur}, but ${to - from} km at ${kmh} km/h takes ${mmss(expect)}`);
    mark += d;
    if (mark !== secs(at)) throw new Error(`course-plan ${race}: section ${i + 1} ends at ${at}, but the durations add up to ${mmss(mark)}`);
    return { n: i + 1, from, to, incl, kmh, dur: d, at: mark, climb: Math.max(0, (to - from) * 10 * incl) };
  });
  const tmKm = segs.at(-1).to, climb = segs.reduce((a, s) => a + s.climb, 0);

  // Chart: the real profile stretched to the treadmill distance, the treadmill's own climb on top.
  const W = 1000, L = 44, R = 70, TOP = 20, BOTTOM = 250, STRIP = 268;
  const x = (k) => L + (k / tmKm) * (W - L - R);
  const start = profile[0][1];
  const sim = [[0, start]];
  for (const s of segs) sim.push([s.to, sim.at(-1)[1] + ((s.to - s.from) * 10 * s.incl)]);
  const eMin = Math.floor(Math.min(...profile.map((p) => p[1]), ...sim.map((p) => p[1])) / 200) * 200;
  const eMax = Math.ceil(Math.max(...profile.map((p) => p[1]), ...sim.map((p) => p[1])) / 200) * 200;
  const y = (e) => BOTTOM - ((e - eMin) / (eMax - eMin)) * (BOTTOM - TOP);
  const stretched = profile.map(([k, e]) => [(k / km) * tmKm, e]);
  const simLine = sim.map(([k, e], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(e).toFixed(1)}`).join('');
  const svg = `<svg viewBox="0 0 ${W} ${STRIP + 46}" class="np-chart" role="img" aria-label="${esc(`The treadmill simulation climbs ${num(climb)} m in ${tmKm} km, close to the real course profile from ${course.from} to ${course.to}`)}">
    ${profileSvg({ profile: stretched, x, y, top: TOP, bottom: BOTTOM })}
    ${segs.map((s) => `<line x1="${x(s.to)}" x2="${x(s.to)}" y1="${TOP}" y2="${BOTTOM}" class="cp-split"/>`).join('')}
    <path d="${simLine}" class="cp-sim"/>
    <text x="${x(tmKm) + 6}" y="${y(sim.at(-1)[1]) + 4}" class="cp-end cp-end-sim">${num(sim.at(-1)[1])} m</text>
    <text x="${x(tmKm) + 6}" y="${y(profile.at(-1)[1]) + 14}" class="cp-end">${num(profile.at(-1)[1])} m</text>
    ${segs.map((s) => `<rect x="${x(s.from) + 0.5}" y="${STRIP - 14}" width="${x(s.to) - x(s.from) - 1}" height="20" class="cp-b-${band(s.incl)}"><title>Section ${s.n}: ${s.from}–${s.to} km at ${s.incl}%</title></rect>${x(s.to) - x(s.from) > 34 ? `<text x="${(x(s.from) + x(s.to)) / 2}" y="${STRIP}" class="cp-strip">${s.incl}%</text>` : ''}`).join('')}
    ${kmTicks(Math.floor(tmKm), x, STRIP + 28)}
  </svg>`;
  const legend = `<ul class="np-legend">
    <li><span class="cp-key cp-key-sim"></span>Treadmill climb</li>
    <li><span class="cp-key cp-key-course"></span>Real course</li>
    ${BANDS.map(([b, label]) => `<li><span class="cp-key cp-b-${b}"></span>${label}</li>`).join('')}
  </ul>`;
  const table = `<table class="cp-table">
    <thead><tr><th>#</th><th>km</th><th>Incline</th><th>km/h</th><th>Duration</th><th>At mark</th></tr></thead>
    <tbody>
      <tr class="cp-extra"><td>WU</td><td colspan="5">${esc(t.warmup)}</td></tr>
      ${segs.map((s) => `<tr><td>${String(s.n).padStart(2, '0')}</td><td>${s.from.toFixed(2)}–${s.to.toFixed(2)}</td><td><span class="cp-pill cp-b-${band(s.incl)}">${s.incl}%</span></td><td>${s.kmh.toFixed(2)}</td><td>${mmss(s.dur)}</td><td><strong>${mmss(s.at)}</strong></td></tr>`).join('')}
      <tr class="cp-extra"><td>CD</td><td colspan="5">${esc(t.cooldown)}</td></tr>
    </tbody>
    <tfoot><tr><td colspan="2">Main set</td><td>+${num(climb)} m</td><td></td><td></td><td>${hms(mark)}</td></tr></tfoot>
  </table>`;
  const notes = `<ul class="cp-notes">
    <li><strong>Total</strong> ${esc(t.total.replace(/^Total\s*/, ''))}</li>
    <li><strong>Heart rate</strong> ${esc(t.caps)}</li>
    <li><strong>Fuel</strong> ${esc(t.fuel)}</li>
  </ul>`;
  return card(`${course.name} on the treadmill`, t.subtitle, `${legend}<div class="np-scroll"><div class="cp-wide">${svg}</div></div>${table}${notes}`,
    `Treadmill simulation of the ${course.name}: ${segs.length} sections, ${mmss(mark)} for ${tmKm} km and ${num(climb)} m of climbing`);
}

function renderPacing(race, root) {
  const { course, profile, km } = load(race, root);
  const W = 1000, L = 44, R = 70, TOP = 44, BOTTOM = 260;
  const x = (k) => L + (k / km) * (W - L - R);
  const eMin = Math.floor(profile[0][1] / 200) * 200, eMax = Math.ceil(Math.max(...profile.map((p) => p[1])) / 200) * 200;
  const y = (e) => BOTTOM - ((e - eMin) / (eMax - eMin)) * (BOTTOM - TOP);
  let from = 0;
  const blocks = course.pacing.map((b, i) => {
    const to = b.to_km ?? km;
    const pts = profile.filter(([k]) => k >= from - 1e-9 && k <= to + 1e-9);
    const change = pts.at(-1)[1] - pts[0][1];
    const out = { ...b, n: i + 1, from, to, change };
    from = to;
    return out;
  });
  const start = profile[0][1], finish = profile.at(-1)[1];
  const svg = `<svg viewBox="0 0 ${W} ${BOTTOM + 30}" class="np-chart" role="img" aria-label="${esc(`Course profile from ${course.from} (${num(start)} m) to ${course.to} (${num(finish)} m), split into ${blocks.length} pacing blocks: ${blocks.map((b) => `${b.label}, km ${b.from}–${b.to.toFixed(1)}`).join('; ')}`)}">
    ${blocks.map((b, i) => `<rect x="${x(b.from)}" y="${TOP - 34}" width="${x(b.to) - x(b.from)}" height="${BOTTOM - TOP + 34}" class="${i % 2 ? 'cp-blk cp-blk-alt' : 'cp-blk'}"/>`).join('')}
    ${profileSvg({ profile, x, y, top: TOP, bottom: BOTTOM })}
    ${blocks.map((b) => `<line x1="${x(b.to)}" x2="${x(b.to)}" y1="${TOP - 34}" y2="${BOTTOM}" class="np-stl"/>`).join('')}
    ${blocks.map((b) => {
      const mid = (x(b.from) + x(b.to)) / 2, narrow = x(b.to) - x(b.from) < 120;
      return `<circle cx="${mid}" cy="${TOP - 20}" r="10" class="cp-num"/><text x="${mid}" y="${TOP - 16}" class="cp-numt">${b.n}</text>${narrow ? '' : `<text x="${mid}" y="${TOP + 2}" class="cp-blkl">${esc(b.label)}</text>`}`;
    }).join('')}
    <text x="${x(km) + 6}" y="${y(finish) + 4}" class="cp-end">${num(finish)} m</text>
    ${kmTicks(Math.floor(km), x, BOTTOM + 18)}
  </svg>`;
  const list = `<ol class="cp-blocks">${blocks.map((b) => `<li><span class="cp-n">${b.n}</span><strong>${esc(b.label)}</strong><small>km ${b.from.toFixed(1)}–${b.to.toFixed(1)} · ${b.change >= 0 ? '+' : '−'}${num(Math.abs(b.change))} m</small></li>`).join('')}</ol>`;
  const tiles = [[`${km} km`, 'distance'], [`${num(course.climb)} m`, 'climb'], [`${num(start)} m`, 'start'], [`${num(finish)} m`, 'finish'], [`${num(course.climb / km)} m/km`, 'vertical density']];
  const stats = `<ul class="cp-tiles">${tiles.map(([v, k]) => `<li><strong>${v}</strong><span>${k}</span></li>`).join('')}</ul>`;
  return card(course.name, `${course.from} to ${course.to} · the three blocks of my pacing plan`, `<div class="np-scroll"><div class="cp-wide">${svg}</div></div>${list}${stats}`,
    `${course.name} course profile with the pacing blocks`);
}

// "1h15min14sec", "1:15:14" -> seconds
const timeSecs = (t) => {
  const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)min)?(?:(\d+)sec)?$/);
  return m && m[0] ? (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0)) : secs(t);
};
const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function renderAttempts(race, root) {
  const { course } = load(race, root);
  const plan = course.treadmill.segments.reduce((a, s) => a + secs(s[4]), 0);
  const runs = course.attempts.map((a, i) => ({ ...a, n: i + 1, s: timeSecs(a.time) }));
  // Bar scale from a few minutes under the fastest time to the slowest, so the differences show.
  const hi = Math.max(plan, ...runs.map((r) => r.s)) + 30, lo = Math.min(plan, ...runs.map((r) => r.s)) - 180;
  const pct = (s) => (((s - lo) / (hi - lo)) * 100).toFixed(1);
  const cards = runs.map((r, i) => {
    const prev = runs[i - 1], diff = r.s - plan, gain = prev ? prev.s - r.s : 0;
    const vsPlan = Math.abs(diff) <= 30 ? 'on plan' : `${diff > 0 ? '+' : '−'}${mmss(Math.abs(diff))} vs plan`;
    return `<a class="wo-card" href="https://www.strava.com/activities/${esc(r.strava)}" target="_blank" rel="noopener" aria-label="${esc(`Attempt ${r.n} on ${fmtDate(r.date)}: ${r.time}, ${vsPlan}. View on Strava`)}">
      <span class="wo-head"><span>Attempt ${r.n} · ${fmtDate(r.date)}</span>${gain > 0 ? `<span class="wo-gain">−${mmss(gain)}</span>` : ''}</span>
      <strong class="wo-time">${esc(r.time)}</strong>
      <span class="wo-meta">${r.km.toFixed(1)} km · ${r.avg_hr} bpm avg · <span class="${Math.abs(diff) <= 30 ? 'wo-ok' : 'wo-off'}">${vsPlan}</span></span>
      <span class="wo-bar"><span style="width:${pct(r.s)}%"></span><i style="left:${pct(plan)}%" title="Plan ${hms(plan)}"></i></span>
      <span class="wo-cta">View on Strava <span aria-hidden="true">↗</span></span>
    </a>`;
  }).join('');
  return `<div class="workout-cards">${cards}<p class="wo-legend"><i></i>Plan: ${hms(plan)} for the main set</p></div>`;
}

export function renderCoursePlan(spec, root = process.cwd()) {
  const [race, kind] = spec.split(':');
  if (kind === 'treadmill') return renderTreadmill(race, root);
  if (kind === 'pacing') return renderPacing(race, root);
  if (kind === 'attempts') return renderAttempts(race, root);
  throw new Error(`course-plan: unknown kind "${kind}" in [course-plan: ${spec.replace(':', ' ')}]`);
}
