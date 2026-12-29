// How the night changes. p runs from 0 (evening) to 1 (morning).
type Keys = [number, number][];
const track = (keys: Keys, p: number) => {
  for (let i = 1; i < keys.length; i++) {
    const [a, va] = keys[i - 1], [b, vb] = keys[i];
    if (p <= b) return p <= a ? va : va + ((vb - va) * (p - a)) / (b - a);
  }
  return keys[keys.length - 1][1];
};
type RGB = [number, number, number];
const tint = (keys: [number, RGB][], p: number) => [0, 1, 2].map((i) => track(keys.map(([k, c]) => [k, c[i]]), p)) as RGB;

export const sky = (p: number) => ({
  /** Light from the whole sky. */
  dome: tint([[0, [0.3, 0.36, 0.64]], [0.15, [0.17, 0.22, 0.42]], [0.5, [0.13, 0.18, 0.36]], [0.62, [0.2, 0.25, 0.42]], [0.72, [0.26, 0.34, 0.6]], [0.8, [0.3, 0.36, 0.62]], [0.88, [0.4, 0.42, 0.7]], [1, [0.8, 0.84, 1.02]]], p),
  moon: track([[0, 0.5], [0.45, 0.95], [0.6, 0.95], [0.68, 1.3], [0.75, 1.3], [0.8, 0], [1, 0]], p),
  sun: track([[0, 0], [0.8, 0], [0.85, 5], [0.92, 17], [1, 13]], p),
  sunColour: tint([[0, [1, 0.4, 0.18]], [0.86, [1, 0.42, 0.2]], [0.93, [1, 0.58, 0.31]], [1, [1, 0.76, 0.54]]], p),
  /** Height of the sun, in radians. */
  rise: track([[0.8, 0.15], [0.9, 0.26], [1, 0.5]], p),
  lamps: track([[0, 1], [0.86, 1], [0.93, 0], [1, 0]], p),
  windows: track([[0, 0.62], [0.35, 0.36], [0.65, 0.16], [0.85, 0.22], [0.95, 0.05], [1, 0]], p),
  rain: track([[0, 1], [0.5, 1], [0.57, 0], [1, 0]], p),
  wet: track([[0, 1], [0.76, 1], [0.9, 0.25], [1, 0]], p),
  snow: track([[0, 0], [0.56, 0], [0.62, 1], [0.7, 1], [0.76, 0], [1, 0]], p),
  mist: track([[0, 0.1], [0.5, 0.16], [0.76, 0.22], [0.85, 0.7], [0.95, 0.4], [1, 0.25]], p),
});

/** 9:52 PM to 5:58 AM. */
export const clock = (p: number) => {
  const m = Math.round(21 * 60 + 52 + p * 486) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
