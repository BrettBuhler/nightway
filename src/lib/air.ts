// What hangs in the air: rain, snow, steam, mist, tyre spray, headlight beams and birds.
import * as T from 'three';
import { grain, noise, world } from './materials';
import type { Puff } from './town';

const LAMPS = 4;
/** Where the light is, so drops and steam can catch it. */
export const lit = {
  uLamp: { value: Array.from({ length: LAMPS }, () => new T.Vector4()) }, uNose: { value: new T.Vector3() }, uAhead: { value: new T.Vector3(0, 0, -1) }, uBeam: { value: 1 },
  uAim: { value: new T.Vector3() }, uSnow: { value: 0 }, uMist: { value: 0 }, uSunlight: { value: new T.Color() }, uSpan: { value: 1 },
};
const uniforms = { ...lit, ...grain, uTime: world.uTime, uRain: world.uRain, uDome: world.uDome, uEye: world.uCamPos };
const light = /* glsl */ `
uniform vec4 uLamp[${LAMPS}]; uniform vec3 uNose, uAhead, uDome, uSunlight, uAim, uEye; uniform float uBeam, uTime, uRain, uSnow, uMist, uSpan;
vec3 lampAt(vec3 p) { vec3 c = vec3(0.0); for (int i = 0; i < ${LAMPS}; i++) { vec3 d = p - uLamp[i].xyz; float cone = smoothstep(10.0, -90.0, d.y + length(d.xz) * 0.25); c += vec3(1.0, 0.66, 0.34) * uLamp[i].w * cone * 9000.0 / (3000.0 + dot(d, d)); } return c; }
vec3 beamAt(vec3 p) { vec3 d = p - uNose; float a = dot(d, uAhead), r = length(d - uAhead * a); return vec3(1.0, 0.9, 0.72) * uBeam * step(0.0, a) * smoothstep(0.42, 0.05, r / max(a + 40.0, 1.0)) * 26000.0 / (12000.0 + a * a); }`;
const quad = (n: number, extra: Record<string, [Float32Array, number]>) => {
  const g = new T.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  for (const [k, [a, s]] of Object.entries(extra)) g.setAttribute(k, new T.InstancedBufferAttribute(a, s));
  return g;
};
const make = (g: T.BufferGeometry, vertexShader: string, fragmentShader: string, add: boolean, own = {}) => {
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { ...uniforms, ...own }, vertexShader: light + vertexShader, fragmentShader: light + fragmentShader, transparent: true, depthWrite: false, side: T.DoubleSide, blending: add ? T.AdditiveBlending : T.NormalBlending }));
  m.frustumCulled = false; return m;
};
const seeds = (n: number, size = 4) => Float32Array.from({ length: n * size }, () => Math.random());

