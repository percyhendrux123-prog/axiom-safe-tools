import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stub, enough to drive the two pages that can reach the network.
class El {
  constructor() {
    this.textContent = ''; this.value = ''; this.checked = false; this.disabled = false;
    this.listeners = {}; this.children = []; this.classList = { add() {}, remove() {}, toggle() {} };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async fire(type) { for (const fn of this.listeners[type] || []) await fn({ preventDefault() {} }); }
  append(...kids) { this.children.push(...kids); }
  replaceChildren(...kids) { this.children = kids; }
  focus() {}
  reset() {}
}

function stub() {
  const els = {};
  const get = (id) => (els[id.replace('#', '')] ||= new El());
  const sent = [];
  globalThis.document = { getElementById: get, querySelector: get, createElement: () => new El(), createTextNode: () => new El() };
  globalThis.window = new El();
  globalThis.fetch = async (url) => { sent.push(String(url)); return new Response('{}', { status: 404 }); };
  return { get, sent };
}

test('Package check sends nothing until the second tap, then only the names', async () => {
  const { get, sent } = stub();
  await import('../package/package.js');
  get('command').value = 'npm install left-pad@1.3.0 --save-dev';
  await get('command').fire('input');
  await get('package-form').fire('submit');
  assert.deepEqual(sent, []);
  await get('lookup').fire('click');
  assert.deepEqual(sent, ['https://registry.npmjs.org/left-pad']);

  sent.length = 0;
  await get('package-form').fire('submit');
  await get('command').fire('input');
  await get('lookup').fire('click');
  assert.deepEqual(sent, [], 'editing the command takes the approval back');
});

test('Exposure snapshot sends nothing until the second tap, and never the pasted headers', async () => {
  const { get, sent } = stub();
  await import('../exposure/page.js');
  get('domain').value = 'example.com';
  get('own').checked = true;
  await get('scope-form').fire('submit');
  get('headers').value = 'HTTP/2 200\nx-canary: private\n\n';
  await get('header-form').fire('submit');
  assert.equal(get('headers').value, '', 'the paste is cleared');
  assert.deepEqual(sent, []);
  await get('lookup').fire('click');
  assert.equal(sent.length, 5);
  assert.ok(sent.every((url) => url.startsWith('https://dns.google/resolve?name=')));
  assert.doesNotMatch(sent.join(), /canary|private/);

  sent.length = 0;
  await get('scope-form').fire('submit');
  await get('scope-form').fire('input');
  await get('lookup').fire('click');
  assert.deepEqual(sent, [], 'editing the scope takes the approval back');
});
