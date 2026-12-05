#!/usr/bin/env node
// Builds the site, serves dist/ on a local port and prints /cv/ to PDF with an installed Chrome.
// Writes public/cv.pdf and public/doc/sercancelenk_resume.pdf (old shared links), and copies both
// into dist/ so the current build is complete. Node built-ins only.
import { spawnSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const outputs = [join(root, 'public', 'cv.pdf'), join(root, 'public', 'doc', 'sercancelenk_resume.pdf')];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function fail(message) {
  console.error(`cv:pdf: ${message}`);
  process.exit(1);
}

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

if (process.env.CHROME_PATH && !isFile(process.env.CHROME_PATH)) {
  console.warn(`cv:pdf: CHROME_PATH is not a file (${process.env.CHROME_PATH}); trying default locations.`);
}
const chrome = CHROME_CANDIDATES.find(isFile);
if (!chrome) {
  fail(
    'Chrome was not found. Install Google Chrome or set CHROME_PATH to the Chrome/Chromium executable\n' +
      '(the binary, not the .app bundle), e.g.\n' +
      '  CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run cv:pdf',
  );
}

console.log('cv:pdf: building the site...');
const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) fail('npm run build failed.');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
};

/** Returns the file to serve, null for "not found", or undefined for a malformed URL. */
function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  } catch {
    return undefined;
  }
  const clean = normalize(decoded);
  let file = join(dist, clean);
  if (!file.startsWith(dist + sep) && file !== dist) return null; // no path traversal
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  return existsSync(file) ? file : null;
}

const server = createServer((req, res) => {
  const file = resolveFile(req.url ?? '/');
  if (file === undefined) {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (!file) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});

await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;
const url = `http://127.0.0.1:${port}/cv/`;

// A throwaway profile so the user's running Chrome is never touched.
const profileDir = mkdtempSync(join(tmpdir(), 'cv-pdf-chrome-'));
const pdfTmp = join(profileDir, 'cv.pdf');
const cleanup = () => rmSync(profileDir, { recursive: true, force: true });
let child;
process.once('SIGINT', () => {
  child?.kill('SIGKILL');
  server.close();
  cleanup();
  console.error('\ncv:pdf: interrupted; temporary Chrome profile removed.');
  process.exit(130);
});

console.log(`cv:pdf: printing ${url}`);
const code = await new Promise((done) => {
  child = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profileDir}`,
      '--no-pdf-header-footer',
      '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=5000',
      `--print-to-pdf=${pdfTmp}`,
      url,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
  // Spawn failures (not executable, wrong architecture, permission denied) arrive here, not in 'close'.
  child.on('error', (error) => {
    clearTimeout(timer);
    console.error(`cv:pdf: could not start Chrome at ${chrome}: ${error.message}`);
    done(-1);
  });
  child.on('close', (status) => {
    clearTimeout(timer);
    if (status !== 0) console.error(stderr.trim().split('\n').slice(-5).join('\n'));
    done(status);
  });
});
server.close();

if (code !== 0 || !existsSync(pdfTmp) || statSync(pdfTmp).size === 0) {
  cleanup();
  fail(`Chrome did not produce a PDF (exit code ${code}).`);
}

const pages = (readFileSync(pdfTmp, 'latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
for (const target of outputs) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(pdfTmp, target);
  const inDist = join(dist, target.slice(join(root, 'public').length));
  mkdirSync(dirname(inDist), { recursive: true });
  copyFileSync(pdfTmp, inDist);
}
rmSync(profileDir, { recursive: true, force: true });

console.log(`cv:pdf: wrote ${outputs.map((o) => o.slice(root.length + 1)).join(' and ')} (${pages} page(s)).`);
// No page cap: the CV carries the full history. Five pages is only a guard against a layout bug.
if (pages > 5) console.warn('cv:pdf: warning: the CV is longer than 5 pages; check the print layout.');
