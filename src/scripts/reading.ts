/**
 * Reading aids for long posts:
 * - a thin progress bar at the top of the screen;
 * - a floating "Contents" button (when the post has an "In this story" box) that opens the
 *   list from anywhere in the post. It appears once the reader has scrolled past the box.
 */

const article = document.querySelector<HTMLElement>('.post');
const bar = document.querySelector<HTMLElement>('.read-progress span');
const toc = document.querySelector<HTMLElement>('.prose .toc');

if (article && bar) {
  const update = () => {
    const start = article.offsetTop;
    const end = start + article.offsetHeight - innerHeight;
    const progress = Math.min(1, Math.max(0, (scrollY - start) / Math.max(1, end - start)));
    bar.style.transform = `scaleX(${progress})`;
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
}

if (toc) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'toc-fab';
  button.setAttribute('aria-haspopup', 'dialog');
  button.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span>Contents</span>';

  const sheet = document.createElement('dialog');
  sheet.className = 'toc-sheet';
  sheet.setAttribute('aria-label', 'In this story');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toc-sheet-close';
  close.setAttribute('aria-label', 'Close contents');
  close.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  // Wrapped in .prose so the copy picks up the same numbered "In this story" styling.
  const list = document.createElement('div');
  list.className = 'prose';
  list.append(toc.cloneNode(true));
  sheet.append(close, list);
  document.body.append(button, sheet);

  button.addEventListener('click', () => sheet.showModal());
  close.addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.close();
    if ((e.target as HTMLElement).closest('a')) sheet.close(); // jump to the section, then get out of the way
  });

  // Show the button only after the in-post contents box has scrolled out of view.
  // Also step aside while an interactive block (the race explorer) is on screen, so it never covers it.
  const interactive = new Set<Element>();
  const toggle = () => button.classList.toggle('visible', toc.getBoundingClientRect().bottom < 0 && interactive.size === 0);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? interactive.add(e.target) : interactive.delete(e.target);
    toggle();
  });
  document.querySelectorAll('.race-explorer, .trip-map').forEach((el) => io.observe(el));
  addEventListener('scroll', toggle, { passive: true });
  toggle();
}

// Weekly elevation charts that scroll sideways on phones: start at the most recent weeks.
document.querySelectorAll<HTMLElement>('.ec-scroll').forEach((el) => { el.scrollLeft = el.scrollWidth; });
