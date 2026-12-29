// Screenshots of the built file, straight from disk. Usage: npm run build && npm run shots -- [name:width:height:position ...]
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const args = process.argv.slice(2);
const list = (args.length ? args : ['open:1440:900:#0', 'how:1440:900:how', 'depot:1440:900:depot', 'track:1440:900:track', 'river:1440:900:@8440', 'snow:1440:900:@10200', 'price:1440:900:prices-2', 'barn:1440:900:words', 'end:1440:900:#1', 'book:1440:900:book', 'phone:390:844:#0', 'phone-how:390:844:how', 'phone-price:390:844:prices', 'phone-book:390:844:book']).map((a) => a.split(':'));
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
await Promise.all(list.map(async ([name, w, h, at]) => {
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.SCALE ?? 1) });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(name, m.type(), m.text().slice(0, 600)));
  page.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
  page.on('request', (r) => /^https?:/.test(r.url()) && console.log(name, 'NETWORK', r.url()));
  await page.goto('file://' + resolve('dist/index.html'));
  const t0 = Date.now();
  await page.waitForSelector('main[data-ready=true], main.failed', { timeout: 60000, state: 'attached' }).catch(() => console.log(name, 'never ready'));
  const load = Date.now() - t0;
  // Position is #0 to #1 along the drive, @distance on the road, or the id of a sign.
  await page.evaluate((at) => {
    const drive = document.querySelector('main').offsetHeight - innerHeight;
    if (at[0] === '#') return scrollTo(0, +at.slice(1) * drive);
    if (at[0] === '@') return scrollTo(0, ((+at.slice(1) - 330) / 14610) * drive - innerHeight * 0.235);
    const el = document.getElementById(at);
    scrollTo(0, at === 'book' ? el.getBoundingClientRect().top + scrollY : parseFloat(el.style.top) - innerHeight / 2);
  }, at);
  await page.waitForTimeout(+(process.env.SETTLE ?? 4500));
  await page.screenshot({ path: `shots/${name}.png` });
  console.log(name, 'loaded in', load, 'ms', await page.textContent('time'));
}));
await browser.close();
