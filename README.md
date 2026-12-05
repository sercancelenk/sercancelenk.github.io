# sercancelenk.github.io

Personal site and CV of Sercan Çelenk, built with [Astro](https://astro.build) as a static site.
Content lives in small, schema-validated data files; themes are CSS files of design tokens.

- Home: `/` (work, writing, about, experience, talks, contact)
- CV: `/cv/` (shareable link: <https://sercancelenk.github.io/cv/>), PDF at `/cv.pdf`

## Run locally

Requires Node 22.23.4 or newer (Astro 7 requirement; developed on Node 24).

```sh
npm install
npm run dev        # http://localhost:4321, reloads on change
```

## Build and check

```sh
npm run check      # type check + content schema validation
npm run build      # static output in dist/
npm run preview    # serve dist/ at http://localhost:4321
```

A missing or invalid field in any content file fails both `check` and `build`, with the file name
and field in the error message. The contract is in `src/content.config.ts`.

## Add or edit a project

Add one YAML file to `src/content/projects/` (the file name becomes the id):

```yaml
title: "My Project"
tagline: "One line, at most 140 characters."
description: "One to three sentences. Shown on featured cards and on the CV."
tier: "featured"            # or "open-source"
order: 4                    # position within its tier, lower first
tags:                       # at most 6
  - "Go"
  - "Kafka"
links:                      # absolute URLs, at least one of site / app / repo
  site: "https://example.com/"
  repo: "https://github.com/sercancelenk/my-project"
icon: ../../assets/projects/my-project.svg   # optional; a monogram is generated otherwise
year: 2026                  # optional
```

Cards show at most two buttons: site, then app, then repo; when a site exists the second button
is the repo. Put icons in `src/assets/projects/`. Projects with the same `order` are sorted by title.

**Tiers.** `featured` (large cards) and `open-source` (small cards) must have `links`. `archive`
is "Earlier work": projects with no public link (closed source, employer-owned or retired). For
`archive`, `links` is optional and two extra optional fields are shown: `org` (where it was built,
e.g. an employer or "Personal") and `period` (free text such as "2013–2015" or "from 2018"; `year`
is used when there is no period). Archive entries are listed under the open-source grid on `/`
(title, org and period, text, tags; no buttons) and as "Selected earlier projects" on `/cv/`.

```yaml
title: "My earlier project"
tagline: "One line about what it was."
description: "Stack and what it did."
tier: "archive"
order: 2
org: "Company"               # optional
period: "2013–2015"          # optional
tags:
  - "Spring Boot"
```

## Add an experience entry

Add one YAML file to `src/content/experience/` (name it `YYYY-MM-company.yaml` for readability).
Entries are sorted by `start`, newest first. A role with `highlights` or `stack` is shown in full on
`/` and `/cv/`; a role with only a summary is shown compact. The earliest `start` also drives the
"N+ years" figure (see below).

```yaml
company: "Company"
role: "Role"
start: "2026-01"            # YYYY-MM
end: "present"              # YYYY-MM or present
location: "City"            # optional
summary: "One sentence about the scope."
highlights:
  - "What you did and why it mattered"
stack:
  - "Java"
```

Talks (`src/content/talks/`), awards and certificates (`src/content/credentials/`) work the same
way. Talks take an optional `order` (lower first; talks without one go last) and are otherwise
sorted by title; credentials are sorted by year, newest first. A block whose list is empty (for
example no awards) is not shown at all. Profile text (headline, intro, about, focus areas,
education, links, CV file name) is in `src/data/profile.ts`. The page title and the JSON-LD job
title come from the current role (the experience entry with `end: "present"`).

**Years of experience.** `intro`, `about` and `description` in `src/data/profile.ts` may contain
`{years}`. It is replaced at build time with the whole years since the earliest experience `start`
(`getYearsOfExperience` in `src/lib/content.ts`), so the figure updates on the next build and is
never typed by hand. It appears in the hero intro, the About text, the home page meta description
and the CV summary.

**Skills.** `skills` in `src/data/profile.ts` is a list of groups, each `{ group, items }`. Every
group is rendered as a label with tags in the Skills section on `/` (after Experience) and as one
line per group on `/cv/`. There are no levels or percentages on purpose. Add a group or an item by
editing that list; an empty group fails the build.

## Add a theme

1. Create `src/styles/themes/<id>.css` (the file name must be the id) that sets every colour token
   listed at the top of `src/styles/tokens.css` under `[data-theme='<id>'] { ... }`. Nothing else
   goes in the file: no `:root`, no media queries.
2. Add one line to the registry in `src/themes.ts`: `{ id: '<id>', label: 'Name', colorScheme: 'light' | 'dark' }`.
   `colorScheme` sets the CSS `color-scheme` (form controls, scrollbars) while the theme is active.

No component changes are needed: theme files are bundled automatically and the theme button cycles
through the registry. Every theme file is scoped to its own `[data-theme]`, because the order of
theme files in the bundle is not fixed.

**Default theme.** `defaultTheme` in `src/themes.ts` (currently `dark`) is the only place to change
it. Every page is rendered with `data-theme="<defaultTheme>"`, so first-time visitors and visitors
without JavaScript get the default, whatever their OS colour setting. A theme picked with the
switcher is stored in `localStorage` and applied by a small script in `<head>` before first paint.
`<meta name="theme-color">` follows the active theme (its `--color-bg`). Keep text contrast at
4.5:1 or more (WCAG AA). Printing and the CV PDF always use light colours (`src/styles/print.css`).

## Regenerate the CV PDF

The CV page is rendered from the same content. After changing content:

```sh
npm run cv:pdf
```

This builds the site, serves `dist/` locally and prints `/cv/` with an installed Google Chrome in
headless mode. It writes `public/cv.pdf` and `public/doc/sercancelenk_resume.pdf` (kept so older
shared links still work) and copies both into `dist/`. If Chrome is not in the default location,
set `CHROME_PATH=/path/to/chrome`. Commit the regenerated PDFs. The CV has no page cap: it carries
every role, skills, projects and credentials. The script only warns beyond five pages, which
would point to a print-layout bug. Roles and projects are kept whole across page breaks.

## Writing (Medium articles)

The "Writing" section on the home page shows the newest Medium articles as cards (title, date,
excerpt, up to 3 tags, cover image) and links to each article on Medium. The visitor's browser
never contacts Medium: posts and covers are stored in this repository and the build only reads
them. The number of cards is `WRITING_LIMIT` in `src/lib/writing.ts` (6). The section and its nav
link disappear when there are no visible posts. The CV does not include articles.

Refresh by hand:

```sh
npm run writing:sync
```

This reads the RSS feed of `links.medium` in `src/data/profile.ts`
(`https://medium.com/feed/@sercan.celenk`), writes `src/data/writing.json` (newest first) and
downloads each article's first image into `src/assets/writing/`. Commit both. Notes:

- Medium's feed only contains the **latest 10 posts**. Posts already in `writing.json` stay there
  when they drop out of the feed, so older articles persist once stored. Posts still in the feed
  are updated on every sync.
- If the feed cannot be fetched or has no valid posts, the command fails and changes nothing.
  A failed cover download only gives a warning and `"cover": null` (the card shows a neutral
  placeholder).
- A cover is downloaded once per article; to fetch it again, delete the file from
  `src/assets/writing/` and sync.
- A second sync with an unchanged feed changes no file.
- For testing, `MEDIUM_FEED_URL=<url> npm run writing:sync` reads another feed.

To remove an article from the site, set `"hidden": true` on it in `src/data/writing.json`. Sync keeps
that flag. Deleting the entry instead only works for posts no longer in the feed: a sync re-adds
any post that is still among the latest 10.

Everything from the feed is treated as untrusted text: it is stored as plain strings (no HTML) and
rendered with Astro's default escaping. A cover file referenced in the JSON but missing from
`src/assets/writing/` fails the build with a message naming the post.

## Reserved paths

Do not create pages or files at `/cadence`, `/breezy` or `/hazzmon-io`: those paths on
`sercancelenk.github.io` are served by the GitHub Pages sites of those repositories.
`/doc/sercancelenk_resume.pdf` must keep existing for old links.

## Deployment

Pushing to `develop` runs `.github/workflows/deploy.yml` (it can also be started by hand from the
Actions tab): `npm ci` → `npm run check` → `npm run build` → deploy `dist/` to GitHub Pages.

- One-time setting: repository **Settings → Pages → Source** must be **GitHub Actions**.
- On the first deploy, switch Settings → Pages → Source to **GitHub Actions** first and only then push `develop`; if the order is reversed, the old `/docs` source no longer exists and the site stays broken until the Source is changed.
- The Node version comes from `.nvmrc`.
- The workflow does not touch the network for content. It uses the committed `public/cv.pdf` and
  `src/data/writing.json` (with `src/assets/writing/`) as they are. When content changes, run
  `npm run cv:pdf` and/or `npm run writing:sync` locally, then commit the results before pushing.
- A failing `check` or `build` stops the deploy; the live site keeps the previous version.

**Rollback:** revert the commit on `develop` and push; the workflow deploys the previous state.
For a full fallback to the old site, set Pages back to **Deploy from a branch**, `develop`, `/docs`,
on a commit that still contains `docs/`.

## License

MIT, see `LICENSE`.
