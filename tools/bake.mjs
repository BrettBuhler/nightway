// Photographs the whole street for phones, into src/strip. Run it after changing the street, the light or the painted words: node tools/bake.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
mkdirSync('src/strip', { recursive: true });
const server = await createServer({ server: { port: 8811, host: '127.0.0.1', hmr: false }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
const pieces = Array.from({ length: 16 }, (_, i) => i), small = [], only = process.argv[2]?.split(',').map(Number); let total = 0;
await Promise.all([0, 1, 2].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: 1176, height: 1626 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message)); page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 500)));
  await page.goto('http://127.0.0.1:8811/tools/bake.html'); await page.waitForFunction(() => window.baked, null, { timeout: 60000 });
  const get = async (f, arg) => Buffer.from((await page.evaluate(([f, arg]) => window[f](arg), [f, arg])).split(',')[1], 'base64');
  if (k === 0) {
    const cars = await sharp(await get('cars')).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile('src/strip/cars.webp'); console.log('cars', cars.size >> 10, 'KB');
  }
  for (let i; (i = pieces.shift()) !== undefined; ) {
    if (only && !only.includes(i)) continue;
    const shot = await get('piece', i), { size } = await sharp(shot).avif({ quality: 50, effort: 6 }).toFile(`src/strip/${String(i).padStart(2, '0')}.avif`); total += size; console.log(i, size >> 10, 'KB');
    small[i] = await sharp(shot).extract({ left: 0, top: 32, width: 1176, height: 1280 }).resize(74, 80).raw().removeAlpha().toBuffer();
  }
}));
if (!only) { const m = await sharp(Buffer.concat(small.slice().reverse()), { raw: { width: 74, height: 80 * 16, channels: 3 } }).avif({ quality: 50, effort: 7 }).toFile('src/strip/small.avif'); console.log('small', m.size, 'B'); }
console.log('total', total >> 10, 'KB'); await browser.close(); await server.close();
