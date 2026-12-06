import { fixOrder, headerCommand, inspectHeaders, snapshot, validateScope } from './exposure.js';

const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const status = (text) => { $('status').textContent = text; };
const input = () => ({ domain: $('domain').value, username: $('username').value, own: $('own').checked });
let approved, waiting, result, headerResult;

function lookupState(loading) {
  $('lookup').disabled = loading;
  show('cancel', loading);
}

function invalidate() {
  waiting?.abort();
  waiting = approved = result = headerResult = null;
  lookupState(false);
  for (const id of ['review', 'results', 'header-check']) show(id, false);
  for (const id of ['destinations', 'steps', 'details', 'coverage', 'header-command']) $(id).replaceChildren();
  $('headers').value = '';
  status('');
}

function detail(title, rows, extra = '') {
  const section = el('section', '', 'card');
  section.append(el('h3', title));
  if (extra) section.append(el('p', extra, 'hint'));
  for (const row of rows) {
    const item = el('div', '', 'flag');
    item.append(el('b', `${row.label} — ${row.state}`), el('p', row.detail));
    section.append(item);
  }
  return section;
}

function render() {
  const steps = fixOrder(result, headerResult);
  const views = [];
  const coverage = [];
  if (result) {
    const ok = result.dns.filter((row) => row.state !== 'Could not check').length;
    coverage.push(ok === 5 ? 'Public domain records checked.' : `Public domain records: ${ok} of 5 answers usable.`);
    views.push(detail('Public domain records', result.dns, approved.domain));
    const gh = result.github;
    if (gh) {
      const evidence = gh.reposChecked === 0 ? gh.detail : `${gh.commitsSampled} recent commits from ${gh.reposChecked} public repo(s). ${gh.detail}`;
      const rows = gh.entries.map(({ display, repo, ref, device, note }) => ({
        label: display, state: device ? 'Possible device or network name' : 'Visible email domain',
        detail: `${repo}${ref ? `, commit ${ref}` : ''}. ${note}`,
      }));
      if (gh.commitsSampled && !rows.length) rows.push({ label: 'Email exposure', state: 'None flagged in this sample', detail: 'Older commits and other branches were not checked.' });
      coverage.push(`GitHub: ${gh.state.toLowerCase()}.`);
      views.push(detail('Public commit sample', rows, evidence));
    } else coverage.push('GitHub not requested.');
  } else coverage.push('Public domain records and GitHub not checked.');
  if (headerResult) {
    coverage.push(`Website headers: ${headerResult.state.toLowerCase()}.`);
    views.push(detail('Website headers', headerResult.rows, headerResult.detail));
  } else coverage.push('Website headers not checked.');
  if (!steps.length) {
    const usable = result?.dns.some(({ state }) => state !== 'Could not check') || result?.github?.commitsSampled > 0 || headerResult?.rows.length;
    coverage.push(usable ? 'No fixes flagged in the usable results. This is not a safety verdict.' : 'There is not enough information to suggest fixes.');
  }
  $('steps').replaceChildren(...steps.map(({ title, text }) => {
    const item = el('li');
    item.append(el('b', title), document.createTextNode(`. ${text}`));
    return item;
  }));
  $('details').replaceChildren(...views);
  $('coverage').textContent = coverage.join(' ');
  show('results', true);
}

$('scope-form').addEventListener('input', invalidate);
$('scope-form').addEventListener('submit', (event) => {
  event.preventDefault();
  invalidate();
  try {
    approved = validateScope(input());
  } catch (error) {
    status(error.message);
    $('status').focus();
    return;
  }
  const destinations = [el('li', `Google Public DNS: public address and mail records for ${approved.domain} and _dmarc.${approved.domain}.`)];
  if (approved.username) destinations.push(el('li', `GitHub: public repos and recent commits for ${approved.username}.`));
  $('destinations').replaceChildren(...destinations);
  $('header-command').textContent = headerCommand(approved);
  show('header-check', true);
  show('review', true);
  $('review-title').focus();
});

$('lookup').addEventListener('click', async () => {
  if (!approved || waiting) return;
  const controller = new AbortController();
  waiting = controller;
  lookupState(true);
  status('Checking public information…');
  $('status').focus();
  try {
    const next = await snapshot(approved, { signal: controller.signal });
    if (waiting !== controller) return;
    result = next;
    render();
    if (document.activeElement === $('status') || document.activeElement === $('cancel')) $('fix-title').focus();
    status('Public lookup finished.');
  } catch {
    if (waiting === controller) status('Could not finish the public lookup. Try again later.');
  } finally {
    if (waiting === controller) {
      waiting = null;
      lookupState(false);
    }
  }
});

$('cancel').addEventListener('click', () => {
  waiting?.abort();
  waiting = null;
  lookupState(false);
  status('Lookup canceled. Requests already sent cannot be taken back.');
  $('lookup').focus();
});

$('header-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!approved) return;
  headerResult = inspectHeaders($('headers').value);
  $('headers').value = '';
  render();
  $('fix-title').focus();
  if (!waiting) status(headerResult.state === 'Checked response' ? 'Headers checked on this device.' : headerResult.detail);
});

$('clear').addEventListener('click', () => {
  $('scope-form').reset();
  invalidate();
  $('domain').focus();
});

window.addEventListener('pagehide', () => {
  $('scope-form').reset();
  invalidate();
});
