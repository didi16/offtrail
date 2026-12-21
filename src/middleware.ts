import { defineMiddleware } from 'astro:middleware';
// @ts-expect-error plain JS module
import { renderNutritionPlan } from './lib/nutrition-plan.mjs';
// @ts-expect-error plain JS module
import { renderElevationChart, renderWeeklyChart, renderRunChart } from './lib/charts.mjs';
// @ts-expect-error plain JS module
import { renderCoursePlan } from './lib/course-plan.mjs';

// Fill in the block markers left by src/plugins/nutrition-plan.mjs.
const RENDER: Record<string, (slug: string) => string> = {
  'nutrition-plan': renderNutritionPlan,
  'elevation-chart': renderElevationChart,
  'weekly-chart': renderWeeklyChart,
  'run-chart': renderRunChart,
  'course-plan': renderCoursePlan,
};
const MARKER = /<div data-block="([a-z-]+)" data-slug="([a-z0-9:-]+)"><\/div>/g;

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (!response.headers.get('content-type')?.includes('text/html')) return response;
  const html = await response.text();
  if (!html.includes('data-block=')) return new Response(html, response);
  return new Response(html.replace(MARKER, (m, kind: string, slug: string) => (RENDER[kind] ? RENDER[kind](slug) : m)), response);
});
