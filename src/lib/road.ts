// The world runs along one road. `s` is distance travelled; world y is -s.
/** Copy is laid out this many times too big, then shrunk. Matches `zoom` on .card. */
export const SHARP = 2;
export const LENGTH = 15000;
export const START = 330;
export const ROAD = 235; // half the road's width
export const WALK = 50; // pavement width
export const CROSSINGS = [1500, 3300, 5200, 7300, 9400];
export const CROSS = 130; // half the width of a side street
export const RIVER = [8130, 8760];
export const DEPOT = { from: 3910, to: 4590 };
export const SNOW = [9000, 9800, 11000, 11450]; // starts, settles, thins, gone
export const HOUSE = LENGTH + 250;

// Copy sits on low roofs beside the road. Prices hang over it.
export const ROOF = { wide: 356, len: 372, high: 122 };
/** The dark panel inside the lit edge of a roof. */
export const PANEL = { wide: ROOF.wide - 22, len: ROOF.len - 22 };
/** Extra room around the copy once a panel is lifted: each side, and above and below. */
export const LIFTED = { side: 26, edge: 46 };
export const GANTRY = 236;
export const KERB = 5;
/** Screen pixels per unit of road, so the same stretch fits any window. */
export const zoomFor = (w: number, h: number) => (w < 700 ? Math.max(w / 590, h / 1300) : Math.max(h / 900, w / 1500));
/** Page scroll needed to drive the whole route. */
export const scrollLength = (w: number, h: number) => (LENGTH - START - 60) * zoomFor(w, h);
export const CITY = 10400;
export const roofAt = (side: number) => side * (ROAD + WALK + 6 + ROOF.wide / 2);

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const ramp = smooth;

/** Centre of the road at s. materials.ts holds the same formula in GLSL. */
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
