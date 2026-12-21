/**
 * The app's icons (TR-72). Every PNG is an export of the brand mark, brand/trace-icon.svg, made with headless Chrome by
 * scripts/export-icons.mjs. Each keeps the pixel size, alpha and placement of the file build 1.0.0 shipped (iOS
 * rejects an app icon with alpha), Google Play's listing icon is the app icon at 512 pixels as the 32-bit PNG Play
 * asks for, and all of them fade the way the in-app logo (src/ui/Logo.tsx, the canvas's 1i) does: solid, then 75 %,
 * then 32 %, then the outline with its glow, in the accent ramp on the dark theme's ground. Build 1.0.0's files ran
 * that fade backwards, faintest first.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import appJson from '../../app.json';
import { decodePng, ICONS, SOURCE } from '../../scripts/export-icons.mjs';

/** The in-app logo's views, in the order React draws them, each with its style flattened. */
const drawn = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('react-native', () => {
  const flat = (s: unknown): Record<string, unknown> =>
    Array.isArray(s) ? Object.assign({}, ...s.map(flat)) : s && typeof s === 'object' ? (s as Record<string, unknown>) : {};
  return {
    Platform: { select: (o: Record<string, unknown>) => o.default },
    StyleSheet: { create: <T,>(styles: T) => styles },
    View: ({ style, children }: { style?: unknown; children?: unknown }) => {
      drawn.push(flat(style));
      return children ?? null;
    },
  };
});
const { accentRamp, dark } = await import('../ui/tokens');
const { Logo } = await import('../ui/Logo');

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Each file as build 1.0.0 shipped it, and as it stays: pixel size, whether it carries alpha, whether the mark sits on
 * the ground (every pixel opaque), which mark it draws, and `row`, the pixels of its width the four cells span,
 * centred (measured on 1.0.0's PNGs).
 */
const FILES = [
  { file: 'assets/images/icon.png', size: 1024, alpha: false, ground: true, mark: 'colour', row: 802 },
  { file: 'assets/images/android-icon-background.png', size: 1024, alpha: false, ground: true, mark: null, row: 0 },
  { file: 'assets/images/android-icon-foreground.png', size: 1024, alpha: true, ground: false, mark: 'colour', row: 480 },
  { file: 'assets/images/android-icon-monochrome.png', size: 1024, alpha: true, ground: false, mark: 'mono', row: 480 },
  { file: 'assets/images/splash-icon.png', size: 512, alpha: true, ground: false, mark: 'colour', row: 310 },
  // The icon at 48 and at 512 pixels.
  { file: 'assets/images/favicon.png', size: 48, alpha: false, ground: true, mark: 'colour', row: (802 * 48) / 1024 },
  { file: 'store/google-play/icon-512.png', size: 512, alpha: true, ground: true, mark: 'colour', row: 401 },
] as const;
type File = (typeof FILES)[number];
const MARKED = FILES.filter((f): f is Extract<File, { mark: 'colour' | 'mono' }> => f.mark !== null);

const images = new Map<string, ReturnType<typeof decodePng>>();
function png(file: string) {
  if (!images.has(file)) images.set(file, decodePng(readFileSync(join(root, file))));
  return images.get(file)!;
}
type Pixel = [number, number, number, number];
function pixel(file: string, x: number, y: number): Pixel {
  const { width, rgba } = png(file);
  const at = (Math.floor(y) * width + Math.floor(x)) * 4;
  return [rgba[at], rgba[at + 1], rgba[at + 2], rgba[at + 3]];
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const GROUND = rgb(dark.bg);
const ACCENT = rgb(accentRamp[500]);
const WHITE = [255, 255, 255];
/**
 * How much of its ink a pixel shows: on transparency, its alpha (one number); on the ground, how far each channel has
 * gone from the ground to the ink (three numbers, equal when the pixel is the ink blended into the ground).
 */
function shares(f: File, [r, g, b, a]: Pixel, ink = ACCENT) {
  return f.ground ? [r, g, b].map((v, c) => (v - GROUND[c]) / (ink[c] - GROUND[c])) : [a / 255];
}
const mean = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const near = (actual: number[], expected: number[], within: number) => actual.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) <= within);

