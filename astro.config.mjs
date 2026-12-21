// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { satteri } from '@astrojs/markdown-satteri';
import { externalLinks } from './src/plugins/external-links.mjs';
import { statLines } from './src/plugins/stat-lines.mjs';
import { nutritionPlan } from './src/plugins/nutrition-plan.mjs';

// Posts that were on the old WordPress site at /YYYY/MM/DD/<slug>/: those addresses keep working
// and forward to the short one. Posts written since then never had a dated address.
const wordpressPosts = [
  '2025/10/01/trail-running-2024',
  '2026/02/11/thoughts-on-tenerife-training-block',
  '2026/02/17/hiking-the-gr132-in-la-gomera',
  '2026/04/02/tenerife-blue-trail-2026',
  '2026/05/10/100m-oh-meu-deus-by-utmb-dnf',
  '2026/11/09/ultra-trail-serra-da-freita-100k',
];

export default defineConfig({
  site: 'https://offtrail.run',
  trailingSlash: 'always',
  redirects: Object.fromEntries(wordpressPosts.map((p) => [`/${p}/`, `/${p.split('/').pop()}/`])),
  integrations: [mdx(), sitemap({ filter: (page) => !page.includes('/lab/') })],
  // Body images get srcset/sizes so phones download small versions.
  image: { layout: 'constrained' },
  markdown: { processor: satteri({ hastPlugins: [externalLinks, statLines, nutritionPlan] }) },
});
