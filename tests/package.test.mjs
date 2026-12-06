import test from 'node:test';
import assert from 'node:assert/strict';
import * as packages from '../package/package.js';
const { parseInstall, lookupPackage, scorePackage } = packages;

test('npm keeps scopes, strips version selections and checks each name once', () => {
  const command = 'npm i -D @types/node@^22.0.0 \\\n  lodash@latest lodash JSONStream';
  assert.deepEqual(parseInstall(command), {
    registry: 'npm', names: ['@types/node', 'lodash', 'JSONStream'],
  });
});

test('pip removes extras and pins, then normalizes equivalent names', () => {
  assert.deepEqual(parseInstall(`python3 -m pip install -U 'My_Pkg[dev]>=2, <3' my.pkg pytest==8.0`), {
    registry: 'pypi', names: ['my-pkg', 'pytest'],
  });
  assert.deepEqual(parseInstall('pip3 install httpx'), { registry: 'pypi', names: ['httpx'] });
});

test('ambiguous or non-public install commands yield no names to send', () => {
  for (const input of [
    '', 'npx lodash', 'npm install --save-dev', 'npm install -g',
    'npm install react@npm:other', 'npm install react@https://example.test/pkg.tgz',
    'npm install ./thing', 'npm install thing.tgz', 'npm install example@artifact.tgz', 'npm install react --registry=https://example.test',
    'npm install react && echo secret', 'npm install react\nnode task.js', 'npm install $(echo react)',
    'npm install reаct', 'npm install @scope/../bad', 'npm install react # comment',
    'pip install -r requirements.txt', 'pip install --index-url https://example.test pytest',
    'pip install requests @ https://example.test/thing.whl', 'pip install thing.whl', 'pip install artifact.txz', 'pip install artifact.tbz',
    'npm install example@*', 'pip install requests[socks]',
    'pip install requests>=2', `pip install 'pytest; python_version < "3.11"'`,
    `npm install ${Array.from({ length: 9 }, (_, i) => `pkg-${i}`).join(' ')}`,
  ]) {
    const result = parseInstall(input);
    assert.ok(result.error, input);
    assert.equal(result.names, undefined, input);
  }
});

test('quoted extras and wildcard selections still identify package names', () => {
  assert.deepEqual(parseInstall(`pip install 'requests[socks]'`), { registry: 'pypi', names: ['requests'] });
  assert.deepEqual(parseInstall(`npm install 'example@*'`), { registry: 'npm', names: ['example'] });
});

const NOW = Date.UTC(2026, 11, 6);
const base = { registry: 'npm', name: 'lodash', status: 'found', firstSeen: '2018-08-23', downloads: 900000 };

test('old and widely downloaded is never a safety verdict', () => {
  const result = scorePackage(base, NOW);
  assert.equal(result.level, 'none');
  assert.match(result.title, /not verified safe/i);
  assert.match(result.next, /official instructions/i);
});

test('a close copy still warns even if old and widely downloaded', () => {
  for (const [name, target] of [['lodahs', 'lodash'], ['lod-ash', 'lodash'], ['@typez/node', '@types/node'], ['@other/lodash', 'lodash']]) {
    const result = scorePackage({ ...base, name }, NOW);
    assert.equal(result.level, 'stop', name);
    assert.ok(result.reasons.some((reason) => reason.includes(target)), name);
    assert.match(result.next, /don't install/i);
  }
});

test('missing is a stop; a registry failure is unverified, not missing', () => {
  assert.match(scorePackage({ ...base, status: 'missing' }, NOW).title, /not found/i);
  assert.match(scorePackage({ ...base, status: 'unknown' }, NOW).title, /couldn't check/i);
  assert.match(scorePackage({ ...base, status: 'missing', name: 'reqeusts', registry: 'pypi' }, NOW).reasons.join(' '), /requests/);
});

test('new and low usage are caution signals; unknown counts are not zero', () => {
  const result = scorePackage({ ...base, firstSeen: '2026-11-30', downloads: 0 }, NOW);
  assert.equal(result.level, 'caution');
  assert.match(result.reasons.join(' '), /30 days/);
  assert.match(result.reasons.join(' '), /100 downloads/);
  assert.equal(scorePackage({ ...base, downloads: null }, NOW).level, 'none');
});

test('the age warning lasts a full 30 days from the observed upload', async () => {
  const fixture = registryFixture([200, { name: 'example', files: [{ 'upload-time': '2026-11-06T11:45:00Z' }] }]);
  const record = await lookupPackage('pypi', 'example', fixture.fetch);
  assert.equal(scorePackage(record, NOW).level, 'caution');
  assert.equal(scorePackage(record, Date.UTC(2026, 11, 6, 12)).level, 'none');
});

function registryFixture(...responses) {
  const seen = [];
  return {
    seen,
    fetch: async (url, init) => {
      seen.push({ url, init });
      assert.ok(responses.length, `Unexpected request: ${url}`);
      const [status, body] = responses.shift();
      return new Response(JSON.stringify(body), { status });
    },
  };
}

test('npm sends only the scoped name to its public registry and counts API', async () => {
  const fixture = registryFixture(
    [200, { name: '@types/node', time: { created: '2016-05-17T03:27:00.000Z', modified: '2026-12-03T00:00:00Z' } }],
    [200, { package: '@types/node', downloads: 1223418 }],
  );
  const result = await lookupPackage('npm', '@types/node', fixture.fetch);
  assert.deepEqual(result, { registry: 'npm', name: '@types/node', status: 'found', firstSeen: '2016-05-17T03:27:00.000Z', downloads: 1223418 });
  assert.deepEqual(fixture.seen.map(({ url }) => url), [
    'https://registry.npmjs.org/%40types%2Fnode', 'https://api.npmjs.org/downloads/point/last-week/@types/node',
  ]);
  for (const { init } of fixture.seen) {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.body, undefined);
  }
});

test('PyPI uses the oldest visible upload and does not contact a stats service', async () => {
  const fixture = registryFixture([200, {
    name: 'Example_Pkg', files: [{ 'upload-time': '2024-02-02T03:00:00Z' }, {}, { 'upload-time': '2020-04-08T22:07:00Z' }], downloads: -1,
  }]);
  const result = await lookupPackage('pypi', 'example-pkg', fixture.fetch);
  assert.deepEqual(result, { registry: 'pypi', name: 'example-pkg', status: 'found', firstSeen: '2020-04-08T22:07:00.000Z', downloads: null });
  assert.deepEqual(fixture.seen.map(({ url, init }) => [url, init.headers.Accept]), [
    ['https://pypi.org/simple/example-pkg/', 'application/vnd.pypi.simple.v1+json'],
  ]);
});

test('missing metadata and service failures never start an npm counts request', async () => {
  for (const [code, body, status] of [[404, {}, 'missing'], [429, {}, 'unknown'], [200, { name: 'other' }, 'unknown']]) {
    const fixture = registryFixture([code, body]);
    assert.equal((await lookupPackage('npm', 'example', fixture.fetch)).status, status);
    assert.equal(fixture.seen.length, 1);
  }
});

test('failed download stats cannot erase verified registry details', async () => {
  const fixture = registryFixture([200, { name: 'example', time: { created: '2012-06-30T12:00:00Z' } }], [503, {}]);
  assert.deepEqual(await lookupPackage('npm', 'example', fixture.fetch), {
    registry: 'npm', name: 'example', status: 'found', firstSeen: '2012-06-30T12:00:00.000Z', downloads: null,
  });
});
