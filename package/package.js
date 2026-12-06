const FLAGS = {
  npm: new Set(['-D', '-S', '-O', '-P', '-E', '--save-dev', '--save-prod', '--save-optional', '--save-exact', '--no-save', '--ignore-scripts', '--legacy-peer-deps']),
  pypi: new Set(['-U', '--upgrade', '--no-deps', '--user', '--pre']),
};
const NPM = /^((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)(?:@(?:\*|[~^]?[a-z0-9][a-z0-9.+_-]*))?$/i;
const PIP = /^([a-z0-9](?:[a-z0-9._-]*[a-z0-9])?)(?:\[[a-z0-9._-]+(?:\s*,\s*[a-z0-9._-]+)*\])?(.*)$/i;
const PIP_VERSION = /^\s*(?:===|==|~=|!=|<=|>=|<|>)\s*[a-z0-9][a-z0-9.*+!_-]*\s*$/i;
const normalizePyPI = (name) => name.toLowerCase().replace(/[-_.]+/g, '-');
const ARCHIVE = /\.(?:tgz|tbz2?|txz|tar(?:\.(?:gz|bz2|xz))?|zip|whl)$/i;
const UNSUPPORTED = 'Use one npm or pip install command with public package names. Links, files, custom package sources and some options cannot be checked here.';

function tokenize(input) {
  const args = [];
  const token = /"([^"\r\n]*)"|'([^'\r\n]*)'|([^ \t\r\n"']+)/y;
  const gap = /[ \t](?:[ \t]|\\\r?\n)*/y;
  let pos = 0;
  while (pos < input.length) {
    token.lastIndex = pos;
    const match = token.exec(input);
    if (!match) return null;
    args.push({ word: match[1] ?? match[2] ?? match[3], quoted: match[3] === undefined });
    pos = token.lastIndex;
    if (pos === input.length) break;
    gap.lastIndex = pos;
    if (!gap.exec(input)) return null;
    pos = gap.lastIndex;
  }
  return args;
}

export function parseInstall(input) {
  if (input.length > 4096) return { error: 'That command is too long. Try a shorter command.' };
  if (/[^\x20-\x7e\t\r\n]/.test(input)) return { error: 'Use plain typing for the command. It contains a hidden or non-English character.' };
  const args = tokenize(input.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, ''));
  if (!args) return { error: UNSUPPORTED };
  const words = args.map(({ word }) => word);
  let registry, start;
  if (words[0] === 'npm' && ['i', 'install'].includes(words[1])) [registry, start] = ['npm', 2];
  if (['pip', 'pip3'].includes(words[0]) && words[1] === 'install') [registry, start] = ['pypi', 2];
  if (/^python(?:3(?:\.\d+)?)?$/.test(words[0]) && words.slice(1, 4).join(' ') === '-m pip install') [registry, start] = ['pypi', 4];
  if (!registry) return { error: 'Paste one command that starts with npm install, npm i, pip install, or python -m pip install.' };
  const names = new Set();
  for (const { word, quoted } of args.slice(start)) {
    if (FLAGS[registry].has(word)) continue;
    const match = (registry === 'npm' ? NPM : PIP).exec(word);
    if (!match || match[1].length > 214 || ARCHIVE.test(match[1]) || (registry === 'npm' && ARCHIVE.test(word))) return { error: UNSUPPORTED };
    if (match[2] && !match[2].split(',').every((version) => PIP_VERSION.test(version))) return { error: UNSUPPORTED };
    if (!quoted && /[<>\[\]*]/.test(word)) return { error: `Put quotes around a package that includes <, >, [ ], or *, like 'requests>=2'. Those symbols can mean something else without quotes.` };
    names.add(registry === 'npm' ? match[1] : normalizePyPI(match[1]));
  }
  if (!names.size) return { error: 'Add the name of at least one package to check.' };
  if (names.size > 8) return { error: 'Check up to 8 different package names at a time.' };
  return { registry, names: [...names] };
}

