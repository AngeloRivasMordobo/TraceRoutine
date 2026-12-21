/**
 * TR-72: every icon PNG of the app, exported from the brand mark in brand/trace-icon.svg with the Chrome that is
 * installed, headless. Rerun it whenever the SVG changes, then look at each file:
 *
 *   node scripts/export-icons.mjs                 # replaces the files in the repo
 *   node scripts/export-icons.mjs --out <folder>  # writes them under another folder, to look first
 *
 * (CHROME=/path/to/chrome when Chrome is not in /Applications.) Each file keeps the name, pixel size, alpha and
 * placement build 1.0.0 shipped with (exported on 2026-08-27): the four cells centred, spanning `row` of the file's
 * width. The mark fades the way src/ui/Logo.tsx and the design canvas (1i, "Traza") draw it: solid, then 75 %, then
 * 32 %, then the outline with its glow, in the accent ramp on the dark theme's ground. Chrome draws each file from a
 * page that holds the mark at the file's exact pixel size; this script then writes the PNG itself with Node's zlib,
 * so each file keeps the channels it had: RGB for the app icon (iOS refuses one with alpha), the Android background
 * layer and the favicon; RGBA for the layers drawn on transparency, and for Google Play's icon, which Play asks to be
 * a 32-bit PNG. brand/README.md says what each file is for, and src/release/appIcons.test.ts reads them back.
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SOURCE = 'brand/trace-icon.svg';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Android reads only the alpha of a themed icon's layer and of a notification icon, and tints it: white, as 1.0.0's. */
const MONOCHROME = '#ffffff';

/** The share of the width the four cells span in build 1.0.0's files: 802 of the icon's 1024 pixels. */
const ICON_ROW = 802 / 1024;
/** 480 of the adaptive layer's 1024: inside the 72 of 108 dp a launcher shows, and the 66 dp circle no mask crops. */
const ADAPTIVE_ROW = 480 / 1024;
/** 310 of the splash image's 512, which expo-splash-screen draws 200 points wide over the ground. */
const SPLASH_ROW = 310 / 512;

/**
 * @typedef {{
 *   file: string;
 *   size: number;
 *   alpha: boolean;
 *   ground: boolean;
 *   mark: 'colour' | 'mono' | null;
 *   row: number;
 * }} Icon
 * `alpha`: the PNG carries an alpha channel. `ground`: drawn on the mark's ground, so every pixel is opaque.
 * `mark`: the mark in its colours, in one colour without the glow, or none. `row`: the share of the width the four
 * cells span, from the first cell's left edge to the outline's right edge, centred in the file.
 */

/** @type {Icon[]} */
export const ICONS = [
  // iOS takes no alpha in the app icon; Expo also makes Android's legacy launcher icon from it.
  { file: 'assets/images/icon.png', size: 1024, alpha: false, ground: true, mark: 'colour', row: ICON_ROW },
  { file: 'assets/images/android-icon-background.png', size: 1024, alpha: false, ground: true, mark: null, row: 0 },
  { file: 'assets/images/android-icon-foreground.png', size: 1024, alpha: true, ground: false, mark: 'colour', row: ADAPTIVE_ROW },
  // Themed icons (Android 13+) and, through expo-notifications, the reminders' small icon.
  { file: 'assets/images/android-icon-monochrome.png', size: 1024, alpha: true, ground: false, mark: 'mono', row: ADAPTIVE_ROW },
  { file: 'assets/images/splash-icon.png', size: 512, alpha: true, ground: false, mark: 'colour', row: SPLASH_ROW },
  { file: 'assets/images/favicon.png', size: 48, alpha: false, ground: true, mark: 'colour', row: ICON_ROW },
  // Google Play's listing icon: 512 × 512, 32-bit PNG, a full square (Play rounds the corners itself).
  { file: 'store/google-play/icon-512.png', size: 512, alpha: true, ground: true, mark: 'colour', row: ICON_ROW },
];

/**
 * @typedef {{ ground: string; defs: string; body: string; box: { x0: number; x1: number; y0: number; y1: number } }} Mark
 */

