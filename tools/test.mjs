// Clicks through the built page like a visitor would. Usage: npm run build && npm test
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
const open = async (width, height, extra = {}) => {
  const page = await browser.newPage({ viewport: { width, height }, ...extra });
  const bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
  page.on('request', (r) => /^https?:/.test(r.url()) && bad.push('network: ' + r.url()));
  await page.goto('file://' + resolve('dist/index.html'));
  await page.waitForFunction(() => document.querySelector('#how').style.transform !== '' || document.querySelector('#intro').style.transform !== '');
  return { page, bad };
};
const inView = (page, sel) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= -2 && r.right <= innerWidth + 2 && r.top >= 0 && r.bottom <= innerHeight; });
const tests = {
  'menu drives to each sign': async () => {
    const { page, bad } = await open(1440, 900);
    for (const [text, id] of [['How it works', '#how'], ['Track', '#track'], ['Prices', '#prices']]) {
      await page.getByRole('link', { name: text, exact: true }).click();
      await page.waitForFunction((s) => document.activeElement === document.querySelector(s), id, { timeout: 9000 });
      await page.waitForTimeout(1300);
      assert(await inView(page, id), `${id} is on screen`);
    }
    assert.deepEqual(bad, []);
  },
  'tracking': async () => {
    const { page, bad } = await open(1440, 900, { reducedMotion: 'reduce' });
    await page.getByRole('link', { name: 'Track', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Find it' }).click();
    assert.match(await page.locator('.answer').textContent(), /Type a number/);
    await page.getByLabel('Tracking number').fill('nw 204');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.answer').textContent(), 'NW 204 is in this van. Look down.');
    assert.deepEqual(bad, []);
  },
  'booking': async () => {
    const { page, bad } = await open(1440, 900);
    await page.locator('header').getByRole('link', { name: 'Book a pickup' }).click();
    await page.waitForFunction(() => document.activeElement?.id === 'book', null, { timeout: 9000 });
    await page.getByLabel('Deliver to').selectOption('Edmonton');
    await page.getByRole('button', { name: 'Book it' }).click();
    assert.match(await page.locator('.note').textContent(), /two different/);
    await page.getByLabel('Deliver to').selectOption('Red Deer');
    await page.getByLabel(/Bulky/).check();
    await page.getByRole('button', { name: 'Book it' }).click();
    assert.match(await page.locator('.note').textContent(), /^Bulky, Edmonton to Red Deer, \$48/);
    assert.deepEqual(bad, []);
  },
  'phone signs fit': async () => {
    const { page, bad } = await open(390, 844, { reducedMotion: 'reduce' });
    for (const id of await page.locator('.sign').evaluateAll((a) => a.map((e) => e.id))) {
      await page.evaluate((id) => scrollTo(0, parseFloat(document.getElementById(id).style.top) - innerHeight / 2), id);
      await page.waitForTimeout(200);
      assert(await inView(page, '#' + id), `${id} fits`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(bad, []);
  },
  'desktop signs fit': async () => {
    const { page } = await open(1440, 900, { reducedMotion: 'reduce' });
    for (const id of await page.locator('.sign').evaluateAll((a) => a.map((e) => e.id))) {
      await page.evaluate((id) => scrollTo(0, parseFloat(document.getElementById(id).style.top) - innerHeight / 2), id);
      await page.waitForTimeout(200);
      assert(await inView(page, '#' + id), `${id} fits`);
    }
  },
};
let failed = 0;
await Promise.all(Object.entries(tests).map(async ([name, run]) => {
  try { await run(); console.log('pass', name); } catch (e) { failed++; console.log('FAIL', name, String(e.message).slice(0, 400)); }
}));
await browser.close();
process.exit(failed ? 1 : 0);
