// The drive on phones. The street is a picture made ahead of time (see strip.ts), so each frame only slides it along
// and draws what moves on top: the van, traffic, headlights, rain and snow. It has the same shape as scene.ts, so the page can use either.
import { type Stop } from '../content';
import { stripUrl } from './pictures';
import { GANTRY, LENGTH, SHARP, START, at, centre, lean, scrollLength, zoomFor } from './road';
import { sky } from './sky';
import { CAR, CARS, LEAN, PIECE, PITCH, STRIP } from './strip';
import type { Spots } from './lift';

const name = (i: number) => String(i).padStart(2, '0');
const pieceAt = (s: number) => Math.min(STRIP.pieces - 1, Math.max(0, Math.floor((s - STRIP.from) / PIECE)));
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** For lines.ts: parts to leave out of the drawing. 1 headlights, 2 vehicles, 4 weather, 8 the sharp road. */
export const probe = { skip: 0 };

const files = new Map<string, Promise<Blob>>();
const file = (n: string) => { let f = files.get(n); if (!f) files.set(n, (f = fetch(stripUrl(n)).then((r) => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.blob(); }))); return f; };
/** Which pieces a screen shows when the van is at s. */
const span = (s: number) => { const tall = innerHeight / zoomFor(innerWidth, innerHeight) / LEAN; return [pieceAt(s - tall * 0.3), pieceAt(s + tall * 0.76)]; };
/** Starts the downloads for the opening view, before the page has been built. */
export const startLite = (s: number) => { const [a, b] = span(s); for (let i = a; i <= b; i++) file(name(i)).catch(() => {}); file('cars').catch(() => {}); };

