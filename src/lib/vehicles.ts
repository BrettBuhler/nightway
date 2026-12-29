// Vehicles, built as smooth lofted bodies. Front points to -z. One unit is about 2.8 cm.
import * as T from 'three';
import type { Materials } from './materials';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type Keys = [number, number][];
const along = (k: Keys, v: number) => { for (let i = 1; i < k.length; i++) if (v <= k[i][0]) return mix(k[i - 1][1], k[i][1], step(k[i - 1][0], k[i][0], v)); return k[k.length - 1][1]; };

export type Spec = {
  long: number; wide: number;
  /** Height of the top and of the window line, from nose (0) to tail (1). */
  top: Keys; belt: Keys;
  /** Width of the roof compared with the body. */
  roof: Keys;
  corner: number; bed?: [number, number];
  draw: (d: Draw) => void;
};

/** Share of the cross-section that is roof, then side glass, then door. */
const ROOF = 0.46, GLASS = 0.66;
const TW = 1024, TH = 2048;

class Draw {
  colour = Object.assign(document.createElement('canvas'), { width: TW, height: TH }).getContext('2d')!;
  info = Object.assign(document.createElement('canvas'), { width: TW, height: TH }).getContext('2d')!;
  constructor() {
    this.colour.fillStyle = '#fff'; this.colour.fillRect(0, 0, TW, TH);
    this.info.fillStyle = 'rgb(82,255,128)'; this.info.fillRect(0, 0, TW, TH);
  }
  /** a: -1 to 1 across the unrolled body. v: 0 nose to 1 tail. */
  shape(points: [number, number][], colour: string, rough: number, tint = 0, height = 128, soft = 0) {
    for (const [c, fill] of [[this.colour, colour], [this.info, `rgb(${rough * 255},${tint * 255},${height})`]] as const) {
      c.save(); if (soft) c.filter = `blur(${soft}px)`;
      c.fillStyle = fill; c.lineJoin = 'round'; c.beginPath();
      points.forEach(([a, v], i) => c[i ? 'lineTo' : 'moveTo']((a * 0.5 + 0.5) * TW, v * TH)); c.closePath(); c.fill();
      c.lineWidth = 9; c.strokeStyle = fill; c.stroke(); c.restore();
    }
  }
  both(points: [number, number][], ...rest: [string, number, number?, number?, number?]) { this.shape(points, ...rest); this.shape(points.map(([a, v]) => [-a, v]), ...rest); }
  /** A gap between panels: dark and sunken. */
  seam(points: [number, number][], both = true, width = 4) {
    for (const k of both ? [1, -1] : [1]) for (const [c, stroke] of [[this.colour, '#0008'], [this.info, 'rgb(120,120,40)']] as const) {
      c.strokeStyle = stroke; c.lineWidth = width; c.lineJoin = 'round'; c.beginPath();
      points.forEach(([a, v], i) => c[i ? 'lineTo' : 'moveTo']((a * k * 0.5 + 0.5) * TW, v * TH)); c.stroke();
    }
  }
  rib(a: number, v0: number, v1: number, w = 9) {
    const c = this.info; c.save(); c.filter = 'blur(2.5px)'; c.strokeStyle = 'rgb(82,255,235)'; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo((a * 0.5 + 0.5) * TW, v0 * TH); c.lineTo((a * 0.5 + 0.5) * TW, v1 * TH); c.stroke(); c.restore();
  }
}

