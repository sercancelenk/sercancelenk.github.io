#!/usr/bin/env node
// Pulls the latest posts from the Medium RSS feed into src/data/writing.json and downloads cover
// images into src/assets/writing/. Run by hand (`npm run writing:sync`); the build never touches
// the network. Node built-ins only.
//
// Everything in the feed is untrusted: it is reduced to plain strings here and rendered with
// Astro's default escaping. No HTML from the feed is stored. Parsing is linear in the input size
// (no regex that can backtrack across the whole document), so a broken or hostile feed fails fast.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_FILE = join(root, 'src', 'data', 'writing.json');
const COVER_DIR = join(root, 'src', 'assets', 'writing');
const PROFILE_FILE = join(root, 'src', 'data', 'profile.ts');

const FEED_TIMEOUT_MS = 20_000;
const FEED_MAX_BYTES = 5 * 1024 * 1024;
const CONTENT_SCAN_BYTES = 200 * 1024; // excerpt and first image are always near the top
const COVER_TIMEOUT_MS = 15_000;
const COVER_MAX_BYTES = 5 * 1024 * 1024;
const COVER_HOSTS = new Set(['cdn-images-1.medium.com', 'miro.medium.com']);
const COVER_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const COVER_EXTS = new Set(Object.values(COVER_TYPES));
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const MAX_TAGS = 4;
const EXCERPT_MAX = 180;
// Medium posts often open with a one-line pseudo-heading ("🚀 Introduction") written as a <p>;
// prefer the first paragraph that reads like a sentence, else the first non-empty one.
const EXCERPT_MIN = 40;
const MAX_REDIRECTS = 5;

const log = (m) => console.log(`writing:sync: ${m}`);
const warn = (m) => console.warn(`writing:sync: warning: ${m}`);
function fail(message) {
  console.error(`writing:sync: ${message}`);
  process.exit(1);
}

// ---- Feed URL ---------------------------------------------------------------------------------

function feedUrl() {
  if (process.env.MEDIUM_FEED_URL) return process.env.MEDIUM_FEED_URL;
  // profile.ts is the single source of the Medium profile URL.
  const match = readFileSync(PROFILE_FILE, 'utf8').match(/medium:\s*'(https:\/\/medium\.com\/@[\w.-]+)\/?'/);
  if (!match) fail('could not find links.medium (https://medium.com/@user) in src/data/profile.ts.');
  const user = new URL(match[1]).pathname.replace(/^\//, ''); // "@user"
  return `https://medium.com/feed/${user}`;
}

/** https everywhere; plain http only for a local test server. */
function feedUrlAllowed(url) {
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname));
}

// ---- HTTP with limits -------------------------------------------------------------------------

async function readLimited(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`response larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * GET with redirects followed by hand: every hop (including the first) must pass `allowed`,
 * and a redirect's body is cancelled before the next request.
 */
async function getFollowing(url, { allowed, timeoutMs, headers }) {
  const signal = AbortSignal.timeout(timeoutMs);
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!allowed(current, hop)) throw new Error(`refusing ${current.protocol}//${current.host}`);
    const response = await fetch(current, { redirect: 'manual', signal, headers });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (!location) throw new Error(`redirect without location (HTTP ${response.status})`);
      current = new URL(location, current);
      continue;
    }
    return response;
  }
  throw new Error('too many redirects');
}

