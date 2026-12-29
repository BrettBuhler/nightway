import { Container, Geometry, Graphics, Mesh, Shader, Text, UniformGroup } from 'pixi.js';
import { paint, stops } from '../content';
import { CROSS, CROSSINGS, DEPOT, HOUSE, LENGTH, RIVER, ROAD, ROOF, WALK, at, ramp, random, roofAt } from './road';
import { solidFragment, solidVertex } from './shaders';

type RGB = [number, number, number];
type P = { x: number; y: number };
const rgb = (n: number): RGB => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export const solidUniforms = new UniformGroup({
  uCam: { value: new Float32Array(2), type: 'vec2<f32>' },
  uView: { value: new Float32Array(2), type: 'vec2<f32>' },
  uZoom: { value: 1, type: 'f32' },
  uAmbient: { value: new Float32Array(3), type: 'vec3<f32>' },
  uSun: { value: 0, type: 'f32' },
  uLamps: { value: 1, type: 'f32' },
  uWindows: { value: 1, type: 'f32' },
});

/** Collects triangles for one standing object. Later pieces draw over earlier ones. */
class Solid {
  data: number[] = [];
  index: number[] = [];
  vert(p: P, h: number, c: RGB, kind: number, off = 0) {
    this.data.push(p.x, p.y, h, ...c, kind, off);
    return this.data.length / 8 - 1;
  }
  fan(ps: P[], h: number, c: RGB) {
    const ids = ps.map((p) => this.vert(p, h, c, 0));
    for (let i = 2; i < ids.length; i++) this.index.push(ids[0], ids[i - 1], ids[i]);
  }
  wall(a: P, b: P, h0: number, h1: number, c: RGB, kind = 1, off = 0) {
    const [i, j, k, l] = [this.vert(a, h0, c, kind, off), this.vert(b, h0, c, kind, off), this.vert(b, h1, c, kind, off), this.vert(a, h1, c, kind, off)];
    this.index.push(i, j, k, i, k, l);
  }
  box(ps: P[], h0: number, h1: number, wall: RGB, roof: RGB) {
    ps.forEach((p, i) => this.wall(p, ps[(i + 1) % ps.length], h0, h1, shade(wall, i % 2 ? 0.86 : 1)));
    this.fan(ps, h1, roof);
  }
  /** Pitched roof on low walls. The ridge runs across the road's direction. */
  gable(ps: P[], eave: number, ridge: number, wall: RGB, roof: RGB) {
    ps.forEach((p, i) => this.wall(p, ps[(i + 1) % 4], 0, eave, shade(wall, i % 2 ? 0.86 : 1)));
    const l = between(ps[0], ps[3], 0.5), r = between(ps[1], ps[2], 0.5);
    const slope = (a: P, b: P, c: RGB) => {
      const [i, j, k, m] = [this.vert(a, eave, c, 0), this.vert(b, eave, c, 0), this.vert(r, ridge, c, 0), this.vert(l, ridge, c, 0)];
      this.index.push(i, j, k, i, k, m);
    };
    slope(ps[0], ps[1], shade(roof, 1.1)); slope(ps[3], ps[2], shade(roof, 0.84));
  }
  mesh(shader: Shader) {
    const buffer = new Float32Array(this.data);
    const a = (format: 'float32' | 'float32x2' | 'float32x3', offset: number) => ({ buffer, format, offset: offset * 4, stride: 32 });
    const geometry = new Geometry({
      attributes: { aPosition: a('float32x2', 0), aHeight: a('float32', 2), aColor: a('float32x3', 3), aGlow: a('float32x2', 6) },
      indexBuffer: new Uint32Array(this.index),
    });
    return new Mesh({ geometry: geometry as never, shader: shader as never });
  }
}

const quad = (s: number, off: number, len: number, wide: number, turn = 0): P[] => {
  const o = at(s, off), a = o.a + turn, c = Math.cos(a), n = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const x = (u * wide) / 2, y = (v * len) / 2;
    return { x: o.x + x * c - y * n, y: o.y + x * n + y * c };
  });
};
const mid = (ps: P[]): P => ({ x: ps.reduce((t, p) => t + p.x, 0) / ps.length, y: ps.reduce((t, p) => t + p.y, 0) / ps.length });
const inset = (ps: P[], k: number): P[] => { const m = mid(ps); return ps.map((p) => ({ x: m.x + (p.x - m.x) * k, y: m.y + (p.y - m.y) * k })); };
const between = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

