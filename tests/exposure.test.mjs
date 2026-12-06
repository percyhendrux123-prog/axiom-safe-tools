import test from 'node:test';
import assert from 'node:assert/strict';
import * as exposure from '../exposure/exposure.js';
const scope = { domain: 'example.com', username: '', own: true };
const answer = (type, data, name) => ({ type, data, name });
const dnsJSON = (Answer = [], Status = 0) => ({ Status, Answer, TC: false });
const response = (data, status = 200) => new Response(JSON.stringify(data), { status });
const pick = (rows, label) => rows.find((row) => row.label === label);

function fixture(dns = {}, github = {}) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    const u = new URL(url);
    if (u.origin === 'https://dns.google') {
      const type = u.searchParams.get('type');
      const key = u.searchParams.get('name').startsWith('_dmarc.') ? 'DMARC' : type;
      const payload = Object.hasOwn(dns, key) ? dns[key] : dnsJSON();
      return response({ ...payload, Answer: payload.Answer?.map((item) => ({ ...item, name: item.name ?? `${u.searchParams.get('name')}.` })) });
    }
    const entry = github[u.pathname];
    return entry ? response(entry.body, entry.status) : response({}, 404);
  };
  return { calls, request };
}

test('requires ownership, a bare public domain, and an optional bare GitHub username', () => {
  const { validateScope } = exposure;
  assert.deepEqual(validateScope({ ...scope, domain: ' WWW.Example.COM. ', username: ' My-Name ' }),
    { domain: 'www.example.com', username: 'my-name', own: true });
  for (const domain of ['https://example.com', 'example.com/a', 'person@example.com', 'example.com:443',
    '*.example.com', '127.0.0.1', '[::1]', 'work.local', 'machine.alt', 'foo.home.arpa', 'single', '-bad.com', 'x..com', 'bad example.com']) {
    assert.throws(() => validateScope({ ...scope, domain }), /domain/i);
  }
  for (const username of ['@octocat', 'a/b', '--hi', 'hi--there', '-hi', 'hi-', 'a'.repeat(40)]) {
    assert.throws(() => validateScope({ ...scope, username }), /GitHub/);
  }
  assert.throws(() => validateScope({ ...scope, own: false }), /own/i);
});

test('DNS-only snapshot makes five anonymous fixed public GETs and reports observed records', async () => {
  const { calls, request } = fixture({
    A: dnsJSON([answer(5, 'edge.example.net.'), answer(1, '192.0.2.3', 'edge.example.net.')]),
    AAAA: dnsJSON([answer(28, '2001:db8::1')]),
    MX: dnsJSON([answer(15, '10 mail.example.net.')]),
    TXT: dnsJSON([answer(16, '"unrelated=abc"'), answer(16, '"v=spf1 " "-all"')]),
    DMARC: dnsJSON([answer(16, '"v=DMARC1; p=reject"')]),
  });
  const result = await exposure.snapshot(scope, { request });
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.map(({ url }) => new URL(url).searchParams.get('name')).sort(),
    ['_dmarc.example.com', ...Array(4).fill('example.com')]);
  for (const { url, options } of calls) {
    assert.equal(new URL(url).origin, 'https://dns.google');
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
  }
  assert.equal(result.github, null);
  assert.deepEqual(result.dns.map((row) => row.state), Array(5).fill('Present'));
  assert.match(pick(result.dns, 'MX').detail, /10 mail\.example\.net/);
  assert.match(pick(result.dns, 'A').detail, /192\.0\.2\.3/);
  assert.match(pick(result.dns, 'DMARC').detail, /reject/i);
  assert.deepEqual(result.steps, []);
});

test('an unchecked or invalid scope cannot send a request', async () => {
  const { request, calls } = fixture();
  await assert.rejects(() => exposure.snapshot({ ...scope, own: false }, { request }), /own/i);
  await assert.rejects(() => exposure.snapshot({ ...scope, domain: 'example.com@other.com' }, { request }), /domain/i);
  assert.equal(calls.length, 0);
});

