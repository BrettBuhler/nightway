// Everything that stands still: road, streets, buildings, depot, river, farms and the last house.
import * as T from 'three';
import { paint, stops } from '../content';
import { CITY, CROSS, CROSSINGS, DEPOT, GANTRY, HOUSE, KERB, LENGTH, RIVER, ROAD, ROOF, WALK, at, lean, ramp, random, roofAt } from './road';
import type { Materials } from './materials';
import type { Kind } from './vehicles';

type V3 = [number, number, number];
type P = { x: number; y: number };
type Info = [number, number, number, number];
const WHITE = new T.Color(1, 1, 1), CHUNK = 900;
const rgb = (n: number) => new T.Color(n);

/** Triangles for one material in one stretch of road. */
class Pile {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; info: number[] = []; index: number[] = [];
  /** Four corners in order. `out` says roughly which way the face points. */
  quad(q: V3[], uv: [number, number][], out: V3, tint = WHITE, info: Info = [0, 0, 0, 0]) {
    const [a, b, , d] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0, l = (Math.hypot(n[0], n[1], n[2]) || 1) * (flip ? -1 : 1);
    n = n.map((k) => k / l);
    const i = this.pos.length / 3;
    q.forEach((p, k) => { this.pos.push(...p); this.nor.push(...n); this.uv.push(...uv[k]); this.tint.push(tint.r, tint.g, tint.b); this.info.push(...info); });
    this.index.push(...(flip ? [i, i + 2, i + 1, i, i + 3, i + 2] : [i, i + 1, i + 2, i, i + 2, i + 3]));
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [k, a, s] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['aTint', this.tint, 3], ['aInfo', this.info, 4]] as const) g.setAttribute(k, new T.Float32BufferAttribute(a, s));
    g.setIndex(this.index); return g;
  }
}

const v = (p: P, h: number): V3 => [p.x, h, p.y];
const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const mid = (ps: P[]): P => ({ x: ps.reduce((t, p) => t + p.x, 0) / ps.length, y: ps.reduce((t, p) => t + p.y, 0) / ps.length });
const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
/** Corners of a block that lines up with the road: near left, near right, far right, far left. */
const block = (s: number, off: number, len: number, wide: number, turn = 0): P[] => {
  const o = at(s, off), a = o.a + turn, c = Math.cos(a), n = Math.sin(a);
  return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => { const x = (i * wide) / 2, y = (j * len) / 2; return { x: o.x + x * c - y * n, y: o.y + x * n + y * c }; });
};
/** The same block with its edges moved out (or in, below zero). */
const grow = (ps: P[], d: number): P[] => { const w = gap(ps[0], ps[1]), l = gap(ps[1], ps[2]), m = mid(ps); return ps.map((p, i) => { const ux = (ps[1].x - ps[0].x) / w, uy = (ps[1].y - ps[0].y) / w, sx = i === 1 || i === 2 ? 1 : -1, sy = i < 2 ? 1 : -1, x = (sx * w) / 2 + sx * d, y = (sy * l) / 2 + sy * d; return { x: m.x + ux * x - uy * y, y: m.y + uy * x + ux * y }; }); };

export type Lamp = { foot: T.Vector3; head: T.Vector3; s: number };
export type Glow = { at: T.Vector3; colour: T.Color; power: number; angle: number; s: number };
export type Puff = { at: T.Vector3; s: number; kind: 'steam' | 'smoke' };
export type Still = { s: number; matrix: T.Matrix4; colour: T.Color };
export type Tree = { s: number; x: number; z: number; r: number; tall: number; row: number; yaw: number; colour: T.Color; base: number };
export type Spin = { s: number; at: T.Vector3; r: number; speed: number };