/** The brand SVG's rects: its ground, then the mark's shapes in the order it draws them. */
const svg = readFileSync(join(root, SOURCE), 'utf8');
const rects = [...svg.matchAll(/<rect\b([^>]*?)\/>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) as Record<string, string>);
const [groundRect, ...shapes] = rects;
const cells = shapes.filter((s) => !s.filter && s.fill !== 'none');
const glows = shapes.filter((s) => s.filter);
const outline = shapes.find((s) => s.stroke && s.stroke !== 'none')!;
const n = (s: Record<string, string>, k: string) => Number(s[k] ?? 0);
/** The outline as far as its stroke reaches. */
const ring = {
  x: n(outline, 'x') - n(outline, 'stroke-width') / 2,
  y: n(outline, 'y') - n(outline, 'stroke-width') / 2,
  size: n(outline, 'width') + n(outline, 'stroke-width'),
  rx: n(outline, 'rx') + n(outline, 'stroke-width') / 2,
};
/** The mark's geometry in the SVG's units: a cell, the step from one to the next, the width the four span, the stroke. */
const CELL = n(cells[0], 'width');
const PITCH = n(cells[1], 'x') - n(cells[0], 'x');
const ROW = ring.x + ring.size - n(cells[0], 'x');
const STROKE = n(outline, 'stroke-width');

/** Where a file draws its cells: the centre of each, the middle of the gaps between the first three, and the ring's left side. */
function layout(f: (typeof MARKED)[number]) {
  const scale = f.row / ROW;
  const centres = [0, 1, 2, 3].map((i) => f.size / 2 + (i - 1.5) * PITCH * scale);
  return {
    y: f.size / 2,
    centres,
    gaps: [centres[0] + (PITCH * scale) / 2, centres[1] + (PITCH * scale) / 2],
    ring: centres[3] - (CELL * scale) / 2 + (STROKE * scale) / 2,
    stroke: STROKE * scale,
  };
}