test('DNS missing, refusal, name-not-found and null mail are distinct', async () => {
  const { request } = fixture({
    A: dnsJSON([], 3), AAAA: dnsJSON([], 2), MX: dnsJSON([answer(15, '0 .')]),
    DMARC: { Status: 0, TC: true },
  });
  const result = await exposure.snapshot(scope, { request });
  assert.equal(pick(result.dns, 'A').state, 'Name not found');
  assert.equal(pick(result.dns, 'AAAA').state, 'Could not check');
  assert.equal(pick(result.dns, 'MX').state, 'No incoming mail');
  assert.equal(pick(result.dns, 'SPF').state, 'Missing');
  assert.equal(pick(result.dns, 'DMARC').state, 'Could not check');
  assert.match(result.steps[0].text, /if you send mail/i);
});

test('DNS flags duplicate mail rules and labels monitoring-only DMARC without claiming enforcement', async () => {
  const { request } = fixture({
    MX: dnsJSON([answer(15, '10 mail.example.net.')]),
    TXT: dnsJSON([answer(16, '"v=spf1 -all"'), answer(16, '"v=spf1 ~all"')]),
    DMARC: dnsJSON([answer(16, '"v=DMARC1; p=none; rua=mailto:reports@example.com"')]),
  });
  const result = await exposure.snapshot(scope, { request });
  assert.equal(pick(result.dns, 'SPF').state, 'Needs review');
  assert.match(pick(result.dns, 'DMARC').detail, /monitor/i);
  assert.doesNotMatch(JSON.stringify(result), /reports@example\.com/);
  assert.deepEqual(result.steps.map(({ title }) => title), ['Review DMARC', 'Review SPF']);
});

test('a malformed DMARC policy does not pass as reject', async () => {
  const result = await exposure.snapshot(scope, fixture({ DMARC: dnsJSON([answer(16, '"v=DMARC1; p=none=reject"')]) }));
  assert.equal(pick(result.dns, 'DMARC').state, 'Needs review');
});

test('DNS requires matching names or a linked alias chain and distinguishes a dead alias', async () => {
  const result = await exposure.snapshot(scope, fixture({
    AAAA: dnsJSON([answer(28, '2001:db8::1', 'other.example.net.')]),
    A: dnsJSON([answer(5, 'absent.example.net.')], 3),
  }));
  assert.equal(pick(result.dns, 'AAAA').state, 'Could not check');
  assert.equal(pick(result.dns, 'A').state, 'Alias target not found');
});

const repo = (name, overrides = {}) => ({ name, private: false, fork: false, owner: { login: 'sample-owner' }, ...overrides });
const commit = (email, login, sha = '1234567890abcdef1234567890abcdef12345678') => ({
  author: login ? { login } : null,
  commit: { author: { email }, committer: { email: 'committer-ignored@example.net' }, message: 'NOT READ' }, sha,
});
const reposPath = '/users/sample-owner/repos';
const commitsPath = (name) => `/repos/sample-owner/${name}/commits`;
const gitScope = { ...scope, username: 'sample-owner' };

test('GitHub checks only the self-attested account’s owned public non-fork repos and masks email names', async () => {
  const { request, calls } = fixture({}, {
    [reposPath]: { body: [repo('good', { commits_url: 'https://must-not-contact.example' }), repo('private', { private: true }),
      repo('fork', { fork: true }), repo('wrong-owner', { owner: { login: 'other' } }), repo('..')] },
    [commitsPath('good')]: { body: [commit('someone@MYHOST.attlocal.net'), commit('person@example.org', 'sample-owner'),
      commit('someone-else@another.example.org', 'other'), commit('123+sample-owner@users.noreply.github.com', 'sample-owner')] },
  });
  const result = await exposure.snapshot(gitScope, { request });
  const urls = calls.map(({ url }) => new URL(url));
  assert.ok(urls.every((url) => ['https://dns.google', 'https://api.github.com'].includes(url.origin)), 'no other origin contacted');
  assert.deepEqual(urls.filter((url) => url.origin !== 'https://dns.google').map((url) => url.pathname), [reposPath, commitsPath('good')]);
  for (const { options } of calls) {
    assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error'); assert.equal(options.referrerPolicy, 'no-referrer');
  }
  assert.equal(result.github.state, 'Checked sample');
  assert.equal(result.github.reposChecked, 1);
  assert.deepEqual(result.github.entries.map(({ display }) => display), ['…@myhost.attlocal.net', '…@example.org']);
  assert.match(result.github.entries[0].note, /not linked/i);
  assert.doesNotMatch(JSON.stringify(result), /someone@|someone-else@|committer-ignored|123\+sample-owner|NOT READ/);
  assert.equal(result.steps[0].title, 'Check whose device or network name is visible');
});

