import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('both guided tools are listed on the home page and return to it', () => {
  const home = read('index.html');
  for (const [path, name] of [['browser', 'Clean agent browser'], ['memory', 'Memory check-up']]) {
    assert.match(home, new RegExp(`href="${path}/"[^>]*>[\\s\\S]*?${name}`));
    assert.ok(existsSync(new URL(`../${path}/index.html`, import.meta.url)), path);
    assert.match(read(`${path}/index.html`), /href="\.\.\/">All tools<\/a>/);
  }
});

test('the browser guide works without scripts, with three steps for each browser and a self-check', () => {
  const page = read('browser/index.html');
  assert.doesNotMatch(page, /<script/i);
  for (const name of ['Chrome', 'Safari', 'Edge']) {
    const steps = page.match(new RegExp(`<summary>${name}[^<]*<\\/summary>\\s*<ol[^>]*>([\\s\\S]*?)<\\/ol>`))?.[1];
    assert.equal(steps?.match(/<li>/g)?.length, 3, name);
    assert.match(steps, /bank.*email|email.*bank/i, name);
    assert.match(steps, /payment|credit cards/i, name);
    assert.equal(steps.match(/What to look for:/g)?.length, 3, name);
  }
  assert.equal(page.match(/type="checkbox"/g)?.length, 3);
  assert.match(page, /Safari shares AutoFill and passwords across profiles/i);
  assert.match(page, /Turning off autofill does not block purchases/i);
  assert.match(page, /Passwords and autofill/);
  assert.doesNotMatch(page + read('README.md') + read('index.html'), /turn off (checkout|payment) access/i);
});

test('memory guide explains fixed English rules, scope and safe handling', () => {
  const page = read('memory/index.html');
  for (const provider of ['ChatGPT', 'Claude', 'Gemini']) {
    assert.match(page, new RegExp(`<h3>${provider}</h3>`));
  }
  assert.match(page, /fixed English phrases/i);
  assert.match(page, /doesn.t mean the entries are safe/i);
  assert.match(page, /one entry per line/i);
  assert.match(page, /<textarea[^>]*spellcheck="false"[^>]*>/);
  assert.doesNotMatch(page, /<form\b/i);
});
