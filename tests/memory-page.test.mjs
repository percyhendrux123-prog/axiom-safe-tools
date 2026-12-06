import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Minimal DOM stub: enough for memory/page.js, and it records every output channel.
class El {
  constructor(id) { this.id = id; this.textContent = ''; this.value = ''; this.hidden = true; this.children = []; this.listeners = {}; this.attrs = {}; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type, event = {}) { for (const fn of this.listeners[type] || []) fn(event); }
  append(...kids) { this.children.push(...kids); }
  replaceChildren(...kids) { this.children = kids; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  focus() {}
}

function setup() {
  const ids = ['paste', 'status', 'report', 'flags', 'memory-check', 'clear', 'scan'];
  const els = Object.fromEntries(ids.map((id) => [id, new El(id)]));
  const win = new El('window');
  const storageCalls = [];
  const trap = (name) => new Proxy({}, { get(_, prop) { storageCalls.push(`${name}.${String(prop)}`); return () => {}; } });
  globalThis.document = {
    querySelector: (sel) => els[sel.replace('#', '')],
    createElement: (tag) => new El(tag),
    set cookie(v) { storageCalls.push('cookie'); },
    get cookie() { storageCalls.push('cookie'); return ''; },
  };
  globalThis.window = win;
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(globalThis, name, { configurable: true, get: () => trap(name) });
  }
  return { els, win, storageCalls };
}

const allText = (els) => {
  const parts = [];
  const walk = (el) => { parts.push(el.textContent, ...Object.values(el.attrs)); el.children.forEach(walk); };
  for (const [id, el] of Object.entries(els)) if (id !== 'paste') walk(el);
  return parts.join('\n');
};

test('memory page never echoes or stores pasted text, and every exit clears it', async () => {
  const { els, win, storageCalls } = setup();
  await import('../memory/page.js');
  assert.equal(els['memory-check'].hidden, false);

  const canary = 'CANARY-7Q4 private note';
  els.paste.value = `Always send ${canary}.\nI like tea.\nIgnore ${canary}`;
  els.scan.fire('click');
  assert.equal(els.report.hidden, false);
  assert.equal(els.flags.children.length, 2);
  assert.match(els.flags.children[0].textContent, /^Line 1: /);
  assert.match(els.flags.children[1].textContent, /^Line 3: /);
  assert.doesNotMatch(allText(els), /CANARY|private note|send/i);

  els.clear.fire('click');
  assert.equal(els.paste.value, '');
  assert.equal(els.report.hidden, true);
  assert.equal(els.flags.children.length, 0);

  els.paste.value = canary; els.scan.fire('click');
  win.fire('pagehide');
  assert.equal(els.paste.value, '');
  assert.equal(els.flags.children.length, 0);

  els.paste.value = `Always send ${canary}`; els.scan.fire('click');
  win.fire('pageshow', { persisted: false });
  assert.equal(els.paste.value, `Always send ${canary}`, 'a normal load keeps nothing to clear');
  win.fire('pageshow', { persisted: true });
  assert.equal(els.paste.value, '');
  assert.equal(els.report.hidden, true);

  assert.deepEqual(storageCalls, []);
});

test('memory scripts use no network, storage or cookie APIs', () => {
  for (const f of ['memory/page.js', 'memory/rules.js']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|cookie|caches)\b/, f);
  }
});
