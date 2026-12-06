// Pause card data: plain helpers, testable in Node.
export const KEY = 'axiom.pausecard';

export function emptyCard() {
  return { word: '', numbers: [{ name: '', number: '' }, { name: '', number: '' }, { name: '', number: '' }] };
}

// Trim, drop empty rows, cap sizes. Returns a new object.
export function cleanCard(card) {
  const c = card || {};
  const word = String(c.word || '').trim().slice(0, 80);
  const numbers = (Array.isArray(c.numbers) ? c.numbers : [])
    .map((n) => ({ name: String((n && n.name) || '').trim().slice(0, 40), number: String((n && n.number) || '').trim().slice(0, 30) }))
    .filter((n) => n.number)
    .slice(0, 12);
  return { word, numbers };
}

// Keep digits and a leading +, so a tap dials exactly what was saved.
export function telHref(number) {
  const s = String(number || '').trim();
  const plus = s.startsWith('+') ? '+' : '';
  return 'tel:' + plus + s.replace(/[^0-9]/g, '');
}

export function saveCard(store, card) {
  if (!store) return false;
  try { store.setItem(KEY, JSON.stringify(cleanCard(card))); return true; } catch { return false; }
}

export function loadCard(store) {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const c = cleanCard(JSON.parse(raw));
    while (c.numbers.length < 3) c.numbers.push({ name: '', number: '' });
    return c;
  } catch { return null; }
}
