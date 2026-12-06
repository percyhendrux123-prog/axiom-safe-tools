import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readMeta, stripLossless, describe, detectFormat, prettyDate } from '../lib/photo.js';

const fx = (n) => new Uint8Array(readFileSync(new URL('./fixtures/' + n, import.meta.url)));

test('finds the exact location in a JPEG', () => {
  const m = readMeta(fx('gps.jpg'));
  assert.equal(m.format, 'jpeg');
  assert.deepEqual(m.gps, { lat: 40.6892, lon: -74.0445 });
  assert.equal(m.make, 'TestCam');
  assert.equal(m.artist, 'Jane Example');
  assert.equal(m.serialNumber, 'SN-000123');
  assert.ok(m.blocks.includes('comment'));
});

test('finds location in a PNG with text notes', () => {
  const m = readMeta(fx('gps.png'));
  assert.equal(m.format, 'png');
  assert.ok(m.gps);
  assert.ok(m.blocks.includes('tEXt'));
});

test('finds extra data hidden after the picture', () => {
  assert.ok(readMeta(fx('gps-trailing.jpg')).extraAfterEnd > 0);
});

test('reads the turn-the-picture flag', () => {
  assert.equal(readMeta(fx('gps-rotated.jpg')).orientation, 6);
});

for (const name of ['gps.jpg', 'gps-progressive.jpg', 'gps-trailing.jpg', 'gps-rotated.jpg', 'gps.png']) {
  test(`clean copy of ${name} has nothing hidden left`, () => {
    const out = stripLossless(fx(name));
    assert.ok(out, 'lossless clean supported');
    const m = readMeta(out.bytes);
    assert.equal(m.gps, undefined);
    assert.equal(m.make, undefined);
    assert.equal(m.artist, undefined);
    assert.deepEqual(m.blocks, []);
    assert.equal(m.extraAfterEnd, 0);
    assert.deepEqual(describe(m), []);
    const s = Buffer.from(out.bytes).toString('latin1');
    for (const leak of ['Jane Example', 'SN-000123', 'TestCam', 'family trip', '123 Example St']) {
      assert.ok(!s.includes(leak), `leaked ${leak}`);
    }
    assert.equal(detectFormat(out.bytes), detectFormat(fx(name)));
  });
}

test('JPEG clean copy keeps the picture bytes and ends properly', () => {
  const out = stripLossless(fx('gps.jpg')).bytes;
  assert.equal(out[0], 0xff); assert.equal(out[1], 0xd8);
  assert.equal(out[out.length - 2], 0xff); assert.equal(out[out.length - 1], 0xd9);
});

test('a clean photo stays the same', () => {
  const b = fx('clean.jpg');
  const out = stripLossless(b);
  assert.deepEqual(out.removed, []);
  assert.equal(out.bytes.length, b.length);
});

test('plain words for what was found', () => {
  const lines = describe(readMeta(fx('gps.jpg')));
  const keys = lines.map((l) => l.key);
  assert.deepEqual(keys.slice(0, 3), ['gps', 'date', 'camera']);
  assert.ok(lines[0].serious);
  assert.match(lines[0].text, /exact spot/);
});

test('unknown files are not cleaned in place', () => {
  assert.equal(stripLossless(new Uint8Array([1, 2, 3, 4, 5])), null);
  assert.equal(readMeta(new Uint8Array([1, 2, 3])).format, 'other');
});

test('broken files do not crash', () => {
  const b = fx('gps.jpg').slice(0, 300);
  assert.doesNotThrow(() => readMeta(b));
  assert.doesNotThrow(() => stripLossless(b));
});

test('dates read like people write them', () => {
  assert.equal(prettyDate('2026:12:06 08:40:00'), 'Dec 6, 2026, 8:40 AM');
  assert.equal(prettyDate('2026:07:04 21:05:00'), 'Jul 4, 2026, 9:05 PM');
  assert.equal(prettyDate('nonsense'), 'nonsense');
});
