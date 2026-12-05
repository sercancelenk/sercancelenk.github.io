import type { ImageMetadata } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';

/** How many posts the home page shows. */
export const WRITING_LIMIT = 6;

export type Post = CollectionEntry<'writing'>['data'] & { image: ImageMetadata | null };

// Cover loaders keyed by file name. Only covers of posts on the page are optimised (webp) and
// requested by visitors. Vite still emits the original file of every cover matched by this glob
// into dist/_astro, including covers that are not shown: that costs deploy size, not page weight.
const covers = import.meta.glob<{ default: ImageMetadata }>('../assets/writing/*.{jpg,png,webp,gif,avif}');
const coverByName = new Map(Object.entries(covers).map(([path, load]) => [path.split('/').pop() ?? '', load]));

/** Visible posts, newest first, with their cover resolved. A missing cover file fails the build. */
export async function getPosts(limit = WRITING_LIMIT): Promise<Post[]> {
  const posts = (await getCollection('writing'))
    .map((entry) => entry.data)
    .filter((post) => post.hidden !== true)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
    .slice(0, limit);

  return Promise.all(
    posts.map(async (post) => {
      if (post.cover === null) return { ...post, image: null };
      const load = coverByName.get(post.cover);
      if (!load) {
        throw new Error(
          `src/data/writing.json: "${post.title}" references cover "${post.cover}", but ` +
            `src/assets/writing/${post.cover} does not exist. Run "npm run writing:sync" or set "cover" to null.`,
        );
      }
      return { ...post, image: (await load()).default };
    }),
  );
}
