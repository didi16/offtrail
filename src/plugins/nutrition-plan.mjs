// Markdown (Sätteri) plugin for build-time blocks. A paragraph that reads exactly
//   [nutrition-plan: omd-2026]     -> races/omd-2026-nutrition.yml (fuel map + table)
//   [elevation-chart: tbt-2026]    -> races/charts/tbt-2026-elevation.json (weekly bar chart)
//   [weekly-chart: <name>], [run-chart: <name> <kind>]  -> see src/lib/charts.mjs
//   [course-plan: <race> treadmill|pacing] -> races/<race>-course.yml, see src/lib/course-plan.mjs
// becomes a marker that src/middleware.ts fills in on every page render. Doing it there, not
// here, means editing the data updates the page right away: Astro caches this plugin's output.
import { defineHastPlugin } from 'satteri';

const textOf = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join(''));

export const nutritionPlan = defineHastPlugin({
  name: 'build-blocks',
  element: {
    filter: ['p'],
    visit(node, ctx) {
      const m = textOf(node).trim().match(/^\[(nutrition-plan|elevation-chart|weekly-chart|run-chart|course-plan):\s*([a-z0-9-]+)(?:\s+([a-z-]+))?\s*\]$/);
      if (m) ctx.replaceNode(node, { type: 'raw', value: `<div data-block="${m[1]}" data-slug="${m[3] ? `${m[2]}:${m[3]}` : m[2]}"></div>` });
    },
  },
});
