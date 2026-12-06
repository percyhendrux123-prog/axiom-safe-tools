// Photo Safe page. Reads and cleans the photo in this browser only. No network.
import { readMeta, stripLossless, describe, detectFormat } from '../lib/photo.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export const CLUES = [
  ['House or apartment numbers', 'On a door, mailbox, curb or building.'],
  ['Street signs and landmarks', 'Road names, shop fronts, churches, schools, a water tower.'],
  ['Mail and packages', 'Anything with a name or address: envelopes, boxes, pill bottles.'],
  ['License plates', 'Your car, or a neighbor\'s parked outside.'],
  ['The view out a window', 'The house across the street or the skyline can be matched to a map.'],
  ['Names on clothes or badges', 'School shirts, team jerseys, work badges, uniforms.'],
  ['Reflections', 'Mirrors, sunglasses, windows and shiny surfaces can show what\'s behind you.'],
  ['Screens', 'Phones, laptops or TVs showing messages, maps, tickets or calendars.'],
];

const MAX_PIXELS = 16_000_000; // phone browsers refuse bigger canvases
let file = null, bytes = null, meta = null, bitmap = null, boxes = [], drag = null;

function renderChecklist() {
  $('checklist').replaceChildren(...CLUES.map(([t, s], i) => {
    const l = el('label', 'check'); l.htmlFor = 'clue' + i;
    const c = el('input'); c.type = 'checkbox'; c.id = 'clue' + i;
    const d = el('div'); d.append(el('b', null, t), el('span', null, s));
    l.append(c, d); return l;
  }));
}

function draw() {
  const cv = $('canvas');
  const scale = Math.min(1, 1400 / bitmap.width);
  cv.width = Math.round(bitmap.width * scale); cv.height = Math.round(bitmap.height * scale);
  const g = cv.getContext('2d');
  g.drawImage(bitmap, 0, 0, cv.width, cv.height);
  const all = drag ? [...boxes, drag] : boxes;
  for (const b of all) {
    const r = norm(b);
    g.fillStyle = '#121316'; g.fillRect(r.x * cv.width, r.y * cv.height, r.w * cv.width, r.h * cv.height);
    g.strokeStyle = '#B89A62'; g.lineWidth = Math.max(2, cv.width / 400);
    g.strokeRect(r.x * cv.width, r.y * cv.height, r.w * cv.width, r.h * cv.height);
  }
  $('undo').disabled = !boxes.length; $('clear-boxes').disabled = !boxes.length;
}
const norm = (b) => ({ x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), w: Math.abs(b.x1 - b.x0), h: Math.abs(b.y1 - b.y0) });
function point(e) {
  const r = $('canvas').getBoundingClientRect();
  return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
}

function showFound() {
  const lines = describe(meta);
  const ul = $('found');
  if (!lines.length) {
    $('found-intro').textContent = 'Good: no hidden location, date or camera details were found in this file.';
    ul.replaceChildren();
  } else {
    const gps = lines.some((l) => l.key === 'gps');
    $('found-intro').textContent = gps
      ? 'This file carries the place it was taken. Anyone who gets the file can find that spot. It also has:'
      : 'This file carries details you might not want to share:';
    ul.replaceChildren(...lines.map((l) => el('li', l.serious ? 'serious' : null, l.text)));
  }
}

async function onFile(f) {
  if (!f) return;
  file = f; boxes = []; $('saved').textContent = '';
  $('status').textContent = 'Reading the photo on this device...';
  bytes = new Uint8Array(await f.arrayBuffer());
  meta = readMeta(bytes);
  try {
    bitmap = await createImageBitmap(f, { imageOrientation: 'from-image' });
  } catch {
    $('status').textContent = 'This browser can\'t open this kind of photo. On iPhone, choose the photo from your Photos app and it will be handed over as a JPEG.';
    $('work').classList.add('hidden');
    return;
  }
  $('status').textContent = `Opened ${f.name} on this device. Nothing was uploaded.`;
  $('work').classList.remove('hidden');
  showFound(); renderChecklist(); draw();
}

async function cleanCopy() {
  const fmt = detectFormat(bytes);
  const rotated = meta.orientation && meta.orientation !== 1;
  if (!boxes.length && !rotated && (fmt === 'jpeg' || fmt === 'png')) {
    const out = stripLossless(bytes);
    if (out) return { blob: new Blob([out.bytes], { type: fmt === 'png' ? 'image/png' : 'image/jpeg' }), ext: fmt === 'png' ? 'png' : 'jpg', lossless: true };
  }
  // Redraw the picture: covers the boxes and leaves every hidden detail behind.
  const s = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bitmap.width * s); cv.height = Math.round(bitmap.height * s);
  const g = cv.getContext('2d');
  g.drawImage(bitmap, 0, 0, cv.width, cv.height);
  g.fillStyle = '#121316';
  for (const b of boxes) { const r = norm(b); g.fillRect(r.x * cv.width, r.y * cv.height, r.w * cv.width, r.h * cv.height); }
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92));
  return { blob, ext: 'jpg', lossless: false, resized: s < 1 };
}

async function save() {
  $('save').disabled = true;
  try {
    const { blob, ext, lossless, resized } = await cleanCopy();
    const check = readMeta(new Uint8Array(await blob.arrayBuffer()));
    const left = describe(check);
    const name = (file.name.replace(/\.[^.]+$/, '') || 'photo') + '-clean.' + ext;
    const out = new File([blob], name, { type: blob.type });
    const touch = window.matchMedia('(pointer: coarse)').matches;
    let shared = false;
    if (touch && navigator.canShare && navigator.canShare({ files: [out] })) {
      try { await navigator.share({ files: [out] }); shared = true; } catch { /* closed the sheet: fall back to download */ }
    }
    if (!shared) {
      const a = el('a'); a.href = URL.createObjectURL(out); a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    }
    const msg = left.length
      ? 'Something hidden is still in the copy. Please don\'t post it; try again in another browser.'
      : `Checked: the copy has no hidden location, date or camera details${boxes.length ? `, and ${boxes.length} spot${boxes.length > 1 ? 's are' : ' is'} covered` : ''}.`;
    $('saved').replaceChildren(el('span', left.length ? null : 'ok', msg));
    if (!lossless) $('saved').append(el('span', 'small', resized ? ' The copy is slightly smaller so your phone can handle it.' : ''));
  } finally { $('save').disabled = false; }
}

const cv = $('canvas');
cv.addEventListener('pointerdown', (e) => { if (!bitmap) return; cv.setPointerCapture(e.pointerId); const p = point(e); drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }; });
cv.addEventListener('pointermove', (e) => { if (!drag) return; const p = point(e); drag.x1 = p.x; drag.y1 = p.y; draw(); });
cv.addEventListener('pointerup', () => { if (!drag) return; const r = norm(drag); if (r.w > 0.01 && r.h > 0.01) boxes.push(drag); drag = null; draw(); });
cv.addEventListener('pointercancel', () => { drag = null; draw(); });
$('undo').addEventListener('click', () => { boxes.pop(); draw(); });
$('clear-boxes').addEventListener('click', () => { boxes = []; draw(); });
$('file').addEventListener('change', (e) => onFile(e.target.files[0]));
$('save').addEventListener('click', save);
