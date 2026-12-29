// The drive: camera, lights, moving things and the lens. The page tells it how far along the road to be.
import * as T from 'three';
import { type Stop } from '../content';
import { createAir, lit } from './air';
import { createBloom, slim } from './bloom';
import { createMaterials, grain, noise, world } from './materials';
import type { Point, Spots } from './lift';
import { CROSS, CROSSINGS, GANTRY, HOUSE, LENGTH, LIFTED, PANEL, RIVER, ROAD, ROOF, SHARP, SNOW, START, at, centre, lean, ramp, roofAt, scrollLength, zoomFor } from './road';
import { sky } from './sky';
import { BAYS, buildTown, type Still } from './town';
import { createVehicles, type Kind } from './vehicles';

const FOV = 34, PITCH = 0.27, LAMPS = 4;
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const snowy = (s: number) => ramp(SNOW[0], SNOW[1], s) * (1 - ramp(SNOW[2], SNOW[3], s));
const pause = () => new Promise((r) => setTimeout(r));
/** Part of the scene, for preparing on its own. */
const only = (list: T.Object3D[]) => ({ traverse: (f: (o: T.Object3D) => void) => list.forEach(f), traverseVisible: (f: (o: T.Object3D) => void) => list.forEach(f) }) as T.Object3D;

/** Two overlapping low beams with a soft cut-off. */
const cookie = () => {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), x = c.getContext('2d')!, d = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const u = i / 127.5 - 1, w = 1 - j / 127.5; let a = 0;
    for (const k of [-0.2, 0.2]) { const e = (u - k) / 0.42, f = (w + 0.05) / 0.3; a += Math.exp(-(e * e + f * f) * 1.5) + 0.32 * Math.exp(-(((u - k) / 0.8) ** 2 + ((w + 0.3) / 0.5) ** 2) * 1.6); }
    a *= 1 - ease(0.1, 0.26, w - Math.max(0, u) * 0.12); a *= 1 - ease(0.75, 1, Math.hypot(u, w)); a *= 0.93 + 0.07 * Math.sin(u * 46);
    const q = (j * 256 + i) * 4; d.data[q] = d.data[q + 1] = d.data[q + 2] = Math.min(255, a * 190); d.data[q + 3] = 255;
  }
  x.putImageData(d, 0, 0); const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; return t;
};

/** Times the graphics chip, where the browser allows it. */
const createClock = (gl: WebGL2RenderingContext) => {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), waiting: WebGLQuery[] = []; let open: WebGLQuery | null = null, n = 0, ms = 0;
  return {
    start: () => { if (ext && n++ % 6 === 0 && waiting.length < 4) { open = gl.createQuery(); if (open) gl.beginQuery(ext.TIME_ELAPSED_EXT, open); } },
    stop: () => {
      if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(open); open = null; }
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) { const q = waiting.shift()!; if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; ms = ms ? ms + (t - ms) * 0.2 : t; } gl.deleteQuery(q); }
    },
    read: () => ms,
  };
};

/**
 * phone: smaller pictures and lighter shadows. landed: skip the opening move, because a picture of the street is already showing. from: where along the road to start.
 * bake: for tools/bake.mjs. An empty street seen without perspective, at this many pixels per unit.
 */