const loft = (s: Spec, A = 44, V = 92) => {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= V; j++) {
    const t = j / V, v = mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.75), z = (v - 0.5) * s.long;
    const plan = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), s.corner)), 1 / 3.2), w = (s.wide / 2) * mix(0.72, 1, plan);
    const nose = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 26)), 1 / 2.4);
    const top = along(s.top, v) * mix(0.62, 1, nose), belt = Math.min(top - 1.5, along(s.belt, v) * mix(0.62, 1, nose)), rw = w * along(s.roof, v);
    const inBed = s.bed ? step(s.bed[0], s.bed[0] + 0.006, v) * (1 - step(s.bed[1] - 0.006, s.bed[1], v)) : 0;
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * 2 - 1, k = Math.abs(a), side = Math.sign(a);
      let x: number, y: number;
      if (k <= ROOF) {
        const r = k / ROOF; x = r * rw; y = top - Math.pow(r, 4.5) * 3.2 - r * r * 1.1;
        if (inBed) y = mix(y, 21, inBed * (1 - step(0.87, 0.9, r)));
      } else if (k <= GLASS) {
        const r = (k - ROOF) / (GLASS - ROOF), drop = top - 4.3; x = mix(rw, w * 0.965, Math.pow(r, 0.9)) + Math.sin(r * Math.PI) * 0.9; y = mix(drop, Math.min(drop, belt), r);
      } else {
        const r = (k - GLASS) / (1 - GLASS); x = w * (0.965 + 0.035 * Math.sin(Math.min(1, r * 1.7) * Math.PI * 0.5) - 0.05 * Math.pow(r, 5)); y = mix(Math.min(top - 4.3, belt), 8, r);
      }
      pos.push(x * side, y, z); uv.push(a * 0.5 + 0.5, 1 - v);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < A; i++) { const p = j * (A + 1) + i, q = p + A + 1; index.push(p, q, p + 1, p + 1, q, q + 1); }
  // Close both ends.
  for (const [row, flip] of [[0, false], [V, true]] as const) for (let i = 0; i < A / 2; i++) { const a = row * (A + 1) + i, b = a + 1, c = row * (A + 1) + A - i, d = c - 1; if (flip) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  const n = pos.length / 3;
  g.setAttribute('aInfo', new T.Float32BufferAttribute(new Float32Array(n * 4).fill(1), 4)); g.setAttribute('aTint', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
};

const GLASS_C = '#07090c', TRIM = '#101215';
const windows = (d: Draw, screen: [number, number], back: [number, number], doors: number[], w = 0.95) => {
  // Windscreen and rear glass run across the roof zone. Side glass sits below the roof edge.
  const r = ROOF * w;
  d.shape([[-r * 1.02, screen[0]], [r * 1.02, screen[0]], [r * 0.93, screen[1]], [-r * 0.93, screen[1]]], GLASS_C, 0.05, 0, 118);
  d.shape([[-r * 0.92, back[0]], [r * 0.92, back[0]], [r, back[1]], [-r, back[1]]], GLASS_C, 0.05, 0, 118);
  const a = ROOF + 0.025, b = GLASS - 0.012;
  for (let i = 0; i < doors.length - 1; i++) d.both([[a, doors[i] + (i ? 0.007 : 0.045)], [a, doors[i + 1] - 0.007], [b, doors[i + 1] - 0.007], [b, doors[i] + 0.007]], GLASS_C, 0.05, 0, 118);
};
const lights = (d: Draw, tail = 0.985) => {
  d.both([[0.3, 0.012], [0.62, 0.02], [0.62, 0.05], [0.36, 0.034]], '#c9d2d8', 0.12, 0, 120);
  d.both([[0.34, tail], [0.64, tail - 0.012], [0.64, tail - 0.05], [0.56, tail - 0.03]], '#4a0508', 0.15, 0, 120);
};

const VAN: Spec = {
  long: 206, wide: 74, corner: 9,
  top: [[0, 34], [0.03, 41], [0.115, 48], [0.265, 92], [0.4, 95], [0.97, 94], [1, 90]],
  belt: [[0, 30], [0.115, 45], [0.2, 52], [1, 52]], roof: [[0, 0.86], [0.12, 0.88], [0.27, 0.9], [1, 0.925]],
  draw(d) {
    const r = ROOF;
    d.shape([[-r * 0.99, 0.112], [r * 0.99, 0.112], [r * 0.9, 0.262], [-r * 0.9, 0.262]], GLASS_C, 0.05, 0, 116);
    d.shape([[-r * 0.96, 0.098], [r * 0.96, 0.098], [r * 0.96, 0.113], [-r * 0.96, 0.113]], TRIM, 0.6, 0, 110);
    d.both([[ROOF + 0.03, 0.225], [ROOF + 0.03, 0.335], [GLASS - 0.01, 0.335], [GLASS - 0.01, 0.17]], GLASS_C, 0.05, 0, 118);
    d.seam([[0, 0.02], [0, 0.09]], false, 2); d.seam([[0.02, 0.03], [r * 0.9, 0.05], [r * 0.96, 0.098]]); d.seam([[ROOF + 0.02, 0.345], [1, 0.345]]); d.seam([[ROOF + 0.02, 0.6], [1, 0.6]]); d.seam([[ROOF + 0.02, 0.97], [1, 0.97]]);
    d.seam([[r * 0.88, 0.275], [r * 0.88, 0.985]], true, 5); d.seam([[-r * 0.9, 0.27], [r * 0.9, 0.27]], false, 4);
    for (let i = -3; i <= 3; i++) if (i) { d.rib(i * 0.105, 0.3, 0.5, 10); d.rib(i * 0.105, 0.77, 0.965, 10); }
    // Roof badge.
    const x = TW / 2, y = 0.635 * TH, ry = 0.108 * TH, rx = ry * (206 / TH) / ((74 * 0.915) / 2 / (ROOF * 0.5 * TW));
    for (const [c, a, b] of [[d.colour, '#101b45', '#ffa42e'], [d.info, 'rgb(80,0,128)', 'rgb(80,0,128)']] as const) {
      c.fillStyle = a; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); c.fillStyle = b; c.beginPath(); c.ellipse(x, y, rx * 0.7, ry * 0.7, 0, 0, 7); c.fill(); c.fillStyle = a; c.beginPath(); c.ellipse(x + rx * 0.33, y - ry * 0.24, rx * 0.62, ry * 0.62, 0, 0, 7); c.fill();
    }
    d.both([[0.32, 0.01], [0.62, 0.018], [0.62, 0.052], [0.4, 0.035]], '#c9d2d8', 0.12, 0, 120);
    d.both([[0.6, 0.985], [0.82, 0.985], [0.82, 0.965], [0.6, 0.965]], '#4a0508', 0.15, 0, 120);
  },
};
const SEDAN: Spec = {
  long: 168, wide: 65, corner: 5,
  top: [[0, 23], [0.05, 27], [0.27, 34], [0.44, 50], [0.62, 51], [0.83, 37], [0.97, 35], [1, 31]],
  belt: [[0, 20], [0.05, 24], [0.27, 32], [0.5, 34], [0.85, 35], [1, 28]], roof: [[0, 0.8], [0.27, 0.88], [0.45, 0.76], [0.64, 0.75], [0.83, 0.86], [1, 0.8]],
  draw(d) { windows(d, [0.275, 0.425], [0.65, 0.805], [0.31, 0.535, 0.75]); d.seam([[0.05, 0.05], [0.4, 0.07], [0.435, 0.262]]); d.seam([[0, 0.262], [0.44, 0.262]]); d.seam([[0, 0.822], [0.42, 0.822], [0.4, 0.96]]); d.seam([[ROOF, 0.535], [0.96, 0.535]]); d.seam([[GLASS, 0.33], [0.96, 0.33]]); d.seam([[GLASS, 0.745], [0.96, 0.72]]); lights(d); },
};
const SUV: Spec = {
  long: 172, wide: 70, corner: 6,
  top: [[0, 29], [0.04, 35], [0.24, 41], [0.37, 61], [0.6, 63], [0.9, 60], [0.985, 46], [1, 40]],
  belt: [[0, 26], [0.24, 38], [0.5, 40], [1, 41]], roof: [[0, 0.84], [0.24, 0.9], [0.38, 0.82], [0.9, 0.8], [1, 0.84]],
  draw(d) { windows(d, [0.245, 0.36], [0.905, 0.97], [0.275, 0.5, 0.7, 0.88]); d.shape([[-0.26, 0.42], [0.26, 0.42], [0.26, 0.56], [-0.26, 0.56]], GLASS_C, 0.05, 0, 122); d.rib(0.4, 0.4, 0.88, 14); d.rib(-0.4, 0.4, 0.88, 14); d.seam([[0, 0.236], [0.44, 0.236], [0.42, 0.06], [0.1, 0.045]]); d.seam([[ROOF, 0.5], [0.96, 0.5]]); d.seam([[GLASS, 0.29], [0.96, 0.29]]); lights(d); },
};
const TRUCK: Spec = {
  long: 206, wide: 73, corner: 9, bed: [0.625, 0.972],
  top: [[0, 33], [0.03, 40], [0.235, 44], [0.32, 66], [0.55, 67], [0.605, 46], [0.63, 45], [1, 45]],
  belt: [[0, 30], [0.235, 41], [0.6, 43], [1, 41]], roof: [[0, 0.86], [0.235, 0.9], [0.33, 0.8], [0.55, 0.8], [0.62, 0.92], [1, 0.92]],
  draw(d) { windows(d, [0.24, 0.312], [0.562, 0.598], [0.265, 0.41, 0.55]); d.shape([[-0.4, 0.628], [0.4, 0.628], [0.4, 0.97], [-0.4, 0.97]], '#17181a', 0.85, 0, 110); for (let i = -4; i <= 4; i++) d.rib(i * 0.085, 0.64, 0.96, 12); d.seam([[0, 0.228], [0.44, 0.228], [0.42, 0.05], [0.1, 0.04]]); d.seam([[ROOF, 0.41], [0.96, 0.41]]); d.seam([[GLASS, 0.61], [0.96, 0.61]]); d.rib(0.2, 0.06, 0.2, 40); d.rib(-0.2, 0.06, 0.2, 40); lights(d, 0.99); },
};