const ROOFS = [0xb5523f, 0x8f9db3, 0xd9c7a4, 0x5f8a8b, 0xc98b4e, 0x77809a, 0xa3485a, 0xe0d8c8, 0x4f6f8f];
const GLOW = [0xffc46b, 0xffb04f, 0xffd890, 0xfff0c8, 0xffa845];

export type Standing = { mesh: Mesh; s: number; x: number; y: number; base: P[]; h: number };
export type Lamp = { x: number; y: number; hx: number; hy: number; s: number };
export type Spill = { x: number; y: number; s: number; tint: number; size: number };

export const buildTown = () => {
  const rand = random(1959);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const shader = Shader.from({ gl: { vertex: solidVertex, fragment: solidFragment }, resources: { solid: solidUniforms } });
  const standing: Standing[] = [];
  const lamps: Lamp[] = [];
  const spills: Spill[] = [];
  const add = (b: Solid, base: P[], h: number, s: number) => { const m = mid(base); standing.push({ mesh: b.mesh(shader), s, x: m.x, y: m.y, base, h }); };

  const building = (s: number, off: number, len: number, wide: number, h: number) => {
    const b = new Solid(), base = quad(s, off, len, wide), roof = rgb(pick(ROOFS));
    const walls = shade(roof, 0.8);
    b.box(base, 0, h, walls, shade(roof, 1.12));
    // Windows sit on the walls, in rows.
    const drawRoofLast = b.index.splice(b.index.length - 6);
    base.forEach((p, i) => {
      const q = base[(i + 1) % 4], long = Math.hypot(q.x - p.x, q.y - p.y);
      const cols = Math.max(2, Math.floor(long / 34)), rows = Math.max(1, Math.round(h / 0.05));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const lo = ((r + 0.28) / rows) * h, hi = ((r + 0.8) / rows) * h;
        b.wall(between(p, q, (c + 0.24) / cols), between(p, q, (c + 0.76) / cols), lo, hi, rgb(pick(GLOW)), 2, rand());
      }
    });
    b.index.push(...drawRoofLast);
    b.fan(inset(base, 0.93), h, shade(roof, 0.92));
    // Things on the roof.
    const n = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const u = (rand() - 0.5) * wide * 0.55, v = (rand() - 0.5) * len * 0.6;
      const size = 26 + rand() * 34;
      const kind = rand();
      if (kind < 0.22) { // water tank
        const o = at(s + v, off + u), ring = (k: number) => Array.from({ length: 12 }, (_, j) => ({ x: o.x + Math.cos(j / 12 * 6.2832) * 24 * k, y: o.y + Math.sin(j / 12 * 6.2832) * 24 * k }));
        ring(1).forEach((p, j, a) => b.wall(p, a[(j + 1) % 12], h, h + 0.05, rgb(0x8a5a3c)));
        b.fan(ring(1), h + 0.05, rgb(0xa8714a)); b.fan(ring(0.5), h + 0.062, rgb(0xc08a5e));
      } else if (kind < 0.4) { // roof garden
        const bed = quad(s + v, off + u, size * 2, size * 1.6);
        b.fan(bed, h, rgb(0x6b5a45)); b.fan(inset(bed, 0.88), h, rgb(0x4f8a5b));
        for (let j = 0; j < 4; j++) { const p = between(between(bed[0], bed[1], 0.2 + rand() * 0.6), between(bed[3], bed[2], 0.2 + rand() * 0.6), 0.15 + rand() * 0.7); b.fan(Array.from({ length: 7 }, (_, q) => ({ x: p.x + Math.cos(q * 0.9) * 10, y: p.y + Math.sin(q * 0.9) * 10 })), h + 0.02, rgb(0x7aa65a)); }
      } else if (kind < 0.6) {
        const sky = quad(s + v, off + u, size * 1.5, size);
        b.fan(inset(sky, 1.16), h, shade(roof, 0.6));
        const k = rand(), c = rgb(pick(GLOW));
        const ids = sky.map((p) => b.vert(p, h, c, 2, k));
        b.index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      } else b.box(quad(s + v, off + u, size, size * (0.8 + rand() * 0.6)), h, h + 0.025, rgb(0x8d94a3), rgb(0xc3c8d1));
    }
    add(b, base, h, s);
  };

  const tree = (s: number, off: number, r: number) => {
    const b = new Solid(), o = at(s, off), g = rgb(pick([0x4f8a5b, 0x5f9a5a, 0x3f7a5c, 0x7aa65a])), spin = rand() * 6;
    const ring = (k: number, dx: number) => Array.from({ length: 9 }, (_, i) => {
      const a = spin + (i / 9) * Math.PI * 2, w = r * k * (i % 2 ? 0.86 : 1);
      return { x: o.x + dx + Math.cos(a) * w, y: o.y - dx + Math.sin(a) * w };
    });
    b.fan(ring(1, 0), 0.03, shade(g, 0.62)); b.fan(ring(0.78, 2), 0.06, shade(g, 0.86)); b.fan(ring(0.5, 5), 0.085, shade(g, 1.14));
    add(b, ring(1, 0), 0.07, s);
  };

  // City at the start, thinning out to fields.
  const CITY = 10400;
  const wet = (s: number, half: number) => s + half > RIVER[0] - 40 && s - half < RIVER[1] + 40;
  const nearCrossing = (s: number, half: number) => wet(s, half) || CROSSINGS.some((c) => Math.abs(c - s) < half + CROSS + 12);

  // Low roofs and barns that carry the copy.
  const signs = stops.filter((q) => q.side !== 0);
  for (const q of signs) {
    const b = new Solid(), off = roofAt(q.side), base = quad(q.s, off, ROOF.len, ROOF.wide);
    if (q.kind === 'quote') b.gable(quad(q.s, off, ROOF.len - 40, ROOF.wide), 0.045, ROOF.up + 0.015, rgb(0x8f2f2c), rgb(0xb8433b));
    else {
      const roof = rgb(q.kind === 'track' ? 0x5b6fae : q.kind === 'intro' ? 0x7a5470 : 0x5a6788);
      b.box(base, 0, ROOF.up, shade(roof, 0.9), shade(roof, 1.45));
      const lid = b.index.splice(b.index.length - 6);
      base.forEach((p, i) => { const n = base[(i + 1) % 4]; for (let c = 0; c < 7; c++) b.wall(between(p, n, (c + 0.2) / 7), between(p, n, (c + 0.8) / 7), 0.012, 0.046, rgb(pick(GLOW)), 2, rand() * 0.6); });
      b.index.push(...lid);
      b.fan(inset(base, 0.965), ROOF.up, roof);
    }
    add(b, base, ROOF.up, q.s);
  }
  // Depot: walls only, so you can see in.
  {
    const b = new Solid(), m = (DEPOT.from + DEPOT.to) / 2, ps = quad(m, -500, DEPOT.to - DEPOT.from, 400), k = inset(ps, 0.97);
    [0, 2, 3].forEach((i) => { const j = (i + 1) % 4; b.wall(ps[i], ps[j], 0, 0.07, rgb(0x6a7390)); b.wall(k[i], k[j], 0, 0.07, rgb(0xb98a55)); const ids = [ps[i], ps[j], k[j], k[i]].map((p) => b.vert(p, 0.07, rgb(0x9aa5c4), 0)); b.index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]); });
    add(b, ps, 0.07, m);
  }
  // The last stop.
  {
    const b = new Solid();
    b.gable(quad(HOUSE, 466, 230, 250), 0.05, 0.095, rgb(0xf1e6d2), rgb(0x4f6f8f));
    b.box(quad(HOUSE + 60, 410, 26, 26), 0.07, 0.115, rgb(0x9b4d3f), rgb(0xb8604f));
    add(b, quad(HOUSE, 466, 230, 250), 0.07, HOUSE);
    const shed = new Solid();
    shed.gable(quad(HOUSE + 250, 540, 120, 120), 0.035, 0.06, rgb(0xb8433b), rgb(0x9a3a35));
    add(shed, quad(HOUSE + 250, 540, 120, 120), 0.05, HOUSE + 250);
  }
  const taken = (s: number, half: number, side: number, row: number) =>
    (row < 2 && signs.some((q) => q.side === side && Math.abs(q.s - s) < half + ROOF.len / 2 + 14)) ||
    (side < 0 && row < 2 && s + half > DEPOT.from - 14 && s - half < DEPOT.to + 14);
  for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
    let s = -700 - rand() * 200;
    while (s < CITY) {
      const len = 210 + rand() * 230, c = s + len / 2, edge = ROAD + WALK + 8 + row * 330;
      const thin = ramp(8200, CITY, c);
      if (nearCrossing(c, len / 2) || taken(c, len / 2, side, row)) { s += 40; continue; }
      if (rand() > thin * 0.85) {
        const wide = 230 + rand() * 80, tall = (row === 0 ? 0.13 + rand() * 0.2 : 0.18 + rand() * 0.34) * (1 - thin * 0.6);
        building(c, side * (edge + wide / 2), len, wide, tall);
        if (row === 0 && rand() < 0.5) { const o = at(c + (rand() - 0.5) * len * 0.5, side * (ROAD + WALK - 6)); spills.push({ x: o.x, y: o.y, s: c, tint: pick(GLOW), size: 0.5 + rand() * 0.35 }); }
      } else if (rand() < 0.8) tree(c, side * (edge + 60 + rand() * 120), 40 + rand() * 30);
      s += len + (rand() < 0.3 ? 74 : 14);
    }
  }
  for (let s = -500; s < LENGTH + 900; s += 210 + rand() * 170) {
    const side = rand() < 0.5 ? -1 : 1;
    if (!nearCrossing(s, 30) && s < CITY) tree(s, side * (ROAD + WALK * 0.62), 25 + rand() * 9);
  }
  for (let s = CITY - 700; s < LENGTH + 900; s += 60 + rand() * 90) {
    const side = rand() < 0.5 ? -1 : 1;
    const off = ROAD + 90 + rand() * rand() * 900;
    if (stops.some((q) => q.side === side && Math.abs(q.s - s) < 250 && off < 760)) continue;
    if (side > 0 && s > LENGTH - 60 && s < LENGTH + 640 && off < 760) continue;
    if (!wet(s, 60)) tree(s, side * off, 34 + rand() * 40);
  }

  let flip = 1;
  for (let s = 60; s < 11400; s += 470) {
    const p = at(s, flip * (ROAD + 14)), q = at(s, flip * (ROAD - 74));
    lamps.push({ x: p.x, y: p.y, hx: q.x, hy: q.y, s });
    flip = -flip;
  }
  return { standing, lamps, spills };
};

