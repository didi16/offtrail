// Markdown (Sätteri) plugin: a paragraph written as
//   📍 Arouca, Portugal | 🏃 103.48km | ⛰️ 6847m elevation gain | ⏱️ 23h 25m 35s [View on Strava](…)
// (or 🏨 Hotel … for multi-day trips) becomes a stat strip with the same icons and
// number styling as the post header. Authors keep writing the simple one-liner.
import { defineHastPlugin } from 'satteri';
import { iconSvg } from '../lib/icons.mjs';

const KINDS = [
  ['📍', 'place'],
  ['🏨', 'stay'],
  ['🏃', 'distance'],
  ['⛰️', 'elevation'],
  ['⛰', 'elevation'],
  ['⏱️', 'time'],
  ['⏱', 'time'],
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function textOf(node) {
  if (node.type === 'text') return node.value;
  return (node.children ?? []).map(textOf).join('');
}

/** "103.48kms" -> <strong>103.48</strong><span>km</span>; "6847m elevation gain" -> 6,847 m D+; free text stays. */
function formatValue(kind, raw) {
  const m = raw.match(/^([\d.,]+)\s*(kms?|m)\b\s*(.*)$/i);
  if (!m || (kind !== 'distance' && kind !== 'elevation')) return `<strong>${esc(raw)}</strong>`;
  const unit = kind === 'distance' ? 'km' : 'm D+';
  const n = Number(m[1].replace(/,/g, ''));
  const value = kind === 'elevation' ? n.toLocaleString('en-GB') : m[1];
  const rest = m[3].replace(/^elevation gain\s*/i, '').trim();
  return `<strong>${esc(value)}</strong><span>${unit}</span>${rest ? ` <em>${esc(rest)}</em>` : ''}`;
}

export const statLines = defineHastPlugin({
  name: 'stat-lines',
  element: {
    filter: ['p'],
    visit(node, ctx) {
      const text = textOf(node).trim();
      if (!text.startsWith('📍') && !text.startsWith('🏨')) return;
      const link = (node.children ?? []).find((c) => c.type === 'element' && c.tagName === 'a');
      const linkText = link ? textOf(link) : '';
      const body = link ? text.slice(0, text.lastIndexOf(linkText)) : text;
      const parts = body.split('|').map((s) => s.trim()).filter(Boolean);

      let where = '';
      const stats = [];
      for (const part of parts) {
        const hit = KINDS.find(([emoji]) => part.startsWith(emoji));
        if (!hit) continue;
        const [emoji, kind] = hit;
        const value = part.slice(emoji.length).replace(/^️/, '').trim();
        if (kind === 'place' || kind === 'stay') {
          where = `<span class="ss-where">${iconSvg(kind)}<span>${esc(value)}</span></span>`;
        } else {
          stats.push(`<li>${iconSvg(kind)}${formatValue(kind, value)}</li>`);
        }
      }
      const href = link ? String(link.properties?.href ?? '') : '';
      const linkHtml = link
        ? `<a class="ss-link" href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ''}>${esc(linkText.trim())}</a>`
        : '';
      ctx.replaceNode(node, {
        type: 'raw',
        value: `<div class="stat-strip">${where}<ul class="stats">${stats.join('')}</ul>${linkHtml}</div>`,
      });
    },
  },
});
