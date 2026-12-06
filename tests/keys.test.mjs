import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const modulePath = new URL('../keys/scan.js', import.meta.url);
const fake = 'sk-proj-' + 'notARealFixtureValue'.repeat(3);

test('a selected text file reports file and line without any part of the detected value', async () => {
  assert.ok(existsSync(modulePath), 'Key leash scanner must exist');
  const { scanSelection } = await import(modulePath);
  const file = new File([`// fixture only\r\nconst a = "${fake}";\r\n`], 'demo.js');
  const report = await scanSelection([file]);
  assert.deepEqual(report.findings, [
    { path: 'demo.js', line: 2, kind: 'OpenAI-style key', masked: '[value hidden]' },
  ]);
  assert.ok(!JSON.stringify(report).includes(fake));
});

test('each supported format yields a fixed label and constant mask, including unassigned keys', async () => {
  const { scanSelection } = await import(modulePath);
  const fixtures = [
    ['sk-ant-' + 'ANT_FAKE'.repeat(4), 'Anthropic-style key'],
    ['sk-or-v1-' + 'deaf'.repeat(16), 'OpenRouter-style key'],
    ['AIza' + 'A'.repeat(35), 'Google API-style key'],
    ['xai-' + 'notreal'.repeat(5), 'xAI-style key'],
    ['ghp_' + 'fake123'.repeat(5), 'GitHub-style token'],
    ['-----BEGIN OPENSSH PRIVATE KEY-----', 'Private key marker'],
    ['{"example_api_key":"onlySinthetic000000"}', 'Possible credential setting'],
  ];
  const file = new File([fixtures.map(([text]) => text).join('\n')], 'sample.txt');
  const report = await scanSelection([file]);
  assert.deepEqual(report.findings, fixtures.map(([, kind], i) => ({ path: 'sample.txt', line: i + 1, kind, masked: '[value hidden]' })));
});

test('a value repeated in a selected path is hidden, even when it has no provider prefix', async () => {
  const { scanSelection } = await import(modulePath);
  const value = 'OnlyDemo000000';
  const a = new File(['API_KEY="' + value + '"'], `${value}.env`);
  const b = new File(['-----BEGIN PRIVATE KEY-----'], `${fake}.pem`);
  const report = await scanSelection([a, b]);
  assert.equal(report.findings.length, 2);
  assert.match(report.findings[0].path, /hidden.*selected file 1/);
  assert.match(report.findings[1].path, /hidden.*selected file 2/);
  assert.ok(!JSON.stringify(report).includes(value));
  assert.ok(!JSON.stringify(report).includes(fake));
});

test('a detected value in another file is also redacted from a finding path', async () => {
  const { scanSelection } = await import(modulePath);
  const value = 'OnlyDemo000000';
  const hit = new File([fake], 'demo.js');
  Object.defineProperty(hit, 'webkitRelativePath', { value: `repo/${value}/demo.js` });
  const report = await scanSelection([hit, new File(['API_KEY="' + value + '"'], '.env')]);
  assert.equal(report.findings.length, 2);
  assert.match(report.findings[0].path, /hidden.*selected file 1/);
  assert.ok(!JSON.stringify(report).includes(value));
});

test('environment lookups do not fill findings with variable references', async () => {
  const { scanSelection } = await import(modulePath);
  const refs = 'API_KEY = process.env.DEMO_KEY\nAPI_KEY = import.meta.env.DEMO_KEY\n'.repeat(100);
  const report = await scanSelection([new File([refs], 'refs.js'), new File([fake], '.env')]);
  assert.equal(report.limited, false);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].path, '.env');
});