/** Flat things: road, paint, pavement, parked cars. Built in strips so off-screen ones can be skipped. */
export const buildGround = () => {
  const rand = random(77);
  const strips: { view: Container; s: number }[] = [];
  const STRIP = 600;
  const path = (g: Graphics, a: number, b: number, l: number, r: number) => {
    const pts: number[] = [];
    for (let s = a; s <= b; s += 30) { const p = at(s, l); pts.push(p.x, p.y); }
    for (let s = b; s >= a; s -= 30) { const p = at(s, r); pts.push(p.x, p.y); }
    return g.poly(pts);
  };
  for (let s = -1200; s < LENGTH + 1200; s += STRIP) {
    const g = new Graphics(), e = s + STRIP, country = ramp(9600, 11200, s);
    const mix = (a: RGB, b: RGB) => { const c = a.map((v, i) => Math.round((v + (b[i] - v) * country) * 255)); return (c[0] << 16) | (c[1] << 8) | c[2]; };
    path(g, s, e, -2600, 2600).fill(mix(rgb(0x7d8494), rgb(0x8fb58f)));
    if (country > 0.5) for (let i = 0; i < 9; i++) { // ploughed rows
      const side = i % 2 ? 1 : -1, o = 420 + i * 95;
      path(g, s, e, side * o, side * (o + 34)).fill({ color: 0x6f9c84, alpha: 0.55 });
    }
    if (country < 1) {
      path(g, s, e, -ROAD - WALK, ROAD + WALK).fill({ color: 0xc4bdb0, alpha: 1 - country });
      for (let k = s; k < e; k += 60) for (const side of [-1, 1]) path(g, k, k + 2, side * ROAD, side * (ROAD + WALK)).fill({ color: 0x8f897f, alpha: 1 - country });
    }
    path(g, s, e, -ROAD - 5, ROAD + 5).fill(mix(rgb(0xe4ded2), rgb(0xa9b79a)));
    path(g, s, e, -ROAD, ROAD).fill(0x565d70);
    strips.push({ view: g, s: s + STRIP / 2 });
  }
  // Side streets go over the pavement.
  {
    // River under a bridge. The road carries on across it.
    const g = new Graphics(), [a, b] = RIVER;
    path(g, a - 26, b + 26, -2600, 2600).fill(0x6f7d6a);
    path(g, a, b, -2600, 2600).fill(0x4d7396);
    path(g, a - 20, b + 20, -ROAD - WALK - 8, ROAD + WALK + 8).fill(0xcfc7b8);
    path(g, a - 20, b + 20, -ROAD, ROAD).fill(0x565d70);
    for (let k = a - 10; k < b + 10; k += 34) for (const side of [-1, 1]) path(g, k, k + 12, side * (ROAD + WALK - 6), side * (ROAD + WALK + 4)).fill(0x8c4a3c);
    strips.push({ view: g, s: (a + b) / 2 });
  }
  {
    // Depot floor, belts and loading bays.
    const g = new Graphics(), m = (DEPOT.from + DEPOT.to) / 2;
    const p = (s: number, off: number, len: number, wide: number) => g.poly(quad(s, off, len, wide).flatMap((q) => [q.x, q.y]));
    p(m, -500, DEPOT.to - DEPOT.from, 400).fill(0xc9c2b4);
    for (const d of BAYS) {
      p(d, -400, 124, 230).fill(0xb3ab9c);
      for (const e of [-62, 62]) p(d + e, -400, 5, 230).fill(0xf0c24a);
      p(d, -600, 54, 190).fill(0x4a5064); p(d, -600, 42, 190).fill(0x353a4b);
    }
    strips.push({ view: g, s: m });
    for (const d of BAYS) { const v = buildVan(), o = at(d, -405); v.position.set(o.x, o.y); v.rotation = o.a + Math.PI / 2; v.scale.set(0.92); strips.push({ view: v, s: d }); }
  }
  {
    // Driveway, path and step at the last house.
    const g = new Graphics(), p = (s: number, off: number, len: number, wide: number) => g.poly(quad(s, off, len, wide).flatMap((q) => [q.x, q.y]));
    p(HOUSE, 505, 420, 480).fill(0x9cc48a);
    p(HOUSE - 40, 288, 46, 110).fill(0xd8cfbd);
    p(HOUSE - 40, 326, 76, 34).fill(0xb7a68c);
    strips.push({ view: g, s: HOUSE });
    const box = new Graphics();
    box.roundRect(-15, -12, 34, 28, 3).fill({ color: 0x2a3050, alpha: 0.4 }).roundRect(-18, -15, 34, 28, 3).fill(0xc98b4e).rect(-4, -15, 6, 28).fill(0xf4e3bd);
    const o = at(HOUSE - 40, 322); box.position.set(o.x, o.y); box.rotation = 0.12; box.label = 'parcel';
    strips.push({ view: box, s: HOUSE });
  }
  for (const c of CROSSINGS) {
    const o = at(c, 0);
    const g = new Graphics();
    g.rect(-2600, -CROSS, 5200, CROSS * 2).fill(0x565d70);
    for (const y of [-CROSS + 26, CROSS - 66]) for (let x = -ROAD + 16; x < ROAD - 16; x += 44) g.rect(x, y, 24, 40).fill(0xe9e4d6);
    for (let x = ROAD + 90; x < 2600; x += 120) { g.rect(x, -3, 60, 6).fill(0xe9e4d6); g.rect(-x - 60, -3, 60, 6).fill(0xe9e4d6); }
    g.position.set(o.x, o.y); g.rotation = o.a;
    strips.push({ view: g, s: c });
  }

  // Lanes, leaving room for the headline and side streets.
  const clear = (s: number) => paint.some((q) => s > q.s - q.lines.length * q.size * 1.4 && s < q.s + q.size * 1.3) || CROSSINGS.some((c) => Math.abs(c - s) < CROSS + 30);
  for (let s = -1200; s < LENGTH + 1200; s += STRIP) {
    const g = new Graphics();
    for (let k = s; k < s + STRIP; k += 120) {
      if (clear(k + 30)) continue;
      for (const lane of [-78, 78]) g.poly(quad(k + 30, lane, 62, 7).flatMap((p) => [p.x, p.y])).fill({ color: 0xe9e4d6, alpha: 0.85 });
    }
    for (let i = 0; i < (s < 9600 ? 2 : 0); i++) {
      const p = at(s + rand() * STRIP, (rand() - 0.5) * ROAD * 1.4);
      g.circle(p.x, p.y, 15).fill(0x474d5e).circle(p.x, p.y, 11).stroke({ color: 0x6d7488, width: 2 });
    }
    strips.push({ view: g, s: s + STRIP / 2 });
  }

  const COLOURS = [0xc4483f, 0x3f6fa0, 0xd8d3c6, 0x39404f, 0xd99a3d, 0x4f8f82, 0x8b93a3];
  for (let s = -480; s < 10200; s += 176 + (rand() < 0.35 ? 180 : 0)) for (const side of [-1, 1]) {
    if (rand() < 0.38 || paint.some((q) => Math.abs(s - q.s + 90) < 330) || (s > RIVER[0] - 90 && s < RIVER[1] + 90) || CROSSINGS.some((c) => Math.abs(c - s) < CROSS + 110)) continue;
    const o = at(s, side * (ROAD - 36)), g = new Graphics(), c = COLOURS[Math.floor(rand() * COLOURS.length)];
    g.roundRect(-29, -66, 66, 140, 16).fill({ color: 0x10152a, alpha: 0.5 });
    g.roundRect(-31, -70, 62, 140, 17).fill(c);
    g.roundRect(-25, -30, 50, 74, 10).fill(0x232b3f);
    g.roundRect(-22, -14, 44, 44, 8).fill(c);
    g.position.set(o.x, o.y); g.rotation = o.a;
    strips.push({ view: g, s });
  }

  const say = (lines: string[], s: number, size: number, stretch = 1.5) => {
    const o = at(s, 0), box = new Container();
    lines.forEach((text, i) => {
      const t = new Text({ text, resolution: 2, style: { fontFamily: 'Overpass Variable', fontWeight: '900', fontSize: size, fill: 0xf4efe1, letterSpacing: 1 } });
      t.anchor.set(0.5); t.scale.y = stretch; t.y = i * size * stretch * 0.92;
      box.addChild(t);
    });
    box.position.set(o.x, o.y); box.rotation = o.a;
    strips.push({ view: box, s });
  };
  paint.forEach((q) => say(q.lines, q.s, q.size));
  return strips;
};

