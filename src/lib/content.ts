import { getCollection, type CollectionEntry } from 'astro:content';
import { profile } from '../data/profile';

export type Project = CollectionEntry<'projects'>;
export type Experience = CollectionEntry<'experience'>;

export async function getProjects() {
  const all = (await getCollection('projects')).sort(
    (a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title),
  );
  return {
    featured: all.filter((p) => p.data.tier === 'featured'),
    openSource: all.filter((p) => p.data.tier === 'open-source'),
    archive: all.filter((p) => p.data.tier === 'archive'),
  };
}

/** Newest first; "present" sorts above any date. */
export async function getExperience() {
  const key = (e: Experience) => (e.data.end === 'present' ? '9999-12' : e.data.end);
  return (await getCollection('experience')).sort(
    (a, b) => b.data.start.localeCompare(a.data.start) || key(b).localeCompare(key(a)),
  );
}

/** Current role (end: present), newest start first. Undefined when there is none. */
export async function getCurrentRole() {
  return (await getExperience()).find((e) => e.data.end === 'present')?.data;
}

/**
 * Whole years since the earliest experience start, at build time (2008-04 → 18 in 2026-12).
 * Throws when there is no experience, so a broken collection cannot print "0+ years".
 */
export async function getYearsOfExperience(now = new Date()) {
  const starts = (await getCollection('experience')).map((e) => e.data.start).sort();
  const first = starts[0];
  if (!first) throw new Error('getYearsOfExperience: the experience collection is empty.');
  const [year, month] = first.split('-').map(Number) as [number, number];
  const months = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month);
  return Math.floor(months / 12);
}

/** Replaces every `{years}` in profile text. */
export function withYears(text: string, years: number) {
  return text.replaceAll('{years}', String(years));
}

/** Profile text with `{years}` filled in: intro, about and the home page description. */
export async function getProfileText() {
  const years = await getYearsOfExperience();
  return {
    years,
    intro: withYears(profile.intro, years),
    about: profile.about.map((p) => withYears(p, years)),
    description: withYears(profile.description, years),
  };
}

/** By `order` (entries without one go last), then title. */
export async function getTalks() {
  const order = (t: CollectionEntry<'talks'>) => t.data.order ?? Number.POSITIVE_INFINITY;
  return (await getCollection('talks')).sort(
    (a, b) => order(a) - order(b) || a.data.title.localeCompare(b.data.title),
  );
}

export async function getCredentials() {
  const all = (await getCollection('credentials')).sort((a, b) => b.data.year - a.data.year);
  return {
    awards: all.filter((c) => c.data.kind === 'award'),
    certificates: all.filter((c) => c.data.kind === 'certificate'),
  };
}

type LinkKind = 'site' | 'app' | 'repo';
export interface ProjectLink {
  kind: LinkKind;
  href: string;
  label: string;
}

const LABELS: Record<LinkKind, string> = { site: 'Website', app: 'Open app', repo: 'Source' };

/** At most two buttons. Priority site > app > repo; when a site exists the second is the repo. */
export function projectLinks(links: Project['data']['links']): ProjectLink[] {
  if (!links) return [];
  const ordered = (['site', 'app', 'repo'] as const)
    .map((kind) => ({ kind, href: links[kind] }))
    .filter((l): l is { kind: LinkKind; href: string } => Boolean(l.href));
  const [first, ...rest] = ordered;
  if (!first) return [];
  const second = first.kind === 'site' ? (rest.find((l) => l.kind === 'repo') ?? rest[0]) : rest[0];
  return [first, second]
    .filter((l): l is { kind: LinkKind; href: string } => Boolean(l))
    .map((l) => ({ ...l, label: LABELS[l.kind] }));
}
