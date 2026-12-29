// Clicks through the built page like a visitor would. Usage: npm run build && npm test
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const executablePath = process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
// SITE: test a hosted copy in place of the offline file.
const SITE = process.env.SITE ?? 'file://' + resolve('dist/index.html');
const browser = await chromium.launch({ executablePath, args: ['--disable-crash-reporter', '--disable-breakpad'] });
const open = async (keep, width, height, extra = {}) => {
  const page = await browser.newPage({ viewport: { width, height }, ...extra });
  keep(page);
  const bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(SITE) && bad.push('network: ' + r.url()));
  await page.goto(SITE);
  await page.waitForSelector('main[data-ready=true]', { state: 'attached', timeout: 60000 });
  return { page, bad };
};
const inView = (page, sel) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= -2 && r.right <= innerWidth + 2 && r.top >= 0 && r.bottom <= innerHeight; });
const tests = {
  'menu drives to each sign': async (keep) => {
    const { page, bad } = await open(keep, 1440, 900);
    for (const [text, id] of [['How it works', '#how'], ['Track', '#track'], ['Prices', '#prices']]) {
      await page.getByRole('link', { name: text, exact: true }).click();
      await page.waitForFunction((s) => document.activeElement === document.querySelector(s), id, { timeout: 9000 });
      await page.waitForTimeout(1300);
      assert(await inView(page, id), `${id} is on screen`);
    }
    assert.deepEqual(bad, []);
  },
  'tracking': async (keep) => {
    const { page, bad } = await open(keep, 1440, 900, { reducedMotion: 'reduce' });
    await page.getByRole('link', { name: 'Track', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Find it' }).click();
    assert.match(await page.locator('.answer').textContent(), /Type a number/);
    await page.getByLabel('Tracking number').fill('nw 204');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.answer').textContent(), 'NW 204 is in this van. Look down.');
    assert.deepEqual(bad, []);
  },
  'booking': async (keep) => {
    const { page, bad } = await open(keep, 1440, 900);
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
  'phone signs fit': async (keep) => {
    const { page, bad } = await open(keep, 390, 844, { reducedMotion: 'reduce' });
    for (const id of await page.locator('.sign').evaluateAll((a) => a.map((e) => e.id))) {
      await page.evaluate((id) => scrollTo(0, +document.getElementById(id).dataset.scroll), id);
      await page.waitForTimeout(200);
      assert(await inView(page, '#' + id), `${id} fits`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(bad, []);
  },
  'desktop signs fit': async (keep) => {
    const { page } = await open(keep, 1440, 900, { reducedMotion: 'reduce' });
    for (const id of await page.locator('.sign').evaluateAll((a) => a.map((e) => e.id))) {
      await page.evaluate((id) => scrollTo(0, +document.getElementById(id).dataset.scroll), id);
      await page.waitForTimeout(200);
      assert(await inView(page, '#' + id), `${id} fits`);
    }
  },
};
tests['still when motion is reduced'] = async (keep) => {
  const { page, bad } = await open(keep, 1000, 640, { reducedMotion: 'reduce' });
  await page.waitForTimeout(1200);
  const a = await page.screenshot(); await page.waitForTimeout(700);
  assert(a.equals(await page.screenshot()), 'nothing moves on its own');
  assert.deepEqual(bad, []);
};
tests['readable without graphics'] = async (keep) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  keep(page);
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k.startsWith('webgl') ? null : get.call(this, k, ...a); }; });
  await page.goto(SITE);
  await page.waitForSelector('main.failed');
  assert(await page.locator('h1').isVisible() && await page.locator('#prices').isVisible() && await page.locator('.curtain').count() === 0);
};
tests['signs move only with the street, never with the raw scrollbar'] = async (keep) => {
  const { page } = await open(keep, 1440, 900); await page.evaluate(() => scrollTo(0, +document.getElementById('how').dataset.scroll)); await page.waitForTimeout(1800);
  const jump = await page.evaluate(() => { const e = document.getElementById('how'), a = e.getBoundingClientRect().y; scrollBy(0, 90); return Math.abs(e.getBoundingClientRect().y - a); });
  assert(jump < 0.5, `moved ${jump}px before the street did`);
};
tests['nothing is drawn behind the booking page'] = async (keep) => {
  const { page } = await open(keep, 1440, 900);
  await page.evaluate(() => { window.draws = 0; const p = WebGL2RenderingContext.prototype, d = p.drawElements; p.drawElements = function (...a) { window.draws++; return d.apply(this, a); }; });
  await page.waitForTimeout(500); assert(await page.evaluate(() => window.draws) > 0, 'the street is drawn when it shows');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(3500);
  const n = await page.evaluate(() => window.draws); await page.waitForTimeout(600); assert.equal(await page.evaluate(() => window.draws), n);
};
for (const [w, h] of [[1440, 900], [390, 844]]) tests[`menu bar is solid over the booking page and fades over the street, ${w} wide`] = async (keep) => {
  const { page } = await open(keep, w, h), look = () => page.locator('header').evaluate((e) => { const s = getComputedStyle(e); return { image: s.backgroundImage, colour: s.backgroundColor }; });
  assert.match((await look()).image, /gradient/);
  await page.evaluate(() => scrollTo(0, document.getElementById('book').getBoundingClientRect().top + scrollY + 120)); await page.waitForTimeout(2500);
  assert.deepEqual(await look(), { image: 'none', colour: 'rgb(252, 233, 212)' });
  // It must not flip back and forth at any point where the two meet.
  for (let y = 100; y >= 50; y -= 5) {
    const flips = await page.evaluate((y) => new Promise((done) => { scrollTo(0, document.getElementById('book').getBoundingClientRect().top + scrollY - y); const seen = []; const f = () => { seen.push(document.querySelector('header').classList.contains('solid')); seen.length < 16 ? requestAnimationFrame(f) : done(new Set(seen.slice(6)).size); }; f(); }), y);
    assert.equal(flips, 1, `flickers ${y}px from the top`);
  }
  await page.evaluate(() => scrollBy(0, -innerHeight)); await page.waitForTimeout(1500); assert.match((await look()).image, /gradient/);
};
tests['loading screen shows at once, then clears'] = async (keep) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); keep(page);
  await page.goto(SITE, { waitUntil: 'commit' });
  await page.waitForSelector('#curtain p', { state: 'visible' });
  await page.waitForSelector('main[data-ready=true]', { state: 'attached' });
  await page.waitForSelector('#curtain', { state: 'hidden', timeout: 5000 });
};
if (SITE.startsWith('http')) {
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
  const lit = (page, x, y) => page.screenshot({ clip: { x, y, width: 60, height: 60 } }).then((b) => sharp(b).stats()).then((s) => s.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3);
  tests['a phone gets a picture first, small files and no 3D engine'] = async (keep) => {
    const page = await browser.newPage(phone); keep(page);
    let go; const gate = new Promise((done) => (go = done)); await page.route(/cars-.*\.webp/, async (r) => { await gate; await r.continue(); }); // hold back the street
    await page.goto(SITE, { waitUntil: 'commit' });
    await page.waitForFunction(() => { const i = document.querySelector('#curtain img'); return i?.complete && i.naturalWidth > 0 && /phone/.test(i.currentSrc); });
    go(); await page.waitForSelector('main[data-ready=true]', { state: 'attached' });
    const read = () => page.evaluate(() => performance.getEntriesByType('resource').map((r) => ({ name: r.name, size: r.transferSize, end: r.responseEnd })));
    const early = (await read()).filter((f) => f.end).reduce((a, f) => a + f.size, 0); assert(early < 5e5, `${Math.round(early / 1000)} KB before it shows`);
    await page.waitForFunction(() => performance.getEntriesByName('rest').length); const files = await read(), total = files.reduce((a, f) => a + f.size, 0);
    assert(total > 6e5 && total < 1.4e6, `${Math.round(total / 1000)} KB in all`); assert(!files.some((f) => /scene|lift/.test(f.name)), 'no 3D engine');
    assert.equal(new Set(files.map((f) => f.name)).size, files.length, 'nothing is fetched twice');
  };
  tests['a phone turned sideways gets the full street at the same place'] = async (keep) => {
    const page = await browser.newPage(phone), bad = []; keep(page); page.on('pageerror', (e) => bad.push(e.message)); page.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
    await page.goto(SITE); await page.waitForSelector('main[data-ready=true]', { state: 'attached' });
    await page.evaluate(() => scrollTo(0, (document.querySelector('main').offsetHeight - innerHeight) * 0.5)); await page.waitForTimeout(1500); const was = await page.textContent('time');
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForSelector('main[data-ready=true]', { state: 'attached' }); await page.waitForTimeout(2000);
    const mins = (t) => { const [, h, m] = t.match(/(\d+):(\d+)/); return (h % 12) * 60 + +m; }; assert(Math.abs(mins(await page.textContent('time')) - mins(was)) < 12, `${was} became ${await page.textContent('time')}`);
    assert(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /scene/.test(r.name)))); assert.deepEqual(bad, []);
  };
  tests['no line shows between road pieces, even if a phone spoils their edges'] = async (keep) => {
    const page = await browser.newPage(phone); keep(page); let spoiled = 0;
    await page.route(/assets\/\d\d-.*\.avif/, async (r) => { // paint the outer rows yellow
      const body = Buffer.from(await (await fetch(r.request().url())).arrayBuffer()), { width, height } = await sharp(body).metadata(), bar = await sharp({ create: { width, height: 16, channels: 3, background: '#e8c020' } }).png().toBuffer();
      spoiled++; await r.fulfill({ contentType: 'image/webp', body: await sharp(body).composite([{ input: bar, left: 0, top: 0 }, { input: bar, left: 0, top: height - 16 }]).webp({ quality: 90, effort: 0 }).toBuffer() });
    });
    await page.goto(SITE); await page.waitForSelector('main[data-ready=true]', { state: 'attached' });
    for (const s of [721, 2846, 7096, 14533]) { // a join is in the middle of the screen at each of these
      await page.evaluate((s) => scrollTo(0, ((s - 330) / 14610) * (document.querySelector('main').offsetHeight - innerHeight)), s); await page.waitForTimeout(1800);
      const { data: d, info: { width: w, height: h } } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let y = 300; y < h - 60; y++) { let n = 0; for (let x = 0; x < w; x += 3) { const k = (y * w + x) * 3; if (d[k] - d[k + 2] > 70 && d[k + 1] - d[k + 2] > 50) n++; } assert(n < w / 3 * 0.8, `a yellow line at ${s}, row ${y}`); }
    }
    assert(spoiled > 6, `${spoiled} pieces spoiled`);
  };
  tests['a phone with no signal shows a rough street, then sharpens it'] = async (keep) => {
    const page = await browser.newPage(phone); keep(page); let down = true, tries = 0;
    await page.route(/assets\/(0[4-9]|1\d)-.*\.avif/, (r) => { tries++; return down ? r.abort() : r.continue(); });
    await page.goto(SITE); await page.waitForSelector('main[data-ready=true]', { state: 'attached' }); await page.waitForTimeout(1500);
    await page.evaluate(() => scrollTo(0, (document.querySelector('main').offsetHeight - innerHeight) * 0.96)); await page.waitForTimeout(2500);
    assert(await lit(page, 240, 330) > 60, 'the road is there, in rough'); assert(tries < 60, `${tries} tries`);
    const rough = await page.screenshot(); down = false; await page.waitForTimeout(4500); const sharpness = async (b) => { const small = await sharp(b).extract({ left: 300, top: 400, width: 600, height: 700 }).resize(200).greyscale().png().toBuffer(); return (await sharp(small).convolve({ width: 3, height: 3, kernel: [0, -1, 0, -1, 4, -1, 0, -1, 0], offset: 128, scale: 1 }).stats()).channels[0].stdev; }; // shrunk first, so film grain doesn't count
    const [before, after] = [await sharpness(rough), await sharpness(await page.screenshot())]; assert(after > 1.5 * before, `sharpness ${before} became ${after}`);
  };
}
// The far end of the road is prepared last, so go there the moment the page is ready.
tests['jumping ahead straight away still shows the street'] = async (keep) => {
  const { page, bad } = await open(keep, 390, 844);
  await page.evaluate(() => scrollTo(0, (document.querySelector('main').offsetHeight - innerHeight) * 0.93)); await page.waitForTimeout(3500);
  assert.deepEqual(bad, []); assert.equal(await page.locator('header').evaluate((e) => e.classList.contains('day')), true);
};
// --- Copy that lifts to the middle of the screen on hover.
const visit = async (page, id) => { await page.mouse.move(5, 300); await page.evaluate((id) => scrollTo(0, id === 'intro' ? 0 : +document.getElementById(id).dataset.scroll), id); await page.waitForTimeout(1500); };
const box = (page, id) => page.locator('#' + id).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });
const lifted = (page, id, yes = true) => page.waitForFunction(([id, yes]) => (+document.getElementById(id).style.getPropertyValue('--k') === (yes ? 1 : 0)), [id, yes], { timeout: 6000 }).catch(() => { throw new Error(`${id} should ${yes ? 'lift' : 'be home'}`); });
const hover = async (page, id) => { const b = await box(page, id); await page.mouse.move(b.x - 8, b.y); await page.mouse.move(b.x, b.y, { steps: 4 }); return b; };
// A plain mouse click. Playwright's own click() scrolls the page when it retries, which rightly sends a lifted sign home.
const press = async (page, target) => { await page.waitForTimeout(600); const b = await target.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 }); await page.mouse.down(); await page.mouse.up(); };
const centred = async (page, id) => { await page.waitForTimeout(500); const b = await box(page, id), v = page.viewportSize(); assert(Math.abs(b.x - v.width / 2) < 30 && Math.abs(b.y - v.height / 2) < 60, `${id} is in the middle: ${JSON.stringify(b)}`); assert(await inView(page, '#' + id), `${id} fits when lifted`); };
// Below about 1.5 times as wide as tall, copy hangs over the road and doesn't lift.
for (const [w, h] of [[1440, 900], [1280, 800]]) for (const ids of [['intro', 'how', 'how-2', 'depot'], ['track', 'prices-2', 'words', 'words-2']]) tests[`lift: ${ids.join(', ')} come to the middle and go back, ${w} wide`] = async (keep) => {
  const { page, bad } = await open(keep, w, h);
  for (const id of ids) {
    if (id === 'intro') await page.waitForTimeout(3200);
    await visit(page, id); await hover(page, id); await lifted(page, id); await centred(page, id);
    await page.mouse.move(w / 2, h / 2, { steps: 12 }); await page.waitForTimeout(350); await lifted(page, id); // the way over to the panel
    await page.mouse.move(w - 4, h - 4, { steps: 3 }); await lifted(page, id, false);
  }
  assert.deepEqual(bad, []);
};
tests['lift: scrolling puts it back, and passing under a still mouse does nothing'] = async (keep) => {
  const { page } = await open(keep, 1440, 900); await visit(page, 'how'); const b = await hover(page, 'how'); await lifted(page, 'how');
  await page.mouse.wheel(0, 120); await lifted(page, 'how', false);
  await visit(page, 'how'); await page.evaluate(() => scrollBy(0, -700)); await page.waitForTimeout(1200); await page.mouse.move(b.x, b.y); await page.waitForTimeout(400);
  await page.evaluate(() => scrollBy(0, 700)); await page.waitForTimeout(1600); await lifted(page, 'how', false);
  await page.mouse.move(b.x + 6, b.y + 6, { steps: 3 }); await lifted(page, 'how');
};
tests['lift: opens for a mouse that arrives while the street is still gliding'] = async (keep) => {
  const { page } = await open(keep, 1440, 900); await visit(page, 'track'); const b = await box(page, 'track');
  await page.mouse.move(700, 850); await page.evaluate(() => scrollBy(0, -900)); await page.waitForTimeout(1500); await page.evaluate(() => scrollBy(0, 900)); await page.waitForTimeout(40);
  await page.mouse.move(b.x, b.y, { steps: 3 }); await lifted(page, 'track');
};
tests['lift: tracking and booking work while lifted'] = async (keep) => {
  const { page, bad } = await open(keep, 1440, 900); await visit(page, 'track'); await hover(page, 'track'); await lifted(page, 'track');
  await press(page, page.getByLabel('Tracking number')); await page.keyboard.type('nw 7'); await page.mouse.move(1400, 880, { steps: 4 }); await page.waitForTimeout(600); await lifted(page, 'track'); // still typing
  await page.keyboard.press('Enter'); assert.match(await page.locator('.answer').textContent(), /NW 7/); await lifted(page, 'track', false);
  await visit(page, 'intro'); await hover(page, 'intro'); await lifted(page, 'intro');
  await press(page, page.locator('#intro').getByRole('link', { name: 'Book a pickup' })); await page.waitForFunction(() => document.activeElement?.id === 'book', null, { timeout: 9000 });
  assert.deepEqual(bad, []);
};
tests['lift: keyboard opens it, Escape closes it'] = async (keep) => {
  const { page } = await open(keep, 1440, 900); await visit(page, 'track');
  await page.evaluate(() => document.getElementById('track').focus({ preventScroll: true })); await page.keyboard.press('Tab'); await lifted(page, 'track'); await centred(page, 'track');
  await page.keyboard.press('Escape'); await lifted(page, 'track', false);
};
tests['lift: moving on to another sign swaps them'] = async (keep) => {
  const { page } = await open(keep, 1440, 900); await visit(page, 'how-2'); await page.evaluate(() => scrollBy(0, -160)); await page.waitForTimeout(1300);
  await hover(page, 'how'); await lifted(page, 'how'); await hover(page, 'how-2'); await lifted(page, 'how-2'); await lifted(page, 'how', false);
};
tests['lift: reduced motion fades, never flies'] = async (keep) => {
  const { page } = await open(keep, 1440, 900, { reducedMotion: 'reduce' }); await visit(page, 'how');
  await page.evaluate(() => { window.seen = new Set(); const e = document.getElementById('how'); const f = () => { window.seen.add(e.style.getPropertyValue('--k')); requestAnimationFrame(f); }; f(); });
  await hover(page, 'how'); await lifted(page, 'how'); await centred(page, 'how'); assert.deepEqual(await page.evaluate(() => [...window.seen].sort()), ['0', '1']);
};
tests['lift: phones stay as they were'] = async (keep) => {
  const { page } = await open(keep, 390, 844); await visit(page, 'how'); await hover(page, 'how'); await page.waitForTimeout(900); await lifted(page, 'how', false);
};
let failed = 0;
const queue = Object.entries(tests).filter(([name]) => !process.argv[2] || name.includes(process.argv[2])); // two at a time, so pages don't starve each other
await Promise.all([0, 1].map(async (keep) => {
  for (let next; (next = queue.shift());) {
    const [name, run] = next;
    const t0 = Date.now(), pages = [], took = () => `(${((Date.now() - t0) / 1000).toFixed(0)}s)`;
    try { await run((o) => pages.push(o)); console.log('pass', name, took()); } catch (e) { failed++; console.log('FAIL', name, took(), String(e.stack).slice(0, 500)); }
    await Promise.all(pages.map((p) => p.close())); // a page left open keeps drawing and slows the rest
  }
}));
await browser.close();
process.exit(failed ? 1 : 0);
