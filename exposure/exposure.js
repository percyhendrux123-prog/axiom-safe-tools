const DNS = 'https://dns.google/resolve';
const GITHUB = 'https://api.github.com';
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const USER = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PRIVATE_ENDINGS = new Set(['alt', 'arpa', 'corp', 'example', 'home', 'internal', 'invalid', 'lan', 'local', 'localhost', 'localdomain', 'onion', 'test']);

export function validateScope({ domain = '', username = '', own = false }) {
  if (own !== true) throw new Error('Confirm this is your own domain and, if entered, your own GitHub account.');
  domain = domain.trim().toLowerCase().replace(/\.$/, '');
  username = username.trim().toLowerCase();
  const labels = domain.split('.');
  const tld = labels.at(-1);
  if (domain.length > 246 || labels.length < 2 || !labels.every((label) => LABEL.test(label)) ||
      !/^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(tld) || PRIVATE_ENDINGS.has(tld)) {
    throw new Error('Enter your public domain name only, such as example.com. Leave out https://, ports and paths.');
  }
  if (username && (username.length > 39 || !USER.test(username))) {
    throw new Error('Enter your GitHub username only, without @, a link or a repository name.');
  }
  return { domain, username, own };
}

const step = (rank, title, text) => ({ rank, title, text });
const sorted = (steps) => [...steps].sort((a, b) => a.rank - b.rank);
const row = (label, state, detail, action) => ({ label, state, detail, action });

async function getJSON(url, { request, signal }) {
  signal?.throwIfAborted();
  const response = await request(url, {
    method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
    redirect: 'error', cache: 'no-store', signal,
  });
  if (!response.ok) return { status: response.status };
  return { data: await response.json() };
}

const records = [
  ['A', 'A', 1], ['AAAA', 'AAAA', 28], ['MX', 'MX', 15], ['SPF', 'TXT', 16], ['DMARC', 'TXT', 16],
];
const spfHelp = 'If you send mail from this exact domain, ask your email provider for one SPF record that lists your real senders. Don’t copy another domain’s settings.';
const dmarcHelp = 'If you send mail from this exact domain, ask your email provider to check SPF and DKIM first, then guide you toward a policy that blocks fakes. If you send no mail, ask about a no-mail policy.';
const mxHelp = 'If this domain should receive mail, confirm the MX records with your email provider. If it should not, no incoming mail may be intentional.';

function txt(raw) {
  // DNS JSON may put one TXT record into several quoted strings.
  const chunks = [...raw.matchAll(/"((?:[^"\\]|\\.)*)"/g)];
  return raw.startsWith('"') && chunks.length ? chunks.map((part) => part[1]).join('') : raw;
}

function mailRecord(label, answers) {
  const isSPF = label === 'SPF';
  const matching = answers.map(txt).filter((text) => (isSPF ? /^v=spf1(?:\s|$)/i : /^v=DMARC1\s*(?:;|$)/).test(text));
  const help = isSPF ? spfHelp : dmarcHelp;
  const action = step(isSPF ? 30 : 20, `Review ${label}`, help);
  if (!matching.length) return row(label, 'Missing', isSPF ? 'No SPF record found at this name.' : 'No DMARC record found at this name. A subdomain may inherit a parent policy.', action);
  if (matching.length > 1) return row(label, 'Needs review', `More than one ${label} record was found.`, action);
  if (isSPF) {
    return /\s\+?all(?:\s|$)/i.test(matching[0])
      ? row(label, 'Needs review', 'The SPF record includes a rule that allows any sender.', action)
      : row(label, 'Present', 'An SPF record is published. This does not confirm your real senders are authorized.');
  }
  const tags = matching[0].split(';').slice(1);
  const policies = tags.filter((tag) => /^\s*p\s*=/i.test(tag));
  const policy = policies.length === 1 ? /^\s*p\s*=\s*(none|quarantine|reject)\s*$/i.exec(policies[0])?.[1].toLowerCase() : '';
  if (!['none', 'quarantine', 'reject'].includes(policy)) return row(label, 'Needs review', 'A DMARC record exists, but it does not have one recognized policy.', action);
  if (policy === 'none') return row(label, 'Present', 'Monitoring only (p=none); this policy does not ask receivers to block fakes.', action);
  return row(label, 'Present', `The published policy says ${policy}. This check does not test mail delivery or validate all settings.`);
}

