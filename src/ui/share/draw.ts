/**
 * What a shared image is made of (TR-92): a flat list of shapes in the PNG's own pixels, which
 * `ShareImage.tsx` hands to react-native-svg one for one. Pure TypeScript, so Node can test what is drawn where.
 * The cells of a grid are merged into one path per paint, so a month of 12 rows is some thirty shapes and a year of
 * miniatures (TR-97) a few hundred, instead of thousands of rectangles.
 */
import type { CellState } from '../../engine';
import { accentRamp, type CellLook, type Theme } from '../tokens';

export type TextFont = 'regular' | 'medium' | 'mono';

export type Shape =
  /** A filled rectangle with round corners; `gradient` fills it from left to right instead (Month's overall bar). */
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r: number; fill: string; gradient?: readonly [string, string] }
  /** Any number of closed outlines in one paint: filled, or stroked with a line `strokeWidth` wide, dashed `dash[0]` on and `dash[1]` off. */
  | { kind: 'path'; d: string; fill?: string; stroke?: string; strokeWidth?: number; dash?: readonly [number, number]; opacity?: number }
  /** One line of text; `y` is its baseline and `x` where `anchor` says. */
  | { kind: 'text'; x: number; y: number; text: string; size: number; font: TextFont; fill: string; anchor: 'start' | 'middle' | 'end' }
  /** An activity's icon (a key of `ICONS`), in a `size` box whose top left corner is (x, y). */
  | { kind: 'icon'; x: number; y: number; size: number; name: string; color: string };

/** An image: its size in pixels, the colour of its ground, and what is drawn on it, first to last. */
export interface ImageModel {
  width: number;
  height: number;
  background: string;
  shapes: Shape[];
}

/** A number as a path writes it: two decimals at most, no trailing zeros. */
const n = (v: number): string => String(Math.round(v * 100) / 100);

/** The outline of a rectangle with round corners, as one closed subpath. A radius of 0 gives square corners. */
export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!c) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
  const a = `a${n(c)} ${n(c)} 0 0 1 `;
  return `M${n(x + c)} ${n(y)}h${n(w - 2 * c)}${a}${n(c)} ${n(c)}v${n(h - 2 * c)}${a}${n(-c)} ${n(c)}h${n(-(w - 2 * c))}${a}${n(-c)} ${n(-c)}v${n(-(h - 2 * c))}${a}${n(c)} ${n(-c)}z`;
}

/** The bottom half of a rectangle, round at its two bottom corners only: the minimum's fill. */
export function bottomHalf(x: number, y: number, w: number, h: number, r: number): string {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  const a = `a${n(c)} ${n(c)} 0 0 1 `;
  return `M${n(x)} ${n(y + h / 2)}h${n(w)}v${n(h / 2 - c)}${a}${n(-c)} ${n(c)}h${n(-(w - 2 * c))}${a}${n(-c)} ${n(-c)}z`;
}

/** One day of a grid: where its box is, what it holds and whether it is today. */
export interface CellBox {
  x: number;
  y: number;
  size: number;
  state: CellState;
  hue: string;
  isToday: boolean;
}

/**
 * A day's geometry, as `Cell.tsx` draws it at any size, in whichever cell style its look is of (TR-98): corners of
 * 30 % of its side (2 at least), or a circle in the dots style (`round`); a line inside its box, 1 point wide or the
 * outlined style's 1.5 (`lineWidth`), dashed round the outlined style's minimum (`dashed`); the minimum's half over
 * the lower half of what the line leaves; a dash half the cell wide across its middle; and today's ring a point and
 * a half wide round the box. `unit` is how many pixels one such point is.
 */
const cellRadius = (size: number, unit: number) => Math.max(2 * unit, Math.round((size / unit) * 0.3) * unit);
const TODAY_RING = 1.5;
/** A dashed line's dashes and gaps, in line widths: what React Native draws for a dashed border on iOS and Android. */
export const DASH = 3;

/**
 * Collects the outlines of many cells by paint, to draw each paint once. `look` is the shared cell look
 * (`cellLook` in tokens.ts), so a cell here is the fill, the line, the half and the dash Month's own cell draws, in
 * the cell style of the theme it is given.
 */
