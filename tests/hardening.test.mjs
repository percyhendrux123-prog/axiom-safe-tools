import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { check } from '../lib/rules.js';
import * as photo from '../lib/photo.js';

const { readMeta, stripLossless, describe, foundIntro } = photo;
import { scanSelection } from '../keys/scan.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const files = (ext) => readdirSync(root, { recursive: true })
  .filter((p) => !/^(\.git|node_modules|tests|scripts)(\/|$)/.test(p) && p.endsWith(ext));
const look = (input) => check(input).flags.find((f) => f.id === 'lookalike')?.matches ?? [];

test('a link written with letters from another alphabet is flagged', () => {
  for (const text of ['go to https://\u0430pple.com/login', 'visit p\u0430ypal.com now.', '(pay\u0440al.com)']) {
    assert.match(look({ text }).join(), /another alphabet/, text);
    assert.equal(check({ text }).level, 'stop', text);
  }
  for (const text of ['go to https://apple.com/login', '\u043e\u043d \u0437\u0434\u0435\u0441\u044c.\u0432\u0441\u0435', 'e.g. this... and that.']) {
    assert.deepEqual(look({ text }), [], text);
  }
});

test('punctuation after a real sender address is not read as part of the domain', () => {
  for (const from of ['(a@chase.com)', 'a@chase.com, b@chase.com', 'Chase <a@chase.com>;', '"a@chase.com"']) {
    assert.deepEqual(look({ from }), [], from);
  }
  assert.notDeepEqual(look({ from: '(a@chase-secure-login.com)' }), []);
});

const jpeg = (marker, data) => new Uint8Array([0xff, 0xd8, 0xff, marker, 0, data.length + 2, ...data, 0xff, 0xd9]);
const jfif = (x, y, tail = '') => Buffer.from(`JFIF\0\x01\x02\0\0\x01\0\x01${x}${y}${tail}`, 'latin1');
const kept = (bytes, text) => Buffer.from(stripLossless(bytes).bytes).includes(text);

test('JPEG thumbnails and unknown blocks do not survive the clean copy', () => {
  for (const [marker, data] of [
    [0xe0, Buffer.from('JFXX\0SECRET')], [0xe0, jfif('\x01', '\x01', 'SECRET')],
    [0xe0, jfif('\0', '\0', 'SECRET')], [0xf0, Buffer.from('SECRET')],
  ]) {
    assert.equal(kept(jpeg(marker, data), 'SECRET'), false, data.toString('latin1'));
    assert.ok(describe(readMeta(jpeg(marker, data))).length);
  }
  const plain = jpeg(0xe0, jfif('\0', '\0'));
  assert.deepEqual(stripLossless(plain).bytes, plain);
});

const chunk = (type, data = '') => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  out.write(data, 8, 'latin1');
  return out;
};
const png = (...parts) => new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...parts]));

test('a PNG clean copy keeps only what draws the picture, and extra data is reported', () => {
  const dirty = png(chunk('IHDR', '\0'.repeat(13)), chunk('caBX', 'OWNER'), chunk('prVt', 'PLACE'),
    chunk('sRGB', '\0'), chunk('IEND'), Buffer.from('TRAILING'));
  const meta = readMeta(dirty);
  assert.ok(meta.blocks.includes('caBX') && meta.blocks.includes('prVt'));
  assert.equal(meta.extraAfterEnd, 8);
  assert.ok(describe(meta).some((line) => line.key === 'extra'));
  const out = stripLossless(dirty);
  const text = Buffer.from(out.bytes).toString('latin1');
  for (const leak of ['OWNER', 'PLACE', 'TRAILING']) assert.ok(!text.includes(leak), leak);
  assert.ok(text.includes('sRGB'));
  assert.deepEqual(describe(readMeta(out.bytes)), []);
});

