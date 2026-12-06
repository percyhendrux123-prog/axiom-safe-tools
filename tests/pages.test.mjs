import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cleanCard, telHref, saveCard, loadCard, KEY } from '../lib/pausecard.js';

const root = new URL('..', import.meta.url).pathname;
const pages = ['index.html', 'pause/index.html', 'photo/index.html', 'check/index.html', 'package/index.html', 'exposure/index.html'];
pages.push('browser/index.html', 'memory/index.html');
const memoryHelp = [
  'https://help.openai.com/en/articles/8590148-memory-in-chatgpt',
  'https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context',
  'https://support.google.com/gemini/answer/18617127?hl=en&amp;co=GENIE.Platform%3DDesktop',
];
const publicOrigins = {
  'package/index.html': 'https://registry.npmjs.org https://api.npmjs.org https://pypi.org',
  'exposure/index.html': 'https://dns.google https://api.github.com',
};
const read = (p) => readFileSync(join(root, p), 'utf8');

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (['.git', 'node_modules', 'tests', 'scripts', 'shots'].includes(n)) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

test('every page limits network sends to its explicit allowlist', () => {
  for (const p of pages) {
    const h = read(p);
    assert.match(h, /Content-Security-Policy/, p);
    assert.equal(h.match(/\bconnect-src ([^;]+)/)?.[1], publicOrigins[p] ?? "'none'", p);
    assert.match(h, /default-src 'none'/, p);
    assert.match(h, /form-action 'none'/, p);
  }
});

test('the home page links to Package check and discloses public lookups', () => {
  const home = read('index.html');
  assert.match(home, /href="package\/"/);
  assert.match(home, /only after you ask/i);
  assert.match(read('package/index.html'), /Only look up names you know are public/);
});

test('Exposure snapshot is discoverable and discloses its ownership and public-only scope', () => {
  assert.match(read('index.html'), /href="exposure\/"/);
  const page = read('exposure/index.html');
  assert.match(page, /public information only/i);
  assert.match(page, /only your own domain/i);
  assert.match(page, /Google Public DNS/);
  assert.match(page, /pasted headers stay on this device/i);
  assert.match(page, /Don’t enter an internal or unpublished name/);
  assert.match(page, /only each commit’s author email/);
  assert.doesNotMatch(readFileSync(new URL('../exposure/exposure.js', import.meta.url), 'utf8'), /noproxy/);
  assert.match(page, /id="own"[^>]*type="checkbox"/);
});

test('memory provider help links are exact click-only anchors', () => {
  const page = read('memory/index.html');
  const links = [...page.matchAll(/<a class="guide-link" href="([^"]+)" target="_blank" rel="noopener noreferrer">/g)];
  assert.deepEqual(links.map((link) => link[1]), memoryHelp);
});

test('no page or script loads anything from another site', () => {
  for (const f of walk(root).filter((f) => /\.(html|js|css|webmanifest)$/.test(f))) {
    let s = readFileSync(f, 'utf8');
    if (f === join(root, 'memory/index.html')) {
      for (const url of memoryHelp) s = s.replace(`<a class="guide-link" href="${url}" target="_blank" rel="noopener noreferrer">`, '<a>');
    }
    assert.doesNotMatch(s, /(src|href)\s*=\s*["']https?:/i, f);
    assert.doesNotMatch(s, /url\(\s*["']?https?:/i, f);
    assert.doesNotMatch(s, /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\s*\(/, f);
    assert.doesNotMatch(s, /google-analytics|gtag|plausible|segment\.com|facebook\.net|hotjar/i, f);
  }
});

test('no inline scripts or styles (the CSP would block them)', () => {
  for (const p of pages) {
    const h = read(p);
    assert.doesNotMatch(h, /<script(?![^>]*\bsrc=)[^>]*>/, p);
    assert.doesNotMatch(h, /\sstyle=/, p);
    assert.doesNotMatch(h, /\son[a-z]+=/, p);
  }
});

test('plain words: no jargon or hype in visible copy', () => {
  const banned = /\b(AI-powered|revolutionary|cutting-edge|seamless|leverage|unlock|supercharge|workflow|algorithm|metadata|EXIF|blockchain)\b/i;
  for (const p of pages) {
    const visible = read(p).replace(/<head>[\s\S]*?<\/head>/, '').replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(visible, banned, p);
  }
});

test('the three-line script is the same everywhere it appears', () => {
  const h = read('pause/index.html');
  for (const line of ["What's our word?", "I'm going to hang up and call you right back.", "I don't send money or codes on a call I didn't make."]) {
    assert.equal(h.split(line).length - 1, 3, line);
  }
});

test('Photo Safe is honest that it cannot see the picture', () => {
  assert.match(read('photo/index.html'), /can't see what's in your picture/);
});

test('pause card data: trims, drops empty rows, safe tel links', () => {
  const c = cleanCard({ word: '  blue kettle ', numbers: [{ name: ' Daughter ', number: ' (225) 555-0100 ' }, { name: 'x', number: '' }] });
  assert.deepEqual(c, { word: 'blue kettle', numbers: [{ name: 'Daughter', number: '(225) 555-0100' }] });
  assert.equal(telHref('(225) 555-0100'), 'tel:2255550100');
  assert.equal(telHref('+1 225 555 0100'), 'tel:+12255550100');
  assert.equal(telHref('javascript:alert(1)'), 'tel:1');
});

test('pause card saves and loads only under its own key', () => {
  const m = new Map();
  const store = { setItem: (k, v) => m.set(k, v), getItem: (k) => m.get(k) ?? null };
  assert.ok(saveCard(store, { word: 'w', numbers: [{ name: 'A', number: '1' }] }));
  assert.deepEqual([...m.keys()], [KEY]);
  const back = loadCard(store);
  assert.equal(back.word, 'w');
  assert.equal(back.numbers.length, 3);
  assert.equal(loadCard({ getItem: () => '{bad json' }), null);
  assert.equal(saveCard(null, {}), false);
});
