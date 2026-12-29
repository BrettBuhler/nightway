// Makes the phone-size pictures in src/tex/small from the full ones in src/tex. A phone draws a road tile about 90 pixels wide, so it needs far less detail.
// Usage: node tools/small-textures.mjs
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
const width = (name) => (name === 'trees' ? 1200 : name === 'trees-normal' ? 600 : name.startsWith('bitumen') ? 512 : 256);
let total = 0;
await Promise.all(readdirSync('src/tex').filter((f) => /\.(avif|webp)$/.test(f)).map(async (f) => {
  const [name, type] = f.split('.'), p = sharp(`src/tex/${f}`).resize(width(name));
  const { size } = await (type === 'webp' ? p.webp({ quality: 74, alphaQuality: 80, effort: 6 }) : p.avif(name.endsWith('-detail') ? { quality: 70, chromaSubsampling: '4:4:4', effort: 6 } : { quality: 66, effort: 6 })).toFile(`src/tex/small/${f}`);
  total += size; console.log(name, (size / 1024).toFixed(1), 'KB');
}));
console.log('total', total >> 10, 'KB');