test('GitHub skips forks before sampling at most five eligible repos and ten commits each', async () => {
  const repos = Array.from({ length: 7 }, (_, n) => repo(`repo-${n}`));
  const first = Array.from({ length: 11 }, (_, n) => commit(`hidden@host${n}.example.net`, 'sample-owner'));
  const { request, calls } = fixture({}, {
    [reposPath]: { body: [...Array.from({ length: 5 }, (_, n) => repo(`fork-${n}`, { fork: true })), ...repos] },
    [commitsPath('repo-0')]: { body: first },
    [commitsPath('repo-1')]: { body: [], status: 409 }, [commitsPath('repo-2')]: { body: {}, status: 429 },
    [commitsPath('repo-3')]: { body: [] }, [commitsPath('repo-4')]: { body: [] },
  });
  const result = await exposure.snapshot(gitScope, { request });
  assert.equal(calls.length, 11); // 5 DNS, 1 listing, 5 commit pages
  assert.match(String(calls.find(({ url }) => new URL(url).pathname === reposPath).url), /per_page=20/);
  assert.match(String(calls.find(({ url }) => new URL(url).pathname === commitsPath('repo-0')).url), /per_page=10/);
  assert.equal(result.github.state, 'Partial sample');
  assert.equal(result.github.reposChecked, 4);
  assert.equal(result.github.entries.length, 10);
  assert.doesNotMatch(JSON.stringify(result), /host10\.example\.net/);
});

test('a duplicate unlinked author host cannot overwrite linked owner evidence', async () => {
  const { request } = fixture({}, {
    [reposPath]: { body: [repo('public-one')] },
    [commitsPath('public-one')]: { body: [commit('hidden@pc.attlocal.net', 'sample-owner'), commit('hidden@pc.attlocal.net')] },
  });
  const result = await exposure.snapshot(gitScope, { request });
  assert.equal(result.github.entries.length, 1);
  assert.match(result.github.entries[0].note, /^Linked to/);
  assert.equal(result.steps[0].title, 'Stop publishing your device or home-network name');
});

test('GitHub rate limit and empty repo list are not a clean bill of health', async () => {
  const limited = await exposure.snapshot(gitScope, fixture({}, { [reposPath]: { body: {}, status: 403 } }));
  assert.equal(limited.github.state, 'Could not check');
  const empty = await exposure.snapshot(gitScope, fixture({}, { [reposPath]: { body: [] } }));
  assert.equal(empty.github.state, 'No repos sampled');
});

test('cancelled lookups cannot start GitHub commit requests', async () => {
  const controller = new AbortController();
  const { request, calls } = fixture({}, { [reposPath]: { body: [repo('would-check')] } });
  await assert.rejects(() => exposure.snapshot(gitScope, {
    signal: controller.signal,
    request: async (url, options) => {
      const res = await request(url, options);
      if (new URL(url).pathname === reposPath) controller.abort();
      return res;
    },
  }), { name: 'AbortError' });
  assert.equal(calls.some(({ url }) => new URL(url).pathname === commitsPath('would-check')), false);
});

