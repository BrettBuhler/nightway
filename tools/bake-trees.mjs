// Bakes tree models into overhead slices: src/tex/trees.webp (colour, alpha) and trees-normal.webp.
// The models are too big for the repo. Download the four glTF folders from polyhaven.com (CC0), then:
//   node tools/bake-trees.mjs <folder that holds them>
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const models = resolve(process.argv[2]), three = resolve('node_modules/three');
const TILE = 400, SLICES = 6;
const TREES = [['tree_small_02'], ['jacaranda_tree'], ['island_tree_01'], ['fir_tree_01', 'fir_tree_01_a_LOD0']];
const page = `<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module">
import * as T from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
window.bake = async (dir, only) => {
  const S = ${TILE} * 2, r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(S, S); r.setClearColor(0, 0); r.localClippingEnabled = true;
  const { scene } = await new GLTFLoader().loadAsync('/models/' + dir + '/' + dir + '.gltf');
  if (only) scene.traverse((o) => { if (o.isMesh || o.name.includes('LOD0')) { let q = o, ok = false; while (q) { if (q.name === only) ok = true; q = q.parent; } if (!ok && o.isMesh) o.visible = false; } });
  const box = new T.Box3(), all = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh && o.visible) { box.expandByObject(o); all.push(o); } });
  const mid = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3()), R = Math.max(size.x, size.z) / 2;
  const cam = new T.OrthographicCamera(-R, R, R, -R, 0.1, size.y * 4); cam.position.set(mid.x, box.max.y + size.y, mid.z); cam.up.set(0, 0, -1); cam.lookAt(mid.x, 0, mid.z);
  const lo = new T.Plane(new T.Vector3(0, 1, 0), 0), hi = new T.Plane(new T.Vector3(0, -1, 0), 0), planes = [lo, hi], out = [];
  const flat = new Map(), bump = new Map();
  for (const o of all) if (!flat.has(o.material)) {
    const m = o.material, base = { map: m.map, alphaTest: m.map && (m.transparent || m.alphaTest > 0) ? 0.35 : 0, side: T.DoubleSide, clippingPlanes: planes };
    flat.set(m, new T.MeshBasicMaterial(base));
    const n = new T.MeshBasicMaterial(base);
    n.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\\nvarying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\\nvN = mat3(modelMatrix) * normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\\nvarying vec3 vN;').replace('#include <opaque_fragment>', 'vec3 n = normalize(vN); if (n.y < 0.0) n = -n; gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);').replace('#include <colorspace_fragment>', '');
    };
    bump.set(m, n);
  }
  const src = new Map(all.map((o) => [o, o.material]));
  for (let i = 0; i < ${SLICES}; i++) {
    const a = 0.18 + 0.82 * (i / ${SLICES}), b = 0.18 + 0.82 * ((i + 1) / ${SLICES});
    lo.constant = -(box.min.y + size.y * a); hi.constant = box.min.y + size.y * b + 0.001;
    const pair = [];
    for (const set of [flat, bump]) { for (const o of all) o.material = set.get(src.get(o)); r.render(scene, cam); pair.push(r.domElement.toDataURL('image/png')); }
    out.push(pair);
  }
  r.dispose(); return { out, size: [size.x, size.y, size.z] };
};
window.ready = true;
</script>`;
const type = { '.js': 'text/javascript', '.gltf': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = createServer((q, a) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (u === '/') return a.setHeader('content-type', 'text/html'), a.end(page);
  const root = u.startsWith('/three/') ? three : models, f = resolve(join(root, u.replace(/^\/(three|models)\//, '')));
  if (!f.startsWith(root) || !existsSync(f)) return a.writeHead(404).end();
  a.setHeader('content-type', type[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(a);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', args: ['--disable-crash-reporter', '--disable-breakpad'] });
const colour = [], normal = [];
const png = (d) => Buffer.from(d.split(',')[1], 'base64');
// Bleed colour into the empty pixels, so edges do not go dark when the texture shrinks.
const tile = async (d) => {
  const small = await sharp(png(d)).resize(TILE - 4, TILE - 4).extend({ top: 2, bottom: 2, left: 2, right: 2, background: '#0000' }).png().toBuffer();
  const { data: p } = await sharp(small).raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { r += p[i]; g += p[i + 1]; b += p[i + 2]; n++; }
  n ||= 1;
  const near = await sharp(small).blur(3).raw().toBuffer();
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 255) {
    const k = p[i + 3] / 255, w = near[i + 3] > 12 ? 1 : 0, fill = [w ? near[i] : r / n, w ? near[i + 1] : g / n, w ? near[i + 2] : b / n];
    for (let c = 0; c < 3; c++) p[i + c] = p[i + c] * k + fill[c] * (1 - k);
  }
  return sharp(p, { raw: { width: TILE, height: TILE, channels: 4 } }).png().toBuffer();
};
for (const [row, [dir, only]] of TREES.entries()) {
  const tab = await browser.newPage(); tab.on('pageerror', (e) => console.log(dir, e.message));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`); await tab.waitForFunction(() => window.ready);
  const { out, size } = await tab.evaluate(([d, o]) => window.bake(d, o), [dir, only]); await tab.close();
  console.log(dir, size.map((v) => v.toFixed(1)).join(' x '));
  for (const [i, [c, n]] of out.entries()) { colour.push({ input: await tile(c), left: i * TILE, top: row * TILE }); normal.push({ input: await tile(n), left: i * TILE, top: row * TILE }); }
}
await browser.close(); server.close();
const sheet = { create: { width: TILE * SLICES, height: TILE * TREES.length, channels: 4, background: '#0000' } };
await sharp(sheet).composite(colour).webp({ quality: 74, alphaQuality: 70, exact: true }).toFile('src/tex/trees.webp').then((i) => console.log('trees', i.size));
await sharp(await sharp(sheet).composite(normal).png().toBuffer()).removeAlpha().resize(TILE * SLICES / 2).webp({ quality: 72 }).toFile('src/tex/trees-normal.webp').then((i) => console.log('normal', i.size));
await sharp('src/tex/trees.webp').flatten({ background: '#556' }).resize(1500).jpeg().toFile(process.argv[3] ?? '/dev/null');