test('unreadable, oversized, binary and git metadata files are skipped visibly', async () => {
  const { scanSelection } = await import(modulePath);
  const history = new File([fake], 'config');
  Object.defineProperty(history, 'webkitRelativePath', { value: 'repo/.git/config' });
  const unreadable = { name: 'read-error', size: 2, arrayBuffer() { throw Error(fake); } };
  const binary = new File([new Uint8Array([0]), fake], 'image.bin');
  const invalid = new File([new Uint8Array([0xff]), fake], 'utf8.txt');
  const oversize = new File(['a'.repeat(513 * 1024)], 'large.txt');
  const report = await scanSelection([history, unreadable, binary, invalid, oversize, new File(['API_KEY=$TEST_API_KEY'], '.env')]);
  assert.deepEqual(report, { checked: 1, skipped: 5, limited: false, findings: [] });
});

test('coverage reports file count, total byte and finding limits separately from a clean scan', async () => {
  const { scanSelection, LIMITS } = await import(modulePath);
  const file = new File([fake + '\n' + fake], '.env');
  for (const [limits, count, findings] of [
    [{ files: 1 }, 1, 2], [{ bytes: file.size }, 1, 2], [{ findings: 1 }, 2, 1],
  ]) {
    const report = await scanSelection([file, file], { limits: { ...LIMITS, ...limits } });
    assert.ok(report.limited);
    assert.equal(report.checked, count);
    assert.equal(report.findings.length, findings);
  }
});

test('cancelled scans discard even the last in-flight read, including a read error', async () => {
  const { scanSelection } = await import(modulePath);
  for (const readFails of [false, true]) {
    const controller = new AbortController();
    const file = { name: 'config', size: 2, async arrayBuffer() {
      controller.abort();
      if (readFails) throw Error(fake);
      return new TextEncoder().encode(fake).buffer;
    } };
    await assert.rejects(scanSelection([file], { signal: controller.signal }), { name: 'AbortError' });
  }
});

test('Key leash is discoverable, keeps outbound data blocked and has no free-form key inputs', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../index.html'), /href="keys\/"/);
  const page = read('../keys/index.html');
  assert.match(page, /connect-src 'none'; form-action 'none'/);
  assert.match(page, /name only/i);
  assert.match(page, /Code[^<]+Download ZIP/);
  assert.match(page, /type="file"[^>]+webkitdirectory/);
  for (const input of page.match(/<input\b[^>]*>/g)) assert.match(input, /type="(checkbox|file)"/);
  assert.doesNotMatch(page, /<textarea\b/);
});

test('a file name sharing only part of a found value is hidden', async () => {
  const { scanSelection } = await import(modulePath);
  const report = await scanSelection([new File(['API_KEY="OnlyDemo000000"'], 'OnlyDemo.txt')]);
  assert.equal(report.findings.length, 1);
  assert.match(report.findings[0].path, /hidden.*selected file 1/);
  assert.ok(!JSON.stringify(report).includes('OnlyDemo'));
  const mixed = await scanSelection([new File([fake], 'repo/NOTAREALfixture/demo.js')]);
  assert.ok(!JSON.stringify(mixed).toLowerCase().includes('notarealfixture'));
});

test('a file name with no overlap stays readable', async () => {
  const { scanSelection } = await import(modulePath);
  const report = await scanSelection([new File([fake], 'settings.js')]);
  assert.equal(report.findings[0].path, 'settings.js');
});

test('node_modules folders are skipped in folder mode', async () => {
  const { scanSelection } = await import(modulePath);
  const dep = new File([fake], 'index.js');
  Object.defineProperty(dep, 'webkitRelativePath', { value: 'repo/node_modules/pkg/index.js' });
  assert.deepEqual(await scanSelection([dep]), { checked: 0, skipped: 1, limited: false, findings: [] });
});

test('Key leash code makes no network calls and uses no browser storage', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const f of ['../keys/page.js', '../keys/scan.js', '../keys/worker.js']) {
    const code = read(f);
    assert.doesNotMatch(code, /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|localStorage|sessionStorage|indexedDB|document\.cookie|caches)\b/, f);
  }
  const page = read('../keys/page.js');
  assert.match(page, /addEventListener\('pagehide'/);
  assert.match(page, /scan\?\.terminate\(\)/);
});
