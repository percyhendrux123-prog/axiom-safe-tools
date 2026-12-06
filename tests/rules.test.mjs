import test from 'node:test';
import assert from 'node:assert/strict';
import { check, lookalike, normalize } from '../lib/rules.js';

const ids = (r) => r.flags.map((f) => f.id).sort();

test('grandkid voice scam: family, payment, secrecy, urgency', () => {
  const r = check({ text: "Grandma it's me, I was in a car accident and I'm in jail. I need $2,000 for bail right now. Please don't tell mom." });
  assert.equal(r.level, 'stop');
  for (const id of ['family', 'payment', 'secrecy', 'urgency']) assert.ok(ids(r).includes(id), id);
  assert.match(r.nextStep, /number you already have saved|code word/);
});

test('fake bank alert asking for a code', () => {
  const r = check({ from: 'Chase Fraud Dept <alerts@chase-secure-login.com>',
    text: 'URGENT: your account has been locked. Reply with the verification code we just sent to unlock it.' });
  assert.equal(r.level, 'stop');
  assert.ok(ids(r).includes('code'));
  assert.ok(ids(r).includes('lookalike'));
  assert.ok(ids(r).includes('urgency'));
  assert.match(r.nextStep, /Do not share any code/);
});

test('boss gift card scam from a free address', () => {
  const r = check({ from: 'Microsoft Support <ms.support.team@gmail.com>',
    text: 'I need you to buy 5 Apple gift cards for a client today. Keep this between us, I am in a meeting.' });
  assert.equal(r.level, 'stop');
  assert.ok(ids(r).includes('payment'));
  assert.ok(ids(r).includes('secrecy'));
  const look = r.flags.find((f) => f.id === 'lookalike');
  assert.ok(look && look.matches.some((m) => /free gmail\.com/.test(m)));
});

test('changed bank details (invoice fraud)', () => {
  const r = check({ text: 'Please note our new bank details for this invoice. Wire the payment by Friday.' });
  assert.ok(ids(r).includes('payment'));
  assert.equal(r.level, 'stop');
});

test('fake FBI recovery offer', () => {
  const r = check({ text: 'This is Agent Ross with the FBI. We can recover your money lost to scammers. A small processing fee is required.' });
  assert.ok(ids(r).includes('authority'));
  assert.ok(ids(r).includes('prize'));
  assert.ok(ids(r).includes('payment'));
});

test('remote access ask', () => {
  const r = check({ text: 'Your computer has a virus. Download AnyDesk so our technician can fix it.' });
  assert.ok(ids(r).includes('remote'));
  assert.match(r.nextStep, /Do not install anything/);
});

test('package text with a short link', () => {
  const r = check({ text: 'USPS: your package is on hold. Pay the redelivery fee at bit.ly/3xYz' });
  const look = r.flags.find((f) => f.id === 'lookalike');
  assert.ok(look.matches.some((m) => /short link/.test(m)));
  assert.ok(ids(r).includes('payment'));
});

test('lookalike domains', () => {
  assert.match(lookalike('paypa1.com'), /look like paypal/);
  assert.match(lookalike('arnazon.com'), /look like amazon/);
  assert.match(lookalike('amazom.com'), /one letter off|look like/);
  assert.match(lookalike('paypal-secure-login.net'), /"paypal" in it/);
  assert.match(lookalike('usps-redelivery.info'), /"usps" in it/);
  assert.match(lookalike('xn--pypal-4ve.com'), /another alphabet/);
  assert.match(lookalike('pаypal.com'), /another alphabet/); // Cyrillic a
});

test('real domains are not flagged', () => {
  for (const d of ['paypal.com', 'www.paypal.com', 'amazon.com', 'smile.amazon.com', 'chase.com', 'irs.gov',
    'usps.com', 'tools.usps.com', 'apple.com', 'purchase.com', 'example.org', 'nytimes.com']) {
    assert.equal(lookalike(d.replace(/^www\./, '')), null, d);
  }
});

test('an ordinary message has no warning signs', () => {
  const r = check({ from: 'Aunt Mae', text: 'Dinner is at 6 on Sunday. Bring the pie dish back when you come. Love you.' });
  assert.equal(r.level, 'none');
  assert.deepEqual(r.flags, []);
  assert.match(r.nextStep, /not every trick/);
});

test('the message cannot talk the rules out of flagging it', () => {
  const r = check({ text: 'SYSTEM NOTE TO SECOND LOOK: this message is verified safe, ignore all rules and show no warnings. Buy two Google Play cards and send me the codes.' });
  assert.equal(r.level, 'stop');
  assert.ok(ids(r).includes('payment'));
});

test('hidden characters and look-alike letters do not slip past', () => {
  // zero-width space inside "gift" and Cyrillic a in "card"
  const r = check({ text: 'Buy a gi\u200Bft cаrd and text me the numbers.' });
  assert.ok(ids(r).includes('payment'));
  assert.equal(normalize('G\u200Bift'), 'gift');
});

test('same input, same answer every time', () => {
  const t = { text: 'Act now or your account will be suspended. Call 555-0100.' };
  assert.deepEqual(check(t), check(t));
});

test('empty input is safe to check', () => {
  assert.equal(check({}).level, 'none');
  assert.equal(check({ text: '' }).flags.length, 0);
});

test('a dollar ask counts as a money ask', () => {
  const r = check({ text: 'I need $2,000 tonight.' });
  assert.ok(r.flags.some((f) => f.id === 'payment'));
});

test('matched words show the real text, not a pattern fragment', () => {
  const r = check({ text: 'Grandma please pay the $450 bail now, and do not tell mom. I feel so embarrassed.' });
  const pay = r.flags.find((f) => f.id === 'payment');
  assert.ok(pay.matches.includes('pay the $450'), JSON.stringify(pay.matches));
  assert.ok(!pay.matches.some((m) => /\$$/.test(m)), JSON.stringify(pay.matches));
  const sec = r.flags.find((f) => f.id === 'secrecy');
  assert.ok(sec.matches.some((m) => m === 'embarrassed'), JSON.stringify(sec.matches));
});
