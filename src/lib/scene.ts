import { Container, Geometry, Graphics, Mesh, RenderTexture, Shader, Sprite, Texture, UniformGroup, WebGLRenderer } from 'pixi.js';
import { stops } from '../content';
import { GANTRY, HOUSE, LENGTH, RIVER, ROAD, START, at, centre, lean, random } from './road';
import { sky } from './sky';
import { screenFragment, screenVertex } from './shaders';
import { BAYS, buildGround, buildTown, buildVan, solidUniforms } from './town';

const paintTexture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  return Texture.from(el);
};

/** Soft round pool of light. */
const poolTexture = () => paintTexture(256, 256, (c) => {
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let i = 0; i <= 12; i++) { const t = i / 12; g.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 2.1)})`); }
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
});

/** One headlight beam, pointing up from the bottom middle. */
const beamTexture = () => paintTexture(256, 512, (c) => {
  const img = c.createImageData(256, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 256; x++) {
    const d = (511 - y) / 511, half = 0.045 + d * 0.40, off = Math.abs(x / 255 - 0.5) / half;
    const side = Math.max(0, 1 - off), edge = side * side * (3 - 2 * side);
    const fall = Math.pow(1 - d, 1.45) * Math.min(1, d * 22 + 0.35);
    const i = (y * 256 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = 255 * Math.min(1, edge * 1.25) * fall;
  }
  c.putImageData(img, 0, 0);
});

const grey = (r: number, g: number, b: number) => (Math.min(255, r * 255) << 16) | (Math.min(255, g * 255) << 8) | Math.min(255, b * 255);

export const createScene = async (canvas: HTMLCanvasElement, calm: boolean) => {
  const renderer = new WebGLRenderer();
  await renderer.init({ canvas, antialias: true, background: 0x0e1733, resolution: Math.min(devicePixelRatio, 2), autoDensity: true, width: innerWidth, height: innerHeight, preserveDrawingBuffer: false });

  const strips = buildGround();
  const { standing, lamps, spills } = buildTown();
  const pool = poolTexture(), beam = beamTexture();

  // 1. Ground in full daylight colour.
  const ground = new Container();
  strips.forEach((s) => ground.addChild(s.view));
  const parcels = BAYS.flatMap((s, b) => Array.from({ length: 4 }, (_, i) => {
    const g = new Graphics(), wide = 20 + ((i * 7 + b * 5) % 12);
    g.roundRect(-wide / 2, -13, wide, 26, 3).fill([0xc98b4e, 0xd9a866, 0xb87a45, 0xe5484d][(i + b) % 4]).rect(-2, -13, 4, 26).fill({ color: 0xf4e3bd, alpha: 0.8 });
    ground.addChild(g);
    return { g, s, t: i / 4 + b * 0.13 };
  }));
  const moon = new Graphics();
  ground.addChild(moon);
  const van = buildVan();
  ground.addChild(van);

  // 2. Light. Values are halved so lights can go brighter than white.
  const lightRoot = new Container(), light = new Container();
  const base = new Sprite(Texture.WHITE), shadows = new Graphics();
  lightRoot.addChild(base, light);
  light.addChild(shadows);
  const glow = (texture: Texture, tint: number, alpha: number) => {
    const s = new Sprite(texture);
    s.anchor.set(0.5); s.tint = tint; s.alpha = alpha; s.blendMode = 'add';
    return s;
  };
  const lampPools = lamps.map((l) => { const s = glow(pool, 0xffa94d, 0.62); s.position.set(l.hx, l.hy); s.scale.set(3.3); light.addChild(s); return s; });
  const spillPools = spills.map((l) => { const s = glow(pool, l.tint, 0.5); s.position.set(l.x, l.y); s.scale.set(l.size * 1.7, l.size * 1.7); light.addChild(s); return s; });
  // Depot strip lights, the moon on the river, and a porch light.
  const works = BAYS.flatMap((s) => [-400, -590].map((off) => { const g = glow(pool, 0xffd9a0, 0.62), o = at(s, off); g.position.set(o.x, o.y); g.scale.set(1.75, 1.35); light.addChild(g); return { g, s }; }));
  const moonAt = at((RIVER[0] + RIVER[1]) / 2 + 30, 500);
  const moonlight = glow(pool, 0xbfd4ff, 0.6); moonlight.position.set(moonAt.x, moonAt.y); moonlight.scale.set(3.4); light.addChild(moonlight);
  const porchAt = at(HOUSE - 40, 340), porch = glow(pool, 0xffc46b, 0.7); porch.position.set(porchAt.x, porchAt.y); porch.scale.set(1.3); light.addChild(porch);
  const rig = new Container();
  const beams = [-1, 1].map((side) => {
    const s = glow(beam, 0xffefc4, 0.66);
    s.anchor.set(0.5, 1); s.position.set(side * 30, -94); s.rotation = side * 0.035; s.scale.set(1.8, 1.7);
    rig.addChild(s); return s;
  });
  const cab = glow(pool, 0xffe3b8, 0.34); cab.scale.set(1.25); rig.addChild(cab);
  const tails = [-1, 1].map((side) => { const s = glow(pool, 0xff2f38, 0.4); s.position.set(side * 32, 120); s.scale.set(0.9, 1.25); rig.addChild(s); return s; });
  light.addChild(rig);

  // 3. The two multiplied together, with wet-road shine.
  const make = (scale: number) => RenderTexture.create({ width: innerWidth, height: innerHeight, resolution: renderer.resolution * scale, antialias: true });
  const groundTexture = make(1), lightTexture = make(0.5);
  const screenUniforms = new UniformGroup({
    uCam: { value: new Float32Array(2), type: 'vec2<f32>' },
    uView: { value: new Float32Array(2), type: 'vec2<f32>' },
    uZoom: { value: 1, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uRain: { value: 1, type: 'f32' },
    uRoad: { value: ROAD, type: 'f32' },
    uVan: { value: 0, type: 'f32' },
  });
  const screen = new Mesh({
    geometry: new Geometry({ attributes: { aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' } }, indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]) }) as never,
    shader: Shader.from({
      gl: { vertex: screenVertex, fragment: screenFragment },
      resources: { uGround: groundTexture.source, uLight: lightTexture.source, screen: screenUniforms },
    }) as never,
  });

  // 4. Things that stand up, then lamp glare and rain in the air.
  const town = new Container();
  town.sortableChildren = true;
  standing.forEach((b) => town.addChild(b.mesh));
  const air = new Container(), posts = new Graphics(), rain = new Graphics();
  air.addChild(posts);
  const LAMP = 0.15;
  const halos = lamps.map(() => { const s = glow(pool, 0xffb866, 0.55); air.addChild(s); return s; });
  const bulbs = lamps.map(() => { const s = glow(pool, 0xfff3d8, 1); air.addChild(s); return s; });
  const lens = [-1, 1].map(() => { const s = glow(pool, 0xfff3d0, 0.9); air.addChild(s); return s; });
  rain.blendMode = 'add';
  air.addChild(rain);
  const flakes = new Graphics();
  air.addChild(flakes);
  const gantries = stops.filter((q) => q.side === 0);
  const stage = new Container();
  stage.addChild(screen, town, air);

  const rand = random(5);
  const drops = Array.from({ length: 260 }, () => ({ u: rand(), v: rand(), t: rand(), k: 0.7 + rand() * 0.6 }));

  let w = 0, h = 0, zoom = 1;
  const resize = () => {
    w = innerWidth; h = innerHeight;
    zoom = Math.max(h / 900, w / 1500);
    if (w < 700) zoom = Math.max(w / 590, h / 1300);
    renderer.resize(w, h);
    groundTexture.resize(w, h); lightTexture.resize(w, h);
    base.width = w; base.height = h;
  };
  resize();

  let last = 0, brake = 0, speed = 0, tilt = 0, found = 0, camX = 0, camY = 0, compact = false;
  const lift = (x: number, y: number, up: number) => ({ x: w / 2 + (x - camX) * (1 + up) * zoom, y: h / 2 + (y - camY) * (1 + up) * zoom });
  /** p: 0 to 1 along the route. time in seconds. */
  const draw = (p: number, time: number, dt: number) => {
    const s = START + p * (LENGTH - START - 60), now = sky(p);
    const v = dt > 0 ? (s - last) / dt : 0;
    last = s;
    const slowing = Math.abs(v) < Math.abs(speed) - 4;
    speed += (v - speed) * Math.min(1, dt * 6);
    brake += ((slowing || Math.abs(v) < 6 ? 1 : 0) - brake) * Math.min(1, dt * 7);
    const o = at(s, 0), angle = lean(s + 40 * Math.sign(speed || 1));
    tilt += (angle - tilt) * (calm ? 1 : Math.min(1, dt * 9));
    const hum = calm ? 0 : Math.sin(time * 31) * 0.35;

    camX = o.x * 0.8 + centre(s + 260) * 0.2; camY = -s - (h * 0.235) / zoom;
    for (const c of [ground, light]) { c.scale.set(zoom); c.position.set(w / 2 - camX * zoom, h / 2 - camY * zoom); }
    van.position.set(o.x + hum, o.y); van.rotation = tilt;
    rig.position.copyFrom(van.position); rig.rotation = tilt;

    const near = (at: number, reach: number) => Math.abs(at - -camY) < h / 2 / zoom + reach;
    strips.forEach((k) => (k.view.visible = near(k.s, 620)));

    const a = now.ambient, sun = now.sun;
    base.tint = grey(a[0] * 0.5 + sun * 0.4, a[1] * 0.5 + sun * 0.3, a[2] * 0.5 + sun * 0.24);
    shadows.clear();
    if (sun > 0.02) {
      const dx = 1500 * (1.15 - sun * 0.4), dy = 520;
      for (const b of standing) if (near(b.s, 700)) {
        const far = b.base.map((q) => ({ x: q.x + dx * b.h, y: q.y + dy * b.h }));
        for (let i = 0; i < b.base.length; i++) {
          const j = (i + 1) % b.base.length;
          shadows.poly([b.base[i].x, b.base[i].y, b.base[j].x, b.base[j].y, far[j].x, far[j].y, far[i].x, far[i].y]);
        }
        shadows.poly(far.flatMap((q) => [q.x, q.y]));
      }
      shadows.fill({ color: grey(a[0] * 0.44, a[1] * 0.46, a[2] * 0.56), alpha: Math.min(1, sun * 2.2) });
    }

    posts.clear();
    lamps.forEach((l, i) => {
      const on = near(l.s, 520);
      lampPools[i].visible = halos[i].visible = bulbs[i].visible = on;
      if (!on) return;
      const flicker = i === 3 && !calm ? 0.82 + 0.18 * Math.sign(Math.sin(time * 7) + Math.sin(time * 17.3) + 0.9) : 1;
      lampPools[i].alpha = 0.62 * now.lamps * flicker;
      const foot = lift(l.x, l.y, 0), neck = lift(l.x, l.y, LAMP), head = lift(l.hx, l.hy, LAMP);
      posts.moveTo(foot.x, foot.y).lineTo(neck.x, neck.y).lineTo(head.x, head.y);
      halos[i].position.copyFrom(head); halos[i].scale.set(0.95 * zoom); halos[i].alpha = 0.5 * now.lamps * flicker;
      bulbs[i].position.copyFrom(head); bulbs[i].scale.set(0.2 * zoom); bulbs[i].alpha = now.lamps * flicker;
    });
    if (!compact) for (const q of gantries) if (near(q.s, 200)) {
      const a = at(q.s, -ROAD - 24), b = at(q.s, ROAD + 24), a0 = lift(a.x, a.y, 0), b0 = lift(b.x, b.y, 0), a1 = lift(a.x, a.y, GANTRY), b1 = lift(b.x, b.y, GANTRY);
      posts.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).lineTo(b1.x, b1.y).lineTo(b0.x, b0.y);
    }
    posts.stroke({ color: grey(0.05 + sun * 0.3, 0.07 + sun * 0.28, 0.15 + sun * 0.25), width: 5 * zoom, cap: 'round', join: 'round' });
    spillPools.forEach((q, i) => { q.visible = near(spills[i].s, 300); q.alpha = 0.55 * now.lamps * Math.min(1, now.windows * 2); });

    for (const k of parcels) {
      k.g.visible = near(k.s, 200);
      if (!k.g.visible) continue;
      const t = ((calm ? 0 : time * 0.16) + k.t) % 1, o = at(k.s, -690 + t * 190);
      k.g.position.set(o.x, o.y); k.g.rotation = o.a;
    }
    for (const k of works) k.g.visible = near(k.s, 400);
    moon.visible = moonlight.visible = near((RIVER[0] + RIVER[1]) / 2, 500);
    if (moon.visible) {
      moon.clear();
      for (let i = -14; i <= 14; i++) {
        const half = Math.sqrt(1 - (i / 14.6) ** 2) * 64, sway = (calm ? 0 : Math.sin(time * 1.1 + i * 0.55)) * (0.6 + Math.max(0, i + 4) * 0.42);
        moon.roundRect(moonAt.x - half + sway, moonAt.y + i * 4.4 - 2.5, half * 2, i > 2 ? 3.5 : 5, 1.7);
      }
      moon.fill(0xffffff);
      for (let i = 0; i < 26; i++) { // broken light on the water around it
        const a = (i * 2.39996) % 6.2832, r = 92 + ((i * 53) % 190), wide = 16 + ((i * 29) % 44);
        const sway = calm ? 0 : Math.sin(time * 0.9 + i) * 7;
        moon.roundRect(moonAt.x + Math.cos(a) * r - wide / 2 + sway, moonAt.y + Math.sin(a) * r * 0.86, wide, 3, 1.5);
      }
      moon.fill({ color: 0xffffff, alpha: 0.32 });
    }
    porch.visible = near(HOUSE, 500); porch.alpha = 0.7 - sun * 0.55;
    found = Math.max(0, found - dt * 0.4);

    const beamOn = 1 - sun * 0.85;
    beams.forEach((b) => (b.alpha = 0.56 * beamOn));
    cab.alpha = 0.34 * beamOn + Math.min(1, found * 1.5) * (0.35 + 0.2 * Math.sin(time * 9)); cab.scale.set(1.25 + found * 0.9);
    tails.forEach((b) => (b.alpha = (0.14 + brake * 0.26) * beamOn));
    lens.forEach((b, i) => {
      const side = i ? 30 : -30, c = Math.cos(tilt), n = Math.sin(tilt);
      const q = lift(van.x + side * c + 97 * n, van.y + side * n - 97 * c, 0);
      b.position.copyFrom(q); b.scale.set(0.42 * zoom); b.alpha = 0.85 * beamOn;
    });

    // Buildings furthest from the middle go first, so nearer ones overlap them.
    for (const b of standing) {
      b.mesh.visible = near(b.s, 420);
      if (b.mesh.visible) b.mesh.zIndex = -Math.hypot(b.x - camX, b.y - camY);
    }
    for (const u of [solidUniforms.uniforms, screenUniforms.uniforms]) { u.uCam[0] = camX; u.uCam[1] = camY; u.uView[0] = w; u.uView[1] = h; u.uZoom = zoom; }
    const su = solidUniforms.uniforms;
    su.uAmbient[0] = a[0]; su.uAmbient[1] = a[1]; su.uAmbient[2] = a[2];
    su.uSun = sun; su.uLamps = now.lamps; su.uWindows = now.windows;
    screenUniforms.uniforms.uTime = calm ? 1.3 : time; screenUniforms.uniforms.uRain = now.rain; screenUniforms.uniforms.uVan = s;

    // Rain falls away from the viewer, and only shows where a lamp catches it.
    rain.clear();
    if (!calm && now.rain > 0.02) {
      const lit = lamps.filter((l) => near(l.s, 200));
      if (lit.length) drops.forEach((d, i) => {
        const l = lit[i % lit.length], turn = d.u * 6.283, r = Math.sqrt(d.v) * 250;
        const t = (time * 1.5 * d.k + d.t) % 1, up = 0.42 * (1 - t);
        const x = l.hx + Math.cos(turn) * r, y = l.hy + Math.sin(turn) * r;
        const q = lift(x, y, up + 0.05), z = lift(x, y, up);
        rain.moveTo(q.x, q.y).lineTo(z.x, z.y);
      });
      rain.stroke({ color: 0xffd9a0, alpha: 0.26 * now.rain, width: 1.3 });
    }

    flakes.clear();
    if (!calm && now.snow > 0.02) {
      drops.forEach((d, i) => {
        const t = (time * 0.32 * d.k + d.t) % 1, up = 0.55 * (1 - t), drift = Math.sin(time * d.k + i) * 26;
        const front = i % 3 !== 0, r = front ? 120 + d.v * 560 : 0;
        const x = front ? van.x + Math.sin(tilt) * r + (d.u - 0.5) * (90 + r * 0.75) : camX + (d.u - 0.5) * (w / zoom), y = front ? van.y - r : camY + (d.v - 0.5) * (h / zoom);
        const q = lift(x + drift, y, up);
        flakes.circle(q.x, q.y, (1.4 + up * 5) * zoom);
      });
      flakes.fill({ color: 0xeaf1ff, alpha: 0.62 * now.snow });
    }

    renderer.render({ container: ground, target: groundTexture, clear: true });
    renderer.render({ container: lightRoot, target: lightTexture, clear: true });
    renderer.render({ container: stage });
  };
  return {
    draw, resize,
    /** Page scroll needed to drive the whole route. */
    pixels: () => (LENGTH - START - 60) * zoom,
    /** Page scroll that puts a place in the middle of the screen. */
    scrollFor: (s: number) => Math.max(0, (s - START) * zoom - h * 0.235),
    /** Where a place in the town is on screen right now. */
    project: (s: number, off: number, up: number) => { const o = at(s, off); return { ...lift(o.x, o.y, up), angle: o.a, scale: zoom * (1 + up) }; },
    /** Too narrow to see the roofs, so copy moves to signs over the road. */
    narrow: () => (compact = w / zoom < 1380),
    find: () => { found = 1.6; },
  };
};
