// Second look: fixed rules for scary messages.
// No AI, no network. The message is data only: nothing in it can change
// which rules run or what they return.

// Letters that look like Latin letters (Cyrillic, Greek) and digit swaps.
const CONFUSABLES = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i',
  'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ɡ': 'g', 'һ': 'h', 'ӏ': 'l', 'ո': 'n', 'ս': 'u',
  'α': 'a', 'ο': 'o', 'ρ': 'p', 'ν': 'v', 'τ': 't', 'κ': 'k', 'ι': 'i', 'ε': 'e',
};
const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;

export function normalize(text) {
  let t = String(text || '').normalize('NFKC').replace(ZERO_WIDTH, '').toLowerCase();
  t = t.replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"');
  t = Array.from(t, (ch) => CONFUSABLES[ch] || ch).join('');
  return t.replace(/\s+/g, ' ');
}

// Skeleton of a domain label for lookalike checks: digit swaps and letter pairs.
export function skeleton(label) {
  return normalize(label)
    .replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/cl/g, 'd')
    .replace(/0/g, 'o').replace(/[1|!]/g, 'l').replace(/3/g, 'e').replace(/5/g, 's')
    .replace(/\$/g, 's').replace(/@/g, 'a').replace(/i/g, 'l');
}

// Brands people get faked as, with their real domains.
export const BRANDS = {
  paypal: ['paypal.com'], amazon: ['amazon.com', 'amazon.co.uk', 'amazon.ca'],
  apple: ['apple.com', 'icloud.com'], microsoft: ['microsoft.com', 'outlook.com', 'live.com'],
  google: ['google.com', 'gmail.com'], netflix: ['netflix.com'], chase: ['chase.com'],
  wellsfargo: ['wellsfargo.com'], bankofamerica: ['bankofamerica.com', 'bofa.com'],
  citibank: ['citi.com', 'citibank.com'], usps: ['usps.com'], fedex: ['fedex.com'],
  ups: ['ups.com'], dhl: ['dhl.com'], irs: ['irs.gov'], venmo: ['venmo.com'],
  zelle: ['zellepay.com'], coinbase: ['coinbase.com'], facebook: ['facebook.com', 'facebookmail.com'],
  instagram: ['instagram.com'], whatsapp: ['whatsapp.com'], walmart: ['walmart.com'],
  costco: ['costco.com'], verizon: ['verizon.com'], tmobile: ['t-mobile.com'],
  geeksquad: ['geeksquad.com', 'bestbuy.com'], norton: ['norton.com'], mcafee: ['mcafee.com'],
};
const FREE_MAIL = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'aol.com', 'icloud.com',
  'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'live.com', 'msn.com', 'yandex.com'];
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'rebrand.ly', 'cutt.ly', 'shorturl.at', 'rb.gy', 't.ly', 'tiny.cc', 's.id'];