async function fetchFeed(url) {
  const response = await getFollowing(url, {
    // The first URL may be a local http test server; redirects must go to https.
    allowed: (u, hop) => (hop === 0 ? feedUrlAllowed(u) : u.protocol === 'https:'),
    timeoutMs: FEED_TIMEOUT_MS,
    headers: { accept: 'application/rss+xml, application/xml, text/xml' },
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  return (await readLimited(response, FEED_MAX_BYTES)).toString('utf8');
}

/** File signature of a supported image type, or null. Content-Type alone is not trusted. */
function sniffImage(bytes) {
  const b = bytes;
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (b.length >= 12 && b.subarray(4, 8).toString('latin1') === 'ftyp' && /^avi[fs]$/.test(b.subarray(8, 12).toString('latin1'))) return 'avif';
  return null;
}

async function fetchCover(url) {
  const response = await getFollowing(url, {
    allowed: (u) => u.protocol === 'https:' && COVER_HOSTS.has(u.hostname),
    timeoutMs: COVER_TIMEOUT_MS,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = COVER_TYPES[type];
  if (!ext) {
    await response.body?.cancel();
    throw new Error(`unsupported content-type "${type || 'none'}"`);
  }
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > COVER_MAX_BYTES) {
    await response.body?.cancel();
    throw new Error(`image larger than ${COVER_MAX_BYTES} bytes`);
  }
  const bytes = await readLimited(response, COVER_MAX_BYTES);
  const actual = sniffImage(bytes);
  if (actual !== ext) throw new Error(`body is not a ${type} image (signature: ${actual ?? 'unknown'})`);
  return { ext, bytes };
}

// ---- Parsing (no XML dependency; Medium's feed is regular RSS 2.0) -----------------------------

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

/**
 * Inner text of every <tag>…</tag> in order, found with indexOf. Linear: once a closing tag is
 * missing, no later element can be complete, so the scan stops.
 */
function elements(xml, tag, limit = Infinity) {
  const open = new RegExp(`<${tag}(?:\\s[^<>]*)?>`, 'g');
  const close = `</${tag}>`;
  const out = [];
  let match;
  while (out.length < limit && (match = open.exec(xml))) {
    const start = match.index + match[0].length;
    const end = xml.indexOf(close, start);
    if (end === -1) break;
    out.push(xml.slice(start, end));
    open.lastIndex = end + close.length;
  }
  return out;
}

/** Raw text of an element: CDATA content as-is, otherwise the source text (decoded once later). */
function unwrap(raw) {
  const trimmed = raw.trim();
  return trimmed.startsWith('<![CDATA[') && trimmed.endsWith(']]>') ? trimmed.slice(9, -3) : raw;
}

const field = (xml, tag) => unwrap(elements(xml, tag, 1)[0] ?? '');
const fields = (xml, tag) => elements(xml, tag).map(unwrap);

/** HTML fragment -> plain text: tags removed, entities decoded once, whitespace collapsed. */
function plainText(html) {
  return decodeEntities(html.replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Paragraphs in order. Linear: each paragraph runs to the next </p>, and scanning resumes after
 * it, so no character is read twice (a stray <p> inside a paragraph is part of its text).
 */
function paragraphs(html) {
  const open = /<p(?:\s[^<>]*)?>/gi;
  const out = [];
  let match;
  while ((match = open.exec(html))) {
    const start = match.index + match[0].length;
    const close = html.indexOf('</p>', start);
    if (close === -1) break; // no later paragraph can be closed either
    open.lastIndex = close + 4;
    const text = plainText(html.slice(start, close));
    if (text) {
      out.push(text);
      if (text.length >= EXCERPT_MIN) break; // that is the excerpt; no need to read further
    }
  }
  return out;
}

function excerptOf(html) {
  const list = paragraphs(html);
  const text = list.find((p) => p.length >= EXCERPT_MIN) ?? list[0] ?? '';
  return truncate(text, EXCERPT_MAX);
}

function truncate(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

function coverUrlOf(html) {
  for (const match of html.matchAll(/<img\b[^<>]*?\bsrc\s*=\s*["']([^"'<>]+)["']/gi)) {
    try {
      const url = new URL(decodeEntities(match[1]));
      if (url.protocol === 'https:' && COVER_HOSTS.has(url.hostname)) return url.href;
    } catch {
      /* not a URL: ignore */
    }
  }
  return null;
}

/** Medium's post id: the hex after /p/ in the guid, else the hex suffix of the URL slug. */
function postIdOf(guid, url) {
  const fromGuid = guid.match(/\/p\/([0-9a-f]{8,16})$/);
  if (fromGuid) return fromGuid[1];
  const fromUrl = url.pathname.match(/-([0-9a-f]{8,16})\/?$/);
  return fromUrl ? fromUrl[1] : null;
}

function parseItem(xml) {
  const title = plainText(field(xml, 'title'));
  const id = plainText(field(xml, 'guid'));
  const link = plainText(field(xml, 'link'));
  const pubDate = plainText(field(xml, 'pubDate'));
  if (!title || !id || !link || !pubDate) {
    warn(`skipping an item with a missing title, guid, link or pubDate (${title || id || 'untitled'})`);
    return null;
  }
  let url;
  try {
    url = new URL(link);
  } catch {
    warn(`skipping "${title}": link is not a URL`);
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'medium.com') {
    warn(`skipping "${title}": link is not https://medium.com/… (${url.origin})`);
    return null;
  }
  url.search = '';
  url.hash = '';
  const date = new Date(pubDate);
  if (Number.isNaN(date.getTime())) {
    warn(`skipping "${title}": unreadable pubDate "${pubDate}"`);
    return null;
  }
  const content = field(xml, 'content:encoded').slice(0, CONTENT_SCAN_BYTES);
  return {
    id,
    title,
    url: url.href,
    date: date.toISOString().slice(0, 10),
    tags: [...new Set(fields(xml, 'category').map(plainText).filter(Boolean))].slice(0, MAX_TAGS),
    excerpt: excerptOf(content),
    postId: postIdOf(id, url),
    coverUrl: coverUrlOf(content),
  };
}

// ---- Files ------------------------------------------------------------------------------------

function writeAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

/** Stored posts, checked before anything is downloaded or written. */
function readExisting() {
  if (!existsSync(DATA_FILE)) return [];
  let data;
  try {
    data = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
  } catch (error) {
    fail(`src/data/writing.json is not valid JSON (${error.message}); fix or delete it. Nothing was changed.`);
  }
  if (!Array.isArray(data)) fail('src/data/writing.json must be an array. Nothing was changed.');
  data.forEach((post, i) => {
    const ok =
      post !== null &&
      typeof post === 'object' &&
      typeof post.id === 'string' &&
      post.id.length > 0 &&
      typeof post.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(post.date);
    if (!ok) fail(`src/data/writing.json entry ${i} needs a string "id" and a "date" (YYYY-MM-DD). Nothing was changed.`);
  });
  return data;
}

function coverFiles() {
  if (!existsSync(COVER_DIR)) return [];
  return readdirSync(COVER_DIR).filter((name) => COVER_EXTS.has(name.slice(name.lastIndexOf('.') + 1)));
}

/** Existing cover for a post id (any supported extension), so a post is downloaded only once. */
function existingCover(postId) {
  return coverFiles().find((name) => name.slice(0, name.lastIndexOf('.')) === postId) ?? null;
}

/** Fixed key order and formatting, so an unchanged feed produces a byte-identical file. */
function serialise(post) {
  const out = {
    id: post.id,
    title: post.title,
    url: post.url,
    date: post.date,
    tags: post.tags,
    excerpt: post.excerpt,
    cover: post.cover ?? null,
  };
  if (post.hidden === true) out.hidden = true;
  return out;
}

// ---- Main -------------------------------------------------------------------------------------

// Exported for timing / signature tests; the sync itself only runs when executed directly.
export { coverUrlOf, elements, excerptOf, plainText, sniffImage };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  const url = feedUrl();
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    fail(`feed URL is not a URL: ${url}`);
  }
  if (!feedUrlAllowed(parsedUrl)) {
    fail(`refusing feed URL ${parsedUrl.origin}: https only (plain http is allowed for localhost tests).`);
  }

  const existing = readExisting();

  log(`fetching ${url}`);
  let xml;
  try {
    xml = await fetchFeed(url);
  } catch (error) {
    const cause = error.cause?.code ?? error.cause?.errors?.[0]?.code ?? error.cause?.message;
    fail(`could not fetch the feed (${[error.message, cause].filter(Boolean).join(': ')}). Nothing was changed.`);
  }

  const items = elements(xml, 'item').map(parseItem).filter(Boolean);
  if (items.length === 0) fail('the feed has no valid posts. Nothing was changed.');
  log(`${items.length} post(s) in the feed`);

  const byId = new Map(existing.map((post) => [post.id, post]));

  // Covers first (each written atomically); the JSON is written last.
  let downloaded = 0;
  for (const item of items) {
    const previous = byId.get(item.id);
    let cover = item.postId ? existingCover(item.postId) : null;
    if (!cover && item.coverUrl && item.postId) {
      try {
        const { ext, bytes } = await fetchCover(item.coverUrl);
        cover = `${item.postId}.${ext}`;
        writeAtomic(join(COVER_DIR, cover), bytes);
        downloaded++;
      } catch (error) {
        warn(`no cover for "${item.title}" (${error.message})`);
        cover = null;
      }
    } else if (!item.postId && item.coverUrl) {
      warn(`no cover for "${item.title}" (no Medium post id in guid or URL)`);
    }
    const { postId, coverUrl, ...post } = item;
    byId.set(item.id, {
      ...post,
      cover: cover ?? (previous?.cover && existsSync(join(COVER_DIR, previous.cover)) ? previous.cover : null),
      hidden: previous?.hidden === true,
    });
  }

  const posts = [...byId.values()]
    .map(serialise)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  const json = `${JSON.stringify(posts, null, 2)}\n`;
  const before = existsSync(DATA_FILE) ? readFileSync(DATA_FILE, 'utf8') : '';
  if (json === before) {
    log(`no changes (${posts.length} post(s) stored, ${downloaded} cover(s) downloaded).`);
  } else {
    writeAtomic(DATA_FILE, json);
    log(`wrote src/data/writing.json (${posts.length} post(s), ${downloaded} cover(s) downloaded).`);
  }

  // src/assets/writing/ belongs to this script: remove covers no stored post references, and temp
  // files a crashed earlier run may have left behind.
  const referenced = new Set(posts.map((p) => p.cover).filter(Boolean));
  for (const name of coverFiles()) {
    if (!referenced.has(name)) {
      rmSync(join(COVER_DIR, name), { force: true });
      log(`removed unreferenced cover ${name}`);
    }
  }
  for (const dir of [COVER_DIR, dirname(DATA_FILE)]) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) if (/\.\d+\.tmp$/.test(name)) rmSync(join(dir, name), { force: true });
  }
}
