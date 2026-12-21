/**
 * Progressive enhancement for post images.
 * - `.gallery` blocks (2+ photos) become swipeable strips with prev/next buttons and a counter.
 *   Without JS they still scroll and snap horizontally; this only adds controls.
 * - Tall single photos are framed at 4:5 so they don't fill the whole screen.
 * - Every photo in a post opens in a full-screen lightbox (swipe, arrow keys, Esc).
 */

const ARROW = {
  prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

function button(cls: string, label: string, icon: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.setAttribute('aria-label', label);
  b.innerHTML = icon;
  return b;
}

/** Largest candidate in an <img>'s srcset (falls back to its current source). */
function largestSrc(img: HTMLImageElement): string {
  const best = (img.getAttribute('srcset') ?? '')
    .split(',')
    .map((c) => c.trim().split(/\s+/))
    .filter(([url, w]) => url && w?.endsWith('w'))
    .sort((a, b) => parseInt(b[1]) - parseInt(a[1]))[0];
  return best?.[0] ?? img.currentSrc ?? img.src;
}

function enhanceCarousel(track: HTMLElement) {
  const slides = [...track.querySelectorAll<HTMLElement>(':scope > p')];
  const wrap = document.createElement('div');
  wrap.className = 'carousel';
  track.replaceWith(wrap);
  wrap.append(track);
  track.classList.add('carousel-track');
  track.tabIndex = 0;
  track.setAttribute('role', 'region');
  track.setAttribute('aria-label', `Photo gallery, ${slides.length} photos`);
  // Photos are shown at most ~40rem wide: don't let the browser fetch 2400px versions.
  track.querySelectorAll('img').forEach((img) => img.setAttribute('sizes', '(max-width: 48rem) 90vw, 40rem'));

  const prev = button('carousel-btn prev', 'Previous photo', ARROW.prev);
  const next = button('carousel-btn next', 'Next photo', ARROW.next);
  const count = document.createElement('div');
  count.className = 'carousel-count';
  wrap.append(prev, next, count);

  const current = () => {
    const x = track.scrollLeft;
    let best = 0;
    slides.forEach((s, i) => {
      if (Math.abs(s.offsetLeft - slides[0].offsetLeft - x) < Math.abs(slides[best].offsetLeft - slides[0].offsetLeft - x)) best = i;
    });
    return best;
  };
  const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
  const update = () => {
    const i = atEnd() ? slides.length - 1 : current();
    count.textContent = `${i + 1} / ${slides.length}`;
    prev.disabled = track.scrollLeft <= 4;
    next.disabled = atEnd();
  };
  const go = (i: number) => {
    const target = slides[Math.max(0, Math.min(slides.length - 1, i))];
    track.scrollTo({ left: target.offsetLeft - slides[0].offsetLeft, behavior: 'smooth' });
  };
  prev.addEventListener('click', () => go(current() - 1));
  next.addEventListener('click', () => go(current() + 1));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(current() + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(current() - 1); }
  });
  track.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
}

function createLightbox() {
  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', 'Photo viewer');
  const img = document.createElement('img');
  img.alt = '';
  const close = button('lb-btn lb-close', 'Close', ARROW.close);
  const prev = button('lb-btn lb-prev', 'Previous photo', ARROW.prev);
  const next = button('lb-btn lb-next', 'Next photo', ARROW.next);
  const count = document.createElement('div');
  count.className = 'lb-count';
  dialog.append(img, close, prev, next, count);
  document.body.append(dialog);

  let set: HTMLImageElement[] = [];
  let index = 0;
  const show = (i: number) => {
    index = (i + set.length) % set.length;
    img.src = largestSrc(set[index]);
    img.alt = set[index].alt;
    count.textContent = set.length > 1 ? `${index + 1} / ${set.length}` : '';
    prev.hidden = next.hidden = set.length < 2;
  };
  const open = (images: HTMLImageElement[], start: number) => {
    set = images;
    show(start);
    dialog.showModal();
  };

  close.addEventListener('click', () => dialog.close());
  prev.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') show(index + 1);
    if (e.key === 'ArrowLeft') show(index - 1);
  });
  let startX = 0;
  dialog.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  dialog.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
  });
  return open;
}

const prose = document.querySelector<HTMLElement>('.prose');
if (prose) {
  // Tall single photos get a 4:5 frame (full photo in the lightbox). Uses the width/height
  // attributes, so it works before the image has loaded.
  prose.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    const w = Number(img.getAttribute('width'));
    const h = Number(img.getAttribute('height'));
    const parent = img.parentElement;
    if (!w || !h || h / w < 1.15 || img.closest('.gallery') || parent?.tagName !== 'P' || parent.children.length !== 1) return;
    parent.classList.add('portrait');
    img.setAttribute('sizes', '(max-width: 30rem) 100vw, 26rem');
  });
  prose.querySelectorAll<HTMLElement>('.gallery').forEach(enhanceCarousel);
  const open = createLightbox();
  prose.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    const group = img.closest('.carousel-track');
    img.classList.add('zoomable');
    img.addEventListener('click', () => {
      const set = group ? [...group.querySelectorAll('img')] : [img];
      open(set, set.indexOf(img));
    });
  });
}
