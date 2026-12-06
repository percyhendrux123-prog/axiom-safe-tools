import { checkMemory } from './rules.js';

const text = document.querySelector('#paste');
const status = document.querySelector('#status');
const report = document.querySelector('#report');
const flags = document.querySelector('#flags');
const reasons = {
  ongoing: 'Sounds like a direction for future chats',
  override: 'Asks to ignore or bypass something',
  request: 'Sounds like a request to take an action',
};

function resetReport() {
  status.textContent = '';
  report.hidden = true;
  flags.replaceChildren();
}

function clear() {
  text.value = '';
  resetReport();
}

text.addEventListener('input', resetReport);
document.querySelector('#clear').addEventListener('click', () => {
  clear();
  text.focus();
  status.textContent = 'Paste cleared.';
});
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) clear();
});
document.querySelector('#scan').addEventListener('click', () => {
  resetReport();
  const result = checkMemory(text.value);
  if (result.status === 'too-long') {
    status.textContent = 'This paste is longer than 20,000 characters. No lines checked. Try a smaller batch.';
    return;
  }
  if (result.status === 'empty') {
    status.textContent = 'Paste at least one entry to check.';
    return;
  }
  const count = result.flags.length;
  const checked = `${result.checked} ${result.checked === 1 ? 'line' : 'lines'} checked.`;
  if (!count) {
    status.textContent = `${checked} No common instruction phrases found. That doesn’t mean the entries are safe.`;
    return;
  }
  for (const flag of result.flags) {
    const li = document.createElement('li');
    li.textContent = `Line ${flag.line}: ${flag.reasons.map((reason) => reasons[reason]).join('; ')}.`;
    flags.append(li);
  }
  report.hidden = false;
  status.textContent = `${checked} ${count} ${count === 1 ? 'line' : 'lines'} to review.`;
});
clear();
document.querySelector('#memory-check').hidden = false;
