import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check } from '../lib/rules.js';

class El {
  constructor() {
    this.textContent = ''; this.value = ''; this.files = []; this.listeners = {}; this.children = [];
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => true };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async fire(type, event = {}) { for (const fn of this.listeners[type] || []) await fn(event); }
  append(...kids) { this.children.push(...kids); }
  replaceChildren(...kids) { this.children = kids; }
  setAttribute() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
  click() {}
  remove() {}
  focus() {}
}

const els = {};
const get = (id) => (els[id] ||= new El());
const fixture = (name) => readFileSync(new URL('./fixtures/' + name, import.meta.url));

test('a bare number address is called out', () => {
  const flag = check({ text: 'log in at http://203.0.113.9/x' }).flags.find((f) => f.id === 'lookalike');
  assert.match(flag.matches.join(), /bare number address/);
});

test('a covered spot is redrawn, and the saved copy is read again before it is called clean', async () => {
  const fills = [];
  let redrawn = fixture('clean.jpg');
  const canvas = () => Object.assign(new El(), {
    getContext: () => ({ drawImage() {}, strokeRect() {}, fillRect: (...a) => fills.push(a) }),
    toBlob: (done) => done(new Blob([redrawn], { type: 'image/jpeg' })),
  });
  els.canvas = canvas();
  globalThis.document = { getElementById: get, createElement: (tag) => (tag === 'canvas' ? canvas() : new El()), body: new El(), addEventListener() {} };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.createImageBitmap = async () => ({ width: 100, height: 100 });
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = () => 0;
  try {
    await import('../photo/photo.js');
    await get('file').fire('change', { target: { files: [new File([fixture('clean.jpg')], 'a.jpg')] } });
    await get('canvas').fire('pointerdown', { pointerId: 1, clientX: 10, clientY: 10 });
    await get('canvas').fire('pointermove', { clientX: 60, clientY: 60 });
    await get('canvas').fire('pointerup');
    fills.length = 0;
    await get('save').fire('click');
    assert.ok(fills.length, 'the box was painted into the saved copy');
    assert.match(get('saved').children[0].textContent, /^Checked:.*1 spot is covered/);

    redrawn = fixture('gps.jpg');
    await get('save').fire('click');
    assert.match(get('saved').children[0].textContent, /Something hidden is still in the copy/);
  } finally {
    globalThis.setTimeout = realTimeout;
  }
});

test('Delete it all removes the saved card, and only that key', async () => {
  const store = new Map([['axiom.pausecard', '{"word":"w","numbers":[{"name":"A","number":"1"}]}'], ['other', 'x']]);
  for (const key of Object.keys(els)) delete els[key];
  globalThis.document = { getElementById: get, createElement: () => new El(), addEventListener() {}, body: new El() };
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    matchMedia: () => ({ matches: false }), navigator: {},
  };
  globalThis.location = { hash: '' };
  let answer = false;
  globalThis.confirm = () => answer;
  await import('../pause/pause.js');
  await get('wipe').fire('click');
  assert.equal(store.size, 2, 'saying no keeps it');
  answer = true;
  await get('wipe').fire('click');
  assert.deepEqual([...store.keys()], ['other']);
  assert.equal(get('word').value, '');
});