/** Loading bays inside the depot. */
export const BAYS = [4040, 4250, 4460];

export const buildVan = () => {
  const van = new Container(), g = new Graphics();
  g.roundRect(-40, -92, 92, 200, 18).fill({ color: 0x0b1024, alpha: 0.55 });
  g.roundRect(-45, -100, 90, 200, 17).fill(0xfaf1dc);
  g.roundRect(-52, -66, 9, 20, 4).roundRect(43, -66, 9, 20, 4).fill(0xd8ccb2);
  g.poly([-37, -52, 37, -52, 33, -26, -33, -26]).fill(0x26304a);
  g.poly([-33, -50, -8, -50, -14, -28, -30, -28]).fill({ color: 0x8fa3c9, alpha: 0.45 });
  g.roundRect(-38, -20, 76, 110, 8).fill(0xfffaeb);
  g.roundRect(-38, -20, 76, 110, 8).stroke({ color: 0xded1b5, width: 2 });
  g.circle(0, 35, 25).fill(0x1e2b57);
  g.circle(0, 35, 17).fill(0xffb347).circle(8, 29, 15).fill(0x1e2b57); // crescent moon
  g.roundRect(-40, -99, 20, 8, 4).roundRect(20, -99, 20, 8, 4).fill(0xffffff);
  g.roundRect(-41, 92, 18, 7, 3).roundRect(23, 92, 18, 7, 3).fill(0xe5484d);
  van.addChild(g);
  return van;
};
