import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Blog posts: one folder per post with index.md (or index.mdx) and its images.
const blog = defineCollection({
  loader: glob({ pattern: '*/index.{md,mdx}', base: './src/content/blog' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      date: z.coerce.date(),
      description: z.string().default(''),
      categories: z.array(z.string()).default([]),
      tags: z.array(z.string()).default([]),
      cover: image().optional(),
      // Headline numbers shown on cards and the post header.
      stats: z
        .object({
          distance: z.number().optional(), // km
          elevation: z.number().optional(), // m of climbing
          time: z.string().optional(), // free text: "23h 25m", "7 days"
          note: z.string().optional(), // e.g. "DNF"
        })
        .optional(),
      draft: z.boolean().default(false),
    }),
});

// Standalone pages such as About, served at /<slug>/.
const pages = defineCollection({
  loader: glob({ pattern: '*/index.{md,mdx}', base: './src/content/pages' }),
  schema: z.object({ title: z.string() }),
});

export const collections = { blog, pages };
