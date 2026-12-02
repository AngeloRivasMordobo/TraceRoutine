/**
 * Pure model of the image "Share month" makes (TR-92): the month Month shows, as a PNG of 1080 pixels across, square
 * or as a story. It looks like the grid on screen, in the user's theme: the month's name, the overall bar and its
 * number, the strip of days, and a row per activity with its icon, name, frequency, number and days, drawn from the
 * same model (`buildMonthGrid`) through the shared cell look (`cellLook`). The brand mark sits at the foot.
 *
 * Everything is laid out in the screen's own points and scaled once: a point is `UNIT` pixels, so the widest month
 * (31 days and five week breaks) spans the image's content width. When the rows would not fit the format's height,
 * the whole block shrinks together and stays flush left, as Nocturne lays things out; past `MAX_ROWS` the rest are
 * counted in a last line ("and 3 more"). The words come in already translated, so this stays free of i18n and React.
 */
import type { Activity, CellState } from '../../engine';
import type { MonthGrid } from '../month/gridModel';
import { activityColor, cellLook, type CellLook, type Theme } from '../tokens';
import { cellPaths, fitText, markShapes, markWidth, textWidth, type CellBox, type ImageModel, type Shape } from './draw';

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
/** The room between the grid and the brand mark, in pixels. */
const FOOT_GAP = 40;

/** Month's grid on screen, in points (src/ui/month/MonthGrid.tsx and app/(tabs)/month.tsx). */
const GRID = { cell: 9.5, gap: 1.5, weekGap: 3.5, dayLabel: 8.5, stripGap: 2.8, rowGap: 14, head: 16, headGap: 5.6, icon: 14, name: 11.5, meta: 10.5, inline: 5.6 } as const;
const HEADER = { title: 22, titleLine: 26, gap: 14, bar: 5, barLine: 14, pct: 12, pctGap: 11.2, labelGap: 2.8, label: 10.5, labelLine: 13 } as const;
/** The widest month in points: 31 days, 30 gaps, five of them after a Sunday. */
const WIDEST = 31 * GRID.cell + 30 * GRID.gap + 5 * (GRID.weekGap - GRID.gap);

/** The brand mark at the foot, in pixels: its cells, its name and, on the visible one, the tagline under it. */
export const FOOT: Record<ShareMark, { cell: number; name: number; tagline: number; height: number }> = {
  discreet: { cell: 18, name: 24, tagline: 0, height: 28 },
  visible: { cell: 30, name: 38, tagline: 24, height: 80 },
};

export interface ShareMonthInput {
  /** The month shown, as Month's grid builds it. */
  grid: MonthGrid;
  format: ShareFormat;
  /** Icons only: no activity's name or frequency is drawn. */
  hideNames: boolean;
  mark: ShareMark;
  theme: Theme;
  /** The words, in the app's language. */
  words: {
    /** "August 2026" */
    title: string;
    /** "Overall consistency · over the days that were due" */
    overall: string;
    freq: (a: Activity) => string;
    /** "and 3 more", for the activities past the format's rows. */
    more: (n: number) => string;
    brand: string;
    tagline: string;
  };
  /** The cell look; Month's own unless another style is passed in. */
  look?: (state: CellState, hue: string, th: Theme) => CellLook;
}

/** One row as drawn: its activity, where its header line and its days start, and each day's box. */
export interface DrawnRow {
  id: string;
  top: number;
  cells: CellBox[];
}

export interface ShareMonthImage extends ImageModel {
  /** How many pixels one of the screen's points is, after any shrink to fit. */
  unit: number;
  /** How much the block shrank to fit the format's height: 1 when it did not. */
  shrink: number;
  rows: DrawnRow[];
  /** Activities left out of the rows and counted in the last line. */
  more: number;
}

/** The baseline of a line of text `size` tall, centred in a line box that starts at `top` and is `line` high. */
const baseline = (top: number, line: number, size: number) => top + line / 2 + size * 0.36;

/** The height of the block in points: the header, the strip of days and `rows` rows, with the "and n more" line if any. */
function blockHeight(rows: number, more: boolean): number {
  const header = HEADER.titleLine + HEADER.gap + HEADER.barLine + HEADER.labelGap + HEADER.labelLine + HEADER.gap;
  const strip = GRID.dayLabel + 1.5 + GRID.stripGap;
  const body = rows * (GRID.head + GRID.headGap + GRID.cell) + Math.max(0, rows - 1) * GRID.rowGap;
  return header + strip + body + (more ? GRID.rowGap + HEADER.labelLine : 0);
}

