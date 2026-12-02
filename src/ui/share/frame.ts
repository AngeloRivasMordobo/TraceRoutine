/**
 * What every shared image has round what it shows (TR-92, TR-97): its two formats and their sizes, the frame that
 * keeps clear of the edges, the header (a title, Month's overall bar with its number, and what the number counts) and
 * the brand mark at the foot. The month's image and the year's lay their own part out between the two. Pure.
 */
import type { Theme } from '../tokens';
import { fitText, markShapes, markWidth, textWidth, type Shape, type TextFont } from './draw';

export const SHARE_FORMATS = ['square', 'story'] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];
/** How visible the brand mark is: discreet with Pro, more visible on the one free share a month. */
export type ShareMark = 'discreet' | 'visible';

/** The PNG's size per format, in pixels: 1:1 and 9:16. */
export const IMAGE_SIZE: Record<ShareFormat, { width: number; height: number }> = { square: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 } };

/**
 * The frame, in pixels. A story keeps clear of what the apps that show stories lay over its top and bottom.
 * `maxRows` is how many activities a format draws before it counts the rest.
 */
export const FRAME: Record<ShareFormat, { side: number; top: number; bottom: number; maxRows: number }> = {
  square: { side: 72, top: 64, bottom: 56, maxRows: 8 },
  story: { side: 72, top: 220, bottom: 260, maxRows: 12 },
};
/** The room between what the image shows and the brand mark, in pixels. */
export const FOOT_GAP = 40;

/** Month's grid on screen, in points (src/ui/month/MonthGrid.tsx). */
export const GRID = { cell: 9.5, gap: 1.5, weekGap: 3.5, dayLabel: 8.5, stripGap: 2.8, rowGap: 14, head: 16, headGap: 5.6, icon: 14, name: 11.5, meta: 10.5, inline: 5.6 } as const;
/** Month's header on screen, in points (app/(tabs)/month.tsx). */
export const HEADER = { title: 22, titleLine: 26, gap: 14, bar: 5, barLine: 14, pct: 12, pctGap: 11.2, labelGap: 2.8, label: 10.5, labelLine: 13 } as const;
/** The widest month in points: 31 days, 30 gaps, five of them after a Sunday. A full-size image fits it in its content width. */
export const WIDEST = 31 * GRID.cell + 30 * GRID.gap + 5 * (GRID.weekGap - GRID.gap);
/** The header's height in points, with the gap under it. */
export const HEADER_HEIGHT = HEADER.titleLine + HEADER.gap + HEADER.barLine + HEADER.labelGap + HEADER.labelLine + HEADER.gap;

/** The brand mark at the foot, in pixels: its cells, its name and, on the visible one, the tagline under it. */
export const FOOT: Record<ShareMark, { cell: number; name: number; tagline: number; height: number }> = {
  discreet: { cell: 18, name: 24, tagline: 0, height: 28 },
  visible: { cell: 30, name: 38, tagline: 24, height: 80 },
};

/** The baseline of a line of text `size` tall, centred in a line box that starts at `top` and is `line` high. */
export const baseline = (top: number, line: number, size: number): number => top + line / 2 + size * 0.36;

/** A line of text in a line box, or nothing for no words. Sizes are in pixels. */
export function textLine(x: number, top: number, line: number, size: number, value: string, fill: string, font: TextFont = 'regular', anchor: 'start' | 'middle' | 'end' = 'start'): Shape[] {
  return value ? [{ kind: 'text', x, y: baseline(top, line, size), text: value, size, font, fill, anchor }] : [];
}

/**
 * How big the block between the header's top and the brand mark is drawn: a point is `unit` pixels. At full size the
 * widest month spans the content width; when the block's `points` of height need more than the format has, the whole
 * block shrinks together, flush left, and is centred between the top of the frame and the mark.
 */
export function fitBlock(format: ShareFormat, mark: ShareMark, points: number): { unit: number; shrink: number; left: number; top: number } {
  const { width, height } = IMAGE_SIZE[format];
  const frame = FRAME[format];
  const room = height - frame.top - frame.bottom - FOOT[mark].height - FOOT_GAP;
  const full = (width - 2 * frame.side) / WIDEST;
  const shrink = Math.min(1, room / (points * full));
  const unit = full * shrink;
  return { unit, shrink, left: frame.side, top: frame.top + (room - points * unit) / 2 };
}

