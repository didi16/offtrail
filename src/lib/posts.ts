import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

export const slugify = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Published posts, newest first. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', ({ data }) => import.meta.env.DEV || !data.draft);
  return posts.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

/** A post lives at /<slug>/, where the slug is its folder name. */
export function postUrl(post: Post): string {
  return `/${post.id}/`;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Estimated reading time in minutes (≈220 words per minute, Markdown syntax ignored). */
export function readingMinutes(post: Post): number {
  const text = (post.body ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_|`-]/g, ' ');
  const words = text.split(/\s+/).filter((w) => /\w/.test(w)).length;
  return Math.max(1, Math.round(words / 220));
}

/** The stories either side of a post (newer first), wrapping around at the ends. */
export function neighbours(posts: Post[], post: Post): Post[] {
  const i = posts.findIndex((p) => p.id === post.id);
  const picks = [posts[i - 1], posts[i + 1]].filter(Boolean) as Post[];
  for (const p of posts) if (picks.length < 2 && p.id !== post.id && !picks.includes(p)) picks.push(p);
  return picks;
}