/** Boxes and tubes merged into one mesh. Used for mirrors, tyres and lamps. */
const parts = (list: { size: [number, number, number]; at: [number, number, number]; colour: number; rough?: number; glow?: number; round?: boolean; turn?: number }[]) => {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], tint: number[] = [], info: number[] = [];
  for (const p of list) {
    const g = (p.round ? new T.CylinderGeometry(0.5, 0.5, 1, 18).rotateZ(Math.PI / 2) : new T.BoxGeometry(1, 1, 1)).toNonIndexed(); g.scale(...p.size); if (p.turn) g.rotateY(p.turn); g.translate(...p.at);
    const c = new T.Color(p.colour), n = g.attributes.position.count;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    for (let i = 0; i < n; i++) { tint.push(c.r, c.g, c.b); info.push(p.rough ?? 0.5, 0, p.glow ?? 0, 0); }
  }
  const g = new T.BufferGeometry();
  for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aTint', tint, 3], ['aInfo', info, 4]] as const) g.setAttribute(k, new T.Float32BufferAttribute(a, s));
  return g;
};
const trim = (s: Spec, mirrors: number, y: number) => parts([
  ...[-1, 1].flatMap((k) => [0.17, 0.81].map((v) => ({ size: [9, 24, 24] as [number, number, number], at: [k * (s.wide / 2 - 5.2), 12, (v - 0.5) * s.long] as [number, number, number], colour: 0x050506, rough: 0.8, round: true }))),
  ...[-1, 1].map((k) => ({ size: [8, 6, 5] as [number, number, number], at: [k * (s.wide / 2 + 3.4), y, (mirrors - 0.5) * s.long] as [number, number, number], colour: 0x08090b, rough: 0.35, turn: k * -0.2 })),
]);

export const createVehicles = (m: Materials) => {
  const make = (s: Spec, key: string, mirrors: number, y: number) => {
    const d = new Draw(); s.draw(d);
    const [map, info] = [d.colour, d.info].map((c, i) => { const t = new T.CanvasTexture(c.canvas); t.colorSpace = i ? T.NoColorSpace : T.SRGBColorSpace; t.anisotropy = 8; return t; });
    return { spec: s, body: loft(s), /** A rough copy that only casts the shadow. */ shade: loft(s, 14, 26), material: m.car(map, info, key), trim: trim(s, mirrors, y) };
  };
  return { van: make(VAN, 'van', 0.235, 50), sedan: make(SEDAN, 'sedan', 0.34, 34), suv: make(SUV, 'suv', 0.3, 41), truck: make(TRUCK, 'truck', 0.29, 45) };
};
export type Vehicles = ReturnType<typeof createVehicles>;
export type Kind = keyof Vehicles;