async function checkDNS(domain, [label, type, id], options) {
  const name = label === 'DMARC' ? `_dmarc.${domain}` : domain;
  const url = new URL(DNS);
  url.search = new URLSearchParams({ name, type });
  const unknown = row(label, 'Could not check', 'The public DNS service did not return a usable answer. Try again later.');
  try {
    const { data } = await getJSON(url, options);
    if (!data || data.TC === true || ![0, 3].includes(data.Status) ||
        (data.Answer !== undefined && !Array.isArray(data.Answer))) return unknown;
    const records = data.Answer ?? [];
    const normalized = (value) => typeof value === 'string' ? value.toLowerCase().replace(/\.$/, '') : '';
    const seen = new Set();
    let target = name;
    for (;;) {
      if (!target || seen.has(target)) return unknown;
      seen.add(target);
      const links = records.filter((item) => item?.type === 5 && normalized(item.name) === target);
      if (!links.length) break;
      if (links.length !== 1) return unknown;
      target = normalized(links[0].data);
    }
    if (data.Status === 3) return row(label, seen.size > 1 ? 'Alias target not found' : 'Name not found',
      seen.size > 1 ? 'This name points to another name that the public DNS service could not find.' : 'The public DNS service did not find this name.',
      label === 'DMARC' ? step(20, 'Review DMARC', dmarcHelp) : undefined);
    const found = records.filter((item) => item?.type === id);
    if (found.some((item) => normalized(item.name) !== target || typeof item.data !== 'string' || !item.data)) return unknown;
    const answers = found.map((item) => item.data);
    if (label === 'SPF' || label === 'DMARC') return mailRecord(label, answers);
    const mxAction = step(60, 'Check where mail is delivered', mxHelp);
    if (!answers.length) return row(label, 'Missing', label === 'MX' ? 'No mail servers are listed at this name.' : 'No address of this type was found.', label === 'MX' ? mxAction : undefined);
    if (label === 'MX' && answers.includes('0 .')) {
      return answers.length === 1 ? row(label, 'No incoming mail', 'This domain explicitly says it does not receive email.')
        : row(label, 'Needs review', 'This domain says it does not receive mail but also lists other mail records.', mxAction);
    }
    const preview = [...new Set(answers)].slice(0, 5).map((value) => value.slice(0, 280)).join(', ');
    return row(label, 'Present', `${preview}${new Set(answers).size > 5 ? ' (first 5 shown)' : ''}`);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return unknown;
  }
}

