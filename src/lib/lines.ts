// Add ?lines to the address on a phone that shows a stray line across the road. It drives the whole way, looks for the line,
// then redraws the worst place with one part left out at a time, to find the part that causes it.
import { stripUrl } from './pictures';
import { probe } from './lite';
import { STRIP } from './strip';

const W = 195, WIDE = 0.25;
type Hit = { run: number; y: number; tint: string };
const sheet = (h: number) => Object.assign(document.createElement('canvas'), { width: W, height: h }).getContext('2d', { willReadFrequently: true })!;
let board = sheet(1);

/** The longest unbroken yellow run that stands out from the rows above and below it, as a share of the width. */
const scan = (image: CanvasImageSource, height: number, edges = false): Hit => {
  if (board.canvas.height !== height) board = sheet(height);
  board.drawImage(image, 0, 0, W, height); const d = board.getImageData(0, 0, W, height).data, best: Hit = { run: 0, y: 0, tint: '' };
  const yellow = new Int16Array(W * height); for (let i = 0; i < yellow.length; i++) yellow[i] = Math.min(d[i * 4], d[i * 4 + 1]) - d[i * 4 + 2];
  for (const far of [3, 10, 24]) for (let y = edges ? 0 : far; y < (edges ? height : height - far); y++) {
    let run = 0; const up = y - far >= 0 ? -far * W : far * W, down = y + far < height ? far * W : -far * W;
    for (let x = 1; x < W - 1; x++) { const i = y * W + x; run = yellow[i] - yellow[i + up] > 18 && yellow[i] - yellow[i + down] > 18 ? run + 1 : 0; if (run > best.run * W) { best.run = run / W; best.y = y; best.tint = [...d.slice(i * 4, i * 4 + 3)].join(','); } }
  }
  return best;
};
const percent = (h: Hit) => `${Math.round(h.run * 100)}%`;

export const check = async (canvas: HTMLCanvasElement, /** Runs after each frame, while the drawing can still be read. */ each: (f: (() => void) | null) => void) => {
  const box = document.createElement('div'), text = document.createElement('pre'), out: string[] = [];
  Object.assign(box.style, { position: 'fixed', zIndex: '9', left: '8px', right: '8px', bottom: '8px', padding: '12px', background: '#000e', color: '#fff', borderRadius: '8px' });
  Object.assign(text.style, { font: '13px/1.45 monospace', whiteSpace: 'pre-wrap', margin: '0' }); box.append(text); document.body.append(box);
  const say = (now: string) => (text.textContent = [...out, now].join('\n')), rest = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // 1. The pictures themselves, before any graphics.
  const bad: string[] = [];
  for (let i = 0; i < STRIP.pieces; i++) {
    say(`Checking picture ${i + 1} of ${STRIP.pieces}. Leave the phone alone for a minute.`);
    const image = await createImageBitmap(await (await fetch(stripUrl(String(i).padStart(2, '0')))).blob()), h = scan(image, image.height, true);
    if (image.height !== STRIP.tall + 2 * STRIP.spare) bad.push(`${i} is ${image.width}x${image.height}`); if (h.run > WIDE) bad.push(`${i} row ${h.y} ${percent(h)} (${h.tint})`); image.close(); await rest(0);
  }
  out.push(bad.length ? `PICTURES BAD: ${bad.slice(0, 5).join('; ')}` : 'Pictures: fine');

  // 2. The whole drive.
  const span = document.querySelector('main')!.offsetHeight - innerHeight, time = () => document.querySelector('time')!.textContent;
  let worst: Hit & { at: number; time: string | null; shot: string } = { run: 0, y: 0, tint: '', at: 0, time: '', shot: '' }, lined = 0, frames = 0; const seen = new Set<string | null>(), began = performance.now();
  const cut = (y: number) => { const c = document.createElement('canvas'), tall = Math.min(canvas.height, 420), top = Math.max(0, Math.min(canvas.height - tall, y - tall / 2)); c.width = canvas.width; c.height = tall; c.getContext('2d')!.drawImage(canvas, 0, -top); return c.toDataURL('image/jpeg', 0.85); };
  await new Promise<void>((done) => each(() => {
    const t = (performance.now() - began) / 36000; if (t >= 1) { each(null); return done(); }
    const h = scan(canvas, canvas.height); frames++; if (h.run > WIDE) { lined++; seen.add(time()); }
    const score = (q: Hit) => q.run - 0.3 * Math.abs(q.y / canvas.height - 0.5); // best seen in the middle of the screen
    if (score(h) > score(worst)) worst = { ...h, at: scrollY, time: time(), shot: h.run > WIDE ? cut(h.y) : '' };
    if (frames % 10 === 0) say(`Driving ${Math.round(t * 100)}%`); scrollTo(0, span * t);
  }));
  out.push(worst.run > WIDE ? `LINE in ${lined} of ${frames} frames, worst ${percent(worst)} at ${worst.time}, row ${worst.y} of ${canvas.height} (${worst.tint})\nSeen at ${[...seen].slice(0, 10).join(', ')}` : `Drive: no line in ${frames} frames (most ${percent(worst)} at ${worst.time})`);

  // 3. The worst place again, standing still, with one part left out each time.
  if (worst.run > WIDE) {
    scrollTo(0, worst.at); await rest(2500);
    for (const [name, skip] of [['everything', 0], ['no headlights', 1], ['no cars', 2], ['no weather', 4], ['rough road', 8]] as const) {
      say(`Trying: ${name}`); probe.skip = skip; await rest(150); let most: Hit = { run: 0, y: 0, tint: '' }, n = 0;
      await new Promise<void>((done) => each(() => { const h = scan(canvas, canvas.height); if (h.run > most.run) most = h; if (++n === 6) { each(null); done(); } })); out.push(`${name}: ${most.run > WIDE ? `LINE ${percent(most)}` : 'clean'}`);
    }
    probe.skip = 0; const image = new Image(); image.src = worst.shot; image.style.cssText = 'display:block;width:100%;margin-top:8px'; box.append(image);
  }
  const gl = canvas.getContext('webgl2')!, info = gl.getExtension('WEBGL_debug_renderer_info');
  out.push(`${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`, `${innerWidth}x${innerHeight} at ${devicePixelRatio}, drawn ${canvas.width}x${canvas.height}`, navigator.userAgent.replace(/^Mozilla\/5.0 |AppleWebKit\S* |\(KHTML, like Gecko\) /g, ''));
  say('Done. Please take a screenshot of this.'); box.dataset.done = 'true';
};
