// Generates the app icons (the pixel huntaway on black) as PNGs, with no dependencies.
// Run: node scripts/make-icons.mjs   → public/icons/*.png
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

// Same sitting huntaway as src/widgets/dog.ts (20x20).
const DOG = [
  '....................',
  '............KKK.....',
  '...........KKKKK....',
  '..........KKKTKKK...',
  '..........KHKKEKKK..',
  '..........KHKKKKKKKN',
  '..........KHHKKTTTTT',
  '...........HHKTTTTR.',
  '............KKKTT...',
  '...........KKKKCC...',
  '..........KKKKKCC...',
  '.........KKKKKKKC...',
  '........KKKKKKKKT...',
  '.......KKKKKKKKKT...',
  '......KKKKKKKKKKT...',
  '.....KKKKKKKKK.KT...',
  '.K..KKKKKKKKKK.KT...',
  '.KK.KKKKKKKKK..KT...',
  '..KKKKKKKKKKK..KT...',
  '...TTTTTTTTT..TTTT..',
];
const C = {
  K: [0x2c, 0x2d, 0x45], H: [0x4a, 0x4c, 0x72], T: [0xc2, 0x7a, 0x3a], N: [0x0b, 0x0b, 0x12],
  E: [0xff, 0xf1, 0xe8], C: [0xff, 0xf1, 0xe8], R: [0xff, 0x00, 0x4d],
};
const BG = [0, 0, 0];
const GROUND = [0x1d, 0x2b, 0x53]; // navy "panel" the dog sits on

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) raw.set(pixel(x, y), y * (size * 3 + 1) + 1 + x * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Dog filling `frac` of the icon (maskable icons need it inside the central ~80%). */
function icon(size, frac) {
  const cell = Math.floor((size * frac) / 20);
  const off = Math.floor((size - cell * 20) / 2);
  const groundY = off + cell * 20;
  return png(size, (x, y) => {
    const gx = Math.floor((x - off) / cell), gy = Math.floor((y - off) / cell);
    if (gx >= 0 && gx < 20 && gy >= 0 && gy < 20) {
      const ch = DOG[gy][gx];
      if (ch !== '.') return C[ch];
    }
    if (y >= groundY && y < groundY + cell && x >= off - cell && x < off + cell * 21) return GROUND;
    return BG;
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', icon(192, 0.8));
writeFileSync('public/icons/icon-512.png', icon(512, 0.8));
writeFileSync('public/icons/maskable-512.png', icon(512, 0.6));
writeFileSync('public/icons/apple-touch-icon.png', icon(180, 0.75));
console.log('icons written to public/icons/');
