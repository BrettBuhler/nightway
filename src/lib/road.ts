// The world runs along one road. `s` is distance travelled; world y is -s.
export const LENGTH = 15000;
export const START = 330;
export const ROAD = 235; // half the road's width
export const WALK = 50; // pavement width
export const CROSSINGS = [1500, 3300, 5200, 7300, 9400];
export const CROSS = 130; // half the width of a side street

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const ramp = smooth;

/** Centre of the road at s. shaders.ts holds the same formula in GLSL. */
export const centre = (s: number) =>
  smooth(900, 2600, s) * (120 * Math.sin(s / 870) + 80 * Math.sin(s / 2150));

/** Lean of the road at s, in radians. */
export const lean = (s: number) => Math.atan((centre(s + 4) - centre(s - 4)) / 8);

/** World position for a point `off` to the side of the road at s. */
export const at = (s: number, off: number) => {
  const a = lean(s);
  return { x: centre(s) + Math.cos(a) * off, y: -s + Math.sin(a) * off, a };
};

/** Small seeded random generator, so the town is the same every visit. */
export const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
