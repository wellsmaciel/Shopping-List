// Generates public/icons/*.png with no dependencies: node scripts/make-icons.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BG = [0x1d, 0x35, 0x57];
const BOX = [0xa8, 0xda, 0xdc];
const BAR = [0xf1, 0xfa, 0xee];

function inRound(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// Colour (or null for transparent) at unit coordinates u, v in 0..1.
function shade(u, v, scale, rounded) {
  if (rounded && !inRound(u, v, 0, 0, 1, 1, 0.2)) return null;
  const x = (u - 0.5) / scale;
  const y = (v - 0.5) / scale;
  for (const row of [-0.17, 0, 0.17]) {
    if (inRound(x, y, -0.24, row - 0.05, -0.12, row + 0.05, 0.025)) return BOX;
    if (inRound(x, y, -0.05, row - 0.03, 0.24, row + 0.03, 0.03)) return BAR;
  }
  return BG;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, scale, rounded) {
  const SS = 3;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  let o = 0;
  for (let py = 0; py < size; py++) {
    raw[o++] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shade((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, scale, rounded);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
        }
      }
      const n = SS * SS;
      raw[o++] = a ? Math.round(r / a) : 0;
      raw[o++] = a ? Math.round(g / a) : 0;
      raw[o++] = a ? Math.round(b / a) : 0;
      raw[o++] = Math.round((255 * a) / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), png(192, 1.3, true));
fs.writeFileSync(path.join(out, 'icon-512.png'), png(512, 1.3, true));
// Maskable: full-bleed background, content inside the central 80% safe zone.
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), png(512, 1, false));