export function shareMonthImage({ grid, format, hideNames, mark, theme: th, words, look = cellLook }: ShareMonthInput): ShareMonthImage {
  const { width, height } = IMAGE_SIZE[format];
  const frame = FRAME[format];
  const foot = FOOT[mark];
  const shown = grid.rows.slice(0, frame.maxRows);
  const more = grid.rows.length - shown.length;

  // One point is `unit` pixels: the widest month spans the content width, unless the rows need the block smaller.
  const contentWidth = width - 2 * frame.side;
  const room = height - frame.top - frame.bottom - foot.height - FOOT_GAP;
  const full = contentWidth / WIDEST;
  const shrink = Math.min(1, room / (blockHeight(shown.length, more > 0) * full));
  const unit = full * shrink;
  const px = (points: number) => points * unit;
  const left = frame.side;
  const right = left + px(WIDEST);
  // Flush left, and centred between the top of the frame and the mark.
  let y = frame.top + (room - px(blockHeight(shown.length, more > 0))) / 2;
  const shapes: Shape[] = [];
  const text = (x: number, top: number, line: number, size: number, value: string, fill: string, font: 'regular' | 'medium' | 'mono' = 'regular', anchor: 'start' | 'middle' | 'end' = 'start') => {
    if (value) shapes.push({ kind: 'text', x, y: baseline(top, px(line), px(size)), text: value, size: px(size), font, fill, anchor });
  };

  // The month's name, then its overall bar with the number beside it and what the number is under it.
  text(left, y, HEADER.titleLine, HEADER.title, fitText(words.title, px(WIDEST), px(HEADER.title), 'medium'), th.text, 'medium');
  y += px(HEADER.titleLine + HEADER.gap);
  const pct = grid.overall.pct;
  const pctText = pct === null ? '–' : `${pct}%`;
  const barWidth = px(WIDEST) - px(HEADER.pctGap) - textWidth('100%', px(HEADER.pct), 'mono');
  const barTop = y + px(HEADER.barLine - HEADER.bar) / 2;
  shapes.push({ kind: 'rect', x: left, y: barTop, w: barWidth, h: px(HEADER.bar), r: px(HEADER.bar) / 2, fill: th.surface2 });
  const filled = (barWidth * Math.max(0, Math.min(100, pct ?? 0))) / 100;
  if (filled > 0) shapes.push({ kind: 'rect', x: left, y: barTop, w: filled, h: px(HEADER.bar), r: px(HEADER.bar) / 2, fill: th.meter, gradient: th.meterGradient });
  text(right, y, HEADER.barLine, HEADER.pct, pctText, th.accentText, 'mono', 'end');
  y += px(HEADER.barLine + HEADER.labelGap);
  text(left, y, HEADER.labelLine, HEADER.label, fitText(words.overall, px(WIDEST), px(HEADER.label)), th.subtle);
  y += px(HEADER.labelLine + HEADER.gap);

  // Each day's x: the screen's gaps, the wider one after a Sunday.
  const xs: number[] = [];
  let x = left;
  grid.days.forEach((d, i) => {
    xs.push(x);
    x += px(GRID.cell + (i === grid.days.length - 1 ? 0 : d.isWeekEnd ? GRID.weekGap : GRID.gap));
  });
  // The strip labels day 1, every fifth day and today, as on screen.
  grid.days.forEach((d, i) => text(xs[i] + px(GRID.cell) / 2, y, GRID.dayLabel + 1.5, GRID.dayLabel, d.label, d.isToday ? th.accentText : th.subtle, 'regular', 'middle'));
  y += px(GRID.dayLabel + 1.5 + GRID.stripGap);

  const rows: DrawnRow[] = [];
  const cells: CellBox[] = [];
  shown.forEach(({ activity, consistency, cells: days }, i) => {
    const hue = activityColor(activity.color, th);
    const top = y + i * px(GRID.head + GRID.headGap + GRID.cell + GRID.rowGap);
    shapes.push({ kind: 'icon', x: left, y: top + px(GRID.head - GRID.icon) / 2, size: px(GRID.icon), name: activity.icon, color: hue });
    const rowPct = consistency.pct === null ? '–' : `${consistency.pct}%`;
    text(right, top, GRID.head, GRID.meta, rowPct, hue, 'mono', 'end');
    if (!hideNames) {
      // The name and the frequency share what the icon and the number leave. The name keeps at least 55 % of it.
      const from = left + px(GRID.icon + GRID.inline);
      const to = right - textWidth('100%', px(GRID.meta), 'mono') - px(GRID.inline * 2);
      const gap = px(GRID.inline * 2);
      const freq = words.freq(activity);
      const freqWidth = Math.min(textWidth(freq, px(GRID.meta)), (to - from - gap) * 0.45);
      const name = fitText(activity.name, to - from - gap - freqWidth, px(GRID.name), 'medium');
      text(from, top, GRID.head, GRID.name, name, th.text, 'medium');
      text(to, top, GRID.head, GRID.meta, fitText(freq, to - from - gap - textWidth(name, px(GRID.name), 'medium'), px(GRID.meta)), th.subtle, 'regular', 'end');
    }
    const drawn = days.map((c, d) => ({ x: xs[d], y: top + px(GRID.head + GRID.headGap), size: px(GRID.cell), state: c.state, hue, isToday: c.isToday }));
    rows.push({ id: activity.id, top, cells: drawn });
    cells.push(...drawn);
  });
  shapes.push(...cellPaths(cells, unit, th, look));
  if (more > 0) {
    const top = y + shown.length * px(GRID.head + GRID.headGap + GRID.cell + GRID.rowGap);
    text(left, top, HEADER.labelLine, HEADER.label, words.more(more), th.subtle);
  }

  // The brand mark, flush left at the foot: its cells and its name, and on the visible one the tagline under them.
  const footTop = height - frame.bottom - foot.height;
  const nameLine = Math.max(foot.cell, foot.name * 1.2);
  shapes.push(...markShapes(left, footTop + (nameLine - foot.cell) / 2, foot.cell));
  shapes.push({ kind: 'text', x: left + markWidth(foot.cell) + foot.cell * 0.6, y: baseline(footTop, nameLine, foot.name), text: words.brand, size: foot.name, font: 'medium', fill: mark === 'visible' ? th.text : th.subtle, anchor: 'start' });
  if (foot.tagline) shapes.push({ kind: 'text', x: left, y: baseline(footTop + nameLine + 6, foot.height - nameLine - 6, foot.tagline), text: words.tagline, size: foot.tagline, font: 'regular', fill: th.muted, anchor: 'start' });

  return { width, height, background: th.bg, shapes, unit, shrink, rows, more };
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