export const createScene = async (canvas: HTMLCanvasElement, { calm, phone, landed, from, bake = 0 }: { calm: boolean; phone: boolean; landed: boolean; from: number; bake?: number }) => {
  performance.mark('start');
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.NoToneMapping;
  const scene = new T.Scene(), camera = bake ? new T.OrthographicCamera(-1, 1, 1, -1, 500, 5000) : new T.PerspectiveCamera(FOV, 1, 500, 5000);
  const m = createMaterials(renderer, phone); await pause();
  const town = buildTown(m); await pause();
  const vehicles = createVehicles(m); await pause();
  const air = createAir(town.puffs);
  scene.add(town.root, air.root);

  // A soft grey sky, brighter at the edges, for reflections and fill.
  {
    const s = new T.Scene(); s.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.ShaderMaterial({ uniforms: grain, side: T.BackSide, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 p; ${noise} void main() { vec3 d = normalize(p); float cloud = fbm(d.xz / max(d.y + 0.3, 0.2) * 2.2); float a = mix(1.0, 0.62, smoothstep(0.0, 0.8, d.y)) * (0.55 + 0.9 * cloud); a += 2.2 * smoothstep(0.3, 0.0, abs(d.y - 0.1)) * smoothstep(0.55, 0.9, noise(vec2(atan(d.x, d.z) * 3.0, 1.0))); gl_FragColor = vec4(vec3(d.y < -0.02 ? 0.22 : a * 1.15), 1.0); }` })));
    const p = new T.PMREMGenerator(renderer); scene.environment = p.fromScene(s, 0.02).texture; p.dispose();
  }

  // --- Lights.
  const sun = new T.DirectionalLight(0xffffff, 1); sun.castShadow = true; const SUN = phone ? 1024 : 2048; sun.shadow.mapSize.set(SUN, SUN); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.6; sun.shadow.radius = 2.4; sun.shadow.autoUpdate = false; // see `turns`
  const REACH = 1250; Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 10, far: 6500 });
  const spot = (colour: number, angle: number, size: number) => { const l = new T.SpotLight(colour, 1, 1100, angle, 1, 2); if (size) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.0008; l.shadow.normalBias = 1.2; l.shadow.radius = 3; l.shadow.camera.near = 12; l.shadow.camera.far = 900; } scene.add(l, l.target); return l; };
  const beamLight = spot(0xffe6bd, 0.6, phone ? 512 : 1024); beamLight.map = cookie(); beamLight.shadow.autoUpdate = false; beamLight.shadow.camera.near = 6; beamLight.shadow.camera.far = 2200; beamLight.decay = 1.45; beamLight.distance = 1700;
  const lampLights = Array.from({ length: LAMPS }, () => { const l = spot(0xffa65c, 1.16, phone ? 384 : 768); l.shadow.autoUpdate = false; return { l, now: -1 }; });
  const glowLights = [0, 1].map(() => spot(0xffffff, 1, 0));
  if (phone && innerWidth < 700) for (const l of glowLights) scene.remove(l, l.target); // they light places beside the road that a narrow screen doesn't show, and every light makes each surface slower to prepare
  scene.add(sun, sun.target);

  // --- Vehicles near the camera, drawn as instances.
  const unseen = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const MAX = 26, kinds = Object.keys(vehicles) as Kind[];
  const fleet = Object.fromEntries(kinds.map((k) => {
    const v = vehicles[k], body = new T.InstancedMesh(v.body, v.material, MAX), trim = new T.InstancedMesh(v.trim, m.solid, MAX), shade = new T.InstancedMesh(v.shade, unseen, MAX);
    shade.instanceMatrix = body.instanceMatrix; shade.castShadow = true; shade.frustumCulled = false; scene.add(shade);
    for (const q of [body, trim]) { q.receiveShadow = true; q.frustumCulled = false; q.setColorAt(0, new T.Color(1, 1, 1)); scene.add(q); }
    for (let i = 0; i < MAX; i++) trim.setColorAt(i, new T.Color(1, 1, 1));
    return [k, { body, trim, shade, n: 0 }];
  })) as unknown as Record<Kind, { body: T.InstancedMesh; trim: T.InstancedMesh; shade: T.InstancedMesh; n: number }>;
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(1, 10, 6), new T.MeshBasicMaterial(), 160); bulbs.frustumCulled = false; bulbs.setColorAt(0, new T.Color()); scene.add(bulbs);
  const pools = air.beam(40), poolsRed = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec2 p; varying vec3 c; void main() { p = uv * 2.0 - 1.0; c = instanceColor; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 p; varying vec3 c; void main() { float a = max(0.0, 1.0 - length(p)); gl_FragColor = vec4(c * a * a, 1.0); }' }), 40);
  poolsRed.setColorAt(0, new T.Color()); poolsRed.frustumCulled = false; scene.add(pools, poolsRed);
  const M = new T.Matrix4(), M2 = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color();
  let bulbCount = 0, poolCount = 0;
  const bulb = (base: T.Matrix4, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: T.Color) => { if (bulbCount >= 160) return; M2.compose(V.set(x, y, z), Q.identity(), S.set(sx, sy, sz)).premultiply(base); bulbs.setMatrixAt(bulbCount, M2); bulbs.setColorAt(bulbCount++, c); };
  const HEAD = new T.Color(1, 0.88, 0.68), RED = new T.Color(1, 0.035, 0.02), AMBER = new T.Color(1, 0.4, 0.05);
  /** Lamps and light pools for one vehicle. */
  const lamps = (k: Kind, base: T.Matrix4, head: number, red: number, pool: boolean) => {
    const { long, wide } = vehicles[k].spec, x = wide * 0.37, y = k === 'van' || k === 'truck' ? 31 : 24, z = long / 2;
    for (const i of [-1, 1]) { if (head > 0.01) bulb(base, i * x, y - 3, -z + 6, 6, 3.4, 4.4, C.copy(HEAD).multiplyScalar(head * 9)); bulb(base, i * x * 1.08, y + 4, z - 4, 4.4, 5, 3, C.copy(RED).multiplyScalar(red)); }
    if (pool && poolCount < 39) {
      M2.compose(V.set(0, 2.5, -z + 4), Q.identity(), S.set(330, 1, 520)).premultiply(base); pools.setMatrixAt(poolCount, M2); pools.setColorAt(poolCount, C.copy(HEAD).multiplyScalar(head * 0.42));
      M2.compose(V.set(0, 2.2, z + 26), Q.identity(), S.set(210, 1, 190)).premultiply(base); poolsRed.setMatrixAt(poolCount, M2); poolsRed.setColorAt(poolCount++, C.copy(RED).multiplyScalar(red * 0.05));
    }
  };

  // Our van.
  const van = new T.Group(), body = new T.Group();
  {
    const v = vehicles.van;
    for (const [g, mat] of [[v.body, v.material], [v.trim, m.solid]] as const) { const k = new T.Mesh(g, mat); k.receiveShadow = true; body.add(k); }
    const shade = new T.Mesh(v.shade, unseen); shade.castShadow = true; body.add(shade);
    van.add(body); scene.add(van);
  }
  const wiperGeometry = (() => { const g = new T.BoxGeometry(1.4, 1, 33).translate(0, 0, -15).toNonIndexed(), n = g.attributes.position.count; g.setAttribute('aTint', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(0.01), 3)); g.setAttribute('aInfo', new T.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 0.5)), 4)); return g; })();
  const slope = Math.atan2(44, 0.15 * 206), wipers = [-1, 1].map((k) => { const pivot = new T.Group(), arm = new T.Mesh(wiperGeometry, m.solid); pivot.position.set(k * 13 + 9, 50.5, (0.122 - 0.5) * 206); pivot.rotation.x = slope; arm.rotation.y = Math.PI; pivot.add(arm); body.add(pivot); return arm; });

  // Traffic. Two lanes pass by on their own time. Cars at side streets wait for the van.
  const lanes = Array.from({ length: 22 }, (_, i) => ({ kind: (['suv', 'sedan', 'truck', 'sedan', 'van'] as Kind[])[i % 5], dir: i % 2 ? 1 : -1, from: (i * 1511 + (i % 3) * 370) % 17000, speed: i % 2 ? 250 + (i % 4) * 14 : 390 + (i % 4) * 16, colour: new T.Color(i % 5 === 4 ? 0xffffff : town.PAINT[(i * 5) % town.PAINT.length]) }))
    .filter((c) => (c.dir > 0 ? c.from - 900 > 1100 || c.from - 900 < -2300 : c.from - 900 < 600 || c.from - 900 > 6000)); // leave the opening headline clear
  const waiting = CROSSINGS.flatMap((c, i) => [-1, 1].map((k) => ({ c, k, kind: (['sedan', 'suv', 'truck'] as Kind[])[(i + (k > 0 ? 1 : 0)) % 3], colour: new T.Color(town.PAINT[(i * 3 + k + 2) % town.PAINT.length]) })));

  // Trees, crates and fans near the camera.
  const CARD = 2200, trees = [...town.trees].sort((a, b) => a.s - b.s), slice = new T.InstancedBufferAttribute(new Float32Array(CARD * 4), 4);
  const canopy = new T.InstancedMesh((() => { const g = new T.PlaneGeometry(2, 2, 4, 4).rotateX(-Math.PI / 2), n = g.attributes.position.count; g.setAttribute('aInfo', new T.Float32BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aTint', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aSlice', slice); return g; })(), m.leaves, CARD);
  canopy.customDepthMaterial = m.leafShadow; canopy.castShadow = canopy.receiveShadow = true; canopy.frustumCulled = false; canopy.setColorAt(0, C); scene.add(canopy);
  const crates = new T.InstancedMesh((() => { const g = new T.BoxGeometry(1, 1, 1), n = g.attributes.position.count; g.setAttribute('aInfo', new T.Float32BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aTint', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); return g; })(), m.box, 18);
  crates.castShadow = crates.receiveShadow = true; crates.frustumCulled = false; for (let i = 0; i < 18; i++) crates.setColorAt(i, C.setScalar(0.8 + ((i * 37) % 10) / 22)); scene.add(crates);
  const fans = new T.InstancedMesh((() => { const g = new T.BufferGeometry(), p: number[] = []; for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832, r = (t: number, k: number) => [Math.cos(t) * k, 0, Math.sin(t) * k]; p.push(0, 0, 0, ...r(a + 0.62, 1), ...r(a, 1)); } g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const n = p.length / 3; g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('aTint', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(0.42), 3)); g.setAttribute('aInfo', new T.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => [0.45, 0.6, 0, 0][i % 4]), 4)); return g; })(), m.solid, 90);
  fans.frustumCulled = false; scene.add(fans);

  let filled = 1e9;
  const fill = (s: number, reach: number) => {
    if (Math.abs(filled - s) < 60) return; filled = s; let n = 0;
    for (const t of trees) {
      if (t.s < s - reach || t.s > s + reach || Math.abs(t.x - centre(s)) > reach * 1.35) continue;
      for (let copy = 0; copy < (t.row === 3 ? 1 : 2); copy++) for (let i = 0; i < 6; i++) {
        if (n >= CARD) break; const yaw = t.yaw + copy * 2.2, h = t.tall * (0.2 + 0.8 * ((i + copy * 0.5 + 0.5) / 6.5)) * (copy ? 0.95 : 1);
        M.compose(V.set(t.x, t.base + h, t.z), Q.setFromAxisAngle(S.set(0, 1, 0), yaw), S.set(t.r, t.r, t.r)); canopy.setMatrixAt(n, M); canopy.setColorAt(n, t.colour); slice.setXYZW(n++, t.row, i, t.yaw, yaw);
      }
    }
    canopy.count = n; canopy.instanceMatrix.needsUpdate = canopy.instanceColor!.needsUpdate = slice.needsUpdate = true;
  };

  // --- Lens: bloom, film curve, a little motion blur, vignette and grain.
  const target = new T.WebGLRenderTarget(4, 4, { ...slim, samples: 4, resolveDepthBuffer: false }); // nothing reads depth, so don't copy it
  const bloom = createBloom(target.texture);
  const lens = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tScene: { value: target.texture }, tGlow: { value: bloom.texture }, uGlow: { value: 0.1 }, ...grain, uMove: { value: new T.Vector2() }, uVan: { value: new T.Vector4() }, uTurn: { value: 0 }, uSize: { value: new T.Vector2() }, uTime: { value: 0 }, uExposure: { value: 1 }, uFade: { value: 0 }, uFocus: { value: 0 }, uSharp: { value: new T.Vector3() } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vP; uniform sampler2D tScene, tGlow; uniform float uGlow; uniform vec2 uMove, uSize; uniform vec4 uVan; uniform float uTurn, uTime, uExposure, uFade, uFocus; uniform vec3 uSharp; ${noise}
      vec3 film(vec3 x) { // ACES fit by Stephen Hill
        x = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
        return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * x, 0.0, 1.0); }
      float still(vec2 p) { vec2 d = (p - uVan.xy) * uSize; float c = cos(uTurn), s = sin(uTurn); d = abs(vec2(c * d.x - s * d.y, s * d.x + c * d.y)) - uVan.zw; return smoothstep(-6.0, 8.0, max(d.x, d.y)); }
      void main() {
        vec3 c = texture2D(tScene, vP).rgb; float here = still(vP);
        if (uSharp.z > 0.0 && uFocus < 0.5) { // drawn smaller than the screen: bring the edges back
          vec3 l = texture2D(tScene, vP - vec2(uSharp.x, 0.0)).rgb, r = texture2D(tScene, vP + vec2(uSharp.x, 0.0)).rgb, u = texture2D(tScene, vP + vec2(0.0, uSharp.y)).rgb, d = texture2D(tScene, vP - vec2(0.0, uSharp.y)).rgb;
          c = clamp(c + (c - (l + r + u + d) * 0.25) * uSharp.z, min(c, min(min(l, r), min(u, d))), max(c, max(max(l, r), max(u, d)))); }
        if (dot(uMove * uSize, uMove * uSize) > 2.0 && here > 0.0) { float w = 1.0, j = hash(gl_FragCoord.xy + uTime) - 0.5; for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec2 q = vP + uMove * (float(i) + j) / 8.0; float k = still(q) * here; c += texture2D(tScene, q).rgb * k; w += k; } c /= w; }
        vec2 e = vP - 0.5; float r2 = dot(e, e); vec2 ab = e * r2 * 0.0035; c.r = mix(c.r, texture2D(tScene, vP - ab).r, 0.8 * step(dot(uMove * uSize, uMove * uSize), 2.0)); c.b = mix(c.b, texture2D(tScene, vP + ab).b, 0.8 * step(dot(uMove * uSize, uMove * uSize), 2.0));
        if (uFocus > 0.004) { // out of focus: a ring of samples, brightest lights kept round
          vec3 s = c; float w = 1.0, turn = hash(gl_FragCoord.xy) * 6.2832; for (int i = 1; i < 13; i++) { float a = float(i) * 2.39996 + turn * 0.35, r = sqrt(float(i) / 13.0) * 9.0 * uFocus; vec3 q = min(texture2D(tScene, vP + vec2(cos(a), sin(a)) * r / uSize).rgb, 2.5); s += q; w += 1.0; }
          c = s / w * (1.0 - 0.52 * uFocus); }
        c += texture2D(tGlow, vP).rgb * uGlow * (1.0 - 0.45 * uFocus); c = film(c * uExposure * (1.0 - 0.85 * smoothstep(0.12, 0.62, r2)) * uFade); c = pow(c, vec3(1.0 / 2.2)); float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l), c, 1.08);
        c = mix(c, vec3(0.039, 0.063, 0.157), 0.5 * clamp((length((vP - vec2(0.5, 0.45)) / vec2(0.707, 0.778)) - 0.5) / 0.7, 0.0, 1.0)); // darker towards the corners
        c += (hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) * (0.032 - 0.018 * l); gl_FragColor = vec4(c, 1.0); }`,
  });
  if (bake) for (const [from, to] of [['0.85 * smoothstep(0.12, 0.62, r2)', '0.0'], ['0.5 * clamp((length(', '0.0 * clamp((length('], ['(0.032 - 0.018 * l)', '0.0'], ['* 0.0035', '* 0.0']]) { if (!lens.fragmentShader.includes(from)) throw new Error('lens changed'); lens.fragmentShader = lens.fragmentShader.replace(from, to); } // the page adds its own lens
  const lensScene = new T.Scene(), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), screen = new T.Mesh(new T.PlaneGeometry(2, 2), lens); screen.frustumCulled = false; lensScene.add(screen);

  let shown = -1, shownFocus = 0; // the last frame drawn
  const best = Math.min(devicePixelRatio, 1.25);
  let w = 0, h = 0, zoom = 1, compact = false, ratio = 1; // ratio: how finely the street is drawn, compared with the screen
  const size = () => { const a = Math.round(w * best * ratio), b = Math.round(h * best * ratio); target.setSize(a, b); bloom.setSize(a, b); lens.uniforms.uSharp.value.set(1 / a, 1 / b, (1 - ratio) * 1.5); };
  const resize = () => { shown = -1; w = innerWidth; h = innerHeight; zoom = bake || zoomFor(w, h); compact = w / zoom < 1380; if (camera instanceof T.PerspectiveCamera) camera.aspect = w / h; else Object.assign(camera, { left: -w / zoom / 2, right: w / zoom / 2, top: h / zoom / 2, bottom: -h / zoom / 2 }); renderer.setPixelRatio(best); renderer.setSize(w, h, false); size(); filled = 1e9; };
  resize();

  // The moon sits where its reflection lands on the river as the van crosses the bridge.
  const aim = new T.Vector3(), eye = new T.Vector3();
  const moonDir = (() => { const s = (RIVER[0] + RIVER[1]) / 2, spot = at(s + 40, 520), dist = 450 / Math.tan((FOV / 2) * (Math.PI / 180)); const e = new T.Vector3(centre(s), Math.cos(PITCH) * dist, -s + Math.sin(PITCH) * dist).sub(new T.Vector3(spot.x, -80, spot.y)).normalize(); return new T.Vector3(-e.x, e.y, -e.z); })();
  world.uMoonDir.value.copy(moonDir);

  let last = START, speed = 0, brake = 0, turn = 0, roll = 0, found = 0, opening = calm || landed ? 1 : 0, frame = 0, sprayed = 0;
  const vp = new T.Matrix4(), now3 = new T.Vector3(), nose = new T.Vector3(), ahead = new T.Vector3();

  const prev = new T.Vector3(centre(START), 0, -START), clock = createClock(renderer.getContext() as WebGL2RenderingContext);

  /** p: 0 to 1 along the route. time in seconds. focus: 1 softens and dims the street, so lifted copy stands out. away: see world.uAway. */
  const draw = (p: number, time: number, dt: number, focus = 0, away: number[] = [0, 0, 0, 0]) => {
    if (calm && p === shown && focus === shownFocus && world.uAway.value.toArray().every((v, i) => v === away[i]) && found <= 0 && !queue.length && !settling.length) return; // nothing to redraw
    if (queue.length || settling.length) settle();
    shown = p; shownFocus = focus; world.uAway.value.fromArray(away); lens.uniforms.uFocus.value = focus;
    const s = START + p * (LENGTH - START - 60), now = sky(p), t = calm ? 4 : time; frame++;
    const v = dt > 0 ? (s - last) / dt : 0; last = s; const slowing = Math.abs(v) < Math.abs(speed) - 4;
    speed += (v - speed) * Math.min(1, dt * 3.5); brake += ((slowing || Math.abs(v) < 6 || calm ? 1 : 0) - brake) * (calm ? 1 : Math.min(1, dt * 7));
    if (opening < 1) opening = p > 0.004 ? Math.min(1, opening + dt) : Math.min(1, opening + dt / 3.2);
    const land = 1 - (1 - opening) ** 3, rush = calm ? 0 : Math.min(1, Math.abs(speed) / 4200);

    // Camera: a drone that trails the van and leans back a little at speed.
    const back = h * 0.235 / zoom, sc = s + back, dist = (h / zoom / 2 / Math.tan((FOV / 2) * (Math.PI / 180))) * (1 + rush * 0.05 + (1 - land) * 0.42), pitch = PITCH + (1 - land) * 0.42 + rush * 0.03;
    aim.set(bake ? centre(sc) : centre(s) * 0.8 + centre(s + 260) * 0.2, 0, -sc);
    eye.set(aim.x + (calm ? 0 : Math.sin(time * 0.37) * 3), Math.cos(pitch) * dist, aim.z + Math.sin(pitch) * dist);
    camera.position.copy(eye); camera.up.set(0, 0, -1); camera.lookAt(aim); camera.near = dist * 0.35; camera.far = dist * 2.4; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    // Van.
    const o = at(s, 0), angle = lean(s + 40 * Math.sign(speed || 1)), was = turn; turn += (angle - turn) * (calm ? 1 : Math.min(1, dt * 9)); roll += (((turn - was) / Math.max(dt, 0.008)) * 0.09 - roll) * Math.min(1, dt * 6);
    const hum = calm ? 0 : Math.sin(time * 33) * 0.16 + Math.sin(time * 9.7) * 0.3 * rush;
    van.position.set(o.x, 0, o.y); van.rotation.y = -turn; body.rotation.set((brake - 0.5) * -0.012 + Math.min(0.02, rush * 0.02), 0, Math.max(-0.05, Math.min(0.05, roll))); body.position.y = hum; van.updateMatrixWorld();
    ahead.set(Math.sin(turn), 0, -Math.cos(turn)); nose.set(o.x, 30, o.y).addScaledVector(ahead, 101);
    const wipe = now.rain > 0.05 && !calm ? 0.5 - 0.5 * Math.cos(time * 5.4) : 0; wipers.forEach((a) => (a.rotation.y = Math.PI / 2 + 0.12 + wipe * 1.5));

    // Sky and lights.
    const night = bake ? 0 : 1 - ease(0.05, 2.6, now.sun); found = Math.max(0, found - dt * 0.4);
    world.uTime.value = t; world.uRain.value = calm ? 0 : now.rain; world.uWet.value = now.wet; world.uWindows.value = now.windows; world.uLamps.value = now.lamps; world.uVan.value = s; world.uDome.value.setRGB(...now.dome); world.uCamPos.value.copy(eye); world.uMoon.value = now.moon;
    lit.uAim.value.copy(aim); lit.uNose.value.copy(nose); lit.uAhead.value.copy(ahead); lit.uBeam.value = night; lit.uSnow.value = calm ? 0 : now.snow; lit.uMist.value = now.mist; lit.uSpan.value = Math.max(1, w / zoom / 1450, h / zoom / 1000); lit.uSunlight.value.setRGB(...now.sunColour).multiplyScalar(now.sun);
    const day = now.sun > 0.001; if (day) V.set(-Math.cos(now.rise), Math.sin(now.rise), -0.42).normalize(); else V.set(0.42, 1, -0.34).normalize();
    if (day) sun.color.setRGB(...now.sunColour); else sun.color.setRGB(0.55, 0.7, 1); sun.intensity = day ? now.sun : now.moon * 0.95;
    const grain = (2 * REACH) / SUN, gx = Math.round(aim.x / grain) * grain, gz = Math.round((aim.z - 60) / grain) * grain; sun.target.position.set(gx, 0, gz); sun.position.set(gx, 0, gz).addScaledVector(V, 2800); sun.target.updateMatrixWorld(); const turnOf = frame % 4; if (bake || turnOf === 1 || frame < 3) sun.shadow.needsUpdate = true; // One shadow map a frame: headlights, sun, headlights, a street lamp.
    if (night > 0.01 && turnOf % 2 === 0) beamLight.shadow.needsUpdate = true;

    const first = Math.round((sc - 60) / 470 - LAMPS / 2 + 0.5);
    for (let i = 0; i < LAMPS; i++) {
      const k = first + i, slot = lampLights[((k % LAMPS) + LAMPS) % LAMPS], lamp = town.lamps[k], q = lit.uLamp.value[((k % LAMPS) + LAMPS) % LAMPS];
      const flick = k === 3 && !calm ? 0.8 + 0.2 * Math.sign(Math.sin(time * 7) + Math.sin(time * 17.3) + 0.9) : 1, on = lamp ? now.lamps * flick : 0;
      slot.l.intensity = on * 520000 * (1 - 0.6 * snowy(lamp?.s ?? 0)); q.w = on; if (lamp) { q.set(lamp.head.x, lamp.head.y, lamp.head.z, on); slot.l.position.copy(lamp.head); slot.l.target.position.set(lamp.head.x, 0, lamp.head.z - 0.5); slot.l.target.updateMatrixWorld(); }
      if (on > 0.01 && (bake || slot.now !== k || (turnOf === 3 && (frame >> 2) % LAMPS === i))) { slot.now = k; slot.l.shadow.needsUpdate = true; }
    }
    beamLight.position.copy(nose); beamLight.position.y = 56; beamLight.target.position.copy(nose).addScaledVector(ahead, 420); beamLight.target.position.y = -40; beamLight.target.updateMatrixWorld(); beamLight.intensity = night * 180000 * (1 - 0.72 * snowy(s));
    glowLights.forEach((l, i) => { let best: (typeof town.glows)[number] | undefined, d = 1e9; town.glows.forEach((g, j) => { if (j % 2 === i && Math.abs(g.s - sc) < d) { d = Math.abs(g.s - sc); best = g; } }); if (!best) return; l.position.copy(best.at); l.target.position.set(best.at.x, 0, best.at.z - 0.5); l.target.updateMatrixWorld(); l.color.copy(best.colour); l.angle = best.angle; l.intensity = d < 2200 && !(compact && best.power === 0.3) ? best.power * 420000 * (best.s === HOUSE ? night : Math.max(now.lamps, 0.0)) : 0; });

    // Everything that moves.
    const reach = Math.max(h / zoom, w / zoom) * 0.62 + 520; fill(sc, reach); const near = (h / zoom) * (0.62 + (1 - land) * 0.5) + 300; // cars further off can't be seen, nor their shadows
    for (const k of kinds) fleet[k].n = 0; bulbCount = poolCount = 0;
    const add = (k: Kind, matrix: T.Matrix4, colour: T.Color) => { const f = fleet[k]; if (f.n >= MAX) return; f.body.setMatrixAt(f.n, matrix); f.body.setColorAt(f.n, colour); f.trim.setMatrixAt(f.n++, matrix); };
    for (const k of kinds) for (const c of town.cars[k]) if (Math.abs(c.s - sc) < near) add(k, c.matrix, c.colour);
    if (!bake) for (const c of lanes) {
      const L = 17000, q = ((((c.from + c.dir * c.speed * (calm ? 0 : time)) % L) + L) % L) - 900; if (Math.abs(q - sc) > near + 360 || q > 14520) continue; // the last stretch is empty
      const a = at(q, c.dir * 123), bend = lean(q); M.makeRotationY(-bend + (c.dir < 0 ? Math.PI : 0)).setPosition(a.x, 0, a.y); add(c.kind, M, c.colour); lamps(c.kind, M, night, 2.2 * night, true);
    }
    if (!bake) for (const c of waiting) {
      if (Math.abs(c.c - sc) > near) continue; const gone = Math.max(0, s - (c.c + CROSS + 130)), off = c.k * (ROAD + 175) - c.k * Math.pow(gone, 1.12) * 0.8; if (Math.abs(off) > 1900) continue;
      const a = at(c.c - c.k * -58, off); M.makeRotationY(-a.a + (c.k > 0 ? Math.PI / 2 : -Math.PI / 2)).setPosition(a.x, 0, a.y); add(c.kind, M, c.colour); lamps(c.kind, M, night, (gone > 0 ? 2.2 : 6) * night, true);
    }
    for (const k of kinds) { const f = fleet[k]; f.body.count = f.trim.count = f.shade.count = f.n; f.body.instanceMatrix.needsUpdate = f.trim.instanceMatrix.needsUpdate = f.body.instanceColor!.needsUpdate = true; }
    M.copy(body.matrixWorld); lamps('van', M, night * 1.15 + 0.04 + found * 0.8, night * (2.4 + brake * 9) + 0.15, false);
    if (found > 0) for (const i of [-1, 1]) for (const z of [-60, 0, 60]) bulb(M, i * 35, 80, z, 3, 3, 5, C.copy(AMBER).multiplyScalar(12 * Math.min(1, found) * (0.55 + 0.45 * Math.sin(time * 12))));
    M2.compose(V.set(0, 26, -100), Q.identity(), S.set(420, 1, 640)).premultiply(M); pools.setMatrixAt(poolCount, M2); pools.setColorAt(poolCount, C.copy(HEAD).multiplyScalar(night * 0.10 * (0.6 + now.rain + now.snow + now.mist * 0.6)));
    M2.compose(V.set(0, 2.2, 135), Q.identity(), S.set(250, 1, 230)).premultiply(M); poolsRed.setMatrixAt(poolCount, M2); poolsRed.setColorAt(poolCount, C.copy(RED).multiplyScalar(night * (0.1 + brake * 0.3)));
    pools.count = poolsRed.count = bake ? 0 : poolCount + 1; bulbs.count = bake ? 0 : bulbCount; van.visible = !bake; for (const q of [pools, poolsRed, bulbs]) { q.instanceMatrix.needsUpdate = true; q.instanceColor!.needsUpdate = true; }

    world.uTrack.value = t * 34; let n = 0;
    if (Math.abs(4250 - sc) < reach + 400) BAYS.forEach((d, b) => { for (let i = 0; i < 6; i++) { const u = (t * 34 + i * 32 + b * 11) % 191, a = at(d + ((i * 7) % 5) * 3 - 6, -694 + u), wide = 15 + ((i * 7 + b * 5) % 11), tall = 12 + ((i * 5 + b * 3) % 14); M.compose(V.set(a.x, 32 + tall / 2, a.y), Q.setFromAxisAngle(S.set(0, 1, 0), -a.a + ((i * 1.7 + b) % 0.5) - 0.25 + Math.PI / 2 * (i % 2)), S.set(wide, tall, wide * 1.3)); const drop = u > 184 || u < 5 ? 0 : 1; if (drop) crates.setMatrixAt(n++, M); } });
    crates.count = n; crates.instanceMatrix.needsUpdate = true; n = 0;
    for (const f of town.fans) if (n < 90 && Math.abs(f.s - sc) < reach) { M.compose(f.at, Q.setFromAxisAngle(S.set(0, 1, 0), calm ? 1 : time * f.speed), S.set(f.r, 1, f.r)); fans.setMatrixAt(n++, M); }
    fans.count = n; fans.instanceMatrix.needsUpdate = true;

    if (!calm && now.wet > 0.2 && Math.abs(speed) > 160) { sprayed += dt * Math.min(75, Math.abs(speed) * 0.05); while (sprayed > 1) { sprayed--; const k = Math.random() < 0.5 ? -1 : 1; now3.set(o.x + Math.cos(turn) * 28 * k, 5, o.y + Math.sin(turn) * 28 * k).addScaledVector(ahead, (Math.random() < 0.3 ? 60 : -72) + (Math.random() - 0.5) * 20); air.kick(now3, V.copy(ahead).multiplyScalar(-34 * Math.sign(speed)).add(S.set(Math.cos(turn) * k * 22, 0, Math.sin(turn) * k * 22)), Math.min(1, Math.abs(speed) / 900) * now.wet, t); } } else sprayed = 0;
    air.mist.position.set(aim.x, 0, aim.z); air.mist.visible = now.mist > 0.01; air.halo.visible = now.lamps > 0.01; air.rain.visible = now.rain > 0.01 && !calm; air.snow.visible = now.snow > 0.01 && !calm;

    clock.start(); renderer.setRenderTarget(target); renderer.render(scene, camera);
    bloom.render(renderer);
    const u = lens.uniforms; u.uGlow.value = 0.05 + night * 0.075; // how far the ground slid since the last frame
    V.set(aim.x, 0, aim.z).project(camera); S.set(prev.x, 0, prev.z).project(camera); u.uMove.value.set((S.x - V.x) * 0.5, (S.y - V.y) * 0.5).multiplyScalar(calm ? 0 : 0.5); if (u.uMove.value.length() > 0.05) u.uMove.value.setLength(0.05); prev.copy(aim);
    V.set(o.x, 50, o.y).project(camera); u.uVan.value.set(V.x * 0.5 + 0.5, V.y * 0.5 + 0.5, 46 * zoom, 116 * zoom); u.uTurn.value = turn; u.uSize.value.set(w, h); u.uTime.value = calm ? 0 : time % 60; u.uExposure.value = 1.25; u.uFade.value = calm ? 1 : Math.min(1, opening * 5);
    renderer.setRenderTarget(null); renderer.render(lensScene, flat);

    clock.stop();
  };
  // Prepare what can be seen from here first. The rest of the road is prepared while people look at this part.
  const near: T.Object3D[] = [], far: T.Mesh[] = [];
  scene.traverse((k) => {
    if (!(k instanceof T.Mesh)) return;
    if (k.parent === town.root && !bake) { k.geometry.computeBoundingBox(); const b = k.geometry.boundingBox!; if (-b.max.z > from + 1700 || -b.min.z < from - 1500) { k.visible = false; far.push(k); return; } }
    near.push(k);
  });
  const upload = async (list: Promise<T.Texture>[]) => { for (const t of list) { renderer.initTexture(await t); await pause(); } };
  performance.mark('built');
  renderer.setRenderTarget(target); await Promise.all([renderer.compileAsync(only(near), camera, scene).then(() => performance.mark('shaders')), upload(m.first).then(() => performance.mark('pictures'))]); fill(from, 1200);
  const culled = near.filter((k) => k.frustumCulled); for (const k of culled) k.frustumCulled = false;
  target.setSize(32, 32); camera.position.set(0, 3000, 0); camera.lookAt(0, 0, -1); for (const { l } of lampLights) l.shadow.needsUpdate = true; sun.shadow.needsUpdate = true;
  renderer.setRenderTarget(target); renderer.render(scene, camera); for (const k of culled) k.frustumCulled = true; filled = 1e9; size(); await pause();

  /** The rest of the road. Nearest first, a few pieces a frame, so nothing stalls. */
  const queue: T.Mesh[] = []; let settling: T.Mesh[] = [];
  const settle = () => { for (const k of settling) k.frustumCulled = true; settling = queue.splice(0, 3); for (const k of settling) { k.visible = true; k.frustumCulled = false; } };
  const finish = async () => {
    const start = (k: T.Mesh) => Math.abs(-k.geometry.boundingBox!.max.z - from);
    await upload(m.later.map((load) => load())); renderer.setRenderTarget(target); await renderer.compileAsync(only(far), camera, scene);
    queue.push(...far.sort((a, b) => start(a) - start(b))); performance.mark('rest'); shown = -1;
  };

  const view = new T.Matrix4(), plane = new T.Matrix4(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3();
  return {
    draw, resize, finish, load: clock.read, quality: (q: number) => { if (q !== ratio) { ratio = q; size(); } },
    /** Page scroll needed to drive the whole route. */
    pixels: () => scrollLength(w, h),
    /** Page scroll that puts a place in the middle of the screen. */
    scrollFor: (s: number) => Math.max(0, (s - START) * zoom - h * 0.235),
    /**
     * CSS transform that lays a page element on a roof, or hangs it over the road. Its box is laid out SHARP times too big, so the browser can draw the text once and only shrink it.
     * `k` lifts it: 0 is home, 1 is flat in the middle of the screen, leaning by `tilt`. Also gives the corners of both places.
     */
    place: (q: Stop, s: number, box: { w: number; h: number }, k = 0, tilt = { x: 0, y: 0 }): { css: string; spots: Spots | null } | null => {
      const over = compact || q.side === 0, o = at(s, over ? 0 : roofAt(q.side)), up = over ? GANTRY : q.kind === 'quote' ? ROOF.high - 8 : ROOF.high + 3;
      V.set(o.x, up, o.y).project(camera); const y = (0.5 - V.y * 0.5) * h; if (k === 0 && (y < -h * 0.7 || y > h * 1.7)) return null;
      if (compact) return { css: `translate(${w / 2}px, ${y}px) rotate(${o.a * 0.35}rad) scale(${1 / SHARP}) translate(-50%, -50%)`, spots: null };
      const tip = over ? 0.42 : 0, c = Math.cos(o.a), n = Math.sin(o.a); X.set(c, 0, n); Y.set(-n * Math.cos(tip), -Math.sin(tip), c * Math.cos(tip)); Z.crossVectors(X, Y).negate();
      plane.makeBasis(X, Y, Z).setPosition(o.x, up, o.y); view.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1);
      const e = view.multiply(vp).multiply(plane).elements, d = e[15]; for (let i = 0; i < 16; i++) e[i] /= d; e[2] = e[6] = e[8] = e[9] = e[11] = e[14] = 0; e[10] = 1;
      const hw = over ? box.w / 2 + 5 : PANEL.wide / 2, hh = over ? box.h / 2 + 5 : PANEL.len / 2;
      // In the middle, the panel fits its copy with room to breathe.
      const cw = over ? hw : hw + LIFTED.side, ch = over ? hh : box.h / 2 + LIFTED.edge, cx = w / 2, cy = h / 2 + 22;
      const size = Math.min((h * 0.72) / (ch * 2), Math.max((w * 0.5) / (cw * 2), Math.min(1, (w - 60) / (cw * 2))), 1.8);
      const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const), home = corners.map(([i, j]) => { const x = i * hw, z = j * hh, q = e[3] * x + e[7] * z + 1; return [(e[0] * x + e[4] * z + e[12]) / q, (e[1] * x + e[5] * z + e[13]) / q] as Point; });
      const spots = { home, centre: corners.map(([i, j]) => [cx + i * cw * size, cy + j * ch * size] as Point) };
      if (k !== 0) {
        const to = [size, 0, 0, 0, 0, size, 0, 0, 0, 0, 1, 0, cx, cy, 0, 1], away = Math.sign(e[12] - cx) * Math.min(1, Math.abs(e[12] - cx) / 300);
        for (let i = 0; i < 16; i++) e[i] += (to[i] - e[i]) * k;
        // It swings a little in flight, like something picked up by one edge.
        const swing = Math.sin(Math.PI * Math.min(1, Math.max(0, k))) * 0.3 * away + tilt.x * k, nod = tilt.y * k; M.set(Math.cos(swing), 0, 0, 0, 0, Math.cos(nod), 0, 0, 0, 0, 1, 0, Math.sin(swing) / 900, Math.sin(nod) / 900, 0, 1); view.multiply(M);
      }
      M.makeScale(1 / SHARP, 1 / SHARP, 1).setPosition(-box.w / 2, -box.h / 2, 0); view.multiply(M);
      return { css: `matrix3d(${Array.from(e, (v) => v.toFixed(7)).join(',')})`, spots };
    },
    /** Too narrow to see the roofs, so copy moves to signs over the road. */
    narrow: () => compact,
    find: () => { found = 1.8; },
    /** For tools/bake.mjs: one vehicle on its own, over black or white, lit as it would be at p. */
    portrait: (kind: Kind, paint: number | string, p: number, white: boolean) => {
      shown = -1; draw(p, 4, 0.02); const f = fleet[kind], seen = scene.children.map((k) => k.visible);
      for (const k of scene.children) if (!(k instanceof T.Light)) k.visible = k === f.body || k === f.trim;
      f.body.count = f.trim.count = 1; f.body.setMatrixAt(0, M.makeTranslation(aim.x, 0, aim.z)); f.trim.setMatrixAt(0, M); f.body.setColorAt(0, C.set(paint)); f.body.instanceMatrix.needsUpdate = f.trim.instanceMatrix.needsUpdate = f.body.instanceColor!.needsUpdate = true;
      scene.background = new T.Color(white ? 0xffffff : 0); lens.uniforms.uGlow.value = 0; renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(lensScene, flat);
      scene.background = null; scene.children.forEach((k, i) => (k.visible = seen[i]));
    },
  };
};