/**
 * The parts of the brand SVG the exports are made of: its ground colour, its <defs> (the glow), the shapes in its
 * <g>, and the box the four cells fill (the glow drawn through a filter left out, a stroke counted to its edge).
 * @param {string} svg
 * @returns {Mark}
 */
export function readMark(svg) {
  const fail = (/** @type {string} */ what) => {
    throw new Error(`${SOURCE}: ${what}`);
  };
  const side = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)?.[1] ?? fail('no square viewBox'));
  const ground = new RegExp(`<rect width="${side}" height="${side}" fill="(#[0-9a-fA-F]{6})"\\s*/>`).exec(svg)?.[1] ?? fail('no ground rect');
  const defs = /<defs>[\s\S]*?<\/defs>/.exec(svg)?.[0] ?? '';
  const body = /<g>([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? fail('no <g> holding the mark');
  const shapes = [...body.matchAll(/<rect\b([^>]*?)\/>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
  const cells = shapes.filter((s) => !s.filter);
  if (cells.length !== 4) fail(`the mark has ${cells.length} cells, not 4`);
  const edges = cells.map((s) => {
    const half = s.stroke && s.stroke !== 'none' ? Number(s['stroke-width'] ?? 1) / 2 : 0;
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(s[k] ?? 0));
    return { x0: x - half, x1: x + w + half, y0: y - half, y1: y + h + half };
  });
  const box = {
    x0: Math.min(...edges.map((e) => e.x0)),
    x1: Math.max(...edges.map((e) => e.x1)),
    y0: Math.min(...edges.map((e) => e.y0)),
    y1: Math.max(...edges.map((e) => e.y1)),
  };
  return { ground, defs, body, box };
}

/**
 * The SVG Chrome draws for one file: the ground if it has one, and the mark scaled so its cells span `row` of the
 * width, centred.
 * @param {Mark} mark
 * @param {Icon} icon
 */
export function iconSvg(mark, icon) {
  const { size } = icon;
  const parts = [];
  if (icon.mark === 'colour') parts.push(mark.defs);
  if (icon.ground) parts.push(`<rect width="${size}" height="${size}" fill="${mark.ground}"/>`);
  if (icon.mark) {
    const scale = (icon.row * size) / (mark.box.x1 - mark.box.x0);
    const cx = (mark.box.x0 + mark.box.x1) / 2;
    const cy = (mark.box.y0 + mark.box.y1) / 2;
    const shapes =
      icon.mark === 'mono'
        ? mark.body.replace(/<rect\b[^>]*\bfilter="[^"]*"[^>]*\/>/g, '').replace(/\b(fill|stroke)="#[0-9a-fA-F]{6}"/g, `$1="${MONOCHROME}"`)
        : mark.body;
    parts.push(`<g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(${-cx} ${-cy})">${shapes}</g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${parts.join('')}</svg>`;
}

/**
 * @typedef {{ width: number; height: number; bitDepth: number; colorType: number; interlace: number; chunks: string[]; rgba: Buffer }} Png
 * `rgba`: four bytes a pixel, alpha 255 where the file has no alpha channel.
 */

/**
 * Reads an 8-bit, non-interlaced RGB or RGBA PNG (what Chrome and this script write).
 * @param {Buffer} buf
 * @returns {Png}
 */
export function decodePng(buf) {
  if (buf.toString('latin1', 1, 4) !== 'PNG') throw new Error('not a PNG');
  const chunks = [];
  const idat = [];
  let header = buf.subarray(0, 0);
  for (let at = 8; at + 8 <= buf.length; ) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + length);
    chunks.push(type);
    if (type === 'IHDR') header = data;
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    at += 12 + length;
  }
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [bitDepth, colorType, , , interlace] = header.subarray(8, 13);
  const channels = { 2: 3, 6: 4 }[colorType];
  if (bitDepth !== 8 || !channels || interlace !== 0) throw new Error(`unsupported PNG: depth ${bitDepth}, colour type ${colorType}, interlace ${interlace}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const lines = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? lines[y * stride + i - channels] : 0;
      const b = y > 0 ? lines[(y - 1) * stride + i] : 0;
      const c = i >= channels && y > 0 ? lines[(y - 1) * stride + i - channels] : 0;
      lines[y * stride + i] = (raw[y * (stride + 1) + 1 + i] + predict(filter, a, b, c)) & 255;
    }
  }
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let p = 0; p < width * height; p++) lines.copy(rgba, p * 4, p * channels, p * channels + channels);
  return { width, height, bitDepth, colorType, interlace, chunks, rgba };
}

/**
 * Writes an 8-bit PNG, RGBA or RGB, with each line's filter picked the usual way (the smallest sum of its bytes).
 * @param {{ width: number; height: number; rgba: Buffer }} image
 * @param {boolean} alpha
 */
export function encodePng({ width, height, rgba }, alpha) {
  const channels = alpha ? 4 : 3;
  const stride = width * channels;
  const out = Buffer.alloc((stride + 1) * height);
  const trial = Buffer.alloc(stride);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const line = Buffer.alloc(stride);
    for (let p = 0; p < width; p++) rgba.copy(line, p * channels, (y * width + p) * 4, (y * width + p) * 4 + channels);
    let bestCost = Infinity;
    for (let filter = 0; filter < 5; filter++) {
      let cost = 0;
      for (let i = 0; i < stride; i++) {
        const v = (line[i] - predict(filter, i >= channels ? line[i - channels] : 0, previous[i], i >= channels ? previous[i - channels] : 0)) & 255;
        trial[i] = v;
        cost += v < 128 ? v : 256 - v;
      }
      if (cost < bestCost) {
        bestCost = cost;
        out[y * (stride + 1)] = filter;
        trial.copy(out, y * (stride + 1) + 1);
      }
    }
    previous = line;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** @param {number} filter @param {number} a @param {number} b @param {number} c */
function predict(filter, a, b, c) {
  if (filter === 1) return a;
  if (filter === 2) return b;
  if (filter === 3) return (a + b) >> 1;
  if (filter === 4) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }
  return 0;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

/**
 * Has Chrome draw `svg` at `size` × `size` pixels on transparency and returns the screenshot.
 * @param {string} svg @param {number} size @param {string} dir @param {string} name
 */
function render(svg, size, dir, name) {
  const page = join(dir, `${name}.html`);
  const shot = join(dir, `${name}.png`);
  writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}svg{display:block}</style></head><body>${svg}</body></html>`);
  try {
    execFileSync(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--default-background-color=00000000',
        '--force-device-scale-factor=1',
        '--force-color-profile=srgb',
        `--user-data-dir=${join(dir, 'chrome-profile')}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        `--window-size=${size},${size}`,
        `--screenshot=${shot}`,
        pathToFileURL(page).href,
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (error) {
    throw new Error(`Chrome could not draw ${name} (${CHROME}; set CHROME to its path):\n${error.stderr ?? error.message}`);
  }
  return decodePng(readFileSync(shot));
}

/** @param {string} out the folder the files' paths are taken from: the repo, or another one to look first (--out). */
function main(out) {
  const mark = readMark(readFileSync(join(ROOT, SOURCE), 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'traceroutine-icons-'));
  try {
    for (const icon of ICONS) {
      const image = render(iconSvg(mark, icon), icon.size, dir, basename(icon.file, '.png'));
      if (image.width !== icon.size || image.height !== icon.size) throw new Error(`${icon.file}: Chrome drew ${image.width} × ${image.height}, not ${icon.size} × ${icon.size}`);
      if (icon.ground && image.rgba.some((v, i) => i % 4 === 3 && v !== 255)) throw new Error(`${icon.file}: drawn on the ground, yet not every pixel is opaque`);
      const png = encodePng(image, icon.alpha);
      const back = decodePng(png);
      if (!back.rgba.equals(image.rgba)) throw new Error(`${icon.file}: the written PNG does not read back as Chrome drew it`);
      mkdirSync(dirname(join(out, icon.file)), { recursive: true });
      writeFileSync(join(out, icon.file), png);
      console.log(`${icon.file}: ${icon.size} × ${icon.size}, ${icon.alpha ? 'RGBA (32-bit)' : 'RGB, no alpha'}, ${png.length} bytes`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Run as a command, not when a test imports it. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  const at = process.argv.indexOf('--out');
  main(at > 0 ? resolve(process.argv[at + 1] ?? '.') : ROOT);
}
