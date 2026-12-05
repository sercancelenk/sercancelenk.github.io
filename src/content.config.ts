// The content contract. A missing or invalid field fails `npm run check` and `npm run build`.
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const httpUrl = z.url({ protocol: /^https?$/ });

// Tiers: `featured` and `open-source` are cards with buttons, so they need at least one link.
// `archive` is "Earlier work": projects with no public link (closed source, retired, employer-owned).
const projects = defineCollection({
  loader: glob({ pattern: '**/*.{yaml,yml}', base: './src/content/projects' }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().min(1),
        tagline: z.string().min(1).max(140),
        description: z.string().min(1).max(500),
        tier: z.enum(['featured', 'open-source', 'archive']),
        order: z.number(),
        tags: z.array(z.string().min(1)).max(6),
        links: z
          .object({ site: httpUrl.optional(), app: httpUrl.optional(), repo: httpUrl.optional() })
          .strict()
          .refine((l) => Boolean(l.site || l.app || l.repo), 'At least one of site, app or repo is required')
          .optional(),
        icon: image().optional(),
        year: z.number().int().min(1990).max(2100).optional(),
        /** Free-text period for archive entries, e.g. "2013–2015" or "from 2018". */
        period: z.string().min(1).max(40).optional(),
        /** Where it was built, e.g. an employer or "Personal". */
        org: z.string().min(1).max(60).optional(),
      })
      .refine((p) => p.tier === 'archive' || p.links !== undefined, {
        message: 'links is required for featured and open-source projects',
        path: ['links'],
      }),
});

const experience = defineCollection({
  loader: glob({ pattern: '**/*.{yaml,yml}', base: './src/content/experience' }),
  schema: z
    .object({
      company: z.string().min(1),
      role: z.string().min(1),
      start: yearMonth,
      end: z.union([yearMonth, z.literal('present')]),
      location: z.string().optional(),
      summary: z.string().min(1),
      highlights: z.array(z.string().min(1)),
      stack: z.array(z.string().min(1)),
    })
    .refine((e) => e.end === 'present' || e.end >= e.start, 'end must not be before start'),
});

const talks = defineCollection({
  loader: glob({ pattern: '**/*.{yaml,yml}', base: './src/content/talks' }),
  schema: z.object({
    title: z.string().min(1),
    venue: z.string().min(1),
    year: z.number().int().optional(),
    order: z.number().optional(),
  }),
});

const credentials = defineCollection({
  loader: glob({ pattern: '**/*.{yaml,yml}', base: './src/content/credentials' }),
  schema: z.object({
    title: z.string().min(1),
    issuer: z.string().min(1),
    year: z.number().int(),
    kind: z.enum(['award', 'certificate']),
  }),
});

// Medium posts, written by `npm run writing:sync` (one JSON array). Feed text is untrusted:
// plain strings only, rendered with Astro's default escaping.
const writing = defineCollection({
  loader: file('./src/data/writing.json'),
  schema: z
    .object({
      id: z.string().min(1),
      title: z.string().min(1).max(300),
      url: z
        .url({ protocol: /^https$/ })
        .refine((u) => {
          const url = new URL(u);
          return url.hostname === 'medium.com' && !url.search && !url.hash;
        }, 'Must be a https://medium.com/… URL without query string or fragment'),
      date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Use YYYY-MM-DD'),
      tags: z.array(z.string().min(1)).max(4),
      excerpt: z.string().max(180),
      cover: z
        .string()
        .regex(/^[a-z0-9-]+\.(jpg|png|webp|gif|avif)$/, 'A file name in src/assets/writing/')
        .nullable(),
      hidden: z.boolean().optional(),
    })
    .strict(),
});

export const collections = { projects, experience, talks, credentials, writing };

// Profile is a single record, so it lives in src/data/profile.ts and is validated with this schema.
export const profileSchema = z.object({
  name: z.string().min(1),
  headline: z.string().min(1),
  location: z.string().min(1),
  /** `{years}` is replaced at build time with the years since the earliest experience start. */
  intro: z.string().min(1).max(220),
  about: z.array(z.string().min(1)).min(1),
  /** Meta description of the home page; may use `{years}`. */
  description: z.string().min(1).max(200),
  email: z.email(),
  links: z.object({
    github: httpUrl,
    linkedin: httpUrl,
    medium: z.string().regex(/^https:\/\/medium\.com\/@[\w.-]+$/, 'Use https://medium.com/@user'),
  }),
  focus: z.array(z.string().min(1)).min(1),
  education: z.object({
    school: z.string().min(1),
    field: z.string().min(1),
    start: z.number().int(),
    end: z.number().int(),
  }),
  languages: z.array(z.string().min(1)).optional(),
  /** Grouped skill tags (no levels). Rendered on / and /cv/. */
  skills: z
    .array(z.object({ group: z.string().min(1), items: z.array(z.string().min(1)).min(1) }).strict())
    .min(1),
  cv: z.object({
    pdfPath: z.string().startsWith('/'),
    /** File name offered by every "Download CV" link. */
    fileName: z.string().regex(/^[\w.-]+\.pdf$/, 'A plain file name ending in .pdf'),
  }),
});

export type Profile = z.infer<typeof profileSchema>;
