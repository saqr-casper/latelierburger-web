// Paints the burger's maps once and saves them to public/media/burger/ (the page only loads
// these files). Run after changing src/scripts/burger-textures.ts:
//   node scripts/bake-burger.mjs
// Node runs the TypeScript module as it is; PNGs are written here, then converted to WebP by
// Python (Pillow) for colour maps.
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { bakeAll } from '../src/scripts/burger-textures.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '../public/media/burger');
mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
function png({ width, height, data }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const o = y * (width * 3 + 1) + 1 + x * 3;
      raw[o] = data[i];
      raw[o + 1] = data[i + 1];
      raw[o + 2] = data[i + 2];
    }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const t0 = Date.now();
const { maps, layout } = bakeAll(1024);
const files = [];
for (const m of maps) {
  const f = join(out, `${m.name}.png`);
  writeFileSync(f, png(m));
  files.push(f);
}
// WebP for every map (lossy for colour, near-lossless for relief, which banding would show).
execFileSync('python', [
  '-c',
  `import sys
from PIL import Image
for f in sys.argv[1:]:
    im = Image.open(f).convert('RGB')
    q = dict(quality=86, method=6) if f.endswith('-color.png') else dict(quality=92, method=6)
    im.save(f[:-4] + '.webp', **q)
    print(f.split('/')[-1].split(chr(92))[-1][:-4], im.size)`,
  ...files,
], { stdio: 'inherit' });
files.forEach((f) => unlinkSync(f));
writeFileSync(join(out, 'burger.json'), JSON.stringify(layout, null, 1));
console.log(`baked ${maps.length} maps in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