/**
 * The header from (left, top): the title, then Month's overall bar with its number beside it ("–" with none) and
 * what the number counts under it. `HEADER_HEIGHT` points high.
 */
export function headerShapes(left: number, top: number, unit: number, th: Theme, title: string, pct: number | null, label: string): Shape[] {
  const px = (points: number) => points * unit;
  const right = left + px(WIDEST);
  const shapes: Shape[] = [...textLine(left, top, px(HEADER.titleLine), px(HEADER.title), fitText(title, px(WIDEST), px(HEADER.title), 'medium'), th.text, 'medium')];
  let y = top + px(HEADER.titleLine + HEADER.gap);
  const barWidth = px(WIDEST) - px(HEADER.pctGap) - textWidth('100%', px(HEADER.pct), 'mono');
  const barTop = y + px(HEADER.barLine - HEADER.bar) / 2;
  shapes.push({ kind: 'rect', x: left, y: barTop, w: barWidth, h: px(HEADER.bar), r: px(HEADER.bar) / 2, fill: th.surface2 });
  const filled = (barWidth * Math.max(0, Math.min(100, pct ?? 0))) / 100;
  if (filled > 0) shapes.push({ kind: 'rect', x: left, y: barTop, w: filled, h: px(HEADER.bar), r: px(HEADER.bar) / 2, fill: th.meter, gradient: th.meterGradient });
  shapes.push(...textLine(right, y, px(HEADER.barLine), px(HEADER.pct), pct === null ? '–' : `${pct}%`, th.accentText, 'mono', 'end'));
  y += px(HEADER.barLine + HEADER.labelGap);
  shapes.push(...textLine(left, y, px(HEADER.labelLine), px(HEADER.label), fitText(label, px(WIDEST), px(HEADER.label)), th.subtle));
  return shapes;
}

/** The brand mark, flush left at the foot: its cells and its name, and on the visible one the tagline under them. */
export function footShapes(format: ShareFormat, mark: ShareMark, th: Theme, brand: string, tagline: string): Shape[] {
  const frame = FRAME[format];
  const foot = FOOT[mark];
  const top = IMAGE_SIZE[format].height - frame.bottom - foot.height;
  const nameLine = Math.max(foot.cell, foot.name * 1.2);
  const shapes: Shape[] = [...markShapes(frame.side, top + (nameLine - foot.cell) / 2, foot.cell)];
  shapes.push({ kind: 'text', x: frame.side + markWidth(foot.cell) + foot.cell * 0.6, y: baseline(top, nameLine, foot.name), text: brand, size: foot.name, font: 'medium', fill: mark === 'visible' ? th.text : th.subtle, anchor: 'start' });
  if (foot.tagline) shapes.push({ kind: 'text', x: frame.side, y: baseline(top + nameLine + 6, foot.height - nameLine - 6, foot.tagline), text: tagline, size: foot.tagline, font: 'regular', fill: th.muted, anchor: 'start' });
  return shapes;
}

/**
 * How the image is put on screen and exported (react-native-svg's `toDataURL`, read in its sources). Android makes a
 * bitmap of exactly the pixels asked for and fits the view box to it. iOS draws the view at its own size in points
 * and makes the image at the screen's scale, so the view has to be laid out at the image's pixels over that scale:
 * 360 × 640 points for a story on a 3× iPhone. The preview shows that view scaled down, never laid out smaller.
 */
export function exportLayout(os: string, scale: number, image: { width: number; height: number }): { layout: { width: number; height: number }; options: { width: number; height: number } } {
  const s = scale > 0 ? scale : 1;
  const layout = { width: image.width / s, height: image.height / s };
  return { layout, options: os === 'ios' ? { width: Math.round(layout.width), height: Math.round(layout.height) } : { width: image.width, height: image.height } };
}

/**
 * The transform that shows a view laid out `layout` big inside a `box`, whole and from its top left corner: the
 * scale, and the shift that undoes a scale's pull towards the view's centre.
 */
export function previewFit(layout: { width: number; height: number }, box: { width: number; height: number }): { width: number; height: number; scale: number; translateX: number; translateY: number } {
  const scale = Math.min(box.width / layout.width, box.height / layout.height);
  return { width: layout.width * scale, height: layout.height * scale, scale, translateX: -(layout.width * (1 - scale)) / 2, translateY: -(layout.height * (1 - scale)) / 2 };
}
