// Line icons (24×24, stroke = currentColor), shared by Astro components and Markdown plugins.
export const ICON_PATHS = {
  distance: '<path d="M4 19c3-1 4-4 6-6s5-2 6-5 2-4 4-4"/><circle cx="4" cy="19" r="1.8"/><circle cx="20" cy="4" r="1.8"/>',
  elevation: '<path d="M2 20 9 8l4 6 3-4 6 10Z"/><path d="m9 8 1.8 3"/>',
  time: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  place: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  stay: '<path d="M3 20V7M3 14h18v6M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>',
};

export function iconSvg(name, size = 18) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}