const LIST_LIMIT = 20;
const REPO_LIMIT = 5;
const COMMIT_LIMIT = 10;
const REPO = /^(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/i;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([a-z0-9.-]{1,253})$/i;
const noreply = 'users.noreply.github.com';
const privacyFix = 'Set GitHub’s private no-reply address and update the email your Git app uses for new commits. Old commits, forks and copies may still show the old address; don’t rewrite shared history without coordinating.';

function authorFinding(commit, username, repo) {
  const login = commit?.author?.login;
  const linked = typeof login === 'string' && login.toLowerCase() === username;
  if (login && !linked) return null;
  const email = commit?.commit?.author?.email;
  const host = typeof email === 'string' ? EMAIL.exec(email)?.[1].toLowerCase() : null;
  if (!host || host === noreply || !host.split('.').every((label) => LABEL.test(label))) return null;
  const device = !host.includes('.') || /(?:^|\.)(?:attlocal\.net|home\.arpa|local|lan|internal|localhost|localdomain|home)$/.test(host);
  const ref = typeof commit.sha === 'string' && /^[a-f0-9]{40,64}$/i.test(commit.sha) ? commit.sha.slice(0, 8) : '';
  return {
    display: `…@${host}`, repo, ref, device, linked,
    note: linked ? 'Linked to your GitHub account.' : 'Author not linked to a GitHub account; it could be someone else’s commit.',
  };
}

async function checkRepo(username, name, options) {
  try {
    const url = new URL(`/repos/${username}/${encodeURIComponent(name)}/commits`, GITHUB);
    url.searchParams.set('per_page', COMMIT_LIMIT);
    const { data, status } = await getJSON(url, options);
    if (status === 409) return { count: 0, entries: [] }; // GitHub reports an empty repository.
    if (!Array.isArray(data)) return null;
    const sample = data.slice(0, COMMIT_LIMIT);
    return { count: sample.length, entries: sample.map((commit) => authorFinding(commit, username, name)).filter(Boolean) };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return null;
  }
}

async function checkGitHub(username, options) {
  const empty = { reposChecked: 0, commitsSampled: 0, entries: [], actions: [] };
  const unknown = { ...empty, state: 'Could not check', detail: 'GitHub didn’t return a public sample. Check the username or try again later; GitHub may limit anonymous requests.' };
  try {
    const url = new URL(`/users/${username}/repos`, GITHUB);
    url.search = new URLSearchParams({ type: 'owner', sort: 'pushed', direction: 'desc', per_page: LIST_LIMIT });
    const { data } = await getJSON(url, options);
    if (!Array.isArray(data)) return unknown;
    const names = [...new Set(data.slice(0, LIST_LIMIT).filter((repo) => repo?.private === false && repo.fork === false &&
      typeof repo.owner?.login === 'string' && repo.owner.login.toLowerCase() === username &&
      typeof repo.name === 'string' && REPO.test(repo.name)).map(({ name }) => name))].slice(0, REPO_LIMIT);
    if (!names.length) return { ...empty, state: 'No repos sampled', detail: 'No owned, public, non-fork repos were found among the first 20 results.' };
    const results = await Promise.all(names.map((name) => checkRepo(username, name, options)));
    const checked = results.filter(Boolean);
    if (!checked.length) return unknown;
    const findings = checked.flatMap(({ entries }) => entries).sort((a, b) => Number(b.device) - Number(a.device));
    const best = new Map();
    for (const entry of findings) {
      const key = `${entry.repo}/${entry.display}`;
      if (!best.has(key) || (!best.get(key).linked && entry.linked)) best.set(key, entry);
    }
    const entries = [...best.values()];
    const actions = [];
    const device = entries.filter((entry) => entry.device);
    const emails = entries.filter((entry) => !entry.device);
    const verify = 'Check the listed commit before changing anything. If the address is yours, use GitHub’s private no-reply address for new commits.';
    if (device.length) actions.push(device.some((entry) => entry.linked)
      ? step(10, 'Stop publishing your device or home-network name', privacyFix)
      : step(10, 'Check whose device or network name is visible', verify));
    if (emails.length && !device.some((entry) => entry.linked)) actions.push(emails.some((entry) => entry.linked)
      ? step(55, 'Use a private email for public commits', privacyFix)
      : step(55, 'Check whose email is visible', verify));
    const partial = checked.length !== results.length;
    return {
      state: partial ? 'Partial sample' : 'Checked sample', reposChecked: checked.length,
      commitsSampled: checked.reduce((n, result) => n + result.count, 0),
      entries, actions, detail: partial ? 'GitHub didn’t return commits for every selected repo.' : '',
    };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return unknown;
  }
}

export async function snapshot(input, { request = globalThis.fetch, signal } = {}) {
  const scope = validateScope(input);
  const options = { request, signal };
  const [dns, github] = await Promise.all([
    Promise.all(records.map((record) => checkDNS(scope.domain, record, options))),
    scope.username ? checkGitHub(scope.username, options) : null,
  ]);
  signal?.throwIfAborted();
  return { dns, github, steps: sorted([...dns.map(({ action }) => action).filter(Boolean), ...(github?.actions ?? [])]) };
}

export function headerCommand(input) {
  const { domain } = validateScope(input);
  return `curl -q --head --proto '=https' --noproxy '*' --max-time 12 -- 'https://${domain}/'`;
}

function parseHead(raw) {
  if (typeof raw !== 'string' || raw.length > 16_000) return null;
  const text = raw.replace(/\r\n/g, '\n').trimStart();
  const end = /\n[ \t]*\n[ \t\n]*$/.exec(text);
  if (!end) return null;
  const blocks = text.slice(0, end.index).split(/\n[ \t]*\n/);
  let code, headers;
  for (const block of blocks) {
    if (code >= 200) return null;
    const [first, ...lines] = block.split('\n');
    const codeText = /^HTTP\/(?:1\.[01]|[23]) ([1-5][0-9]{2})(?: [^\r\n]*)?$/i.exec(first)?.[1];
    if (!codeText) return null;
    code = Number(codeText);
    headers = new Map();
    for (const line of lines) {
      const field = /^([!#$%&'*+.^_`|~\w-]+):[ \t]*([^\r\n]*)$/.exec(line);
      if (!field) return null;
      const key = field[1].toLowerCase();
      headers.set(key, [...(headers.get(key) ?? []), field[2].trim()]);
    }
  }
  return { code, headers };
}

export function inspectHeaders(raw) {
  const fail = (detail) => ({ state: 'Could not check', detail, rows: [], steps: [] });
  const parsed = parseHead(raw);
  if (!parsed) return fail('Paste the complete header output, starting with an HTTP status line and including the final blank line (up to 16,000 characters).');
  const { code, headers } = parsed;
  if (code >= 300 && code < 400) return fail('The site returned a redirect. If you also own the destination, run a new snapshot for its exact domain. No redirect is followed here.');
  if (code < 200 || code >= 300) return fail(`The server returned HTTP ${code}. Check the public website with your host before drawing conclusions about its headers.`);

  const hsts = headers.get('strict-transport-security') ?? [];
  const maxAges = hsts[0]?.split(';').filter((directive) => /^\s*max-age\b/i.test(directive)) ?? [];
  const hstsSet = hsts.length === 1 && maxAges.length === 1 && /^\s*max-age\s*=\s*0*[1-9][0-9]*\s*$/i.test(maxAges[0]);
  const policies = headers.get('content-security-policy')?.filter(Boolean) ?? [];
  const ancestors = policies.flatMap((policy) => policy.split(',').map((part) => part.split(';')
    .map((directive) => directive.trim()).find((directive) => /^frame-ancestors(?:[ \t]|$)/i.test(directive)))).filter(Boolean);
  const frame = headers.get('x-frame-options') ?? [];
  const framing = ancestors.length ? ancestors.some((directive) => /^frame-ancestors[ \t]+'(?:none|self)'$/i.test(directive))
    : frame.length === 1 && /^(?:DENY|SAMEORIGIN)$/i.test(frame[0]);
  const nosniff = headers.get('x-content-type-options') ?? [];
  const referrer = headers.get('referrer-policy') ?? [];
  const recognized = /^(?:no-referrer|no-referrer-when-downgrade|same-origin|origin|strict-origin|origin-when-cross-origin|strict-origin-when-cross-origin|unsafe-url)$/i;
  const referrerPolicy = referrer.join(',').split(',').map((value) => value.trim().toLowerCase()).filter((value) => recognized.test(value)).at(-1);
  const checks = [
    row('HSTS', hstsSet ? 'Present' : hsts.length ? 'Needs review' : 'Missing',
      hstsSet ? 'The site asks browsers to return over HTTPS.' : 'This response does not clearly tell browsers to use HTTPS next time.',
      !hstsSet ? step(40, 'Keep visitors on HTTPS', 'Ask your web host about HSTS after confirming HTTPS works. Start with a short setting before expanding it to more pages or subdomains.') : undefined),
    row('Content Security Policy', policies.length ? 'Present' : 'Missing',
      policies.length ? 'The site sends an enforced-policy header. This check does not test whether its rules are effective.' :
        headers.has('content-security-policy-report-only') ? 'Report-only policy found; it does not block anything.' : 'No enforced policy header found in this response.',
      !policies.length ? step(45, 'Limit what code the site can load', 'Ask your web host about a Content Security Policy. Test it before enforcing it so normal pages keep working.') : undefined),
    row('Framing protection', framing ? 'Present' : (ancestors.length || frame.length) ? 'Needs review' : 'Missing',
      'These rules say which sites may place your page inside theirs. That can stop a fake button from covering a real one.'),
    row('Content type protection', nosniff.length === 1 && /^nosniff$/i.test(nosniff[0]) ? 'Present' : nosniff.length ? 'Needs review' : 'Missing',
      'The X-Content-Type-Options header can tell browsers not to guess what kind of file they received.'),
    row('Referrer Policy', referrerPolicy && referrerPolicy !== 'unsafe-url' ? 'Present' : referrer.length ? 'Needs review' : 'Missing',
      'A policy can limit how much of the page address visitors send to other sites. Browsers may also apply their own defaults.'),
  ];
  const other = checks.slice(2).filter(({ state }) => state !== 'Present');
  const steps = checks.flatMap(({ action }) => action ? [action] : []);
  if (other.length) steps.push(step(70, 'Review the remaining browser settings', `Ask your web host which of these fit your site: ${other.map(({ label }) => label).join(', ')}.`));
  return { state: 'Checked response', detail: 'Based only on what you pasted. A response can vary by page, network or request method.', rows: checks, steps: sorted(steps) };
}

export function fixOrder(result, headers) {
  return sorted([...(result?.steps ?? []), ...(headers?.steps ?? [])]);
}
