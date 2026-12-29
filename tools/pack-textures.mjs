// Shrinks Poly Haven materials (CC0) into src/tex. Usage: node tools/pack-textures.mjs <folder with name_diff.jpg, name_nor.jpg, name_rough.jpg>
// Each material becomes a colour file and a detail file: normal x, normal y, roughness.
import sharp from 'sharp';
import { join } from 'node:path';
const from = process.argv[2];
const LIST = { road: ['asphalt_02', 1024], walk: ['concrete_pavement_02', 768], gravel: ['gravel_floor_02', 768], bitumen: ['bitumen', 1024], brick: ['red_brick_03', 512], grass: ['leafy_grass', 1024], field: ['farm_furrows', 768], metal: ['rusty_painted_metal', 768], shingle: ['grey_roof_01', 1024], concrete: ['hangar_concrete_floor', 768] };
let total = 0;
await Promise.all(Object.entries(LIST).map(async ([name, [src, size]]) => {
  const read = (k) => sharp(join(from, `${src}_${k}.jpg`)).resize(size, size);
  const [n, r] = await Promise.all([read('nor').removeAlpha().raw().toBuffer(), read('rough').greyscale().raw().toBuffer()]);
  for (let i = 0; i < size * size; i++) n[i * 3 + 2] = r[i * (r.length / (size * size))];
  const a = await read('diff').avif({ quality: 56, effort: 5 }).toFile(`src/tex/${name}.avif`);
  const b = await sharp(n, { raw: { width: size, height: size, channels: 3 } }).avif({ quality: 58, chromaSubsampling: '4:4:4', effort: 5 }).toFile(`src/tex/${name}-detail.avif`);
  total += a.size + b.size; console.log(name, a.size >> 10, b.size >> 10, 'KB');
}));
console.log('total', total >> 10, 'KB');