/** A view of the in-app logo as the share of the accent it fills, its colour, and its border. */
function logoCell(style: Record<string, unknown>) {
  const bg = style.backgroundColor as string | undefined;
  const m = bg ? /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(bg) : null;
  const colour = m ? `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : bg;
  return { colour, share: bg ? (m ? Number(m[4]) : 1) * ((style.opacity as number | undefined) ?? 1) : 0, border: style.borderColor };
}
drawn.length = 0;
renderToStaticMarkup(createElement(Logo));
/** The onboarding cover's four cells (the row that holds them is drawn first). */
const logo = drawn.slice(1).map(logoCell);

describe('app icons (TR-72)', () => {
  it('exports each file under its own name, at the pixel size, alpha and placement build 1.0.0 shipped them with', () => {
    expect(ICONS.map((i) => ({ file: i.file, size: i.size, alpha: i.alpha, ground: i.ground, mark: i.mark, row: i.row * i.size }))).toEqual(FILES);
  });

  it('writes each PNG at that size with that alpha: 24-bit RGB for the app icon (iOS refuses alpha), the background layer and the favicon, 32-bit RGBA for the rest', () => {
    for (const f of FILES) {
      const { width, height, bitDepth, colorType, interlace, chunks } = png(f.file);
      expect({ file: f.file, width, height, bitDepth, colorType, interlace, transparency: chunks.includes('tRNS') }).toEqual({
        file: f.file,
        width: f.size,
        height: f.size,
        bitDepth: 8,
        colorType: f.alpha ? 6 : 2,
        interlace: 0,
        transparency: false,
      });
    }
  });

  it("is what app.json builds the app icon, the adaptive icon's layers, the splash, the favicon and the reminders' icon from", () => {
    const plugins = appJson.expo.plugins as (string | [string, Record<string, string>])[];
    const plugin = (name: string) => (plugins.find((p) => Array.isArray(p) && p[0] === name) as [string, Record<string, string>])[1];
    expect({
      icon: appJson.expo.icon,
      foreground: appJson.expo.android.adaptiveIcon.foregroundImage,
      background: appJson.expo.android.adaptiveIcon.backgroundImage,
      monochrome: appJson.expo.android.adaptiveIcon.monochromeImage,
      splash: plugin('expo-splash-screen').image,
      favicon: appJson.expo.web.favicon,
      notification: plugin('expo-notifications').icon,
    }).toEqual({
      icon: './assets/images/icon.png',
      foreground: './assets/images/android-icon-foreground.png',
      background: './assets/images/android-icon-background.png',
      monochrome: './assets/images/android-icon-monochrome.png',
      splash: './assets/images/splash-icon.png',
      favicon: './assets/images/favicon.png',
      notification: './assets/images/android-icon-monochrome.png',
    });
  });

  it("draws the ground in the dark theme's background, the Android background layer nothing else, and Google Play's icon as a full square", () => {
    const background = png('assets/images/android-icon-background.png');
    const off: number[] = [];
    for (let p = 0; p < background.width * background.height; p++) {
      if (!near([...background.rgba.subarray(p * 4, p * 4 + 4)], [...GROUND, 255], 0)) off.push(p);
    }
    expect(off.length, 'pixels of android-icon-background.png that are not the ground').toBe(0);
    for (const f of MARKED) {
      for (const [x, y] of [[0, 0], [f.size - 1, 0], [0, f.size - 1], [f.size - 1, f.size - 1]]) {
        expect(pixel(f.file, x, y), `${f.file} at ${x},${y}`).toEqual(f.ground ? [...GROUND, 255] : [0, 0, 0, 0]);
      }
    }
    const play = png('store/google-play/icon-512.png');
    expect(play.rgba.filter((v, i) => i % 4 === 3 && v !== 255).length, 'transparent pixels in the Play icon').toBe(0);
  });

  it('fades as the in-app logo does: solid, then 75 %, then 32 %, each cell where build 1.0.0 had it', () => {
    const fade = logo.slice(0, 3).map((c) => c.share);
    for (const f of MARKED) {
      const { y, centres, gaps } = layout(f);
      const ink = f.mark === 'mono' ? WHITE : ACCENT;
      const drawnAt = centres.slice(0, 3).map((x) => pixel(f.file, x, y));
      const amounts = drawnAt.map((p) => shares(f, p, ink));
      // Every channel of a cell on the ground has gone the same way from the ground to the accent.
      expect(
        amounts.every((a, i) => near(a, a.map(() => fade[i]), 0.03)),
        `${f.file}: the cells show ${amounts.map((a) => a.map((s) => s.toFixed(2)).join('/')).join(', ')} of the ink, where the logo has ${fade.join(', ')}`,
      ).toBe(true);
      // On transparency, each cell is the ink itself at that alpha.
      if (!f.ground) for (const [r, g, b] of drawnAt) expect(near([r, g, b], ink, 3), `${f.file}: a cell drawn in ${r},${g},${b}`).toBe(true);
      for (const x of gaps) {
        expect(pixel(f.file, x, y), `${f.file}: the gap at ${Math.floor(x)} is bare`).toEqual(f.ground ? [...GROUND, 255] : [0, 0, 0, 0]);
      }
    }
  });

  it('ends in the outline with its glow: an accent-600 ring round a middle only the glow lights (bare in the monochrome layer)', () => {
    expect(logo[3]).toEqual({ colour: undefined, share: 0, border: accentRamp[600] });
    for (const f of MARKED) {
      const { y, centres, ring: ringX, stroke } = layout(f);
      const middle = pixel(f.file, centres[3], y);
      if (f.mark === 'mono') {
        expect(middle[3], `${f.file}: the middle of the outline`).toBe(0);
        expect(pixel(f.file, ringX, y), `${f.file}: the ring`).toEqual([255, 255, 255, 255]);
        continue;
      }
      // Lit at about half the accent: not the faint cell before it, not a solid one.
      expect(mean(shares(f, middle)), `${f.file}: the middle of the outline`).toBeGreaterThan(0.4);
      expect(mean(shares(f, middle)), `${f.file}: the middle of the outline`).toBeLessThan(0.65);
      // At 48 pixels the ring is under a pixel wide; it shows only blended into the glow.
      if (stroke < 4) continue;
      const [r, g, b, a] = pixel(f.file, ringX, y);
      expect(a, `${f.file}: the ring is opaque`).toBe(255);
      expect(near([r, g, b], rgb(accentRamp[600]), 2), `${f.file}: the ring is accent-600, got ${r},${g},${b}`).toBe(true);
    }
  });

  it('keeps the adaptive layers inside the safe zone: what can be seen within the 66 dp circle no mask crops, all of it within the 72 dp a launcher shows', () => {
    for (const file of ['assets/images/android-icon-foreground.png', 'assets/images/android-icon-monochrome.png']) {
      const { width: size, rgba } = png(file);
      const dp = size / 108;
      let seen = 0;
      let any = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const a = rgba[(y * size + x) * 4 + 3];
          if (!a) continue;
          // The pixel's corner farthest from the centre.
          const reach = Math.hypot(Math.max(Math.abs(x - size / 2), Math.abs(x + 1 - size / 2)), Math.max(Math.abs(y - size / 2), Math.abs(y + 1 - size / 2))) / dp;
          any = Math.max(any, reach);
          if (a >= 8) seen = Math.max(seen, reach);
        }
      }
      expect(seen, `${file}: dp from the centre to the farthest pixel at 3 % alpha or more`).toBeLessThanOrEqual(33);
      expect(any, `${file}: dp from the centre to the farthest pixel with any alpha`).toBeLessThanOrEqual(36);
    }
  });

  it('draws the monochrome layer in one colour, for Android to tint as a themed icon and a notification icon', () => {
    const { width, height, rgba } = png('assets/images/android-icon-monochrome.png');
    const colours = new Set<string>();
    for (let p = 0; p < width * height; p++) if (rgba[p * 4 + 3]) colours.add(rgba.subarray(p * 4, p * 4 + 3).join(','));
    expect([...colours]).toEqual(['255,255,255']);
  });
});

describe('the brand mark (brand/trace-icon.svg)', () => {
  it('fades like the in-app logo, in its colours: accent-500 cells at 1, 0.75 and 0.32, then an accent-600 outline, on the dark ground', () => {
    expect(logo.slice(0, 3)).toEqual([
      { colour: accentRamp[500], share: 1, border: undefined },
      { colour: accentRamp[500], share: 0.75, border: undefined },
      { colour: accentRamp[500], share: 0.32, border: undefined },
    ]);
    expect(groundRect.fill).toBe(dark.bg);
    expect(cells.map((c) => ({ colour: c.fill, share: Number(c['fill-opacity'] ?? 1), border: undefined }))).toEqual(logo.slice(0, 3));
    expect(outline.stroke).toBe(logo[3].border);
    expect(outline.fill).toBe('none');
    // The glow under the outline: the canvas's is accent-500 at 50 %.
    expect(glows.map((g) => g.fill)).toEqual([accentRamp[500]]);
  });

  it('draws the outline inside its cell, so the four cells are the same size and round alike, as the canvas and the in-app logo do', () => {
    const boxes = cells.map((c) => ({ x: n(c, 'x'), y: n(c, 'y'), width: n(c, 'width'), height: n(c, 'height'), rx: n(c, 'rx') }));
    const [first] = boxes;
    expect(first.width).toBe(first.height);
    expect(boxes).toEqual([0, 1, 2].map((i) => ({ ...first, x: first.x + i * PITCH })));
    // Where the stroke reaches: the box of a fourth cell, one step on.
    expect({ x: ring.x, y: ring.y, width: ring.size, height: ring.size, rx: ring.rx }).toEqual({ ...first, x: first.x + 3 * PITCH });
  });
});
