// Runs in the browser for tools/bake.mjs.
import '@fontsource-variable/overpass';
import { LENGTH, START, centre } from '../src/lib/road';
import { createScene } from '../src/lib/scene';
import { CAR, CARS, PIECE, STRIP } from '../src/lib/strip';

const canvas = document.getElementById('c') as HTMLCanvasElement, SLICE = 32;
await document.fonts.load("900 80px 'Overpass Variable'", 'ASLEEP');
const s = await createScene(canvas, { calm: true, phone: false, landed: true, from: START, bake: STRIP.scale });
await s.finish();
/** The light at each place is the light when the van gets there. */
const progress = (at: number) => (at - innerHeight * 0.235 / STRIP.scale - START) / (LENGTH - START - 60);
const sheet = (w: number, h: number) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return c.getContext('2d', { willReadFrequently: true })!; };
const png = (x: CanvasRenderingContext2D) => x.canvas.toDataURL('image/png');
s.draw(progress(0), 4, 0.02); // the first frame settles shadows

Object.assign(window, {
  piece: (i: number) => {
    const out = sheet(STRIP.wide, STRIP.tall + 2 * STRIP.spare); // spare is one slice, so neighbours repeat exactly the same rows
    for (let y = -STRIP.spare; y < STRIP.tall + STRIP.spare; y += SLICE) {
      const at = STRIP.from + i * PIECE + (STRIP.tall - y - SLICE / 2) / STRIP.rows;
      s.draw(progress(at), 4, 0.02);
      // Each row is moved so the road runs straight up the picture. The page bends it back.
      for (let r = 0; r < SLICE; r++) { const row = at + (SLICE / 2 - r - 0.5) / STRIP.rows; out.drawImage(canvas, 0, innerHeight / 2 - SLICE / 2 + r, STRIP.wide, 1, (centre(at) - centre(row)) * STRIP.scale, y + r + STRIP.spare, STRIP.wide, 1); }
    }
    return png(out);
  },
  cars: () => {
    const w = CAR.wide * STRIP.scale, h = CAR.long * STRIP.scale, out = sheet(w * CARS.length, h * 2), shot = sheet(w, h);
    const take = () => { shot.drawImage(canvas, innerWidth / 2 - w / 2, innerHeight / 2 - h / 2, w, h, 0, 0, w, h); return shot.getImageData(0, 0, w, h); };
    CARS.forEach(([kind, paint], i) => [0.3, 0.97].forEach((p, row) => {
      s.portrait(kind, paint, p, false); const a = take(); s.portrait(kind, paint, p, true); const b = take(), full = b.data[0];
      for (let k = 0; k < a.data.length; k += 4) { const gap = Math.max(0, ...[0, 1, 2].map((c) => b.data[k + c] - a.data[k + c])) / full, alpha = Math.max(0, Math.min(1, 1 - gap)); for (let c = 0; c < 3; c++) a.data[k + c] = alpha > 0.02 ? Math.min(255, a.data[k + c] / alpha) : 0; a.data[k + 3] = alpha * 255; }
      out.putImageData(a, i * w, row * h);
    }));
    return png(out);
  },
  baked: true,
});
