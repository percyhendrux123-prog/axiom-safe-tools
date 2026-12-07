import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = async () => JSON.parse(await readFile(new URL('.grok-plugin/plugin.json', root), 'utf8'));
const guide = async () => readFile(new URL(`${(await manifest()).skills}/safe-tools/SKILL.md`, root), 'utf8');

test('native plugin is opt-in advice, with no hooks or model-facing data tools', async () => {
  const plugin = await manifest();
  assert.equal(plugin.name, 'axiom-safe-tools');
  for (const field of ['hooks', 'mcpServers', 'agents', 'commands', 'lspServers']) assert.ok(!(field in plugin));
  assert.match(await guide(), /^---\nname: safe-tools\n[\s\S]+disable-model-invocation: true\n---/);
});

test('the eight paths in the guide open real bundled browser pages', async () => {
  const routes = [...(await guide()).matchAll(/`\/([a-z]+)\/`/g)].map(match => match[1]).sort();
  assert.deepEqual(routes, ['browser', 'check', 'exposure', 'keys', 'memory', 'package', 'pause', 'photo']);
  for (const route of routes) {
    const html = await readFile(new URL(`${route}/index.html`, root), 'utf8');
    assert.match(html, /Content-Security-Policy/);
  }
});
