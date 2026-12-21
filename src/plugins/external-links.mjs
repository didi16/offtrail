// Markdown (Sätteri) plugin: links that leave offtrail.run open in a new tab,
// so readers keep the post open while they look at Strava, maps, shops, etc.
import { defineHastPlugin } from 'satteri';

const OWN_HOSTS = new Set(['offtrail.run', 'www.offtrail.run']);

export const externalLinks = defineHastPlugin({
  name: 'external-links',
  element: {
    filter: ['a'],
    visit(node, ctx) {
      const href = String(node.properties?.href ?? '');
      if (!/^https?:\/\//i.test(href)) return; // relative links, #anchors, mailto: stay as they are
      if (OWN_HOSTS.has(new URL(href).hostname)) return;
      ctx.setProperty(node, 'target', '_blank');
      // noopener: the new tab can't control this one. No noreferrer, so sites still see the visit came from here.
      ctx.setProperty(node, 'rel', ['noopener']);
    },
  },
});
