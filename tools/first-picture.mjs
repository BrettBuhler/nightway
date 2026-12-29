// Takes the picture that shows while the street loads. Run it again after changing the opening: npm run build && node tools/first-picture.mjs
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import sharp from 'sharp';
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
// The sizes match the shapes zoomFor() fits to the window.
await Promise.all([['phone', 590, 1300, 52], ['wide', 1500, 900, 56]].map(async ([name, width, height, quality]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.25 });
  await page.goto('file://' + resolve('dist/index.html')); await page.waitForSelector('main[data-ready=true]', { state: 'attached' });
  await page.addStyleTag({ content: 'header, main, .hint { visibility: hidden !important; } main * { visibility: hidden !important; }' });
  await page.waitForTimeout(5000);
  const { size } = await sharp(await page.screenshot()).avif({ quality, effort: 7 }).toFile(`src/first/${name}.avif`); console.log(name, size >> 10, 'KB');
}));
await browser.close();
