// Second look page. Runs the fixed rules from lib/rules.js. Nothing is stored or sent.
import { check } from '../lib/rules.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const VERDICT = {
  stop: (n) => `Stop. ${n === 1 ? 'This has a serious warning sign.' : `This has ${n} warning signs.`}`,
  caution: (n) => `Be careful. ${n === 1 ? 'One warning sign.' : `${n} warning signs.`}`,
  none: () => 'No warning signs found.',
};

function render(r) {
  const out = $('out');
  const box = el('div', `result ${r.level}`);
  box.append(el('p', 'verdict', VERDICT[r.level](r.flags.length)));
  if (r.level === 'none') box.append(el('p', null, 'That does not prove it is safe. These rules catch common tricks, not every trick.'));
  for (const f of r.flags) {
    const d = el('div', 'flag');
    d.append(el('h3', null, f.label), el('p', null, f.why));
    const p = el('p', 'small');
    p.append(f.id === 'lookalike' ? 'What we noticed: ' : f.id === 'long' ? 'What was read: ' : 'Words that set this off: ');
    for (const m of f.matches.slice(0, 6)) p.append(el('q', null, m));
    d.append(p);
    box.append(d);
  }
  const next = el('div', 'next');
  next.append(el('p', 'eyebrow', 'Your one safe next step'), el('p', null, r.nextStep));
  box.append(next);
  out.replaceChildren(box);
  out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('text').value;
  if (!text.trim() && !$('from').value.trim()) { $('text').focus(); return; }
  render(check({ from: $('from').value, text }));
});
$('clear').addEventListener('click', () => { $('from').value = ''; $('text').value = ''; $('out').replaceChildren(); $('text').focus(); });
