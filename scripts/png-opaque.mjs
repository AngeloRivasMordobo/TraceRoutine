#!/usr/bin/env node
// Rewrites PNGs without their alpha channel, in place: node scripts/png-opaque.mjs <file.png>...
//
// The iOS Simulator saves its screenshots as RGBA (`xcrun simctl io <device> screenshot`), and App Store Connect
// refuses a screenshot with transparency. Every pixel of a screenshot is opaque, so dropping the channel loses
// nothing: the colours stay as they are, byte for byte. A file whose alpha is not 255 everywhere is left alone and
// the script fails, since that one is no screenshot. See store/app-store/screenshots/README.md.
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** The rows of an 8-bit RGBA image, each filter undone: width × 4 bytes a row. */
function unfilter(raw, width, height) {
  const bpp = 4;
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
      out[y * stride + x] = (line[x] + add) & 0xff;
    }
  }
  return out;
}

function opaque(path) {
  const png = readFileSync(path);
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error(`${path} is not a PNG`);
  const chunks = [];
  for (let i = 8; i < png.length; ) {
    const length = png.readUInt32BE(i);
    chunks.push({ type: png.toString('latin1', i + 4, i + 8), data: png.subarray(i + 8, i + 8 + length) });
    i += 12 + length;
  }
  const header = chunks.find((c) => c.type === 'IHDR').data;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [depth, colorType, , , interlace] = header.subarray(8);
  if (colorType === 2 && !chunks.some((c) => c.type === 'tRNS')) return 'already opaque';
  if (depth !== 8 || colorType !== 6 || interlace !== 0) throw new Error(`${path}: only 8-bit RGBA PNGs without interlacing are read (depth ${depth}, colour type ${colorType})`);
  const rgba = unfilter(inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data))), width, height);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      if (rgba[from + 3] !== 255) throw new Error(`${path}: the pixel at ${x}, ${y} is not opaque, so this is no screenshot`);
      rgba.copy(rows, y * (width * 3 + 1) + 1 + x * 3, from, from + 3);
    }
  }
  const next = Buffer.from(header);
  next[9] = 2; // RGB
  // The colour space says how to read the same bytes, so it stays; the rest (EXIF, text) is left out.
  const kept = chunks.filter((c) => ['sRGB', 'gAMA', 'cHRM', 'iCCP'].includes(c.type)).map((c) => chunk(c.type, c.data));
  writeFileSync(path, Buffer.concat([SIGNATURE, chunk('IHDR', next), ...kept, chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
  return 'alpha removed';
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node scripts/png-opaque.mjs <file.png>...');
  process.exit(2);
}
let failed = false;
for (const file of files) {
  try {
    console.log(`${file}: ${opaque(file)}`);
  } catch (error) {
    failed = true;
    console.error(String(error.message ?? error));
  }
}
process.exit(failed ? 1 : 0);