export function cellPaths(cells: readonly CellBox[], unit: number, th: Theme, look: (state: CellState, hue: string, th: Theme) => CellLook): Shape[] {
  const fills = new Map<string, string[]>();
  const add = (to: Map<string, string[]>, paint: string, d: string) => {
    const list = to.get(paint);
    if (list) list.push(d);
    else to.set(paint, [d]);
  };
  /** The lines by paint, width and whether they are dashed: one path each. */
  const lines = new Map<string, { stroke: string; width: number; dashed: boolean; d: string[] }>();
  const rings: string[] = [];
  const halves = new Map<string, string[]>();
  const dashes = new Map<string, string[]>();
  for (const c of cells) {
    const l = look(c.state, c.hue, th);
    const r = l.round ? c.size / 2 : cellRadius(c.size, unit);
    const w = l.lineWidth * unit;
    if (l.fill !== 'transparent') add(fills, l.fill, roundRect(c.x, c.y, c.size, c.size, r));
    // The line lies inside the box, so its middle runs half its width in.
    if (l.line !== 'transparent') {
      const key = `${l.line} ${w} ${l.dashed}`;
      const d = roundRect(c.x + w / 2, c.y + w / 2, c.size - w, c.size - w, r - w / 2);
      const list = lines.get(key);
      if (list) list.d.push(d);
      else lines.set(key, { stroke: l.line, width: w, dashed: l.dashed, d: [d] });
    }
    if (l.half) add(halves, c.hue, bottomHalf(c.x + w, c.y + w, c.size - 2 * w, c.size - 2 * w, r - w));
    if (l.dash) add(dashes, l.dash, roundRect(c.x + c.size / 4, c.y + c.size / 2 - unit / 2, c.size / 2, unit, unit / 2));
    // A paused day's bars (TR-167), where Cell.tsx draws them: each a point wide, half the cell tall, a fifth of it apart.
    if (l.bars) {
      const left = c.x + (c.size - c.size / 5) / 2 - unit;
      for (const x of [left, left + unit + c.size / 5]) add(dashes, l.bars, roundRect(x, c.y + c.size / 4, unit, c.size / 2, unit / 2));
    }
    if (c.isToday) rings.push(roundRect(c.x - (TODAY_RING * unit) / 2, c.y - (TODAY_RING * unit) / 2, c.size + TODAY_RING * unit, c.size + TODAY_RING * unit, r + (TODAY_RING * unit) / 2));
  }
  const out: Shape[] = [];
  for (const [fill, d] of fills) out.push({ kind: 'path', d: d.join(''), fill });
  for (const [fill, d] of halves) out.push({ kind: 'path', d: d.join(''), fill });
  for (const [fill, d] of dashes) out.push({ kind: 'path', d: d.join(''), fill });
  for (const { stroke, width, dashed, d } of lines.values()) out.push({ kind: 'path', d: d.join(''), stroke, strokeWidth: width, ...(dashed ? { dash: [DASH * width, DASH * width] as const } : {}) });
  // Today's ring goes last, over its neighbours: it is drawn outside its box, where the next day starts.
  if (rings.length) out.push({ kind: 'path', d: rings.join(''), stroke: th.kicker, strokeWidth: TODAY_RING * unit });
  return out;
}

/** The widths of Inter's letters by kind, in ems: enough to tell whether a name fits its line, a little on the wide side. */
const WIDE = /[mMW@%]/;
const NARROW = /[iIjl.,:;'|!·\s]/;
const SLIM = /[frt()[\]/\-›‹"*]/;
function glyphWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code > 0xffff) return 1.2; // an emoji
  if (code >= 0x2e80) return 1; // a CJK character
  const base = ch.normalize('NFD')[0];
  if (WIDE.test(base)) return 0.88;
  if (base === 'w') return 0.8;
  if (NARROW.test(base)) return 0.28;
  if (SLIM.test(base)) return 0.37;
  if (/[0-9]/.test(base)) return 0.63;
  if (base !== base.toLowerCase()) return 0.7;
  return 0.58;
}

/** About how wide `text` is at `size`: every glyph the same in the monospace, Inter's by kind otherwise. */
export function textWidth(text: string, size: number, font: TextFont = 'regular'): number {
  const glyphs = Array.from(text);
  if (font === 'mono') return glyphs.length * 0.62 * size;
  return glyphs.reduce((sum, ch) => sum + glyphWidth(ch), 0) * size * (font === 'medium' ? 1.04 : 1);
}

/** `text`, or its start and an ellipsis when it would run past `max`: an SVG line of text never cuts itself. */
export function fitText(text: string, max: number, size: number, font: TextFont = 'regular'): string {
  if (textWidth(text, size, font) <= max) return text;
  const glyphs = Array.from(text);
  while (glyphs.length && textWidth(`${glyphs.join('').trimEnd()}…`, size, font) > max) glyphs.pop();
  return glyphs.length ? `${glyphs.join('').trimEnd()}…` : '';
}

/**
 * The brand mark, as brand/trace-icon.svg draws it without its ground and its glow: three cells fading (solid, 75 %,
 * 32 %) and the next one outlined, its line inside its cell. Four cells `size` wide, 36/128 of that apart, with
 * corners of 33/128 and a line of 12/128. The colours are the brand's in both themes, as `Logo.tsx` draws them.
 */
export const MARK = { cells: 4, gap: 36 / 128, radius: 33 / 128, line: 12 / 128, fade: [1, 0.75, 0.32] } as const;
export const markWidth = (size: number): number => MARK.cells * size + (MARK.cells - 1) * MARK.gap * size;
export function markShapes(x: number, y: number, size: number): Shape[] {
  const pitch = size * (1 + MARK.gap);
  const filled: Shape[] = MARK.fade.map((opacity, i) => ({ kind: 'path', d: roundRect(x + i * pitch, y, size, size, size * MARK.radius), fill: accentRamp[500], opacity }));
  const line = size * MARK.line;
  const next: Shape = { kind: 'path', d: roundRect(x + 3 * pitch + line / 2, y + line / 2, size - line, size - line, size * MARK.radius - line / 2), stroke: accentRamp[600], strokeWidth: line };
  return [...filled, next];
}