// Each rule: id, plain label, why it matters, and word patterns.
export const RULES = [
  { id: 'code', label: 'Asks for a code or password',
    why: 'No real bank, company or agency asks you to read out or send a code or password. Whoever gets that code can get into your account.',
    patterns: [/\b(verification|security|one[- ]time|login|log-in|access|confirmation) (code|pin)\b/, /\botp\b/,
      /\b(send|tell|give|read|share|forward)( me| us)?( back)? (the|that|your|this) (code|pin|password|passcode)\b/,
      /\bpasscode\b/, /\bpassword\b/, /\bsocial security number\b/, /\bssn\b/,
      /\b(verify|confirm|validate) (your )?(account|identity|login|details|information)\b/] },
  { id: 'payment', label: 'Asks for money in a hard-to-undo way',
    why: 'Gift cards, wires, crypto and payment apps are hard or impossible to get back. That is why scammers ask for them.',
    patterns: [/\bgift ?cards?\b/, /\b(itunes|apple|google play|steam|amazon|target|walmart|ebay) cards?\b/,
      /\bwire( transfer)?\b/, /\bwiring\b/, /\b(bitcoin|btc|crypto|cryptocurrency|usdt|tether|ethereum)\b/,
      /\bbitcoin atm\b/, /\b(zelle|venmo|cash ?app|western union|moneygram)\b/,
      /\b(send|transfer|pay|move) (me |us |the )?(money|cash|funds|payment|\$)/,
      /\b(processing|release|clearance|unlock|customs|delivery|redelivery) fee\b/,
      /\b(new|updated|changed|different) (bank|account|routing|payment) (details|number|info|information)\b/,
      /\brouting number\b/, /\bbail\b/, /\b(need|send|wire|transfer|pay)( me| us)? \$ ?\d[\d,.]*/] },
  { id: 'secrecy', label: 'Asks you to keep it secret',
    why: 'Real emergencies and real offices do not need secrets. Scammers ask for secrecy so nobody can warn you.',
    patterns: [/\b(don'?t|do not|dont|never) (tell|mention|say anything|let) /, /\bkeep (this|it) (between us|private|secret|quiet|confidential|to yourself)\b/,
      /\bbetween (you and me|us)\b/, /\b(nobody|no one) (can|should|must) know\b/,
      /\b(don'?t|do not) (hang up|call (anyone|the bank|your bank|the police))\b/, /\bstay on the (line|phone)\b/,
      /\bembarrass/, /\bdon'?t want (mom|dad|my parents|anyone) to know\b/] },
  { id: 'urgency', label: 'Pushes you to hurry',
    why: 'A deadline is meant to stop you from thinking or checking. A real problem will still be there in ten minutes.',
    patterns: [/\burgent(ly)?\b/, /\bimmediately\b/, /\bright (now|away)\b/, /\bas soon as possible\b/, /\basap\b/,
      /\bwithin (\d+|one|two|24|48) (minutes?|mins?|hours?|hrs?)\b/, /\bfinal (notice|warning)\b/, /\blast chance\b/,
      /\bact now\b/, /\btoday only\b/, /\b(expires?|expiring) (today|soon|in)\b/, /\bbefore it'?s too late\b/,
      /\b(account|card|service) (has been |will be |is )?(suspended|locked|closed|frozen|disabled|deactivated)\b/,
      /\b(suspended|locked|frozen)\b/, /\bemergency\b/] },
  { id: 'authority', label: 'Claims to be police, government or a fraud team',
    why: 'Police, the IRS, the FBI and bank fraud teams do not demand payment, codes or secrecy by phone or text.',
    patterns: [/\b(irs|fbi|ic3|dea|ssa|ftc|interpol)\b/, /\bpolice\b/, /\bsheriff\b/, /\b(arrest|warrant|lawsuit|subpoena|deport)/,
      /\bsocial security (administration|office)\b/, /\bmedicare\b/, /\bfraud (department|team|unit|alert)\b/,
      /\bfederal (agent|officer|investigation)\b/, /\bcourt (order|date|summons)\b/, /\bcustoms\b/] },
  { id: 'family', label: 'Says it is family on a new number or in trouble',
    why: 'Voices and photos can now be copied. A family member in trouble can be called back on the number you already have.',
    patterns: [/\b(it'?s|this is) (me|your (son|daughter|grandson|granddaughter|nephew|niece|mom|dad|kid))\b/,
      /\bnew (phone )?number\b/, /\b(lost|broke|dropped) my phone\b/, /\b(hi|hey) (mom|mum|dad|grandma|grandpa|nana|papa)\b/,
      /\b(grandma|grandpa|grandmother|grandfather)\b/, /\bin jail\b/, /\b(car )?accident\b/, /\bhospital\b/] },
  { id: 'remote', label: 'Asks to get onto your phone or computer',
    why: 'Screen-sharing and remote apps let a stranger see and control your device, including your bank app.',
    patterns: [/\b(anydesk|teamviewer|ultraviewer|quick ?assist|logmein|rustdesk|supremo)\b/, /\bremote (access|support|desktop|control)\b/,
      /\bshare (your )?screen\b/, /\bscreen ?shar/, /\b(download|install) (this|the|our) (app|software|program)\b/] },
  { id: 'prize', label: 'Money or a prize you did not expect',
    why: 'Surprise winnings, refunds and recovered money are bait. Recovery offers often target people who already lost money.',
    patterns: [/\byou('ve| have)? won\b/, /\b(winner|prize|lottery|sweepstakes|jackpot)\b/, /\bclaim your\b/,
      /\b(refund|overpaid|overpayment|reimbursement)\b/, /\b(recover|get back) (your|the) (money|funds|loss)/, /\bunclaimed\b/] },
];

const MAX_HOST = 253; // no real address name is longer
const DOTS = /[\u3002\uFF0E\uFF61]/g; // browsers read these as the dot in a web address
const isNumberAddress = (host) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host);

const DOTTED = /[^.\u3002][.\u3002][^.\u3002]/; // "a.b", not "and" or "wait..."
// A run of characters a web address name can hold: ASCII letters, digits, dot, hyphen, and other alphabets.
const NAME = /(?:[a-z0-9.\-\u3002]|(?![\x00-\x7f])[\p{L}\p{N}\p{M}\p{S}])+/gu;
const NAME_END = /[\\/?#,;|()[\]{}]/g;
const NEW_LINK = /https?:[\\/]/y;

const nextIndex = (pattern, text, at) => { pattern.lastIndex = at; const m = pattern.exec(text); return m ? m.index : text.length; };

// Where a path that starts at `at` ends. Brackets and commas can be part of it (/wiki/Link_(format)): it
// ends at a closing bracket it did not open, or where a new link follows one of these marks.
function pathEnd(text, at) {
  let open = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === '(') open += 1;
    if (text[i] === ')' && --open < 0) return i;
    if (',;|()[]{}'.includes(text[i])) {
      NEW_LINK.lastIndex = i + 1;
      if (NEW_LINK.test(text)) return i;
    }
  }
  return text.length;
}

// Every name in the message that a link could lead to, as written. What follows a name after a slash is
// a path, not a name of its own. Read left to right, once, so a long paste stays quick.
function writtenHosts(text) {
  const out = [];
  const plain = String(text || '').replace(ZERO_WIDTH, '').normalize('NFKC').toLowerCase();
  for (const part of plain.split(/[\s<>"'`]+/)) {
    let at = 0;
    for (;;) {
      NAME.lastIndex = at;
      const m = NAME.exec(part);
      if (!m) break;
      let name = m[0];
      at = m.index + name.length;
      const link = /https?$/.test(name.slice(-5)) && part[at] === ':' && /[\\/]/.test(part[at + 1] ?? '');
      if (link) {
        at += 1;
        while (part[at] === '/' || part[at] === '\\') at += 1;
        const end = nextIndex(NAME_END, part, at);
        name = part.slice(at, end);
        at = end;
        name = name.slice(name.lastIndexOf('@') + 1).replace(/:\d*$/, '');
        try { name = decodeURIComponent(name).normalize('NFKC').toLowerCase(); } catch { /* not encoded text: keep as written */ }
        NAME.lastIndex = 0;
        name = (NAME.exec(name.replace(DOTS, '.')) ?? [''])[0]; // punctuation after it belongs to the sentence
      } else if (part[at] === ':') {
        let end = at + 1;
        while (part[end] >= '0' && part[end] <= '9') end += 1;
        if (end > at + 1) at = end; // a port
      }
      if (name) out.push(name);
      // "name.com/anything" is one address; "and/or.name" is not.
      if ((link || DOTTED.test(name)) && at < part.length && /[\\/?#]/.test(part[at])) at = pathEnd(part, at);
    }
  }
  return out;
}

// "name.com" out of "name.com.1": the labels up to the last one that can end a web address.
function hostOf(name) {
  const trimmed = name.replace(/^[.-]+/, '').replace(/\.$/, '');
  if (isNumberAddress(trimmed)) return trimmed;
  const labels = trimmed.split('.');
  while (labels.length > 1) {
    const end = /^[a-z]{2,24}/.exec(labels.at(-1));
    if (end) {
      const host = [...labels.slice(0, -1), end[0]].join('.');
      return host.length <= MAX_HOST ? host : null;
    }
    labels.pop();
  }
  return null;
}

// Pull URLs and email-ish domains out of text, with look-alike letters swapped back.
export function extractDomains(text) {
  const out = new Set();
  for (const name of writtenHosts(text)) {
    // Letters of other alphabets are left out here, so a brand name beside them still shows.
    for (const piece of normalize(name).replace(/[^\x00-\x7f]/g, '').split(/[^a-z0-9.-]+|\.{2,}/)) {
      const host = hostOf(piece);
      if (host) out.add(host.replace(/^www\./, ''));
    }
  }
  return [...out];
}

function levenshtein(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

function isOfficial(host, domains) {
  return domains.some((d) => host === d || host.endsWith('.' + d));
}

// Returns a reason string if host looks like a fake of a known brand, else null.
export function lookalike(host) {
  host = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!host || host.length > MAX_HOST) return null;
  if (host.split('.').some((p) => p.startsWith('xn--'))) {
    return `${host} uses look-alike letters from another alphabet`;
  }
  const raw = host.normalize('NFKC');
  if (/[^\x00-\x7f]/.test(raw)) return `${host} uses look-alike letters from another alphabet`;
  for (const [brand, domains] of Object.entries(BRANDS)) {
    if (isOfficial(host, domains)) return null;
  }
  const parts = host.split('.');
  const sld = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  const flat = parts.join('');
  for (const [brand, domains] of Object.entries(BRANDS)) {
    const sk = skeleton(sld).replace(/-/g, '');
    if (sk === skeleton(brand)) return `${host} is spelled to look like ${brand}, but it is not ${domains[0]}`;
    if (brand.length >= 5 && sld.length >= 5 && Math.abs(sld.replace(/-/g, '').length - brand.length) < 2 && levenshtein(sld.replace(/-/g, ''), brand) === 1) {
      return `${host} is one letter off from ${domains[0]}`;
    }
    const bs = skeleton(brand);
    const pieces = host.split(/[.-]/).map(skeleton);
    if (brand.length >= 4 && (skeleton(flat).startsWith(bs) ||
        pieces.some((p) => p.startsWith(bs) || (bs.length >= 6 && p.endsWith(bs))))) {
      return `${host} has "${brand}" in it, but it is not ${domains[0]}`;
    }
    // Short brands (ups, irs, dhl): only as a hyphenated piece, e.g. usps-help.com
    if (brand.length < 4 && host.split(/[.-]/).includes(brand)) {
      return `${host} has "${brand}" in it, but it is not ${domains[0]}`;
    }
  }
  return null;
}

// The first "someone@name.com", found from its @ so a long run of letters is read once.
function firstEmail(f) {
  for (let at = f.indexOf('@'); at >= 0; at = f.indexOf('@', at + 1)) {
    if (!/[a-z0-9._%+-]/.test(f[at - 1] ?? '')) continue;
    const host = /^(?:[a-z0-9-]+\.)+[a-z]{2,24}/.exec(f.slice(at + 1, at + 2 + MAX_HOST))?.[0];
    if (!host) continue;
    let start = at;
    while (start > 0 && /[a-z0-9._%+-]/.test(f[start - 1])) start--;
    return { host, start, end: at + 1 + host.length };
  }
  return null;
}

function senderFindings(from) {
  const f = normalize(from);
  const out = [];
  if (!f.trim()) return out;
  const email = firstEmail(f);
  const host = email ? email.host : null;
  const display = email ? f.slice(0, email.start) + f.slice(email.end) : f;
  if (host) {
    const la = lookalike(from.match(/@([^\s<>()\[\],;:"']+)/)?.[1] || host);
    if (la) out.push(la);
    if (FREE_MAIL.includes(host)) {
      for (const brand of Object.keys(BRANDS)) {
        if (brand.length >= 4 && skeleton(display.replace(/[^a-z0-9]/g, '')).includes(skeleton(brand)) && !BRANDS[brand].includes(host)) {
          out.push(`The name says ${brand}, but it was sent from a free ${host} address`);
          break;
        }
      }
      if (/\b(bank|irs|police|fbi|support|security|fraud|billing|help ?desk)\b/.test(display)) {
        out.push(`The name sounds official, but it was sent from a free ${host} address`);
      }
    }
  }
  return [...new Set(out)];
}

// Hosts that only read as plain letters after look-alike letters are swapped back.
function disguisedHosts(text) {
  const out = [];
  for (const name of writtenHosts(text)) {
    if (name.length > MAX_HOST) continue;
    const labels = name.replace(DOTS, '.').split('.').filter(Boolean);
    if (labels.length < 2 || labels.at(-1).length < 2) continue;
    const host = labels.join('.');
    const mapped = Array.from(host, (ch) => CONFUSABLES[ch] || ch).join('');
    if (/[^\x00-\x7f]/.test(host) && /^[a-z0-9.-]+$/.test(mapped)) out.push(host);
  }
  return out;
}

function linkFindings(text) {
  const out = disguisedHosts(text).map((host) => `${host} uses look-alike letters from another alphabet`);
  for (const host of extractDomains(text)) {
    if (SHORTENERS.includes(host)) out.push(`${host} is a short link that hides where it really goes`);
    else if (isNumberAddress(host)) out.push(`${host} is a bare number address, not a company website`);
    else {
      const la = lookalike(host);
      if (la) out.push(la);
    }
  }
  return [...new Set(out)];
}

const STOP_IDS = new Set(['code', 'payment', 'secrecy', 'remote', 'lookalike']);

// Fixed order: the first flag found decides the one safe next step.
const NEXT_STEPS = [
  ['code', 'Do not share any code or password. If you already did, call your bank or the company now, using the number on your card or in their app.'],
  ['remote', 'Do not install anything or let anyone onto your screen. If someone is already on, turn the device off and call someone you trust.'],
  ['family', 'Stop replying. Call your family member on the number you already have saved, or ask for your code word.'],
  ['payment', 'Do not pay or move money. Call the person or company yourself, on a number you already had before this message.'],
  ['lookalike', 'Do not tap any link. Open the company\'s own app, or type their address yourself.'],
  ['authority', 'Hang up or stop replying. Look up the office\'s number yourself and call it.'],
  ['secrecy', 'Tell someone you trust about this message now. Secrecy is how this trick works.'],
  ['prize', 'Do not reply or tap any link. Real money owed to you can be checked by calling the company on a number you already have.'],
  ['urgency', 'Wait ten minutes, then check with the sender on a number you already have. A real deadline survives one phone call.'],
];
const NO_FLAG_STEP = 'If something still feels off, check with the sender on a number you already have. These rules catch common tricks, not every trick.';

// The words people see: a pattern can stop mid-word ("pay the $"), so the
// shown text runs to the end of that word ("pay the $450"), minus end punctuation.
export function shownText(norm, start, len) {
  let end = start + len;
  if (end > start && !/\s/.test(norm[end - 1])) {
    while (end < norm.length && !/\s/.test(norm[end])) end++;
  }
  return norm.slice(start, end).trim().replace(/[.,!?;:)"'\]]+$/, '');
}

function dedupeContained(list) {
  const uniq = [...new Set(list.filter(Boolean))];
  return uniq.filter((a) => !uniq.some((b) => b !== a && b.includes(a)));
}

const MAX_TEXT = 50_000;

export function check({ from = '', text = '' } = {}) {
  const flags = [];
  if (text.length > MAX_TEXT || from.length > MAX_TEXT) {
    flags.push({ id: 'long', label: 'Too long to check in full', why: 'Only the first part was read. A trick could sit in the rest.',
      matches: [`the first ${MAX_TEXT.toLocaleString('en-US')} characters`] });
    text = text.slice(0, MAX_TEXT);
    from = from.slice(0, MAX_TEXT);
  }
  const norm = normalize(text);
  for (const rule of RULES) {
    const matches = [];
    for (const re of rule.patterns) {
      const g = new RegExp(re.source, 'g');
      let m;
      while ((m = g.exec(norm))) { matches.push(shownText(norm, m.index, m[0].length)); if (!m[0]) g.lastIndex++; }
    }
    if (matches.length) flags.push({ id: rule.id, label: rule.label, why: rule.why, matches: dedupeContained(matches) });
  }
  const look = [...senderFindings(from), ...linkFindings(text)];
  if (look.length) {
    flags.push({ id: 'lookalike', label: 'Sender or link pretends to be someone else',
      why: 'The name looks right at a glance, but the real address belongs to someone else.', matches: look });
  }
  const ids = new Set(flags.map((f) => f.id));
  let level = 'none';
  if (flags.length) level = [...ids].some((i) => STOP_IDS.has(i)) || flags.length >= 3 ? 'stop' : 'caution';
  const step = NEXT_STEPS.find(([id]) => ids.has(id));
  return { level, flags, nextStep: step ? step[1] : NO_FLAG_STEP };
}
