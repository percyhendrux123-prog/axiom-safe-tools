// Preview screenshots at 390 and 1440, plus the main working states.
// Run with the preview server up (npm run preview), then:
//   PW=/path/to/node_modules/playwright CHROME=/path/to/chrome node scripts/shots.mjs
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://127.0.0.1:8907/';
const OUT = process.env.OUT || 'shots';
mkdirSync(OUT, { recursive: true });
const report = [];

async function page(browser, width, path, name, act) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: width < 600 ? 2 : 1, hasTouch: false, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [], requests = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) requests.push(r.url()); });
  await p.goto(BASE + path, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  let note = '';
  if (act) note = (await act(p)) || '';
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const file = `${OUT}/${name}-${width}.png`;
  await p.screenshot({ path: file, fullPage: !name.endsWith('-now') });
  report.push({ file, overflow, errors, offsite: requests, note });
  await ctx.close();
}

const SCAM = "Grandma it's me, I was in a car accident and I'm in jail. I need $2,000 for bail right now. Please don't tell mom.";
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const w of [390, 1440]) {
  await page(browser, w, '', 'home', null);
  await page(browser, w, 'pause/', 'pause', null);
  await page(browser, w, 'check/', 'check', null);
  await page(browser, w, 'check/', 'check-result', async (p) => {
    await p.fill('#from', '+1 555 0100');
    await p.fill('#text', SCAM);
    await p.click('button[type=submit]');
    await p.waitForSelector('.result');
    await p.evaluate(() => window.scrollTo(0, 0));
    return await p.textContent('.verdict');
  });
  await page(browser, w, 'check/', 'check-bank', async (p) => {
    await p.fill('#from', 'Chase Fraud Dept <alerts@chase-secure-login.com>');
    await p.fill('#text', 'URGENT: your account has been locked. Reply with the verification code we just sent to unlock it.');
    await p.click('button[type=submit]');
    await p.waitForSelector('.result');
    await p.evaluate(() => window.scrollTo(0, 0));
    return await p.textContent('.next');
  });
  await page(browser, w, 'photo/', 'photo', null);
  await page(browser, w, 'photo/', 'photo-loaded', async (p) => {
    await p.setInputFiles('#file', 'tests/fixtures/demo-porch.jpg');
    await p.waitForSelector('#work:not(.hidden)');
    await p.waitForTimeout(300);
    // Cover the house number: plate sits at x 700-790, y 380-430 of 1200x900.
    const box = await p.locator('#canvas').boundingBox();
    const at = (x, y) => [box.x + box.width * x / 1200, box.y + box.height * y / 900];
    const [x0, y0] = at(690, 370), [x1, y1] = at(800, 440);
    await p.locator('#canvas').scrollIntoViewIfNeeded();
    const b2 = await p.locator('#canvas').boundingBox();
    const dy = b2.y - box.y;
    await p.mouse.move(x0, y0 + dy); await p.mouse.down(); await p.mouse.move(x1, y1 + dy, { steps: 6 }); await p.mouse.up();
    const dl = p.waitForEvent('download');
    await p.click('#save');
    const d = await dl;
    await d.saveAs(`${OUT}/saved-clean-${p.viewportSize().width}.jpg`);
    await p.waitForSelector('#saved .ok, #saved span');
    const found = await p.textContent('#found');
    return `${found} || ${await p.textContent('#saved')}`;
  });
  await page(browser, w, 'pause/', 'pause-now', async (p) => {
    await p.fill('#word', 'blue kettle');
    const ins = p.locator('#nums input');
    await ins.nth(0).fill('Daughter'); await ins.nth(1).fill('(225) 555-0100');
    await ins.nth(2).fill('Bank (back of card)'); await ins.nth(3).fill('1-800-555-0199');
    await p.click('#save');
    const saved = await p.textContent('#save-note');
    await p.reload({ waitUntil: 'networkidle' });
    const kept = await p.inputValue('#word');
    await p.click('#open-now');
    await p.click('#show-word');
    return `${saved} | reload kept word: ${kept} | links: ${await p.$$eval('#now-nums a', (a) => a.map((x) => x.getAttribute('href')).join(', '))}`;
  });
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