export const buildTown = (m: Materials) => {
  const rand = random(1959), pick = <A,>(a: A[]) => a[Math.floor(rand() * a.length)];
  const root = new T.Group(), piles = new Map<string, { mat: T.Material; pile: Pile; flat: boolean }>();
  const on = (mat: T.Material, s: number, flat = false) => {
    const key = `${mat.id}:${Math.floor(s / CHUNK)}`;
    if (!piles.has(key)) piles.set(key, { mat, pile: new Pile(), flat });
    return piles.get(key)!.pile;
  };
  const lamps: Lamp[] = [], glows: Glow[] = [], puffs: Puff[] = [], trees: Tree[] = [], fans: Spin[] = [];
  const cars: Record<Kind, Still[]> = { van: [], sedan: [], suv: [], truck: [] };

  /** A strip that follows the road, between two distances and two offsets. */
  const sheet = (mat: T.Material, s0: number, s1: number, o0: number, o1: number, h: number | [number, number], o: { tint?: T.Color; info?: Info; unit?: boolean; step?: number; ends?: [number, number] } = {}) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / (o.step ?? 75)));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, [h0, h1] = typeof h === 'number' ? [h, h] : h, [e0, e1] = o.ends ?? [0, 0];
      const u = (off: number, s: number): [number, number] => (o.unit ? [(off - o0) / (o1 - o0), (s - s0) / (s1 - s0)] : [off, s]);
      const y = (base: number, s: number) => base + e0 + ((e1 - e0) * (s - s0)) / (s1 - s0);
      on(mat, a, true).quad([v(at(a, o0), y(h0, a)), v(at(a, o1), y(h1, a)), v(at(b, o1), y(h1, b)), v(at(b, o0), y(h0, b))], [u(o0, a), u(o1, a), u(o1, b), u(o0, b)], [0, 1, 0], o.tint, o.info);
    }
  };
  /** Upright sides of a block, then its lid. */
  const sides = (mat: T.Material, s: number, ps: P[], h0: number, h1: number, tint: T.Color, info: (len: number, i: number) => Info) => {
    const c = mid(ps);
    ps.forEach((p, i) => { const q = ps[(i + 1) % ps.length], l = gap(p, q), e = lerp(p, q, 0.5); on(mat, s).quad([v(p, h0), v(q, h0), v(q, h1), v(p, h1)], [[0, 0], [l, 0], [l, h1 - h0], [0, h1 - h0]], [e.x - c.x, 0, e.y - c.y], tint, info(l, i)); });
  };
  const lid = (mat: T.Material, s: number, ps: P[], h: number, tint: T.Color, z = 0, w = 0) => { const a = gap(ps[0], ps[1]) / 2, b = gap(ps[1], ps[2]) / 2; on(mat, s).quad(ps.map((p) => v(p, h)), [[-a, -b], [a, -b], [a, b], [-a, b]], [0, 1, 0], tint, [a, b, z, w]); };
  const box = (s: number, ps: P[], h0: number, h1: number, colour: T.Color, rough = 0.6, metal = 0, glow = 0) => { const i: Info = [rough, metal, glow, 0]; sides(m.solid, s, ps, h0, h1, colour, () => i); lid(m.solid, s, ps, h1, colour); const p = on(m.solid, s); p.info.splice(-16, 16, ...i, ...i, ...i, ...i); };
  const ring = (c: P, r: number, n = 20) => Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos((i / n) * 6.2832) * r, y: c.y + Math.sin((i / n) * 6.2832) * r }));
  const drum = (s: number, c: P, r: number, h0: number, h1: number, colour: T.Color, rough = 0.5, metal = 0, peak = 0, glow = 0) => {
    const a = ring(c, r), i: Info = [rough, metal, glow, 0]; sides(m.solid, s, a, h0, h1, colour, () => i);
    a.forEach((p, k) => { const q = a[(k + 1) % a.length]; on(m.solid, s).quad([v(p, h1), v(q, h1), v(c, h1 + peak), v(c, h1 + peak)], [[0, 0], [1, 0], [1, 1], [0, 1]], [p.x - c.x + 0.01, r * 0.8, p.y - c.y], colour, i); });
  };
  /** A straight bar between two points. */
  const bar = (s: number, a: V3, b: V3, w: number, colour: T.Color, rough = 0.5, metal = 0.6, glow = 0) => {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), e = new T.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize(), f = new T.Vector3().crossVectors(d, e), k = w / 2;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => e.clone().multiplyScalar(i * k).addScaledVector(f, j * k));
    c.forEach((p, i) => { const q = c[(i + 1) % 4], o = p.clone().add(q); on(m.solid, s).quad([[a[0] + p.x, a[1] + p.y, a[2] + p.z], [a[0] + q.x, a[1] + q.y, a[2] + q.z], [b[0] + q.x, b[1] + q.y, b[2] + q.z], [b[0] + p.x, b[1] + p.y, b[2] + p.z]], [[0, 0], [1, 0], [1, 1], [0, 1]], [o.x, o.y, o.z], colour, [rough, metal, glow, 0]); });
  };
  const gable = (s: number, ps: P[], eave: number, ridge: number, roofMat: T.Material, roofTint: T.Color, wallMat: T.Material, wallTint: T.Color, hang = 12) => {
    sides(wallMat, s, ps, KERB, eave, wallTint, (l) => [l, 1, rand(), 1]);
    const l = lerp(ps[0], ps[3], 0.5), r = lerp(ps[1], ps[2], 0.5), c = mid(ps);
    for (const [a, b, k] of [[ps[0], ps[3], l], [ps[1], ps[2], r]] as const) on(wallMat, s).quad([v(a, eave), v(b, eave), v(k, ridge), v(k, ridge)], [[0, 0], [gap(a, b), 0], [gap(a, b) / 2, ridge - eave], [gap(a, b) / 2, ridge - eave]], [k.x - c.x, 0, k.y - c.y], wallTint, [1, 1, 0, 1]);
    const g = grow(ps, hang), gl = lerp(g[0], g[3], 0.5), gr = lerp(g[1], g[2], 0.5), drop = eave - ((ridge - eave) * hang) / (gap(ps[1], ps[2]) / 2), w = gap(g[0], g[1]), len = Math.hypot(gap(g[1], g[2]) / 2, ridge - drop);
    for (const [a, b] of [[g[0], g[1]], [g[3], g[2]]] as const) {
      on(roofMat, s).quad([v(a, drop), v(b, drop), v(gr, ridge), v(gl, ridge)], [[0, 0], [w, 0], [w, len], [0, len]], [0, 1, 0], roofTint);
      on(m.solid, s).quad([v(a, drop - 5), v(b, drop - 5), v(b, drop), v(a, drop)], [[0, 0], [1, 0], [1, 1], [0, 1]], [a.x - gl.x, 0, a.y - gl.y], rgb(0xcfcac0), [0.6, 0, 0, 0]);
    }
    bar(s, v(gl, ridge + 1), v(gr, ridge + 1), 5, roofTint.clone().multiplyScalar(0.5), 0.6, 0.2);
  };

  // --- Road, pavements and land. Gaps are left for side streets and the river.
  const cuts = [...CROSSINGS.map((c) => [c - CROSS, c + CROSS]), RIVER].sort((a, b) => a[0] - b[0]);
  const runs: [number, number][] = []; let from = -1300;
  for (const [a, b] of cuts) { runs.push([from, a]); from = b; } runs.push([from, LENGTH + 1500]);
  for (let s = -1300; s < LENGTH + 1500; s += 700) sheet(m.road, s, Math.min(s + 700, LENGTH + 1500), -ROAD, ROAD, 0);
  for (const c of CROSSINGS) for (const k of [-1, 1]) sheet(m.road, c - CROSS, c + CROSS, k < 0 ? -2600 : ROAD, k < 0 ? -ROAD : 2600, 0);
  const TOWN = 9850; // under the snow, pavement gives way to a gravel shoulder
  for (const [a, b] of runs) for (const k of [-1, 1]) {
    const end = Math.min(b, TOWN), wide = (x: number, y: number): [number, number] => (k < 0 ? [-y, -x] : [x, y]);
    if (a < end) {
      sheet(m.walk, a, end, ...wide(ROAD + 5, ROAD + WALK), KERB);
      const curb = rgb(0xb7b2a8); for (let s = a; s < end; s += 75) { const e = Math.min(end, s + 75), p = at(s, k * ROAD), q = at(e, k * ROAD), p1 = at(s, k * (ROAD + 5)), q1 = at(e, k * (ROAD + 5)); on(m.walk, s).quad([v(p, 0), v(q, 0), v(q, KERB), v(p, KERB)], [[s, 0], [e, 0], [e, 5], [s, 5]], [-k, 0, 0], curb); on(m.walk, s).quad([v(p, KERB), v(q, KERB), v(q1, KERB), v(p1, KERB)], [[s, 0], [e, 0], [e, 5], [s, 5]], [0, 1, 0], curb); }
      for (const [s, dir] of [[a, 1], [end, -1]] as const) if (s > -1200 && s < TOWN) on(m.walk, s).quad([v(at(s, k * ROAD), 0), v(at(s, k * 2600), 0), v(at(s, k * 2600), KERB), v(at(s, k * ROAD), KERB)], [[0, 0], [2300, 0], [2300, 5], [0, 5]], [0, 0, dir], curb);
      sheet(m.land, a, end, ...wide(ROAD + WALK, 2600), KERB, { step: 150 });
      for (const [s0, s1] of [[a, a + WALK], [end - WALK, end]]) if (s0 > -1200 && s1 < TOWN) sheet(m.walk, s0, s1, ...wide(ROAD + WALK, 2600), KERB + 0.4);
    }
    if (b > TOWN) sheet(m.land, Math.max(a, TOWN), b, ...wide(ROAD, 2600), k < 0 ? [KERB - 4, -0.5] : [-0.5, KERB - 4], { step: 150 });
  }

  // --- River and bridge.
  {
    const [a, b] = RIVER, m0 = (a + b) / 2, deck = ROAD + WALK + 10, stone = rgb(0xa9a294);
    on(m.river, m0, true).quad([v(at(a, -2700), -80), v(at(a, 2700), -80), v(at(b, 2700), -80), v(at(b, -2700), -80)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
    for (const k of [-1, 1]) {
      const w = (x: number, y: number): [number, number] => (k < 0 ? [-y, -x] : [x, y]);
      sheet(m.land, a, a + 75, ...w(ROAD, 2600), KERB, { ends: [0, -100] }); sheet(m.land, b - 75, b, ...w(ROAD, 2600), KERB, { ends: [-100, 0] });
      sheet(m.walk, a, b, ...w(ROAD, deck), KERB);
      for (let s = a; s < b; s += 70) { const p = at(s, k * deck), q = at(s + 70, k * deck); on(m.concrete, s).quad([v(p, -28), v(q, -28), v(q, KERB), v(p, KERB)], [[s, 0], [s + 70, 0], [s + 70, 33], [s, 33]], [k, 0, 0], stone); const p1 = at(s, k * (deck - 6)), q1 = at(s + 70, k * (deck - 6)); bar(s, v(p1, 42), v(q1, 42), 5, rgb(0x2f3b38)); bar(s, v(p1, 24), v(q1, 24), 2.5, rgb(0x2f3b38)); for (const t of [0, 0.25, 0.5, 0.75]) { const e = lerp(p1, q1, t); bar(s, v(e, KERB), v(e, t ? 42 : 46), t ? 2.2 : 6, rgb(0x2f3b38)); } }
      for (let s = a; s < b; s += 70) { const p = at(s, k * ROAD), q = at(s + 70, k * ROAD); on(m.walk, s).quad([v(p, 0), v(q, 0), v(q, KERB), v(p, KERB)], [[s, 0], [s + 70, 0], [s + 70, 5], [s, 5]], [-k, 0, 0], stone); }
    }
    for (const s of [a + 200, b - 200]) { sides(m.concrete, s, block(s, 0, 46, deck * 2 + 60), -80, -20, stone, () => [0, 0, 0, 0]); lid(m.concrete, s, block(s, 0, 46, deck * 2 + 60), -20, stone); }
  }

  // --- Paint on the road.
  const line = m.paintFor(null, 'line'), cream = rgb(0xe9e4d6), yellow = rgb(0xe0a43a);
  const busy = (s: number) => paint.some((q) => s > q.s - q.lines.length * q.size * 1.4 - 20 && s < q.s + q.size * 1.3) || CROSSINGS.some((c) => Math.abs(c - s) < CROSS + 60);
  const stripe = (s: number, off: number, len: number, wide: number, tint = cream) => sheet(line, s - len / 2, s + len / 2, off - wide / 2, off + wide / 2, 0.25, { tint, unit: true, info: [wide * 6, len, 0, 0], step: 80 });
  for (let s = -1200; s < LENGTH + 1300; s += 120) { if (!busy(s)) { stripe(s, -78, 62, 6); stripe(s, 78, 62, 6); } if (s > TOWN) for (const k of [-1, 1]) stripe(s + 60, k * (ROAD - 14), 124, 5, k < 0 ? yellow : cream); }
  for (const c of CROSSINGS) {
    for (const s of [c - CROSS + 4, c + CROSS - 4]) for (let x = -ROAD + 20; x < ROAD - 8; x += 40) stripe(s, x, 74, 20);
    for (const k of [-1, 1]) { stripe(c, k * (ROAD + 62), CROSS * 1.9, 13); for (let x = ROAD + 130; x < 2500; x += 110) stripe(c, k * x, 6, 60, yellow); }
  }
  for (const q of paint) {
    const c = document.createElement('canvas'), wide = 456, high = q.size * 1.38 * q.lines.length + 30, k = 2.4; c.width = wide * k; c.height = high * k;
    const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `900 ${q.size}px 'Overpass Variable'`; x.letterSpacing = '1px';
    q.lines.forEach((t, i) => { x.setTransform(k, 0, 0, k * 1.5, c.width / 2, (15 + q.size * 1.38 * (i + 0.53)) * k); const fit = Math.min(1, 424 / x.measureText(t).width); x.scale(fit, 1); x.fillText(t, 0, 0); });
    const t = new T.CanvasTexture(c); t.anisotropy = 8;
    const top = q.s + q.size * 0.69 + 15; sheet(m.paintFor(t, 'text'), top - high, top, -wide / 2, wide / 2, 0.3, { tint: rgb(0xf4efe1), unit: true, step: 60 });
  }

  // --- Buildings.
  const wet = (s: number, half: number) => s + half > RIVER[0] - 40 && s - half < RIVER[1] + 40;
  const nearCrossing = (s: number, half: number) => wet(s, half) || CROSSINGS.some((c) => Math.abs(c - s) < half + CROSS + WALK);
  const BRICK = [0xffffff, 0xe8cdb8, 0xc9a58c, 0xf0dcc6, 0xb8a79c, 0xd6b29a], STONE = [0xd8d2c4, 0xb9bcc0, 0xc8b99e, 0x9fa6ab], FELT = [0xffffff, 0xd8dce4, 0xc9c1b2, 0xe6e0d4];
  const steel = rgb(0xa9aeb2), dark = rgb(0x23272b);
  const parapet = (s: number, ps: P[], h: number, up: number, wide: number, tint: T.Color, brick: boolean) => {
    const inner = grow(ps, -wide); sides(m.concrete, s, inner.slice().reverse(), h - 0.5, h + up, tint.clone().multiplyScalar(0.8), () => [0, 0, 0, 0]);
    const c = grow(ps, 2), d = grow(ps, -wide - 2), cap = brick ? rgb(0x8f8a80) : steel;
    c.forEach((p, i) => { const j = (i + 1) % 4; on(m.solid, s).quad([v(p, h + up), v(c[j], h + up), v(d[j], h + up), v(d[i], h + up)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0], cap, [0.55, 0.3, 0, 0]); on(m.solid, s).quad([v(p, h + up - 6), v(c[j], h + up - 6), v(c[j], h + up), v(p, h + up)], [[0, 0], [1, 0], [1, 1], [0, 1]], [p.x + c[j].x - 2 * mid(c).x, 0, p.y + c[j].y - 2 * mid(c).y], cap, [0.55, 0.3, 0, 0]); });
  };
  const unit = (s: number, o: { x: number; y: number; a: number }, h: number, size: number, big: boolean) => {
    const f = (len: number, wide: number, dx = 0, dy = 0): P[] => { const c = Math.cos(o.a), n = Math.sin(o.a); return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => { const x = dx + (i * wide) / 2, y = dy + (j * len) / 2; return { x: o.x + x * c - y * n, y: o.y + x * n + y * c }; }); };
    const len = big ? size * 1.9 : size, paintC = pick([0xb4b7b6, 0x9aa09f, 0xc4c1b6]);
    box(s, f(len + 6, size + 6), h, h + 5, dark, 0.8); box(s, f(len, size), h + 5, h + size * 0.62, rgb(paintC), 0.5, 0.35);
    for (let i = 0; i < 5; i++) { const y = -len / 2 + (len * (i + 0.5)) / 5; box(s, f(2, size + 1.4, 0, y), h + 9, h + size * 0.55, dark, 0.7); }
    for (const dy of big ? [-len / 4, len / 4] : [0]) { const c = mid(f(1, 1, 0, dy)); drum(s, c, size * 0.37, h + size * 0.6, h + size * 0.68, rgb(0x2b2f32), 0.6, 0.4); fans.push({ s, at: new T.Vector3(c.x, h + size * 0.69 + 1, c.y), r: size * 0.33, speed: 3 + rand() * 5 }); }
  };
  const furnish = (s: number, off: number, len: number, wide: number, h: number, wallTint: T.Color) => {
    const spot = (u: number, w: number) => at(s + w * len * 0.5, off + u * wide * 0.5), used: [number, number][] = [];
    const place = () => { for (let i = 0; i < 12; i++) { const u = (rand() - 0.5) * 1.25, w = (rand() - 0.5) * 1.35; if (used.every(([a, b]) => Math.hypot((a - u) * wide, (b - w) * len) > 118)) { used.push([u, w]); return spot(u, w); } } return null; };
    const o = place(); if (o && h > 170) { const hut = block(-o.y, 0, 60, 54); const m0 = mid(hut); const ps = hut.map((p) => ({ x: p.x - m0.x + o.x, y: p.y - m0.y + o.y })); sides(m.concrete, s, ps, h, h + 62, wallTint, () => [0, 0, 0, 0]); lid(m.roof, s, grow(ps, 4), h + 62, rgb(0xcfd2d6), rand(), 0); box(s, grow(ps, 4), h + 58, h + 62, dark, 0.7); if (rand() < 0.6) { const e = lerp(ps[0], ps[1], 0.5); drum(s, { x: e.x, y: e.y + 4 }, 3.4, h + 47, h + 51, rgb(0xffc27a), 0.5, 0, 0, 7); } }
    for (let i = 0, n = 1 + Math.floor(rand() * 2.6); i < n; i++) { const p = place(); if (p) unit(s, p, h, 34 + rand() * 18, rand() < 0.45); }
    if (rand() < 0.45) { const p = place(); if (p) { const f = block(-p.y, 0, 92, 58), m0 = mid(f), ps = f.map((q) => ({ x: q.x - m0.x + p.x, y: q.y - m0.y + p.y })), lit = rand() < 0.5; box(s, grow(ps, 4), h, h + 11, rgb(0x4a4e50), 0.6, 0.3); const g = lit ? rgb(pick([0xffb566, 0xffd49a, 0xbfe0ff])) : rgb(0x0a0d11); lid(m.solid, s, ps, h + 11.6, g); on(m.solid, s).info.splice(-16, 16, ...Array.from({ length: 4 }, () => [0.08, 0, lit ? 0.85 : 0, 0]).flat()); for (let k = 1; k < 5; k++) { const a = lerp(ps[0], ps[3], k / 5), b = lerp(ps[1], ps[2], k / 5); bar(s, v(a, h + 12.5), v(b, h + 12.5), 2.6, dark); } bar(s, v(lerp(ps[0], ps[1], 0.5), h + 12.5), v(lerp(ps[3], ps[2], 0.5), h + 12.5), 2.6, dark); } }
    if (h > 230 && rand() < 0.3) { const p = place(); if (p) { drum(s, p, 38, h + 26, h + 104, rgb(0x5b3f2c), 0.85, 0, 24); for (const k of [30, 58, 88]) for (const r of [ring(p, 38.8, 18)]) r.forEach((a, i) => bar(s, v(a, h + k), v(r[(i + 1) % 18], h + k), 1.6, dark)); for (const q of ring(p, 28, 4)) bar(s, v(q, h), v(q, h + 26), 5, dark); } }
    for (let i = 0; i < 3; i++) { const p = spot((rand() - 0.5) * 1.5, (rand() - 0.5) * 1.6); drum(s, p, 3 + rand() * 4, h, h + 14 + rand() * 12, steel, 0.4, 0.6); if (i === 0 && rand() < 0.22) puffs.push({ at: new T.Vector3(p.x, h + 24, p.y), s, kind: 'steam' }); }
    if (rand() < 0.5) { const a = spot(-0.82, -0.7 + rand() * 0.5), b = spot(0.75, -0.7 + rand() * 0.9), c = { x: b.x, y: a.y }; bar(s, v(a, h + 6), v(c, h + 6), 6, steel, 0.35, 0.8); bar(s, v(c, h + 6), v(b, h + 6), 6, steel, 0.35, 0.8); }
  };
  const building = (s: number, off: number, len: number, wide: number, h: number, front: boolean) => {
    const ps = block(s, off, len, wide), brick = rand() < 0.62, tint = rgb(pick(brick ? BRICK : STONE)), seed = rand(), kind = front && !brick ? 1 : brick ? 0 : 1;
    sides(m.wall, s, ps, KERB, KERB + h, tint, (l) => [l, h, seed, kind]);
    const top = KERB + h, up = 12 + rand() * 12;
    // Cornice, parapet and roof.
    const c = grow(ps, 5); sides(m.concrete, s, c, top - 12, top - 4, rgb(0xcfc8ba), () => [0, 0, 0, 0]); lid(m.concrete, s, c, top - 4, rgb(0xcfc8ba)); sides(m.wall, s, ps, top, top + up, tint, () => [1, 1, seed, brick ? 0 : 1].map((k, i) => (i === 0 ? -1 : k)) as Info);
    lid(m.roof, s, grow(ps, -8), top, rgb(pick(FELT)), seed, rand() < 0.6 ? 0 : 1); parapet(s, ps, top, up, 8, tint, brick); furnish(s, off, len - 40, wide - 40, top, tint);
    if (front && rand() < 0.7) { // awning over the shop door
      const k = off < 0 ? 1 : -1, w = 70 + rand() * 60, o = off + k * (wide / 2), a = s + (rand() - 0.5) * (len - w - 20), cloth = rgb(pick([0x7d1f1c, 0x1f4a3a, 0x23304f, 0x8a6a2c])), i: Info = [0.85, 0, 0, 0], n = 6;
      for (let j = 0; j < n; j++) { const s0 = a - w / 2 + (w * j) / n, s1 = s0 + w / n; on(m.solid, s).quad([v(at(s0, o), 92), v(at(s1, o), 92), v(at(s1, o + k * 34), 74), v(at(s0, o + k * 34), 74)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0], j % 2 ? cloth : rgb(0xcfc6b2), i); }
    }
  };
  const FIR = 3, tree = (s: number, off: number, r: number, fir = false, base = KERB) => {
    const o = at(s, off), c = fir ? rgb(pick([0x9fb08e, 0x8aa182, 0xb0b893])) : rgb(pick([0xffffff, 0xffe2a8, 0xffc070, 0xe8d0a0, 0xd8e8c0])).lerp(rgb(0xff8a3a), rand() * 0.35);
    trees.push({ s, x: o.x, z: o.y, r: r * (fir ? 1 : 1.3), tall: fir ? r * 3.6 : 150 + r * 1.7, row: fir ? FIR : Math.floor(rand() * 3), yaw: rand() * 6.28, colour: c, base });
    drum(s, o, fir ? 5 : 4.5, base - 2, base + 110, rgb(0x2a2019), 0.95);
  };

  const signs = stops.filter((q) => q.side !== 0);
  for (const q of signs) {
    const off = roofAt(q.side), ps = block(q.s, off, ROOF.len, ROOF.wide), h = ROOF.high;
    if (q.kind === 'quote') { gable(q.s, block(q.s, off, ROOF.len - 24, ROOF.wide - 8), h - 34, h + 10, m.barn, rgb(0xd8786a), m.barn, rgb(0xc0675c), 10); continue; }
    const tint = rgb(pick(BRICK)); sides(m.wall, q.s, ps, KERB, h, tint, (l) => [l, h - KERB, rand(), 1]);
    lid(m.roof, q.s, grow(ps, -8), h, rgb(q.kind === 'track' ? 0x8da0ff : q.kind === 'intro' ? 0xc79ad0 : 0x9fb2e6), rand(), 2); parapet(q.s, ps, h, 13, 8, tint, false);
    // A warm strip light along the inside of the roof edge.
    const g = grow(ps, -11); g.forEach((p, i) => bar(q.s, v(p, h + 8), v(g[(i + 1) % 4], h + 8), 2.2, rgb(0xffa55a), 0.5, 0, 3.2));
  }

  // --- Depot: walls and roof beams, open to the sky so you can see the work.
  {
    const s = (DEPOT.from + DEPOT.to) / 2, ps = block(s, -500, DEPOT.to - DEPOT.from, 400), inn = grow(ps, -10);
    lid(m.concrete, s, ps, KERB + 0.6, rgb(0xffffff));
    for (const [i, j] of [[0, 1], [2, 3], [3, 0]]) { const c = [ps[i], ps[j], inn[j], inn[i]], w = rgb(0xc9c3b6), e = mid(ps); on(m.wall, s).quad([v(ps[i], KERB), v(ps[j], KERB), v(ps[j], 125), v(ps[i], 125)], [[0, 0], [gap(ps[i], ps[j]), 0], [gap(ps[i], ps[j]), 120], [0, 120]], [ps[i].x + ps[j].x - 2 * e.x, 0, ps[i].y + ps[j].y - 2 * e.y], w, [-1, 1, 0.3, 0]); on(m.concrete, s).quad([v(inn[i], KERB), v(inn[j], KERB), v(inn[j], 125), v(inn[i], 125)], [[0, 0], [gap(inn[i], inn[j]), 0], [gap(inn[i], inn[j]), 120], [0, 120]], [2 * e.x - ps[i].x - ps[j].x, 0, 2 * e.y - ps[i].y - ps[j].y], w); on(m.solid, s).quad(c.map((p) => v(p, 126)), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0], steel, [0.5, 0.4, 0, 0]); }
    for (let k = DEPOT.from + 4; k <= DEPOT.to; k += 112) { const a = at(k, -696), b = at(k, -306); bar(s, v(a, 168), v(b, 168), 7, rgb(0x39424a)); bar(s, v(a, 150), v(b, 150), 4, rgb(0x39424a)); for (let i = 0; i < 12; i++) bar(s, v(lerp(a, b, i / 12), i % 2 ? 168 : 150), v(lerp(a, b, (i + 1) / 12), i % 2 ? 150 : 168), 2.6, rgb(0x39424a)); bar(s, v(b, KERB), v(b, 170), 9, rgb(0x39424a)); }
    for (const d of BAYS) {
      for (const e of [-66, 66]) sheet(line, d + e - 3, d + e + 3, -520, -300, KERB + 1, { tint: yellow, unit: true, info: [220, 36, 0, 0] });
      const a = [at(d - 23, -694), at(d + 23, -694), at(d + 23, -503), at(d - 23, -503)];
      on(m.belt, d).quad(a.map((p) => v(p, 32)), [[0, 0], [46, 0], [46, 191], [0, 191]], [0, 1, 0]);
      for (const e of [-25, 25]) { bar(d, v(at(d + e, -695), 32), v(at(d + e, -502), 32), 6, rgb(0xd8901f), 0.45, 0.2); for (const x of [-680, -600, -515]) bar(d, v(at(d + e, x), KERB), v(at(d + e, x), 30), 5, dark); }
      cars.van.push(still(d, -400, 0, WHITE, -Math.PI / 2));
      for (let i = 0; i < 3; i++) crate(d + (rand() - 0.5) * 60 + (i - 1) * 8, -680 + rand() * 20 + (rand() < 0.5 ? 0 : 160), 0.8);
    }
    for (const k of [s - 150, s + 150]) { const o = at(k, -500); glows.push({ at: new T.Vector3(o.x, 330, o.y), colour: rgb(0xffd6a0), power: 0.42, angle: 1.0, s: k }); }
    for (const [k, o] of [[4145, -655], [4160, -625], [4350, -660], [4368, -640], [3950, -640], [4550, -650]]) { const p = block(k, o, 44, 44); box(k, p, KERB, KERB + 5, rgb(0x8a6a45), 0.9); crate(k, o, 1.5); if (rand() < 0.7) crate(k + 3, o + 3, 1.1, KERB + 38); }
  }
  function still(s: number, off: number, h: number, colour: T.Color, turn = 0): Still { const o = at(s, off); return { s, colour, matrix: new T.Matrix4().makeRotationY(-o.a + turn).setPosition(o.x, h, o.y) }; }
  function crate(s: number, off: number, k: number, h = KERB) { const o = at(s, off), r = rand() * 0.5 - 0.25, c = Math.cos(r), n = Math.sin(r), w = 15 * k, d = 12 * k, ps = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => ({ x: o.x + i * w * c - j * d * n, y: o.y + i * w * n + j * d * c })), t = rgb(0xffffff).multiplyScalar(0.8 + rand() * 0.4), e = mid(ps); ps.forEach((p, i) => { const q = ps[(i + 1) % 4]; on(m.box, s).quad([v(p, h), v(q, h), v(q, h + 20 * k), v(p, h + 20 * k)], [[0, 0], [1, 0], [1, 1], [0, 1]], [p.x + q.x - 2 * e.x, 0, p.y + q.y - 2 * e.y], t); }); on(m.box, s).quad(ps.map((p) => v(p, h + 20 * k)), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0], t); }

  // --- The last stop.
  {
    const s = HOUSE, siding = rgb(0xe9e2d2); gable(s, block(s, 470, 250, 220), 98, 168, m.shingle, rgb(0xb9c4d2), m.concrete, siding, 14);
    gable(s, block(s - 40, 350, 92, 60), 74, 100, m.shingle, rgb(0xb9c4d2), m.concrete, siding, 6);
    const c = at(s + 66, 420); box(s, block(s + 66, 420, 30, 30), 120, 196, rgb(0x6b3a30), 0.9); box(s, block(s + 66, 420, 36, 36), 190, 197, rgb(0x8f8a80), 0.8); puffs.push({ at: new T.Vector3(c.x, 202, c.y), s, kind: 'smoke' });
    sheet(m.walk, s - 62, s - 18, ROAD + 2, 300, KERB + 0.8, { tint: rgb(0xe6dfd0) }); box(s, block(s - 40, 304, 58, 28), KERB, KERB + 9, rgb(0x9a917f), 0.9); crate(s - 40, 303, 1.15, KERB + 9);
    sheet(m.land, s - 250, s - 150, ROAD, 640, KERB + 0.5); cars.truck.push(still(s - 196, 470, KERB, rgb(0x1f3b57), Math.PI / 2)); cars.sedan.push(still(s - 190, 660, KERB, rgb(0xb9b6ac), Math.PI / 2));
    gable(s, block(s + 300, 560, 170, 190), 84, 128, m.barn, rgb(0xcfcfcf), m.barn, rgb(0xc4574a), 10);
    const w = at(s - 20, 306); glows.push({ at: new T.Vector3(w.x - 8, 92, w.y), colour: rgb(0xffb060), power: 0.06, angle: 1.2, s });
    for (const [a, b] of [[250, 690], [-70, 640], [110, 660], [-330, 330], [-350, 600]]) tree(s + a, b, 62 + rand() * 24);
  }

  // --- Fill both sides of the road, dense at first and thinning out.
  const taken = (s: number, half: number, side: number, row: number) => (row < 2 && signs.some((q) => q.side === side && Math.abs(q.s - s) < half + ROOF.len / 2 + 14)) || (side < 0 && row < 2 && s + half > DEPOT.from - 14 && s - half < DEPOT.to + 14);
  for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
    let s = -700 - rand() * 200;
    while (s < CITY) {
      const len = 230 + rand() * 240, c = s + len / 2, edge = ROAD + WALK + 8 + row * 345, thin = ramp(8200, CITY, c);
      if (nearCrossing(c, len / 2) || taken(c, len / 2, side, row)) { s += 40; continue; }
      if (rand() > thin * 0.95 && c + len / 2 < TOWN) { const wide = 240 + rand() * 80, tall = (row === 0 ? 135 + rand() * 190 : 190 + rand() * 260) * (1 - thin * 0.55); building(c, side * (edge + wide / 2), len, wide, tall, row === 0); }
      else for (let i = 0; i < 2; i++) tree(c + (rand() - 0.5) * len, side * (edge + 60 + rand() * 180), 60 + rand() * 40, thin > 0.5 && rand() < 0.7);
      s += len + (rand() < 0.3 ? 84 : 12);
    }
  }
  for (let s = -500; s < TOWN - 100; s += 200 + rand() * 170) { const side = rand() < 0.5 ? -1 : 1; if (!nearCrossing(s, 40)) { const o = side * (ROAD + WALK * 0.55); tree(s, o, 44 + rand() * 16); const g = block(s, o, 34, 34); box(s, g, KERB, KERB + 1, rgb(0x1c1511), 1); } }
  for (let s = TOWN + 60; s < LENGTH + 1300; s += 46 + rand() * 80) {
    const side = rand() < 0.5 ? -1 : 1, off = ROAD + 110 + rand() * rand() * 1100;
    if (stops.some((q) => q.side === side && Math.abs(q.s - s) < 330 && off < 820) || (side > 0 && s > LENGTH - 260 && s < LENGTH + 760 && off < 900) || (off > 430 && off < 1300 && rand() < 0.75)) continue;
    const copse = 1 + Math.floor(rand() * 3); for (let i = 0; i < copse; i++) tree(s + (rand() - 0.5) * 170, side * (off + rand() * 120), 58 + rand() * 48, rand() < 0.62, 2);
  }
  // Fences, power poles and hay.
  const wood = rgb(0x5a4a3a), wire = rgb(0x15171a);
  for (let s = TOWN + 100; s < LENGTH + 1300; s += 90) for (const k of [-1, 1]) { const off = k * 405; if (stops.some((q) => q.side === k && Math.abs(q.s - s) < 300) || (k > 0 && s > HOUSE - 330 && s < HOUSE + 460)) continue; const a = at(s, off), b = at(s + 90, off); bar(s, v(a, 0), v(a, 40), 5, wood, 0.95, 0); for (const h of [18, 34]) bar(s, v(a, h), v(b, h), 1.6, wood, 0.95, 0); }
  for (let s = TOWN + 260; s < LENGTH + 1300; s += 640) { const p = at(s, -352), arm = [at(s, -384), at(s, -320)], arm2 = [at(s + 640, -384), at(s + 640, -320)]; bar(s, v(p, 0), v(p, 300), 9, wood, 0.95, 0); bar(s, v(arm[0], 284), v(arm[1], 284), 6, wood, 0.95, 0); arm.forEach((a, i) => { for (let j = 0; j < 8; j++) { const y = (t: number) => 288 - 26 * (1 - (2 * t - 1) ** 2); bar(s + j * 80, v(lerp(a, arm2[i], j / 8), y(j / 8)), v(lerp(a, arm2[i], (j + 1) / 8), y((j + 1) / 8)), 1.3, wire, 0.6, 0.2); } }); }
  for (const [s, off] of [[13120, 560], [13190, 690], [13460, 610], [14300, -560], [14380, -700], [14620, -590], [14100, -760]] as const) { const o = at(s, off), r = 24, n = 16, a = rand() * 3, d = { x: Math.cos(a) * 21, y: Math.sin(a) * 21 }, e = { x: -Math.sin(a), y: Math.cos(a) }; for (let i = 0; i < n; i++) { const f = (k: number) => { const t = (k / n) * 6.2832; return { p: { x: o.x + e.x * Math.cos(t) * r, y: o.y + e.y * Math.cos(t) * r }, h: r + Math.sin(t) * r }; }, g = f(i), j = f(i + 1), w = (q: { p: P; h: number }, k: number): V3 => [q.p.x + d.x * k, q.h, q.p.y + d.y * k]; on(m.solid, s).quad([w(g, -1), w(j, -1), w(j, 1), w(g, 1)], [[0, 0], [1, 0], [1, 1], [0, 1]], [g.p.x - o.x, g.h - r, g.p.y - o.y], rgb(0xb08a4a), [0.95, 0, 0, 0]); } }

  // --- Street furniture.
  let flip = 1;
  const post = rgb(0x1b2023);
  for (let s = 60; s < 11400; s += 470) {
    const p = at(s, flip * (ROAD + 13)), q = at(s, flip * (ROAD - 78)), h = 196; drum(s, p, 6, 0, 20, post, 0.5, 0.5); bar(s, v(p, 8), v(p, h - 14), 5.5, post); bar(s, v(p, h - 15), v(lerp(p, q, 0.35), h), 4, post); bar(s, v(lerp(p, q, 0.35), h), v(q, h + 1), 4, post);
    const e = lerp(p, q, 1.18); bar(s, v(lerp(p, q, 0.94), h), v(e, h), 11, rgb(0x3b4146), 0.4, 0.6); bar(s, v(lerp(p, q, 0.98), h - 5), v(lerp(p, q, 1.15), h - 5), 8, rgb(0xffc98a), 0.5, 0, 9);
    lamps.push({ foot: new T.Vector3(p.x, 0, p.y), head: new T.Vector3(q.x, h - 6, q.y), s }); flip = -flip;
  }
  for (const q of stops.filter((k) => k.side === 0)) {
    const h = GANTRY - 16, s = q.s + 105, a = at(s, -ROAD - 26), b = at(s, ROAD + 26); for (const e of [a, b]) { bar(s, v(e, 0), v(e, h + 14), 11, steel); drum(s, e, 13, 0, 9, rgb(0x9a978f), 0.9); }
    for (const [dh, w] of [[0, 6], [26, 6]]) bar(s, v(a, h - dh), v(b, h - dh), w, steel); for (let i = 0; i < 14; i++) bar(s, v(lerp(a, b, i / 14), h - (i % 2) * 26), v(lerp(a, b, (i + 1) / 14), h - ((i + 1) % 2) * 26), 3, steel);
    const o = at(q.s - 90, 0); glows.push({ at: new T.Vector3(o.x, 330, o.y), colour: rgb(0xfff0d8), power: 0.3, angle: 0.8, s: q.s });
  }
  for (const c of CROSSINGS) for (const k of [-1, 1]) {
    const s = c + k * (CROSS + 16), p = at(s, k * (ROAD + 18)), q = at(s, k * 92); bar(s, v(p, 0), v(p, 178), 7, post); bar(s, v(p, 176), v(q, 182), 5, post);
    for (const t of [0.55, 0.97]) { const e = lerp(p, q, t); box(s, grow(block(-e.y, 0, 9, 16).map((r, _, a) => { const o = mid(a); return { x: r.x - o.x + e.x, y: r.y - o.y + e.y }; }), 0), 150, 186, rgb(0x0b0c0d), 0.5); drum(s, { x: e.x, y: e.y + 8 }, 4.6, 152, 160, rgb(0x2bff9a), 0.4, 0, 0, 5); }
  }
  for (let s = 300; s < 9200; s += 310 + rand() * 260) { if (nearCrossing(s, 40)) continue; const off = (rand() < 0.5 ? -1 : 1) * (40 + rand() * 20) + 78 * (rand() < 0.5 ? -1 : 1), o = at(s, off); if (busy(s) || busy(s + 60)) continue; const r = ring(o, 11, 22); r.forEach((p, i) => on(m.solid, s, true).quad([v(p, 0.5), v(r[(i + 1) % 22], 0.5), v(o, 0.7), v(o, 0.7)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0], rgb(i % 2 ? 0x2b2826 : 0x1d1b1a), [0.45, 0.7, 0, 0])); if (rand() < 0.42) puffs.push({ at: new T.Vector3(o.x, 4, o.y), s, kind: 'steam' }); }
  for (let s = 200; s < TOWN - 200; s += 260 + rand() * 320) { if (nearCrossing(s, 40)) continue; const k = rand() < 0.5 ? -1 : 1, o = at(s, k * (ROAD + 14)); if (rand() < 0.45) { drum(s, o, 4.5, KERB, KERB + 20, rgb(0xa3221a), 0.45, 0, 5); drum(s, o, 6, KERB, KERB + 4, rgb(0xa3221a), 0.45); } else { drum(s, o, 9, KERB, KERB + 30, rgb(0x20302a), 0.5, 0.3); drum(s, o, 6.5, KERB + 28, KERB + 30.5, rgb(0x040404), 0.9); } }

  // --- Parked cars.
  const PAINT = [0x8e1a14, 0x1f4674, 0xd8d4c8, 0x1c2025, 0xa8651f, 0x2a574b, 0x858c93, 0xeceae4, 0x45494f];
  for (let s = -480; s < TOWN - 300; s += 206 + (rand() < 0.35 ? 170 : 0)) for (const side of [-1, 1]) {
    if (rand() < 0.36 || paint.some((q) => Math.abs(s - q.s + 90) < 340) || (s > RIVER[0] - 110 && s < RIVER[1] + 110) || CROSSINGS.some((c) => Math.abs(c - s) < CROSS + 130)) continue;
    cars[pick<Kind>(['sedan', 'sedan', 'suv', 'suv', 'truck'])].push(still(s + rand() * 20, side * (ROAD - 38 + rand() * 4), 0, rgb(pick(PAINT)), (side < 0 ? Math.PI : 0) + (rand() - 0.5) * 0.03));
  }

  for (const { mat, pile, flat } of piles.values()) { const k = new T.Mesh(pile.geometry(), mat); k.receiveShadow = true; k.castShadow = !flat && mat !== m.river; k.matrixAutoUpdate = false; k.renderOrder = mat === m.land ? 2 : mat === m.road ? 1 : 0; root.add(k); }
  return { root, lamps, glows, puffs, trees, fans, cars, still, PAINT, lean };
};
export type Town = ReturnType<typeof buildTown>;

/** Loading bays inside the depot. */
export const BAYS = [4040, 4250, 4460];
