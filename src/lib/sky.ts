// How the night changes. p runs from 0 (dusk) to 1 (morning).
type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;

const AMBIENT: [number, RGB][] = [
  [0, hex('#4d5796')],
  [0.12, hex('#323e78')],
  [0.4, hex('#212d5c')],
  [0.56, hex('#212d5c')],
  [0.64, hex('#4c5c98')],
  [0.7, hex('#4c5c98')],
  [0.77, hex('#323f7a')],
  [0.82, hex('#5b5f97')],
  [0.91, hex('#a98fa8')],
  [1, hex('#cdb9bd')],
];
const track = (keys: [number, number][], p: number) => {
  for (let i = 1; i < keys.length; i++) {
    const [a, va] = keys[i - 1], [b, vb] = keys[i];
    if (p <= b) return va + ((vb - va) * (p - a)) / (b - a);
  }
  return keys[keys.length - 1][1];
};

export const sky = (p: number) => {
  const channel = (i: number) => track(AMBIENT.map(([k, c]) => [k, c[i]]), p);
  return {
    ambient: [channel(0), channel(1), channel(2)] as RGB,
    sun: track([[0, 0], [0.8, 0], [0.92, 0.55], [1, 1]], p),
    lamps: track([[0, 1], [0.86, 1], [0.95, 0], [1, 0]], p),
    windows: track([[0, 0.72], [0.35, 0.34], [0.65, 0.14], [0.85, 0.24], [1, 0]], p),
    rain: track([[0, 1], [0.5, 1], [0.58, 0], [1, 0]], p),
    snow: track([[0, 0], [0.56, 0], [0.63, 1], [0.7, 1], [0.76, 0], [1, 0]], p),
  };
};

/** 9:52 PM to 5:58 AM. */
export const clock = (p: number) => {
  const m = Math.round(21 * 60 + 52 + p * 486) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