const DAY = 86_400_000;
const COMMON = {
  npm: ['@babel/core', '@types/node', 'axios', 'chalk', 'dotenv', 'eslint', 'express', 'fastify', 'lodash', 'next', 'react', 'react-dom', 'typescript', 'vite', 'vue', 'webpack', 'zod'],
  pypi: ['beautifulsoup4', 'boto3', 'django', 'fastapi', 'flask', 'httpx', 'numpy', 'openai', 'pandas', 'pillow', 'pydantic', 'pytest', 'pyyaml', 'requests', 'scipy', 'urllib3'],
};

// One extra, missing, replaced or swapped letter; separators can also be copied.
function closeName(a, b) {
  a = a.toLowerCase().replace(/[-_.]/g, '');
  b = b.toLowerCase().replace(/[-_.]/g, '');
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

function lookalike(registry, name) {
  const common = COMMON[registry];
  if (common.includes(name)) return null;
  const [scope = '', leaf] = name.includes('/') ? name.split('/') : ['', name];
  return common.find((known) => {
    if (!known.includes('/')) return closeName(leaf, known);
    const [knownScope, knownLeaf] = known.split('/');
    return (scope === knownScope && closeName(leaf, knownLeaf)) ||
      (leaf === knownLeaf && closeName(scope, knownScope));
  });
}

export function scorePackage({ registry, name, status, firstSeen, downloads }, now = Date.now()) {
  const reasons = [];
  const copy = lookalike(registry, name);
  if (copy) reasons.push(`This name looks like ${copy}, one of the common names this tool checks. It might not be the same package.`);
  const verify = 'Find the project’s official instructions and copy the exact package name from there.';
  const stop = `Don't install this from the pasted command. ${verify}`;
  if (status === 'missing') return { level: 'stop', title: 'Not found on the public registry', reasons, next: stop };
  if (status === 'unknown') return { level: copy ? 'stop' : 'caution', title: "Couldn't check the public registry", reasons, next: `${stop} You can also try this check again.` };
  const age = (now - Date.parse(firstSeen)) / DAY;
  if (age >= 0 && age < 30) reasons.push(registry === 'npm'
    ? 'This package was created less than 30 days ago.'
    : 'The oldest upload PyPI shows is less than 30 days old. Older uploads may have been removed.');
  if (downloads !== null && downloads < 100) reasons.push('npm reports fewer than 100 downloads in the last 7 days.');
  if (copy) return { level: 'stop', title: 'Possible lookalike', reasons, next: stop };
  if (reasons.length) return { level: 'caution', title: 'Found — check before installing', reasons, next: verify };
  return { level: 'none', title: 'Found — not verified safe', reasons, next: verify };
}

async function readRegistry(url, accept, fetchImpl, signal, timeout) {
  try {
    const requestSignal = AbortSignal.timeout(timeout);
    const response = await fetchImpl(url, {
      headers: { Accept: accept }, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, requestSignal]) : requestSignal,
    });
    if (response.status === 404) return { missing: true };
    if (response.ok) return { data: await response.json() };
  } catch {
    // An offline, blocked, timed-out or unexpected reply is not a 404.
  }
  return {};
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const date = Date.parse(value);
  return Number.isFinite(date) ? new Date(date).toISOString() : null;
}

