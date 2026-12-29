// Generates the app icons (PNG) with no dependencies: a teal square with a
// white barcode and a white "!" badge. Run: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TEAL = [15, 76, 92];
const WHITE = [255, 255, 255];
const AMBER = [255, 196, 0];
// Bar widths in units (1 = thin bar, 0 = gap marker handled below)
const BARS = [2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 2];

function design(pad) {
  // pad: fraction of the icon kept empty around the artwork (for maskable icons).
  const totalUnits = BARS.reduce((a, b) => a + b, 0) + BARS.length - 1;
  return (u, v) => {
    const x = (u - pad) / (1 - 2 * pad);
    const y = (v - pad) / (1 - 2 * pad);
    // Amber "!" badge top-right
    const bx = 0.76, by = 0.24, br = 0.17;
    const dx = x - bx, dy = y - by;
    if (dx * dx + dy * dy < br * br) {
      const inStem = Math.abs(dx) < 0.03 && dy > -0.11 && dy < 0.04;
      const inDot = dx * dx + (dy - 0.085) ** 2 < 0.032 ** 2;
      return inStem || inDot ? TEAL : AMBER;
    }
    // Barcode
    if (x > 0.16 && x < 0.84 && y > 0.38 && y < 0.8) {
      let pos = ((x - 0.16) / 0.68) * totalUnits;
      for (const w of BARS) {
        if (pos < w) return WHITE;
        pos -= w;
        if (pos < 1) return TEAL;
        pos -= 1;
      }
    }
    return TEAL;
  };
}

writeFileSync(join(out, 'icon-192.png'), png(192, design(0.04)));
writeFileSync(join(out, 'icon-512.png'), png(512, design(0.04)));
writeFileSync(join(out, 'apple-touch-icon.png'), png(180, design(0.06)));
writeFileSync(join(out, 'icon-maskable-512.png'), png(512, design(0.14)));
console.log('Icons written to', out);