export const createAir = (puffs: Puff[]) => {
  const root = new T.Group();
  const wrap = /* glsl */ `vec3 wrap(vec3 move, vec3 seed, vec3 size) { vec3 base = vec3(uAim.x - size.x * 0.5, 0.0, uAim.z - size.z * 0.56); return mod(seed * size + move - base, size) + base; }`;
  const rain = make(quad(3400, { aSeed: [seeds(3400), 4] }), /* glsl */ `
    attribute vec4 aSeed; varying vec3 vC; varying vec2 vP; ${wrap}
    void main() { vec3 fall = vec3(-46.0, -420.0 - aSeed.w * 160.0, 24.0), p = wrap(fall * uTime, aSeed.xyz, vec3(1500.0 * uSpan, 560.0, 1500.0 * uSpan)), d = normalize(fall), side = normalize(cross(d, uEye - p));
      vP = position.xy; vC = (lampAt(p) * 0.9 + beamAt(p) * 1.5 + uDome * 0.10) * uRain * (0.5 + aSeed.w); p += d * position.y * 13.0 + side * position.x * 0.62; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (uRain < 0.01) gl_Position = vec4(2.0); }`, /* glsl */ `
    varying vec3 vC; varying vec2 vP; void main() { gl_FragColor = vec4(vC * (1.0 - vP.x * vP.x) * (1.0 - vP.y * vP.y) * 0.36, 1.0); }`, true);
  const snow = make(quad(2600, { aSeed: [seeds(2600), 4] }), /* glsl */ `
    attribute vec4 aSeed; varying vec3 vC; varying vec2 vP; ${wrap}
    void main() { float t = uTime; vec3 p = wrap(vec3(-40.0 * t + sin(t * 0.7 + aSeed.w * 40.0) * 26.0, -(52.0 + aSeed.w * 40.0) * t, 18.0 * t + cos(t * 0.9 + aSeed.w * 70.0) * 22.0), aSeed.xyz, vec3(1500.0 * uSpan, 620.0, 1500.0 * uSpan));
      vP = position.xy; vC = lampAt(p) * 0.95 + beamAt(p) * 1.1 + uDome * 0.9 + 0.22; vec4 q = viewMatrix * vec4(p, 1.0); q.xy += position.xy * (1.3 + aSeed.w * 1.7); gl_Position = projectionMatrix * q; if (uSnow < 0.01 || aSeed.x > uSnow) gl_Position = vec4(2.0); }`, /* glsl */ `
    varying vec3 vC; varying vec2 vP; void main() { gl_FragColor = vec4(vC, smoothstep(1.0, 0.25, length(vP)) * 0.8 * min(1.0, uSnow * 2.0)); }`, false);

  const each = 11, n = puffs.length * each, from = new Float32Array(n * 4), kind = new Float32Array(n * 2);
  puffs.forEach((p, i) => { for (let k = 0; k < each; k++) { from.set([p.at.x, p.at.y, p.at.z, Math.random() * 6], (i * each + k) * 4); kind.set([k / each, p.kind === 'smoke' ? 1 : 0], (i * each + k) * 2); } });
  const cloud = /* glsl */ `varying vec3 vC; varying vec2 vP; varying vec2 vS; ${noise}
    void main() { float r = length(vP), f = fbm(vP * 1.7 + vS.x * 9.0 + vec2(0.0, -uTime * 0.12)); gl_FragColor = vec4(vC, smoothstep(1.0, 0.1, r + (f - 0.5) * 0.9) * vS.y); }`;
  const steam = make(quad(n, { aFrom: [from, 4], aKind: [kind, 2] }), /* glsl */ `
    attribute vec4 aFrom; attribute vec2 aKind; varying vec3 vC; varying vec2 vP; varying vec2 vS;
    void main() { float t = fract(uTime * (0.13 - aKind.y * 0.05) + aKind.x), g = sqrt(t); vec3 p = aFrom.xyz + vec3(-(20.0 + 95.0 * aKind.y) * t * t - 14.0 * t + sin(aFrom.w + t * 4.0) * 8.0 * t, g * (105.0 + aKind.y * 90.0), 26.0 * t * t);
      vP = position.xy; vS = vec2(aFrom.w + aKind.x * 5.0, smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t) * mix(0.42, 0.3, aKind.y)); vC = lampAt(p) * 0.5 + beamAt(p) * 0.6 + uDome * 0.55 + uSunlight * 0.16;
      vec4 q = viewMatrix * vec4(p, 1.0); q.xy += position.xy * mix(9.0, 62.0, g); gl_Position = projectionMatrix * q; if (abs(aFrom.z - uAim.z) > 1500.0 * uSpan) gl_Position = vec4(2.0); }`, cloud, false);

  // Tyre spray: a ring of puffs left behind the van.
  const SPRAY = 120, born = new Float32Array(SPRAY * 4).fill(-99), push = new Float32Array(SPRAY * 4);
  const spray = make(quad(SPRAY, { aBorn: [born, 4], aPush: [push, 4] }), /* glsl */ `
    attribute vec4 aBorn, aPush; varying vec3 vC; varying vec2 vP; varying vec2 vS;
    void main() { float t = (uTime - aBorn.w) / 0.95; vec3 p = aBorn.xyz + aPush.xyz * (1.0 - exp(-t * 2.4)); p.y += 4.0; vP = position.xy; vS = vec2(aPush.w, (1.0 - t) * smoothstep(0.0, 0.08, t) * aPush.w * 0.34);
      vec3 tail = p - uNose + uAhead * 190.0; vC = lampAt(p) * 0.42 + uDome * 0.65 + uSunlight * 0.12 + vec3(1.0, 0.05, 0.03) * uBeam * 900.0 / (1100.0 + dot(tail, tail)); vec4 q = viewMatrix * vec4(p, 1.0); q.xy += position.xy * mix(7.0, 36.0, sqrt(clamp(t, 0.0, 1.0))); gl_Position = projectionMatrix * q; if (t < 0.0 || t > 1.0) gl_Position = vec4(2.0); }`, cloud, false);
  let next = 0;
  const kick = (at: T.Vector3, back: T.Vector3, amount: number, time: number) => {
    const a = spray.geometry.attributes.aBorn as T.BufferAttribute, b = spray.geometry.attributes.aPush as T.BufferAttribute;
    a.setXYZW(next, at.x, at.y, at.z, time); b.setXYZW(next, back.x + (Math.random() - 0.5) * 46, 8 + Math.random() * 22, back.z + (Math.random() - 0.5) * 30, amount); a.needsUpdate = b.needsUpdate = true; next = (next + 1) % SPRAY;
  };

  const mist = new T.Group();
  for (const h of [26, 74, 128]) {
    const k = make(new T.PlaneGeometry(4200, 3600, 1, 1).rotateX(-Math.PI / 2), /* glsl */ `varying vec3 vW; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`, /* glsl */ `
      varying vec3 vW; ${noise} void main() { vec2 q = vW.xz * 0.0026 + vec2(uTime * 0.02, uTime * 0.006) + vW.y; float f = fbm(q + fbm(q * 2.1) * 0.7); gl_FragColor = vec4(uDome * 0.5 + uSunlight * 0.13 + lampAt(vW) * 0.25, smoothstep(0.46, 0.9, f) * uMist * 0.5 * smoothstep(140.0, 620.0, abs(vW.x - uAim.x))); }`, false);
    k.position.y = h; mist.add(k);
  }

  // Beams seen through rain and mist, for the van and for traffic.
  const beamGeometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  const beam = (count: number) => {
    const m = new T.InstancedMesh(beamGeometry, new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: `varying vec2 vP; varying vec3 vC, vW; void main() { vP = uv; vC = instanceColor; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec2 vP; varying vec3 vC, vW; ${light} ${noise} void main() { float d = vP.y, x = abs(vP.x - 0.5) * 2.0, wide = 0.12 + d * 0.8, a = smoothstep(1.0, 0.0, x / wide); a *= a * pow(1.0 - d, 2.0) * smoothstep(0.0, 0.02, d); a *= 0.75 + 0.5 * noise(vW.xz * 0.03 + vec2(0.0, uTime * 2.0)); gl_FragColor = vec4(vC * a, 1.0); }` }), count);
    m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3); m.frustumCulled = false; return m;
  };
  const halo = make(quad(LAMPS, { aSlot: [Float32Array.from({ length: LAMPS }, (_, i) => i), 1] }), /* glsl */ `
    attribute float aSlot; varying vec2 vP; varying float vA; void main() { vec4 l = uLamp[int(aSlot)]; vP = position.xy; vA = l.w; vec4 q = viewMatrix * vec4(l.xyz + vec3(0.0, -20.0, 0.0), 1.0); q.xy += position.xy * 150.0; q.z += 60.0; gl_Position = projectionMatrix * q; }`, /* glsl */ `
    varying vec2 vP; varying float vA; void main() { float r = length(vP); gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * vA * (0.10 * pow(max(0.0, 1.0 - r), 2.2) + 0.5 * exp(-r * 26.0)) * (0.45 + 0.75 * max(uRain, max(uSnow, uMist))), 1.0); }`, true);

  // A small flock at sunrise.
  const birds = make((() => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, -9, 0, 0, 8, -13, 0, 3, 0, 0, -9, 13, 0, 3, 0, 0, 8], 3)); g.instanceCount = 14; g.setAttribute('aSeed', new T.InstancedBufferAttribute(Float32Array.from({ length: 14 * 4 }, (_, i) => { const k = i >> 2, side = k % 2 ? 1 : -1, r = Math.ceil(k / 2); return [side * r * 38 + (Math.random() - 0.5) * 18, r * 34 + (Math.random() - 0.5) * 20, Math.random() * 6, 0.85 + Math.random() * 0.3][i % 4]; }), 4)); return g; })(), /* glsl */ `
    attribute vec4 aSeed; varying float vK; void main() { float flap = sin(uTime * 8.5 * aSeed.w + aSeed.z) * smoothstep(-0.6, 0.4, sin(uTime * 0.8 + aSeed.z)); vec3 p = position; p.y += abs(p.x) * flap * 0.62; vK = 0.6 + 0.4 * flap; float t = uTime * 95.0;
      p += vec3(aSeed.x + mod(t, 3400.0) - 1700.0, 430.0 + sin(uTime + aSeed.z) * 12.0, aSeed.y - mod(t, 3400.0) * 0.55); p.xz = mat2(0.6, -0.8, 0.8, 0.6) * vec2(p.x, p.z) ; p.x += uAim.x; p.z += -14150.0; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`, /* glsl */ `varying float vK; void main() { gl_FragColor = vec4(vec3(0.045, 0.04, 0.045) * vK + uSunlight * 0.02 * vK, 1.0); }`, false);
  (birds.material as T.ShaderMaterial).depthWrite = true;

  root.add(steam, spray, mist, halo, rain, snow, birds);
  return { root, kick, mist, beam, halo, rain, snow };
};