test('a kind of file the page cannot read is never reported as clean', () => {
  for (const head of ['\0\0\0\x18ftypheic\0\0\0\0', 'RIFF\0\0\0\0WEBPVP8 ', 'GIF89a\0\0\0\0\0\0\0\0']) {
    const lines = describe(readMeta(new Uint8Array(Buffer.from(head, 'latin1'))));
    assert.deepEqual(lines.map((l) => l.key), ['unread']);
    assert.match(foundIntro(lines), /can't check/);
  }
  assert.match(foundIntro([]), /^Good/);
  assert.match(foundIntro([{ key: 'gps' }]), /place it was taken/);
  assert.match(foundIntro([{ key: 'date' }]), /might not want to share/);
  assert.match(read('photo/photo.js'), /foundIntro\(lines\)/);
});

test('a PGP private key block is reported', async () => {
  const marker = ['-----BEGIN PGP', 'PRIVATE KEY BLOCK-----'].join(' ');
  const report = await scanSelection([new File([marker], 'a.asc')]);
  assert.equal(report.findings[0]?.kind, 'Private key marker');
});

test('typing boxes keep the browser from sending text to an online spell checker', () => {
  for (const page of files('index.html')) {
    for (const box of read(page).match(/<textarea\b[^>]*>|<input\b[^>]*type="text"[^>]*>/g) ?? []) {
      assert.match(box, /spellcheck="false"/, `${page} ${box}`);
    }
  }
  assert.equal(read('pause/pause.js').match(/spellcheck = false/g)?.length, 2);
});

test('every HTML file has a strict policy, including ones added later', () => {
  const pages = files('.html');
  assert.equal(pages.length, 9);
  for (const page of pages) {
    const policy = read(page).match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.ok(policy, page);
    const rules = Object.fromEntries(policy.split(';').map((r) => r.trim().split(/ (.*)/).slice(0, 2)));
    for (const name of ['default-src', 'form-action', 'base-uri']) assert.equal(rules[name], "'none'", `${page} ${name}`);
    for (const name of ['script-src', 'worker-src', 'style-src', 'font-src', 'manifest-src']) {
      if (rules[name]) assert.equal(rules[name], "'self'", `${page} ${name}`);
    }
    assert.doesNotMatch(policy, /unsafe|\*/, page);
    // Nothing may appear before the policy that could already load something.
    const before = read(page).split('Content-Security-Policy')[0];
    assert.doesNotMatch(before, /<(script|link|img)\b/i, page);
  }
});

test('only the two lookup tools can reach the network, and nothing navigates or loads remotely', () => {
  for (const path of files('.js')) {
    const code = read(path);
    assert.doesNotMatch(code, /\bimport\s*\(|new Image\b|window\.open|location\s*=|location\.(href|assign|replace)|RTCPeerConnection|sendBeacon|XMLHttpRequest|WebSocket|EventSource|importScripts|serviceWorker|document\.cookie/, path);
    if (!['exposure/exposure.js', 'package/package.js'].includes(path)) assert.doesNotMatch(code, /fetch/i, path);
  }
});

test('a very long paste is cut, and the result says so', () => {
  const started = performance.now();
  const result = check({ text: 'a.'.repeat(500_000) });
  assert.ok(performance.now() - started < 5000);
  assert.equal(result.level, 'caution');
  assert.equal(result.flags[0].id, 'long');
  assert.equal(check({ text: 'hello there' }).level, 'none');
  assert.ok(check({ text: 'Your code is needed, act now. ' + 'x '.repeat(40_000) }).flags.some((f) => f.id === 'long'));
});

test('a link is judged by the name it leads to, however its dots are written', () => {
  for (const dot of ['.', '\u3002', '\uff0e', '\uff61']) {
    const text = `open https://s\u0430mple${dot}example.invalid/login`;
    assert.equal(new URL(text.slice(5)).hostname, new URL('https://s\u0430mple.example.invalid').hostname);
    assert.equal(check({ text }).level, 'stop', text);
    assert.equal(check({ text: `open s\u0430mple${dot}example.invalid` }).level, 'stop', dot);
  }
  for (const text of ['https://me@s\u0430mple.example.invalid:8080/x', 'https:\\\\s\u0430mple.example.invalid', 'see (https://s\u0430mple.example.invalid)',
    'https://example.invalid,https://s\u0430mple.example.invalid', 'https://s%D0%B0mple.example.invalid', 'or/s\u0430mple.example.invalid']) {
    assert.equal(check({ text }).level, 'stop', text);
  }
  assert.match(look({ text: 'https://paypa1\u3002com/x' }).join(), /look like paypal/);
  for (const text of ['https://paypal\u2603.invalid', 'paypal\u0939\u093f.invalid', 'open:paypa1.com:8080/x', 'example.invalid/x,https://paypa1.com', 'https://example.invalid/a_(b),https://paypa1.com', '(https://example.invalid/a)paypa1.com', 'https://example.invalid/a_(https://paypa1.com)', 'or/paypa1.com', '\u4f60\u597dpaypa1.com\u518d\u89c1']) {
    assert.match(look({ text }).join(), /paypal/, text);
  }
});

test('names inside a path or query are not where a link leads', () => {
  for (const text of ['https://example.invalid/s\u0430mple.example.invalid', 'https://example.invalid?q=s\u0430mple.example.invalid',
    'example.invalid/s\u0430mple.example.invalid', 'https://example.invalid#paypa1.com', 'example.invalid:443/bit.ly', 'example.invalid/?u=https://bit.ly/x', 'example.invalid:443?u=https://paypa1.com',
    'https://example.invalid/a,paypa1.com', 'https://example.invalid/wiki/Link_(format)/bit.ly', '(see https://example.invalid/wiki/Link_(format)/bit.ly)', 'example.invalid/a_(b_(c))/paypa1.com', 'https://\u0939\u093f\u0928\u094d\u0926\u0940.invalid/x', 'https://b\u00fccher.invalid/paypa1.com', 'https://\u2603.invalid', 'https://\u0437\u0434\u0435\u0441\u044c.\u0432\u0441\u0435/']) {
    assert.deepEqual(look({ text }), [], text);
  }
});

test('long unbroken input is read in one pass', () => {
  for (const n of [30_000, 50_000]) {
    for (const [from, text] of [['x'.repeat(n), 'x.'.repeat(n / 2)], ['a@'.repeat(n / 2), 'x.com/'.repeat(n / 6)], ['a.'.repeat(n / 2) + '@', 'https://'.repeat(n / 8)],
      ['@'.repeat(n), 'x'.repeat(n) + '.com'], ['', ','.repeat(n)], ['', '('.repeat(n) + 'https:'], ['', 'a/'.repeat(n / 2)], ['', ':1'.repeat(n / 2)], ['', 'a.b/,'.repeat(n / 5)],
      ['', 'https://a,'.repeat(n / 10)], ['', 'a.b/' + '(,'.repeat(n / 2)], ['', 'a.b/)'.repeat(n / 5)], ['', '\\'.repeat(n)], ['', '\u2603'.repeat(n)], ['', '1.'.repeat(n / 2) + '/'], ['a@' + 'b.'.repeat(n / 2), '.'.repeat(n)]]) {
      const started = performance.now();
      check({ from, text });
      assert.ok(performance.now() - started < 400, `${from.slice(0, 4)} ${text.slice(0, 8)} ${n}: ${performance.now() - started} ms`);
    }
  }
});

test('a PNG palette name does not survive the clean copy', () => {
  const dirty = png(chunk('IHDR', '\0'.repeat(13)), chunk('sPLT', 'LOCAL-PALETTE-NAME\0\x08'), chunk('IDAT', 'x'), chunk('IEND'));
  assert.ok(describe(readMeta(dirty)).length);
  const out = stripLossless(dirty);
  assert.deepEqual(out.removed, ['sPLT']);
  assert.ok(!Buffer.from(out.bytes).includes('LOCAL-PALETTE-NAME'));
});

test('the Adobe color number stays, and nothing else that block carries', () => {
  for (const color of [0, 1, 2]) {
    const plain = jpeg(0xee, Buffer.from(`Adobe\0d\0\0\0\0${String.fromCharCode(color)}`, 'latin1'));
    assert.deepEqual(stripLossless(plain), { bytes: plain, removed: [] });
    assert.deepEqual(describe(readMeta(plain)), []);
    const stuffed = jpeg(0xee, Buffer.from(`Adobe\0dHIDE${String.fromCharCode(color)}SECRET`, 'latin1'));
    assert.deepEqual(stripLossless(stuffed).bytes, plain);
    assert.ok(describe(readMeta(stuffed)).length);
  }
  assert.equal(kept(jpeg(0xee, Buffer.from('Adobe\0dHIDE\0')), 'HIDE'), false);
  assert.equal(kept(jpeg(0xee, Buffer.from('OtherSECRET!')), 'SECRET'), false);
});