test('the HTTPS header command uses exactly the validated root and no redirect, config, proxy or login', () => {
  assert.equal(exposure.headerCommand({ ...scope, domain: ' WWW.EXAMPLE.COM.' }),
    "curl -q --head --proto '=https' --max-time 12 -- 'https://www.example.com/'");
  assert.throws(() => exposure.headerCommand({ ...scope, domain: "example.com' --foo" }), /domain/i);
  assert.throws(() => exposure.headerCommand({ ...scope, own: false }), /own/i);
});

test('header analysis reports public protections without retaining cookies, other values or addresses', () => {
  const output = exposure.inspectHeaders('HTTP/2 200\r\nStrict-Transport-Security: max-age=31536000\r\nContent-Security-Policy: default-src \'self\'; frame-ancestors \'none\'\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nX-Synthetic: DO-NOT-ECHO-TEST\r\n\r\n');
  assert.equal(output.state, 'Checked response');
  assert.deepEqual(output.rows.map(({ state }) => state), Array(5).fill('Present'));
  assert.equal(output.steps.length, 0);
  assert.doesNotMatch(JSON.stringify(output), /DO-NOT-ECHO-TEST/);
});

test('report-only or disabled header values are not counted as protection', () => {
  const output = exposure.inspectHeaders('HTTP/1.1 200 OK\nStrict-Transport-Security: max-age=0\nContent-Security-Policy-Report-Only: frame-ancestors \'none\'\nReferrer-Policy: unsafe-url\n\n');
  assert.equal(pick(output.rows, 'HSTS').state, 'Needs review');
  assert.match(pick(output.rows, 'Content Security Policy').detail, /report.only/i);
  assert.equal(pick(output.rows, 'Framing protection').state, 'Missing');
  assert.equal(pick(output.rows, 'Referrer Policy').state, 'Needs review');
  assert.equal(output.steps[0].title, 'Keep visitors on HTTPS');
});

test('header analysis does not treat redirects, rejected HEAD, pasted bodies, or unknown blocks as checked', () => {
  for (const value of ['HTTP/2 301\nlocation: https://elsewhere.example\n\n', 'HTTP/2 405\n\n', 'no headers',
    'HTTP/2 200\n', 'HTTP/2 200\n\nbody', 'HTTP/2 200\n\nHTTP/2 200\n\n', 'HTTP/2 200\nX-Broken nope', 'x'.repeat(16_001)]) {
    const result = exposure.inspectHeaders(value);
    assert.equal(result.state, 'Could not check');
    assert.deepEqual(result.steps, []);
  }
  const result = exposure.inspectHeaders('HTTP/2 103\nlink: stuff\n\nHTTP/2 200\nx-frame-options: deny\n\n');
  assert.equal(pick(result.rows, 'Framing protection').state, 'Present');
});

test('CSP frame rules take precedence over X-Frame-Options and handle comma-separated policies', () => {
  const broad = exposure.inspectHeaders("HTTP/2 200\nContent-Security-Policy: frame-ancestors *\nX-Frame-Options: DENY\n\n");
  assert.equal(pick(broad.rows, 'Framing protection').state, 'Needs review');
  const strict = exposure.inspectHeaders("HTTP/2 200\nContent-Security-Policy: default-src 'none', frame-ancestors 'none'\n\n");
  assert.equal(pick(strict.rows, 'Framing protection').state, 'Present');
});

test('fix order combines the highest-priority privacy, mail and header actions without changing the snapshot', async () => {
  const { request } = fixture({}, {
    [reposPath]: { body: [repo('public-one')] },
    [commitsPath('public-one')]: { body: [commit('hidden@pc.attlocal.net')] },
  });
  const snapshot = await exposure.snapshot(gitScope, { request });
  const headers = exposure.inspectHeaders('HTTP/2 200\ncontent-type: text/html\n\n');
  const titles = exposure.fixOrder(snapshot, headers).map(({ title }) => title);
  assert.deepEqual(titles.slice(0, 4), ['Check whose device or network name is visible', 'Review DMARC', 'Review SPF', 'Keep visitors on HTTPS']);
  assert.equal(snapshot.steps.some(({ title }) => title === 'Keep visitors on HTTPS'), false);
});
