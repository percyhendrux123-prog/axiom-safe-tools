// Pause card. Everything stays in this browser (localStorage). No network.
import { emptyCard, loadCard, saveCard, cleanCard, telHref } from '../lib/pausecard.js';

const $ = (id) => document.getElementById(id);
const store = (() => { try { return window.localStorage; } catch { return null; } })();
let card = loadCard(store) || emptyCard();

function numRow(entry, i) {
  const li = document.createElement('li');
  const name = document.createElement('input');
  name.type = 'text'; name.spellcheck = false; name.placeholder = 'Name'; name.value = entry.name; name.setAttribute('aria-label', `Name ${i + 1}`);
  const num = document.createElement('input');
  num.type = 'tel'; num.spellcheck = false; num.placeholder = 'Phone number'; num.value = entry.number; num.setAttribute('aria-label', `Number ${i + 1}`);
  name.addEventListener('input', () => { card.numbers[i].name = name.value; });
  num.addEventListener('input', () => { card.numbers[i].number = num.value; });
  li.append(name, num);
  return li;
}

function renderForm() {
  $('word').value = card.word;
  const ul = $('nums');
  ul.replaceChildren(...card.numbers.map(numRow));
}

function renderNumbers(ul) {
  const list = cleanCard(card).numbers;
  ul.replaceChildren(...list.map((n) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.className = 'call'; a.href = telHref(n.number);
    a.textContent = n.name || 'Call';
    const s = document.createElement('span'); s.textContent = n.number;
    a.append(s); li.append(a); return li;
  }));
  return list.length;
}

function openNow() {
  const count = renderNumbers($('now-nums'));
  $('now-empty').classList.toggle('hidden', count > 0);
  const w = cleanCard(card).word;
  $('now-word').textContent = w;
  $('now-word').classList.add('hidden');
  $('show-word').classList.toggle('hidden', !w);
  $('now-word-h').classList.toggle('hidden', !w);
  $('now').classList.remove('hidden');
  document.body.classList.add('locked');
  $('now').scrollTop = 0;
  $('now-title').focus({ preventScroll: true });
}

$('word').addEventListener('input', (e) => { card.word = e.target.value; });
$('add-num').addEventListener('click', () => { card.numbers.push({ name: '', number: '' }); renderForm(); });
$('save').addEventListener('click', () => {
  const ok = saveCard(store, card);
  $('save-note').textContent = ok ? 'Saved on this phone. Nothing was sent anywhere.' : 'This browser would not save it (private mode?). Print the card instead.';
});
$('wipe').addEventListener('click', () => {
  if (!confirm('Delete your word and numbers from this phone?')) return;
  try { store && store.removeItem('axiom.pausecard'); } catch {}
  card = emptyCard(); renderForm();
  $('save-note').textContent = 'Deleted from this phone.';
});
$('open-now').addEventListener('click', openNow);
function closeNow() { $('now').classList.add('hidden'); document.body.classList.remove('locked'); $('open-now').focus(); }
$('close-now').addEventListener('click', closeNow);
$('show-word').addEventListener('click', () => { $('now-word').classList.remove('hidden'); $('show-word').classList.add('hidden'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('now').classList.contains('hidden')) closeNow(); });
$('print').addEventListener('click', () => {
  const c = cleanCard(card);
  $('print-word-line').textContent = $('print-word').checked ? c.word : '';
  const box = $('print-nums');
  box.replaceChildren(...(c.numbers.length ? c.numbers : [{ name: '', number: '' }, { name: '', number: '' }, { name: '', number: '' }]).map((n) => {
    const d = document.createElement('div'); d.className = 'line'; d.textContent = n.name ? `${n.name}: ${n.number}` : ''; return d;
  }));
  window.print();
});

renderForm();
// Opened from the home screen icon, or with #now: go straight to the steps.
const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (standalone || location.hash === '#now') openNow();