const common = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uZoom, uS, uCam, uTime; uniform sampler2D tSmall;
const float LEAN = ${LEAN.toFixed(6)}, PIECE = ${PIECE.toFixed(4)}, FROM = ${STRIP.from.toFixed(1)}, PIECES = ${STRIP.pieces.toFixed(1)}, ACROSS = ${(STRIP.wide / STRIP.scale).toFixed(3)}, SPARE = ${(STRIP.spare / (STRIP.tall + 2 * STRIP.spare)).toFixed(6)};
float centre(float s) { return smoothstep(900.0, 2600.0, s) * (120.0 * sin(s / 870.0) + 80.0 * sin(s / 2150.0)); }
vec3 small(vec2 p) { return textureLod(tSmall, vec2((p.x - centre(p.y)) / ACROSS + 0.5, 1.0 - (p.y - FROM) / (PIECE * PIECES)), 0.0).rgb; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Darker towards the corners, like the lens in scene.ts.
float shade(vec2 v) { vec2 e = v - 0.5; return pow(1.0 - 0.85 * smoothstep(0.12, 0.62, dot(e, e)), 0.6); }
float corner(vec2 v) { return 0.5 * clamp((length((v - vec2(0.5, 0.45)) / vec2(0.707, 0.778)) - 0.5) / 0.7, 0.0, 1.0); }
const vec3 NAVY = vec3(0.039, 0.063, 0.157);
`;
const ground = [`${common}void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`, `${common}
// Each piece of road is drawn on its own, into its own rows of the screen. Choosing between pieces here, pixel by pixel, drew yellow lines at the joins on some Android phones.
uniform sampler2D tRoad; uniform float uGot, uPiece, uNight, uBrake, uHaze; uniform vec4 uVan; out vec4 o;
void main() {
  float s = uS + (gl_FragCoord.y - 0.5 * uRes.y) / (uZoom * LEAN), x = (gl_FragCoord.x - 0.5 * uRes.x) / uZoom + uCam;
  vec2 q = vec2((x - centre(s)) / ACROSS + 0.5, mix(1.0 - SPARE, SPARE, (s - FROM) / PIECE - uPiece));
  vec3 c = mix(small(vec2(x, s)), textureLod(tRoad, q, 0.0).rgb, uGot);
  c *= c; // to light
  if (uNight > 0.01) {
    vec2 d = vec2(x, s) - uVan.xy; float a = dot(d, uVan.zw) - 98.0, b = dot(d, vec2(uVan.w, -uVan.z));
    if (a > 0.0) {
      float wide = b / (30.0 + 118.0 * smoothstep(0.0, 330.0, a)), pool = smoothstep(0.0, 110.0, a) * (0.35 + 0.65 * exp(-a / 230.0)) * smoothstep(470.0, 250.0, a + 0.004 * b * b) * exp(-wide * wide * 1.6), thin = b / (13.0 + a * 0.2);
      vec3 base = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.35); c += (base * 14.0 / (1.0 + base * 45.0) + 0.05) * pool * uNight * vec3(1.0, 0.9, 0.62) + vec3(1.0, 0.86, 0.6) * exp(-thin * thin) * exp(-a / 95.0) * smoothstep(0.0, 14.0, a) * uHaze;
    }
    vec2 r = vec2(b, a + 236.0) / vec2(66.0, 60.0); c += (min(c, vec3(0.1)) * 0.8 + 0.03) * vec3(1.0, 0.03, 0.05) * exp(-dot(r, r)) * uNight * (1.0 + 4.6 * uBrake);
  }
  vec2 v = gl_FragCoord.xy / uRes; c = sqrt(min(c, 1.0)) * shade(v); c = mix(c, NAVY, corner(v));
  o = vec4(c + (hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) * 0.026, 1.0);
}`];
// Everything that moves. aKind: 0 vehicle, 1 its shadow, 2 light ahead, 3 red light behind, 4 a lamp.
const things = [`${common}
layout(location = 0) in vec4 aPlace; layout(location = 1) in vec4 aLook; layout(location = 2) in vec4 aColour;
uniform vec2 uSun; out vec2 vP; out vec2 vHalf; flat out vec4 vLook; flat out vec4 vColour;
void main() {
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float c = cos(aPlace.z), n = sin(aPlace.z); vLook = aLook; vColour = aColour;
  vHalf = aLook.yz + (aLook.x == 1.0 ? 16.0 + length(uSun) : 0.0); vP = k * vHalf; vec2 p = mat2(c, -n, n, c) * vP;
  if (aLook.x == 0.0) { vec3 g = (small(aPlace.xy) + small(aPlace.xy + vec2(40.0, 0.0)) + small(aPlace.xy - vec2(40.0, 0.0)) + small(aPlace.xy + vec2(0.0, 60.0)) + small(aPlace.xy - vec2(0.0, 60.0))) / 5.0; float l = dot(g, vec3(0.3, 0.6, 0.1)); vColour.rgb *= mix(mix(0.62, 1.45, smoothstep(0.1, 0.42, l)), 1.0, aColour.a); }
  vec2 screen = vec2(aPlace.x - uCam, (aPlace.y - uS) * LEAN) + p; gl_Position = vec4(screen * uZoom * 2.0 / uRes, 0.0, 1.0);
}`, `${common}
uniform sampler2D tCars; uniform vec2 uSun; in vec2 vP; in vec2 vHalf; flat in vec4 vLook; flat in vec4 vColour; out vec4 o;
void main() {
  vec2 v = gl_FragCoord.xy / uRes; float look = vLook.x, cut = shade(v) * (1.0 - corner(v));
  if (look < 0.5) { vec2 q = vP / vec2(${CAR.wide.toFixed(1)}, ${CAR.long.toFixed(1)}) + 0.5; q = vec2((q.x + vLook.w) / ${CARS.length.toFixed(1)}, (1.0 - q.y) * 0.5); vec4 c = mix(textureLod(tCars, q, 0.0), textureLod(tCars, q + vec2(0.0, 0.5), 0.0), vColour.a); o = vec4(c.rgb * vColour.rgb * cut + NAVY * corner(v) * c.a, c.a); }
  else if (look < 1.5) { // pushed along the ground, away from the sun
    vec2 sun = uSun; float far = length(sun), c = cos(vLook.w), n = sin(vLook.w); sun = mat2(c, n, -n, c) * sun; vec2 p = vP; float along = 0.0; if (far > 1.0) { along = clamp(dot(p, sun) / (far * far), 0.0, 1.0); p -= sun * along; }
    vec2 d = abs(p) - (vLook.yz - 12.0); float r = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 10.0, soft = vColour.r + 22.0 * along; float a = vColour.a * (1.0 - 0.35 * along) * smoothstep(soft, -soft, r + soft * 0.4); o = vec4(vec3(0.02, 0.025, 0.05) * a, a); }
  else if (look < 2.5) { float a = vP.y / vHalf.y * 0.5 + 0.5, b = vP.x / vHalf.x / (0.14 + 0.62 * a); o = vec4(vColour.rgb * smoothstep(0.0, 0.07, a) * pow(1.0 - a, 1.7) * exp(-b * b * 2.2) * cut, 0.0); }
  else if (look < 3.5) { vec2 q = vP / vHalf; o = vec4(vColour.rgb * pow(max(0.0, 1.0 - dot(q, q)), 2.0) * cut, 0.0); }
  else { float r = length(vP / vHalf); o = vec4(vColour.rgb * (smoothstep(0.34, 0.2, r) + 0.42 * pow(max(0.0, 1.0 - r), 2.4)) * cut, 0.0); }
}`];
const RAIN = 260, SNOW = 420;
const weather = [`${common}
uniform vec4 uFall; out vec2 vP; out vec4 vC; // x: how much, y: 1 for snow
void main() {
  int id = gl_VertexID / 6, c = gl_VertexID % 6; vec2 k = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0), n = vec2(float(id), 7.0 * uFall.y);
  vec4 h = vec4(hash(n + 0.5), hash(n + 31.7), hash(n + 77.1), hash(n + 113.9)); vec2 area = vec2(uRes.x, uRes.y / LEAN) / uZoom + 40.0; bool snow = uFall.y > 0.5; float t = uTime; vP = k;
  vec2 move = snow ? vec2(-40.0 * t + sin(t * 0.7 + h.w * 40.0) * 26.0, -18.0 * t + cos(t * 0.9 + h.w * 70.0) * 22.0) : vec2(-46.0, -24.0) * t * (1.0 + h.w);
  vec2 depth = vec2(1.0 + 0.25 * h.z), base = vec2(uCam, uS) * depth, p = mod(h.xy * area + move * (snow ? 1.0 : 4.0) - base, area) - area * 0.5; vec3 lit = small(vec2(uCam, uS) + p);
  if (snow) { p += k * (1.3 + h.w * 1.7); vC = vec4(lit * 0.55 + 0.42, 0.85 * min(1.0, uFall.x * 2.0)); if (h.x > uFall.x) p = vec2(9e3); }
  else { vec2 d = normalize(vec2(-0.55, -0.83) + p * 0.0011); p += d * k.y * (4.5 + 4.0 * h.w) + vec2(d.y, -d.x) * k.x * 0.62; vC = vec4((lit * 0.9 + 0.05) * uFall.x * (0.35 + 0.6 * h.w), 0.0); }
  gl_Position = vec4(p * vec2(1.0, LEAN) * uZoom * 2.0 / uRes, 0.0, 1.0);
}`, `${common}
uniform vec4 uFall; in vec2 vP; in vec4 vC; out vec4 o;
void main() { if (uFall.y > 0.5) { float a = smoothstep(1.0, 0.25, length(vP)) * vC.a; o = vec4(vC.rgb * a, a); } else o = vec4(vC.rgb * (1.0 - vP.x * vP.x) * (1.0 - vP.y * vP.y), 0.0); }`];

export const createLite = async (canvas: HTMLCanvasElement, { calm, from }: { calm: boolean; from: number }) => {
  performance.mark('start');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false })!; if (!gl) throw new Error('no WebGL 2');
  const build = ([v, f]: string[]) => {
    const p = gl.createProgram(); for (const [type, code] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p); return p;
  };
  const programs = [ground, things, weather].map(build); // started together, so the phone can prepare them at the same time
  const use = programs.map((p) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'shader');
    const at = new Map<string, WebGLUniformLocation | null>(), u = (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)!; };
    gl.useProgram(p); ['tRoad', 'tSmall', 'tCars'].forEach((n, i) => gl.uniform1i(u(n), i)); return { p, u };
  });
  performance.mark('shaders');
  const texture = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 18, 34, 255])); return t; };
  const fill = (t: WebGLTexture, image: ImageBitmap, format: number = gl.RGB8) => { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, format, format === gl.RGB8 ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, image); image.close(); };
  const bitmap = async (n: string) => createImageBitmap(await file(n), { premultiplyAlpha: 'premultiply' });

  // Four pieces of street stay on the graphics chip. As the van moves, the furthest one is replaced.
  type Slot = { t: WebGLTexture; i: number; since: number; ready: boolean };
  const small = texture(), cars = texture(), slots: Slot[] = Array.from({ length: 4 }, () => ({ t: texture(), i: -1, since: 0, ready: false }));
  let shown = -1, clock = 0, retry = 0, waiting: { slot: Slot; image: ImageBitmap }[] = [];
  const want = (i: number, near: number) => {
    if (i < 0 || i >= STRIP.pieces || clock < retry || slots.some((q) => q.i === i)) return null;
    const slot = slots.reduce((a, b) => (b.i < 0 ? b : a.i < 0 ? a : Math.abs(b.i - near) > Math.abs(a.i - near) ? b : a)); if (slot.i >= 0 && Math.abs(slot.i - near) <= Math.abs(i - near)) return null;
    slot.i = i; slot.ready = false;
    return bitmap(name(i)).then((image) => { if (slot.i === i) waiting.push({ slot, image }); else image.close(); shown = -1; }, () => { if (slot.i === i) slot.i = -1; files.delete(name(i)); retry = clock + 2; }); // no signal: try again in a moment
  };
  /** One upload a frame, so none of them is felt. */
  const settle = (now: number) => { const next = waiting.shift(); if (!next) return; if (next.slot.i < 0) return next.image.close(); fill(next.slot.t, next.image); next.slot.ready = true; next.slot.since = now; };

  const data = new Float32Array(12 * 120), buffer = gl.createBuffer(); let n = 0;
  gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
  const things3 = gl.getParameter(gl.VERTEX_ARRAY_BINDING), none = gl.createVertexArray();
  const add = (x: number, s: number, turn: number, look: number, hw: number, hh: number, extra: number, r: number, g: number, b: number, a: number) => { if (n < 120) data.set([x, s, turn, 0, look, hw, hh, extra, r, g, b, a], 12 * n++); };

  const lanes = Array.from({ length: 22 }, (_, i) => ({ car: [1, 3, 6, 4, 0, 2, 5, 7, 3, 0][i % 10], dir: i % 2 ? 1 : -1, from: (i * 1511 + (i % 3) * 370) % 17000, speed: i % 2 ? 250 + (i % 4) * 14 : 390 + (i % 4) * 16 }))
    .filter((c) => (c.dir > 0 ? c.from - 900 > 1100 || c.from - 900 < -2300 : c.from - 900 < 600 || c.from - 900 > 6000)); // leave the opening headline clear

  let w = 0, h = 0, zoom = 1, dpr = 1, last = from, speed = 0, brake = calm ? 1 : 0, turn = 0, found = 0;
  const resize = () => { shown = -1; w = innerWidth; h = innerHeight; zoom = zoomFor(w, h); dpr = Math.min(devicePixelRatio, 2); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); };
  resize();
  const middle = (s: number) => s + (h * 0.235) / zoom;

  const draw = (p: number, time: number, dt: number) => {
    const s = START + p * (LENGTH - START - 60), sc = middle(s), tall = h / zoom / LEAN; clock += dt;
    const low = pieceAt(sc - tall / 2), high = pieceAt(sc + tall / 2), near = pieceAt(sc);
    for (let i = low; i <= high; i++) want(i, near); want(speed < -40 ? low - 1 : high + 1, near); if (waiting.length) { settle(clock); shown = -1; }
    if (calm && p === shown && found <= 0) return; shown = p;
    const now = sky(p), v = dt > 0 ? (s - last) / dt : 0, slowing = Math.abs(v) < Math.abs(speed) - 4; last = s;
    speed += (v - speed) * Math.min(1, dt * 3.5); brake += ((slowing || Math.abs(v) < 6 || calm ? 1 : 0) - brake) * (calm ? 1 : Math.min(1, dt * 7)); found = Math.max(0, found - dt * 0.4);
    const t = calm ? 4 : time, night = 1 - ease(0.05, 2.6, now.sun), day = ease(0.3, 9, now.sun), cam = centre(s) * 0.8 + centre(s + 260) * 0.2;
    turn += (lean(s + 40 * Math.sign(speed || 1)) - turn) * (calm ? 1 : Math.min(1, dt * 9)); const o = at(s, 0), vs = -o.y, ax = Math.sin(turn), as = Math.cos(turn);

    // Lamps, shadow and light for each vehicle.
    n = 0; const long = day > 0.02 ? 88 / Math.tan(now.rise) : 0, sun = [long * 0.92, -long * 0.39 * LEAN];
    const car = (k: number, x: number, at: number, turn: number, ours: boolean) => {
      const [kind] = CARS[k], hw = kind === 'van' ? 37 : 34, hh = kind === 'van' || kind === 'truck' ? 101 : 84, fx = Math.sin(turn), fs = Math.cos(turn), spot = (a: number, b: number): [number, number] => [x + fx * a + fs * b, at + (fs * a - fx * b)];
      add(x, at, turn, 1, hw, hh, turn, day > 0.02 ? 9 : 15, 0, 0, 0.62 - 0.1 * day);
      if (night > 0.01 && !ours) { add(...spot(hh + 196, 0), turn, 2, 150, 204, 0, 0.62 * night, 0.54 * night, 0.4 * night, 0); add(...spot(-hh - 24, 0), turn, 3, 92, 74, 0, 0.32 * night, 0.012 * night, 0.018 * night, 0); }
      add(x, at, turn, 0, CAR.wide / 2, CAR.long / 2, k, ...(ours ? [1.55 - 0.55 * day, 1.5 - 0.5 * day, 1.42 - 0.42 * day] as const : [1, 1, 1] as const), day);
      const head = ours ? night + 0.04 + found * 0.8 : night, red = night * (ours ? 0.5 + brake * 0.75 : 0.75) + (ours ? 0.12 : 0);
      for (const i of [-1, 1]) { if (head > 0.03) add(...spot(hh - (ours ? 0 : 5), i * hw * 0.74), turn, 4, ours ? 11 : 15, ours ? 7 : 12, 0, head, head * 0.92, head * 0.74, 0); add(...spot(-hh + 3, i * hw * 0.8), turn, 4, 12, 9, 0, red, red * 0.08, red * 0.06, 0); }
      if (ours && found > 0) { const g = Math.min(1, found) * (0.55 + 0.45 * Math.sin(t * 12)); for (const i of [-1, 1]) for (const z of [-60, 0, 60]) add(...spot(z, i * 36), turn, 4, 16, 16, 0, g, g * 0.55, g * 0.1, 0); }
    };
    for (const c of lanes) { const q = ((((c.from + c.dir * c.speed * (calm ? 0 : time)) % 17000) + 17000) % 17000) - 900; if (Math.abs(q - sc) > tall / 2 + 480 || q > 14520) continue; const a = at(q, c.dir * 123), bend = lean(q); car(c.car, a.x, -a.y, bend + (c.dir < 0 ? Math.PI : 0), false); }
    car(0, o.x, vs, turn, true);

    gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND);
    const start = (i: number) => { const { p: program, u } = use[i]; gl.useProgram(program); gl.uniform2f(u('uRes'), canvas.width, canvas.height); gl.uniform1f(u('uZoom'), zoom * (canvas.width / w)); gl.uniform1f(u('uS'), sc); gl.uniform1f(u('uCam'), cam); gl.uniform1f(u('uTime'), i ? t : calm ? 0 : time % 60); return u; };
    [small, small, cars].forEach((q, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, q); });
    let u = start(0); gl.uniform1f(u('uNight'), probe.skip & 1 ? 0 : night); gl.uniform1f(u('uBrake'), brake); gl.uniform1f(u('uHaze'), night * 0.2 * (0.6 + now.rain + now.snow + now.mist * 0.6)); gl.uniform4f(u('uVan'), o.x, vs, ax, as);
    gl.bindVertexArray(none); gl.activeTexture(gl.TEXTURE0); gl.enable(gl.SCISSOR_TEST);
    const row = (i: number) => (i <= low ? 0 : i > high ? canvas.height : Math.round(canvas.height / 2 + (STRIP.from + i * PIECE - sc) * LEAN * zoom * (canvas.width / w)));
    for (let i = low; i <= high; i++) {
      const q = slots.find((q) => q.i === i && q.ready), got = !q || probe.skip & 8 ? 0 : calm ? 1 : Math.min(1, (clock - q.since) * 5 + 0.01);
      gl.bindTexture(gl.TEXTURE_2D, q?.t ?? small); gl.uniform1f(u('uGot'), got); gl.uniform1f(u('uPiece'), i); gl.scissor(0, row(i), canvas.width, Math.max(0, row(i + 1) - row(i))); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    u = start(1); gl.uniform2f(u('uSun'), sun[0], sun[1]); gl.bindVertexArray(things3); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 12); if (!(probe.skip & 2)) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    if (!calm && !(probe.skip & 4)) for (const [amount, snow, count] of [[now.rain, 0, RAIN], [now.snow, 1, SNOW]]) if (amount > 0.01) { u = start(2); gl.uniform4f(u('uFall'), amount, snow, 0, 0); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, count * 6); }
  };

  const [a, b] = span(from); performance.mark('built');
  await Promise.all([bitmap('cars').then((i) => fill(cars, i, gl.RGBA8)), ...Array.from({ length: b - a + 1 }, (_, i) => want(a + i, a))]);
  while (waiting.length) settle(-1); if (!slots.some((q) => q.ready)) throw new Error('the street did not load'); performance.mark('pictures');

  return {
    draw, resize, load: () => 0, quality: () => {}, pixels: () => scrollLength(w, h),
    /** Fetches the rest of the road, nearest first. A tiny picture of all of it comes first, so nothing is ever blank. */
    finish: async () => {
      fill(small, await bitmap('small')); shown = -1;
      const rest = Array.from({ length: STRIP.pieces }, (_, i) => i).sort((i, j) => Math.abs(i - a) - Math.abs(j - a)); for (const i of rest) await file(name(i)).catch(() => files.delete(name(i))); performance.mark('rest');
    },
    scrollFor: (s: number) => Math.max(0, (s - START) * zoom - h * 0.235),
    place: (_q: Stop, s: number, _box?: unknown, _k?: number, _tilt?: unknown): { css: string; spots: Spots | null } | null => {
      const y = h / 2 - ((s - middle(last)) * LEAN * 1.12 + GANTRY * Math.sin(PITCH)) * zoom; // signs hang closer to the camera, so they slide by a little faster if (y < -h * 0.7 || y > h * 1.7) return null;
      return { css: `translate(${w / 2}px, ${y}px) rotate(${lean(s) * 0.35}rad) scale(${1 / SHARP}) translate(-50%, -50%)`, spots: null };
    },
    narrow: () => true, find: () => { found = 1.8; },
  };
};
