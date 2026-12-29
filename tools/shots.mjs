// Screenshots of the built file, straight from disk. Usage: npm run build && npm run shots -- [name:width:height:position ...]
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const args = process.argv.slice(2);
const list = (args.length ? args : ['open:1440:900:0', 'city:1440:900:0.3', 'late:1440:900:0.6', 'dawn:1440:900:0.9', 'end:1440:900:1', 'phone:390:844:0']).map((a) => a.split(':'));
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
await Promise.all(list.map(async ([name, w, h, at]) => {
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.SCALE ?? 1) });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(name, m.type(), m.text().slice(0, 600)));
  page.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
  page.on('request', (r) => /^https?:/.test(r.url()) && console.log(name, 'NETWORK', r.url()));
  await page.goto('file://' + resolve('dist/index.html'));
  await page.waitForTimeout(1500);
  await page.evaluate((p) => scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)), +at);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `shots/${name}.png` });
  console.log(name, await page.textContent('time'));
}));
await browser.close();