export async function lookupPackage(registry, name, fetchImpl = globalThis.fetch, signal) {
  const result = { registry, name, status: 'unknown', firstSeen: null, downloads: null };
  const npm = registry === 'npm';
  if (signal?.aborted || typeof name !== 'string' || name.length > 214 || ARCHIVE.test(name) ||
      (npm ? NPM.exec(name)?.[1] !== name : registry !== 'pypi' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))) return result;
  const url = npm ? `https://registry.npmjs.org/${encodeURIComponent(name)}` : `https://pypi.org/simple/${name}/`;
  const { data, missing } = await readRegistry(url, npm ? 'application/json' : 'application/vnd.pypi.simple.v1+json', fetchImpl, signal, 8000);
  if (missing) return { ...result, status: 'missing' };
  if (typeof data?.name !== 'string' || (npm ? data.name !== name : normalizePyPI(data.name) !== name || !Array.isArray(data.files))) return result;
  result.status = 'found';
  if (!npm) {
    for (const file of data.files) {
      const date = timestamp(file?.['upload-time']);
      if (date && (!result.firstSeen || date < result.firstSeen)) result.firstSeen = date;
    }
    return result;
  }
  if (data.time?.unpublished) return { ...result, status: 'missing' };
  result.firstSeen = timestamp(data.time?.created);
  if (!signal?.aborted) {
    const { data: count } = await readRegistry(`https://api.npmjs.org/downloads/point/last-week/${name}`, 'application/json', fetchImpl, signal, 4000);
    if (count?.package === name && Number.isSafeInteger(count.downloads) && count.downloads >= 0) result.downloads = count.downloads;
  }
  return result;
}

const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
};

function resultCard(result) {
  const verdict = scorePackage(result);
  const card = node('article', '', `result ${verdict.level}`);
  card.append(node('h2', result.name, 'eyebrow package-name'), node('p', verdict.title, 'verdict'));
  if (result.status === 'found') {
    const first = result.registry === 'npm' ? 'Created on npm' : 'Oldest upload visible on PyPI';
    const days = Math.floor((Date.now() - Date.parse(result.firstSeen)) / DAY);
    const date = result.firstSeen && new Date(result.firstSeen).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
    const age = days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days.toLocaleString()} days ago`;
    card.append(node('p', date ? `${first}: ${date}${days >= 0 ? ` (${age})` : ''}.` : `${first}: date unavailable.`, 'small'));
    const count = result.registry === 'pypi' ? 'PyPI does not provide download counts.' : result.downloads === null
      ? 'npm download count unavailable right now.' : `npm downloads in the last 7 days: ${result.downloads.toLocaleString()}.`;
    card.append(node('p', count, 'small'));
  }
  if (verdict.reasons.length) {
    const list = node('ul', '');
    for (const reason of verdict.reasons) list.append(node('li', reason));
    card.append(list);
  }
  const next = node('div', '', 'next');
  next.append(node('p', 'What to do instead', 'eyebrow'), node('p', verdict.next));
  card.append(next);
  return card;
}

function setup() {
  const form = document.querySelector('#package-form');
  const command = document.querySelector('#command');
  const review = document.querySelector('#review');
  const names = document.querySelector('#names');
  const status = document.querySelector('#status');
  const out = document.querySelector('#out');
  const lookup = document.querySelector('#lookup');
  let pending, active;

  function reset() {
    active?.abort();
    active = pending = null;
    review.classList.add('hidden');
    names.replaceChildren();
    out.replaceChildren();
    status.textContent = '';
  }

  command.addEventListener('input', reset);
  window.addEventListener('pagehide', reset);
  document.querySelector('#clear').addEventListener('click', () => {
    form.reset();
    reset();
    command.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    reset();
    const result = parseInstall(command.value);
    if (result.error) {
      status.textContent = result.error;
      return;
    }
    pending = result;
    names.replaceChildren(...result.names.map((name) => node('li', name)));
    document.querySelector('#destination').textContent = `Only these names will go to ${result.registry === 'npm' ? 'npm' : 'PyPI'}.`;
    review.classList.remove('hidden');
    document.querySelector('#review-title').focus();
  });
  lookup.addEventListener('click', async () => {
    if (!pending) return;
    const { registry, names: approvedNames } = pending;
    const run = new AbortController();
    active = run;
    pending = null;
    review.classList.add('hidden');
    status.textContent = 'Looking up the names you approved…';
    status.focus();
    for (const name of approvedNames) {
      const result = await lookupPackage(registry, name, undefined, run.signal);
      if (run.signal.aborted) return;
      out.append(resultCard(result));
    }
    active = null;
    status.textContent = `${approvedNames.length} ${approvedNames.length === 1 ? 'result' : 'results'} below.`;
  });
}

if (typeof document !== 'undefined') setup();
