// Surfaces. Each one starts as a physically based three.js material. The GLSL below decides
// its colour, roughness and bumps, and what rain and snow do to it.
import * as T from 'three';
import { paint } from '../content';
import { LATER, picture } from './pictures';
import { RIVER, SNOW } from './road';

/** Where the road is ploughed clear, so painted words stay readable in the snow. */
const ploughed = paint.find((q) => q.s > SNOW[0] && q.s < SNOW[3])?.s ?? -1e5;

/** Shared by every surface, updated once a frame. */
export const world = {
  uTime: { value: 0 }, uRain: { value: 1 }, uWet: { value: 1 }, uWindows: { value: 0.6 }, uLamps: { value: 1 },
  uDome: { value: new T.Color(0.2, 0.25, 0.4) }, uVan: { value: 0 }, uMoonDir: { value: new T.Vector3(0.2, 1, 0) }, uMoon: { value: 0.5 },
  uCamPos: { value: new T.Vector3() }, uTrack: { value: 0 },
  /** Up to two roofs whose panel is away: distance along the road, how far gone, twice. */
  uAway: { value: new T.Vector4() },
};

// One soft grey sky lights everything. Its colour changes through the night.
const fold = T.ShaderChunk.envmap_physical_pars_fragment;
T.ShaderChunk.envmap_physical_pars_fragment = 'uniform vec3 uDome;\n' + fold.replaceAll('envMapColor.rgb * envMapIntensity', 'envMapColor.rgb * envMapIntensity * uDome');
// Skip the work for lights that don't reach a pixel.
const loop = T.ShaderChunk.lights_fragment_begin;
T.ShaderChunk.lights_fragment_begin = loop.replaceAll(/(\t\tRE_Direct\( directLight,[^;]*;)/g, 'if (directLight.visible && directLight.color.r > 0.0004) {\n$1\n}');
if (T.ShaderChunk.envmap_physical_pars_fragment === 'uniform vec3 uDome;\n' + fold || T.ShaderChunk.lights_fragment_begin === loop) throw new Error('three.js changed: shader edits did not apply');

let anisotropy = 8;
/** A texture that can be used straight away and fills in when `load` is done. */
const texture = (name: string, colour: boolean, phone: boolean) => {
  const t = new T.Texture(); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = anisotropy; t.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace;
  const load = async () => { t.image = await picture(name, phone); t.needsUpdate = true; return t; };
  return { t, load };
};
type Set = { map: T.Texture; detail: T.Texture };

/** One tile of noise that every shader reads: single layer, four layers, and the slope of a rough surface. */
const SIDE = 512;
const noiseTile = (() => {
  const cell = 64, table = Float32Array.from({ length: cell * 8 * cell * 8 }, (_, i) => { const t = Math.sin(i * 12.9898 + (i % 977) * 78.233) * 43758.5453; return t - Math.floor(t); }), data = new Uint16Array(SIDE * SIDE * 4), rough = new Float32Array(SIDE * SIDE);
  // Smooth noise that repeats, k times finer. Works a row at a time, because this runs while the page is loading.
  const layer = (k: number, shift = 0) => {
    const n = cell * k, out = new Float32Array(SIDE * SIDE), left = new Int32Array(SIDE), right = new Int32Array(SIDE), mix = new Float32Array(SIDE), skip = k * 7919, size = table.length;
    for (let x = 0; x < SIDE; x++) { const p = ((x / SIDE) * cell + shift) * k, i = Math.floor(p), u = p - i; left[x] = i % n; right[x] = (i + 1) % n; mix[x] = u * u * (3 - 2 * u); }
    for (let y = 0, o = 0; y < SIDE; y++) {
      const a = left[y] * n + skip, b = right[y] * n + skip, m = mix[y];
      for (let x = 0; x < SIDE; x++, o++) { const l = left[x], r = right[x], f = mix[x], top = table[(a + l) % size], low = table[(b + l) % size], p = top + (table[(a + r) % size] - top) * f, q = low + (table[(b + r) % size] - low) * f; out[o] = p + (q - p) * m; }
    }
    return out;
  };
  const half = T.DataUtils.toHalfFloat, one = layer(1), two = layer(2), four = layer(4), single = layer(1, 0.01);
  for (let i = 0; i < rough.length; i++) { rough[i] = (one[i] * 8 + two[i] * 4 + four[i] * 2 + table[i]) / 15; data[i * 4] = half(single[i]); data[i * 4 + 1] = half(rough[i]); }
  for (let y = 0, i = 0; y < SIDE; y++) { const up = ((y + SIDE - 1) % SIDE) * SIDE, down = ((y + 1) % SIDE) * SIDE, row = y * SIDE; for (let x = 0; x < SIDE; x++, i += 4) { data[i + 2] = half((rough[row + ((x + SIDE - 1) % SIDE)] - rough[row + ((x + 1) % SIDE)]) * 2); data[i + 3] = half((rough[up + x] - rough[down + x]) * 2); } }
  const t = new T.DataTexture(data, SIDE, SIDE, T.RGBAFormat, T.HalfFloatType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();
export const grain = { tNoise: { value: noiseTile } };

export const noise = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
uniform sampler2D tNoise;
float noise(vec2 p) { return texture2D(tNoise, p / 64.0).r; }
float fbm(vec2 p) { return texture2D(tNoise, p / 64.0).g; }
float centre(float s) { return smoothstep(900.0, 2600.0, s) * (120.0 * sin(s / 870.0) + 80.0 * sin(s / 2150.0)); }
float snowAt(float s) { return smoothstep(${SNOW[0]}.0, ${SNOW[1]}.0, s) * (1.0 - smoothstep(${SNOW[2]}.0, ${SNOW[3]}.0, s)); }`;

const head = /* glsl */ `
varying vec3 vW; varying vec3 vWN; varying vec2 vU; varying vec4 vInfo; varying vec3 vTint;
uniform float uTime, uRain, uWet, uWindows, uLamps, uVan, uMoon, uTrack; uniform vec3 uMoonDir, uCamPos;
${noise}
vec3 detail(sampler2D t, vec2 uv, out float rough) { vec3 d = texture2D(t, uv).xyz; rough = d.z; vec2 n = d.xy * 2.0 - 1.0; return vec3(n, sqrt(max(0.05, 1.0 - dot(n, n)))); }
// Bumps for a surface that lies flat: u runs along x, v runs up the road.
vec3 lay(vec3 d, vec3 N, float k) { return normalize(N + vec3(d.x, 0.0, -d.y) / d.z * k); }
// Bumps for anything with its own uv.
vec3 stick(vec3 d, vec3 N, float k) {
  vec3 px = dFdx(vW), py = dFdy(vW); vec2 ux = dFdx(vU), uy = dFdy(vU);
  vec3 a = cross(py, N), b = cross(N, px), t = a * ux.x + b * uy.x, q = a * ux.y + b * uy.y;
  float m = max(dot(t, t), dot(q, q)); return m <= 0.0 ? N : normalize((t * d.x + q * d.y) * inversesqrt(m) * k + N * d.z);
}
vec3 raise(vec3 N, float h) {
  vec3 px = dFdx(vW), py = dFdy(vW), a = cross(py, N), b = cross(N, px); float det = dot(px, a);
  return normalize(abs(det) * N - sign(det) * (dFdx(h) * a + dFdy(h) * b));
}
// Rings where drops land.
vec2 rings(vec2 p) {
  vec2 n = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p / (k == 0 ? 15.0 : 23.0) + float(k) * 4.7, c = floor(q), h = hash2(c + float(k) * 17.0), f = fract(q) - 0.5 - (h - 0.5) * 0.5;
    float t = fract(uTime * (0.75 + h.x * 0.6) + h.y), d = length(f), r = t * 0.42;
    n += f / max(d, 0.001) * sin((d - r) * 62.0) * smoothstep(0.075, 0.0, abs(d - r)) * (1.0 - t) * (1.0 - t);
  }
  return n;
}
// How wet a flat place is: x is damp, y is standing water.
vec2 water(vec2 p, float low) { float f = fbm(p * 0.0058 + 3.0) * 0.72 + noise(p * 0.031) * 0.28; return vec2(uWet, uWet * 0.85 * smoothstep(0.58, 0.72, f + low)); }
void soak(inout vec3 col, inout float rough, inout vec3 n, vec3 N, vec2 w) {
  col *= mix(1.0, 0.42, w.x * 0.8 + w.y * 0.2); col = mix(col, col * vec3(0.75, 0.82, 0.9), w.y);
  rough = mix(mix(rough, clamp(rough * 0.6, 0.3, 0.6), w.x), 0.09, w.y);
  vec2 r = uRain > 0.01 ? rings(vW.xz) * uRain : vec2(0.0);
  n = normalize(mix(n, N, w.y * 0.95) + vec3(r.x, 0.0, r.y) * (0.10 + 0.34 * w.y) * w.x);
}
void whiten(inout vec3 col, inout float rough, inout vec3 n, vec3 N, float amount) {
  if (amount < 0.004) return;
  vec2 q = vW.xz; float lump = fbm(q * 0.016);
  float a = smoothstep(0.0, 0.32, amount - (1.0 - amount) * lump * 0.9 - 0.04);
  vec2 g = texture2D(tNoise, q / 260.0).ba * 0.9 + texture2D(tNoise, q.yx / 1900.0 + 0.3).ba * vec2(1.0, 1.0) * 1.5; vec3 sn = normalize(N + vec3(g.x, 0.0, g.y));
  float glint = step(0.9965, hash(floor(q * 1.6))) * 0.5;
  col = mix(col, vec3(0.78, 0.82, 0.88) * (0.82 + 0.24 * lump), a); rough = mix(rough, 0.62 - glint, a); n = normalize(mix(n, sn, a));
}`;

/** Wraps a material so `body` sets col, rough, n (world space) and emit. */
export const surface = (body: string, o: { tex?: Record<string, T.Texture>; pars?: string; vertex?: string; vertexPars?: string; physical?: T.MeshPhysicalMaterialParameters; alpha?: boolean; key: string; }) => {
  const m = o.physical ? new T.MeshPhysicalMaterial(o.physical) : new T.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (o.alpha) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
  const extra = Object.fromEntries(Object.entries(o.tex ?? {}).map(([k, v]) => [k, { value: v }]));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, world, grain, extra);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; varying vec3 vWN; varying vec2 vU; varying vec4 vInfo; varying vec3 vTint;
        attribute vec4 aInfo; attribute vec3 aTint; uniform float uTime; ${o.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vU = uv; vInfo = aInfo; vTint = aTint; mat4 toWorld = modelMatrix;
        #ifdef USE_INSTANCING
          toWorld = modelMatrix * instanceMatrix;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vTint *= instanceColor.rgb;
        #endif
        ${o.vertex ?? ''}
        vW = (toWorld * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(toWorld) * objectNormal);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${head}\n${Object.keys(extra).map((k) => `uniform sampler2D ${k};`).join('')}\n${o.pars ?? ''}`)
      .replace('#include <map_fragment>', `
        vec3 col = vec3(0.5), emit = vec3(0.0), N = normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0), n = N; float rough = 0.8, alpha = 1.0, metal = 0.0;
        ${body}
        diffuseColor = vec4(max(col, 0.0), alpha);`)
      .replace('#include <color_fragment>', '') // vTint already carries the instance colour
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(n, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = emit;');
  };
  m.customProgramCacheKey = () => o.key;
  return m;
};

export const createMaterials = (renderer: T.WebGLRenderer, phone: boolean) => {
  anisotropy = Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const first: Promise<T.Texture>[] = [], later: (() => Promise<T.Texture>)[] = [];
  const get = (name: string, colour: boolean) => { const { t, load } = texture(name, colour, phone); if (LATER.includes(name.replace('-detail', ''))) later.push(load); else first.push(load()); return t; };
  const trees = get('trees', true), treesNormal = get('trees-normal', false);
  const set = (n: string): Set => ({ map: get(n, true), detail: get(`${n}-detail`, false) });
  const x = { road: set('road'), walk: set('walk'), gravel: set('gravel'), bitumen: set('bitumen'), brick: set('brick'), grass: set('grass'), concrete: set('concrete'), field: set('field'), metal: set('metal'), shingle: set('shingle') };
  const two = (a: Set, b?: Set, c?: Set) => ({ tA: a.map, tAd: a.detail, ...(b && { tB: b.map, tBd: b.detail }), ...(c && { tC: c.map, tCd: c.detail }) });

  const road = surface(/* glsl */ `
    float s = -vW.z, off = vW.x - centre(s), edge = abs(off), r1, r2;
    vec2 q = vW.xz * vec2(1.0, -1.0), turn = mat2(0.8, 0.6, -0.6, 0.8) * q;
    vec3 d1 = detail(tAd, q / 108.0, r1), d2 = detail(tAd, turn / 171.0 + 0.37, r2);
    float mixer = smoothstep(0.35, 0.65, noise(q * 0.011));
    col = mix(texture2D(tA, q / 108.0).rgb, texture2D(tA, turn / 171.0 + 0.37).rgb, mixer);
    rough = mix(r1, r2, mixer); vec3 d = normalize(mix(d1, d2, mixer));
    // Old repairs, tyre polish, oil down the middle of each lane.
    vec2 cell = floor(q / vec2(118.0, 260.0)), h = hash2(cell), f = fract(q / vec2(118.0, 260.0));
    float patchy = step(0.82, h.x) * step(0.16, f.x) * step(f.x, 0.5 + h.y * 0.4) * step(0.1, f.y) * step(f.y, 0.4 + h.x * 0.5) * step(edge, 230.0);
    col *= mix(1.0, 0.66, patchy); rough *= mix(1.0, 0.9, patchy);
    float lane = abs(fract((off + 78.0) / 156.0) - 0.5) * 156.0, tyre = smoothstep(17.0, 5.0, abs(lane - 34.0));
    col *= 0.9 + 0.35 * fbm(q * 0.004) - 0.13 * tyre; col = mix(col, col * 0.72, smoothstep(26.0, 0.0, lane) * noise(q * vec2(0.05, 0.01)) * 0.8);
    col *= 0.8; n = lay(d, N, 1.0);
    float gutter = smoothstep(200.0, 235.0, edge) * step(edge, 236.0);
    vec2 w = water(vW.xz, gutter * 0.13 + tyre * 0.045 - patchy * 0.03 - 0.03);
    float sn = snowAt(s);
    soak(col, rough, n, N, w);
    float cleared = 1.0 - smoothstep(170.0, 330.0, abs(s - ${(ploughed - 60).toFixed(1)}));
    float rut = cleared * (0.8 - 0.35 * smoothstep(150.0, 230.0, edge)) + smoothstep(16.0, 8.0, abs(abs(off) - 34.0)) * (0.55 + 0.4 * step(s, uVan + 40.0)) + smoothstep(18.0, 6.0, abs(abs(off - 156.0) - 32.0)) * 0.5 + smoothstep(18.0, 6.0, abs(abs(off + 156.0) - 32.0)) * 0.5;
    whiten(col, rough, n, N, sn * clamp(0.60 + 0.40 * smoothstep(165.0, 235.0, edge) - rut * (0.34 + 0.30 * fbm(q * vec2(0.05, 0.012))) * (cleared > 0.5 ? 1.35 : 1.0) - 0.22 * fbm(q * 0.03), 0.0, 1.0));
  `, { key: 'road', tex: two(x.road) });

  // Lines and lettering, worn away where the asphalt is highest.
  const paintFor = (map: T.Texture | null, key: string) => surface(/* glsl */ `
    float s = -vW.z, r1; vec2 q = vW.xz * vec2(1.0, -1.0); vec3 d = detail(tAd, q / 108.0, r1);
    vec3 grit = texture2D(tA, q / 108.0).rgb; float wear = fbm(q * 0.05) * 0.6 + noise(q * 0.6) * 0.25 + grit.g * 0.7;
    alpha = ${map ? 'texture2D(tText, vU).r' : 'smoothstep(0.0, 0.03, min(min(vU.x, 1.0 - vU.x) * vInfo.x, min(vU.y, 1.0 - vU.y) * vInfo.y) / 40.0)'};
    alpha *= smoothstep(1.02, 0.66, wear) * 0.95;
    col = vTint * (0.86 + 0.2 * noise(q * 0.09)); rough = 0.5; n = lay(d, N, 0.5);
    vec2 w = water(vW.xz, 0.0); vec3 dry = col; soak(col, rough, n, N, w); col = mix(col, dry, 0.62);
    alpha *= 1.0 - snowAt(s) * ${map ? '0.0' : '0.62'} * smoothstep(0.3, 0.6, fbm(q * 0.03) + 0.12);
  `, { key, alpha: true, tex: { ...two(x.road), ...(map && { tText: map }) } });

  const walk = surface(/* glsl */ `
    vec2 q = vW.xz * vec2(1.0, -1.0); float r1; vec3 d = detail(tAd, vU / 66.0, r1);
    col = texture2D(tA, vU / 66.0).rgb * vTint * (0.62 + 0.4 * fbm(q * 0.012)); rough = r1; n = N.y > 0.5 ? lay(d, N, 1.0) : N;
    col *= 1.0 - 0.4 * smoothstep(0.5, 0.75, fbm(q * 0.07));
    vec2 w = water(vW.xz, -0.05) * N.y; soak(col, rough, n, N, w);
    whiten(col, rough, n, N, snowAt(-vW.z) * N.y * (0.9 - 0.25 * fbm(q * 0.03)));
  `, { key: 'walk', tex: two(x.walk) });

  const land = surface(/* glsl */ `
    vec2 q = vW.xz * vec2(1.0, -1.0), turn = mat2(0.8, 0.6, -0.6, 0.8) * q; float s = -vW.z, off = vW.x - centre(s), edge = abs(off), r1, r2, r3;
    float country = smoothstep(9300.0, 10200.0, s), big = fbm(q * 0.0035);
    vec3 ga = texture2D(tA, q / 90.0).rgb, gb = texture2D(tA, turn / 137.0).rgb; float m = smoothstep(0.35, 0.65, noise(q * 0.014));
    vec3 grass = mix(ga, gb, m) * mix(vec3(0.62, 0.72, 0.42), vec3(0.95, 0.86, 0.5), big); vec3 dg = detail(tAd, q / 90.0, r1);
    // City lots are gravel and patchy grass.
    vec3 lot = texture2D(tC, q / 72.0).rgb * (0.42 + 0.3 * big); vec3 dl = detail(tCd, q / 72.0, r2);
    float yard = max(country, smoothstep(0.52, 0.6, fbm(q * 0.009 + 5.0)));
    // Crops in rows, with a grass verge and a gravel shoulder.
    float side = sign(off), plot = floor((s + 260.0 * side) / 1500.0), kind = hash(vec2(plot, side));
    float crop = country * smoothstep(430.0 + 40.0 * noise(q * 0.03), 470.0, edge) * step(kind, 0.72);
    vec2 fuv = vec2(s / 190.0 + noise(q * 0.02) * 0.12 + floor(off / 76.0) * 0.37, off / 76.0); vec3 df = detail(tBd, fuv, r3), soil = texture2D(tB, fuv).rgb;
    float row = 0.5 + 0.5 * cos(off / 76.0 * 6.2832 * 4.0), green = smoothstep(0.2, 0.8, row * 0.75 + 0.75 * noise(q * vec2(0.16, 0.1)) - 0.25 + 0.5 * (big - 0.5));
    vec3 rows = mix(soil * 0.8, mix(vec3(0.42, 0.34, 0.10), vec3(0.17, 0.25, 0.05), step(0.36, kind)) * (0.5 + 1.0 * noise(q * 0.55)) * (0.7 + 0.6 * big), green * 0.85);
    vec3 d = mix(dl, dg, yard); col = mix(lot, grass, yard); rough = mix(r2, r1, yard);
    col = mix(col, rows, crop); d = normalize(mix(d, df, crop * 0.8));
    float shoulder = country * smoothstep(292.0, 262.0, edge + 14.0 * noise(q * 0.06));
    col = mix(col, texture2D(tC, q / 72.0).rgb * 0.62, shoulder); d = normalize(mix(d, dl, shoulder));
    n = lay(d, N, 1.25); vec2 w = water(vW.xz, -0.03 - yard * 0.2 - country * 0.4) * vec2(0.75, 1.0); soak(col, rough, n, N, w); rough = max(rough, mix(0.05, 0.6, yard));
    whiten(col, rough, n, N, snowAt(s) * (1.0 - 0.18 * noise(q * 0.045)));
  `, { key: 'land', tex: two(x.grass, x.field, x.gravel) });

  // info: half width, half length, seed, 0 felt / 1 gravel / 2 plain dark
  const roof = surface(/* glsl */ `
    vec2 q = vU; float r1, seed = vInfo.z, kind = vInfo.w; vec3 d; vec2 e = vInfo.xy - abs(vU);
    if (kind < 0.5 || kind > 1.5) { col = texture2D(tA, q / 420.0 + seed).rgb * 2.6; d = detail(tAd, q / 420.0 + seed, r1); }
    else { col = texture2D(tC, q / 60.0 + seed).rgb * 0.75; d = detail(tCd, q / 60.0 + seed, r1); }
    col *= vTint; rough = r1; float seam = kind < 0.5 ? smoothstep(1.6, 0.0, abs(fract(q.x / 38.0 + seed) - 0.5) * 38.0) : 0.0; col *= 1.0 - seam * 0.35;
    float dirt = fbm(vW.xz * 0.013); col *= 0.5 + 0.9 * dirt; col *= mix(0.42, 1.0, smoothstep(0.0, 34.0, min(e.x, e.y)));
    if (kind > 1.5) col = mix(col, vTint * 0.11, 0.8);
    n = lay(d, N, kind > 1.5 ? 0.35 : 0.9); vec2 w = water(vW.xz * 1.35, kind > 1.5 ? -0.09 : 0.0); w.x *= 0.85; soak(col, rough, n, N, w); if (kind > 1.5) rough = max(rough, 0.42);
    whiten(col, rough, n, N, snowAt(-vW.z) * 0.96);
  `, { key: 'roof', tex: two(x.bitumen, undefined, x.gravel) });

  // info: wall length, wall height, seed, 0 brick / 1 concrete / 2 low shopfront
  const wall = surface(/* glsl */ `
    float L = vInfo.x, H = vInfo.y, seed = vInfo.z, r1; vec2 q = vU; vec3 d;
    if (vInfo.w < 0.5) { col = texture2D(tA, q / 40.0).rgb * vTint * 1.25; d = detail(tAd, q / 40.0, r1); } else { col = texture2D(tB, q / 90.0).rgb * vTint * 1.7; d = detail(tBd, q / 90.0, r1); }
    rough = r1; n = stick(d, N, 1.0); col *= 0.6 + 0.55 * fbm(vec2(q.x * 0.02 + seed * 40.0, q.y * 0.006)); col *= mix(0.45, 1.0, smoothstep(0.0, 70.0, q.y));
    float cols = max(1.0, floor(L / 88.0)), rows = max(1.0, floor(H / 108.0)); vec2 size = vec2(L / cols, H / rows), id = floor(q / size), f = fract(q / size) * size;
    bool shop = id.y < 0.5 && vInfo.w > 0.5; vec2 lo = shop ? vec2(5.0, 12.0) : vec2(size.x * 0.23, size.y * 0.27), hi = shop ? size - vec2(5.0, 26.0) : size * vec2(0.77, 0.83);
    vec2 in2 = min(f - lo, hi - f); float inside = L < 0.0 ? -99.0 : min(in2.x, in2.y); vec2 h = hash2(id + seed * 91.7); float bright = hash(id * 1.7 + seed * 13.1);
    col = mix(col, vTint * 0.75 + 0.12, smoothstep(-6.0, -5.0, inside) * step(f.y, lo.y) * step(-7.0, f.x - lo.x) * step(-7.0, hi.x - f.x)); // sill
    if (inside > 0.0) {
      vec3 up = vec3(0.0, 1.0, 0.0), across = normalize(cross(up, N)), view = normalize(vW - uCamPos);
      vec3 ray = vec3(dot(view, across) * (dFdx(vU.x) * dot(dFdx(vW), across) + dFdy(vU.x) * dot(dFdy(vW), across) < 0.0 ? -1.0 : 1.0), view.y, -dot(view, N));
      float mullion = min(abs(f.x - (lo.x + hi.x) * 0.5), shop ? 99.0 : abs(f.y - mix(lo.y, hi.y, 0.52)) + 0.6);
      vec3 room = vec3(size, 130.0), p = vec3(f, 0.0), t = (step(0.0, ray) * room - p) / (abs(ray) + 1e-4) * sign(ray + 1e-6); t = abs(t);
      float go = min(t.x, min(t.y, t.z)); vec3 hit = p + ray * go;
      vec3 paint = mix(vec3(0.9, 0.82, 0.68), vec3(0.62, 0.74, 0.8), step(0.7, h.y));
      vec3 inn = go == t.y ? (ray.y < 0.0 ? mix(vec3(0.34, 0.2, 0.11), vec3(0.3, 0.3, 0.33), step(0.5, h.x)) * (0.7 + 0.3 * step(0.5, fract(hit.x / 14.0))) : vec3(0.9)) : paint * (go == t.z ? 0.8 : 0.62);
      vec2 rug = abs(hit.xz - vec2(size.x * (0.3 + h.x * 0.4), 48.0)); if (go == t.y && ray.y < 0.0 && max(rug.x * 0.8, rug.y) < 22.0) inn = mix(vec3(0.5, 0.16, 0.1), vec3(0.12, 0.2, 0.34), h.y);
      float glow = 1.6 / (1.0 + dot(hit - room * vec3(0.5, 0.8, 0.45), hit - room * vec3(0.5, 0.8, 0.45)) * 0.00045);
      vec3 lamp = shop ? vec3(1.0, 0.82, 0.58) : bright > 0.86 ? vec3(0.62, 0.8, 1.0) : mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.8, 0.55), h.x);
      float on = shop ? step(0.12, h.x) * min(1.0, uLamps) : smoothstep(0.0, 0.03, uWindows - bright);
      float blind = shop ? 0.0 : step(0.55, h.y) * step(mix(lo.y, hi.y, h.x * 0.8), f.y); inn = mix(inn, vec3(0.75, 0.66, 0.5) * (0.75 + 0.25 * sin(f.y * 1.9)), blind * 0.85);
      emit = inn * lamp * glow * on * (shop ? 2.1 : 1.7); col = vec3(0.018, 0.022, 0.03) + inn * 0.02; rough = 0.06; n = N;
      float frame = 1.0 - smoothstep(1.6, 2.4, min(inside, mullion)); emit *= 1.0 - frame; col = mix(col, vec3(0.1), frame); rough = mix(rough, 0.5, frame);
      emit *= smoothstep(0.0, 9.0, hi.y - f.y) * 0.5 + 0.5;
    }
    rough = mix(rough, rough * 0.7, uWet);
  `, { key: 'wall', tex: two(x.brick, x.concrete) });

  /** One scanned material, tinted. Used for barns, shingles and concrete. */
  const plain = (key: string, set: Set, size: number, o = '') => surface(/* glsl */ `
    float r1; col = texture2D(tA, vU / ${size.toFixed(1)}).rgb * vTint; vec3 d = detail(tAd, vU / ${size.toFixed(1)}, r1); rough = r1; n = stick(d, N, 1.0);
    col *= 0.7 + 0.5 * fbm(vU * 0.02 + vInfo.z); ${o}
    float up = smoothstep(0.35, 0.8, N.y); vec2 w = water(vW.xz, -0.14) * up; soak(col, rough, n, N, w);
    whiten(col, rough, n, N, snowAt(-vW.z) * up);
  `, { key, tex: two(set) });
  const barn = plain('barn', x.metal, 79, 'metal = 0.25;');
  const shingle = plain('shingle', x.shingle, 210);
  const concrete = plain('concrete', x.concrete, 72);

  // Painted steel and anything small. info: roughness, metalness, glow, -
  const solid = surface(/* glsl */ `
    vec2 q = vW.xz + vW.y; col = vTint * (0.78 + 0.34 * fbm(q * 0.05)) * (1.0 - 0.22 * smoothstep(0.5, 0.75, fbm(q * 0.11))); rough = vInfo.x; metal = vInfo.y;
    emit = vTint * vInfo.z * (vInfo.z < 1.0 ? 0.35 + 1.3 * noise(vW.xz * 0.045) : 1.0); float up = max(0.0, N.y);
    if (vInfo.z > 3.0 && vInfo.z < 3.4) emit *= 1.0 - max(uAway.y * step(abs(vW.z + uAway.x), 230.0), uAway.w * step(abs(vW.z + uAway.z), 230.0)); // the lit edge leaves with its panel
    rough = mix(rough, rough * 0.55, uWet * up); col *= 1.0 - 0.35 * uWet * up;
    if (vInfo.z <= 0.0) whiten(col, rough, n, N, snowAt(-vW.z) * smoothstep(0.5, 0.9, up));
  `, { key: 'solid', pars: 'uniform vec4 uAway;' });

  const river = surface(/* glsl */ `
    vec2 q = vW.xz; float t = uTime; vec2 f = vec2(t * 13.0, t * 2.0);
    float a = 0.0; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); vec2 g = vec2(0.0); float amp = 0.34, k = 0.012;
    for (int i = 0; i < 5; i++) { vec2 p = q * k - f * k * (0.5 + 0.25 * float(i)); float e = 0.25, c = noise(p); g += (vec2(noise(p + vec2(e, 0.0)), noise(p + vec2(0.0, e))) - c) / e * amp; q = m * q; f = m * f; k *= 2.2; amp *= 0.86; }
    n = normalize(vec3(-g.x, 44.0, -g.y)); if (uRain > 0.01) { vec2 r = rings(vW.xz) * uRain; n = normalize(n + vec3(r.x, 0.0, r.y) * 0.012); }
    col = mix(vec3(0.006, 0.014, 0.02), vec3(0.02, 0.028, 0.024), smoothstep(${((RIVER[1] - RIVER[0]) / 2 - 70).toFixed(1)}, ${((RIVER[1] - RIVER[0]) / 2 + 30).toFixed(1)}, abs(-vW.z - ${((RIVER[0] + RIVER[1]) / 2).toFixed(1)}))); rough = 0.85;
    float run = fbm(vec2(q.x * 0.006 - t * 0.09, q.y * 0.034)), foam = smoothstep(0.6, 0.78, run) * smoothstep(0.35, 0.7, noise(vec2(q.x * 0.11 - t * 1.3, q.y * 0.3))); col += vec3(0.02, 0.028, 0.034) * run + vec3(0.13, 0.15, 0.17) * foam;
    vec3 v = normalize(uCamPos - vW), r = reflect(-v, n); float c = dot(r, uMoonDir);
    emit = uDome * (0.10 + 0.9 * pow(1.0 - max(dot(v, n), 0.0), 3.0)) * (0.6 + 0.8 * noise(r.xz * 5.0)) + vec3(0.8, 0.9, 1.0) * uMoon * (smoothstep(0.9974, 0.9994, c) * (0.7 + 0.6 * fbm(r.xz * 22.0)) + pow(max(c, 0.0), 420.0) * 0.10 + pow(max(c, 0.0), 30.0) * 0.012);
  `, { key: 'river' });

  // Conveyor: rubber that moves.
  const belt = surface(/* glsl */ `
    float r = fract((vU.y - uTrack) / 13.0); col = vec3(0.022) * (0.8 + 0.4 * noise(vU * 0.4)); rough = 0.62; n = raise(N, smoothstep(0.0, 0.12, r) * smoothstep(0.3, 0.18, r) * 0.9);
    col += 0.02 * smoothstep(0.75, 0.8, noise(vec2(vU.x * 0.3, (vU.y - uTrack) * 0.05)));
  `, { key: 'belt' });

  const box = surface(/* glsl */ `
    vec2 u = vU; col = vec3(0.40, 0.255, 0.14) * vTint * (0.82 + 0.3 * noise(u * vec2(2.0, 40.0))) * (0.85 + 0.25 * noise(u * 5.0)); rough = 0.82;
    if (N.y > 0.7) { float tape = smoothstep(0.075, 0.06, abs(u.x - 0.5)); col = mix(col, vec3(0.55, 0.43, 0.27), tape * 0.8); rough = mix(rough, 0.28, tape); col *= 1.0 - 0.5 * smoothstep(0.012, 0.0, abs(u.x - 0.5));
      vec2 l = abs(u - vec2(0.76, 0.3)) - vec2(0.13, 0.17); if (max(l.x, l.y) < 0.0) { col = vec3(0.72); rough = 0.5; if (fract(u.y * 34.0) > 0.62 && l.x < -0.03) col = vec3(0.09); if (u.y < 0.24 && l.x < -0.02 && l.y < -0.02) col = vec3(step(0.45, hash(vec2(floor(u.x * 90.0), 1.0))) * 0.7 + 0.03); } }
  `, { key: 'box' });

  // Trees are stacks of slices cut from scanned models and seen from above.
  const sway = /* glsl */ `
    float lift = aSlice.y / 5.0, gust = sin(uTime * 0.9 + aSlice.z * 6.0) * 0.6 + sin(uTime * 2.3 + aSlice.z * 17.0) * 0.4;
    transformed.x += (gust * 0.035 + 0.012 * sin(uTime * 5.1 + position.z * 5.0 + aSlice.z * 9.0)) * lift; transformed.z += sin(uTime * 1.3 + aSlice.z * 11.0) * 0.025 * lift;
    transformed.y += (0.09 - dot(position.xz, position.xz) * 0.13);`;
  const leafUv = `vec2 leaf = vec2((vS.y + clamp(vU.x, 0.004, 0.996)) / 6.0, 1.0 - (vS.x + 1.0 - clamp(vU.y, 0.004, 0.996)) / 4.0);`;
  const leaves = surface(/* glsl */ `
    ${leafUv} vec4 c = texture2D(tLeaf, leaf); alpha = c.a; float lift = vS.y / 5.0;
    col = c.rgb * vTint * mix(0.34, 1.15, lift) * (0.8 + 0.4 * noise(vW.xz * 0.05)); vec3 m = texture2D(tLeafN, leaf).xyz * 2.0 - 1.0; float cs = cos(vS.w), sn = sin(vS.w);
    n = normalize(vec3(cs * m.x + sn * m.z, max(m.y, 0.15) + 0.25, -sn * m.x + cs * m.z)); rough = mix(0.72, 0.42, uWet);
    float white = snowAt(-vW.z) * smoothstep(0.1, 0.55, 0.12 + lift * 0.36 + (fbm(vW.xz * 0.09) - 0.47) * 1.8); col = mix(col, vec3(0.74, 0.79, 0.86) * mix(0.55, 1.0, lift), white * 0.86); rough = mix(rough, 0.7, white);
  `, { key: 'leaves', tex: { tLeaf: trees, tLeafN: treesNormal }, vertexPars: 'attribute vec4 aSlice; varying vec4 vS;', pars: 'varying vec4 vS;', vertex: `vS = aSlice; ${sway}` });
  leaves.alphaTest = 0.42; leaves.side = T.DoubleSide; leaves.alphaToCoverage = true;
  const leafShadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  leafShadow.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: world.uTime, tLeaf: { value: trees } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSlice; varying vec4 vS; varying vec2 vU; uniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvU = uv; vS = aSlice; ${sway}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vS; varying vec2 vU; uniform sampler2D tLeaf;').replace('#include <map_fragment>', `${leafUv} if (texture2D(tLeaf, leaf).a < 0.45) discard;`);
  };

  // Vehicles. Paint colour, roughness and panel lines come from drawings made in vehicles.ts.
  const car = (map: T.Texture, info: T.Texture, key: string) => surface(/* glsl */ `
    vec3 c = texture2D(tMap, vU).rgb, m = texture2D(tInfo, vU).rgb; col = mix(c, c * vTint, m.g); rough = m.r;
    float bead = smoothstep(0.62, 0.8, noise(vW.xz * 1.35)) * uWet; vec2 e = vec2(1.6 / 1024.0, 1.6 / 2048.0); vec2 g = vec2(texture2D(tInfo, vU - vec2(e.x, 0.0)).b - texture2D(tInfo, vU + vec2(e.x, 0.0)).b, texture2D(tInfo, vU - vec2(0.0, e.y)).b - texture2D(tInfo, vU + vec2(0.0, e.y)).b);
    n = stick(normalize(vec3(g * 0.9, 1.0)), N, 1.0); n = normalize(n + vec3(noise(vW.xz * 1.1) - 0.5, 0.0, noise(vW.zx * 1.1 + 5.0) - 0.5) * bead * 0.09);
    float grime = fbm(vU * vec2(9.0, 14.0)); rough = mix(rough, rough + 0.18, grime * 0.5); col *= mix(0.6, 1.0, smoothstep(4.0, 34.0, vW.y)) * (0.86 + 0.2 * grime);
    whiten(col, rough, n, N, snowAt(-vW.z) * smoothstep(0.55, 0.95, N.y) * 0.42 * smoothstep(0.35, 0.6, fbm(vW.xz * 0.05 + vU * 9.0) + 0.1));
  `, { key: 'car', physical: { clearcoat: 1, clearcoatRoughness: 0.07 }, tex: { tMap: map, tInfo: info } });

  return { first, later, road, paintFor, walk, land, roof, wall, barn, shingle, concrete, solid, river, belt, box, leaves, leafShadow, car };
};
export type Materials = ReturnType<typeof createMaterials>;
