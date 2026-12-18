/**
 * Pure model of the image "Share month" makes (TR-92): the month Month shows, as a PNG of 1080 pixels across, square
 * or as a story. It looks like the grid on screen, in the user's theme: the month's name, the overall bar and its
 * number, the strip of days, and a row per activity with its icon, name, frequency, number and days, drawn from the
 * same model (`buildMonthGrid`) through the shared cell look (`cellLook`). The brand mark sits at the foot.
 *
 * Everything is laid out in the screen's own points and scaled once: a point is `unit` pixels, so the widest month
 * (31 days and five week breaks) spans the image's content width. When the rows would not fit the format's height,
 * the whole block shrinks together and stays flush left, as Nocturne lays things out; past `maxRows` the rest are
 * counted in a last line ("and 3 more"). The words come in already translated, so this stays free of i18n and React.
 * The frame, the header and the foot are every shared image's (frame.ts).
 */
import type { Activity, CellState } from '../../engine';
import type { MonthGrid } from '../month/gridModel';
import { activityColor, cellLook, type CellLook, type Theme } from '../tokens';
import { cellPaths, fitText, textWidth, type CellBox, type ImageModel, type Shape } from './draw';
import { fitBlock, footShapes, FRAME, GRID, HEADER, HEADER_HEIGHT, headerShapes, IMAGE_SIZE, textLine, WIDEST, type ShareFormat, type ShareMark } from './frame';

export { exportLayout, FOOT, FRAME, IMAGE_SIZE, previewFit, SHARE_FORMATS, type ShareFormat, type ShareMark } from './frame';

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

/** One row as drawn: its activity, where its header line starts, and each day's box. */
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

/** The strip of days and `rows` rows in points, with the "and n more" line if any. */
function gridHeight(rows: number, more: boolean): number {
  const strip = GRID.dayLabel + 1.5 + GRID.stripGap;
  const body = rows * (GRID.head + GRID.headGap + GRID.cell) + Math.max(0, rows - 1) * GRID.rowGap;
  return strip + body + (more ? GRID.rowGap + HEADER.labelLine : 0);
}

export function shareMonthImage({ grid, format, hideNames, mark, theme: th, words, look = cellLook }: ShareMonthInput): ShareMonthImage {
  const { width, height } = IMAGE_SIZE[format];
  const shown = grid.rows.slice(0, FRAME[format].maxRows);
  const more = grid.rows.length - shown.length;
  const { unit, shrink, left, top } = fitBlock(format, mark, HEADER_HEIGHT + gridHeight(shown.length, more > 0));
  const px = (points: number) => points * unit;
  const right = left + px(WIDEST);
  const text = (x: number, lineTop: number, line: number, size: number, value: string, fill: string, font: 'regular' | 'medium' | 'mono' = 'regular', anchor: 'start' | 'middle' | 'end' = 'start') =>
    textLine(x, lineTop, px(line), px(size), value, fill, font, anchor);

  // The month's name, then its overall bar with the number beside it and what the number is under it.
  const shapes: Shape[] = headerShapes(left, top, unit, th, words.title, grid.overall.pct, words.overall);
  let y = top + px(HEADER_HEIGHT);

  // Each day's x: the screen's gaps, the wider one after a Sunday.
  const xs: number[] = [];
  let x = left;
  grid.days.forEach((d, i) => {
    xs.push(x);
    x += px(GRID.cell + (i === grid.days.length - 1 ? 0 : d.isWeekEnd ? GRID.weekGap : GRID.gap));
  });
  // The strip labels day 1, every fifth day and today, as on screen.
  grid.days.forEach((d, i) => shapes.push(...text(xs[i] + px(GRID.cell) / 2, y, GRID.dayLabel + 1.5, GRID.dayLabel, d.label, d.isToday ? th.accentText : th.subtle, 'regular', 'middle')));
  y += px(GRID.dayLabel + 1.5 + GRID.stripGap);

  const rows: DrawnRow[] = [];
  const cells: CellBox[] = [];
  const pitch = px(GRID.head + GRID.headGap + GRID.cell + GRID.rowGap);
  shown.forEach(({ activity, consistency, cells: days }, i) => {
    const hue = activityColor(activity.color, th);
    const rowTop = y + i * pitch;
    shapes.push({ kind: 'icon', x: left, y: rowTop + px(GRID.head - GRID.icon) / 2, size: px(GRID.icon), name: activity.icon, color: hue });
    shapes.push(...text(right, rowTop, GRID.head, GRID.meta, consistency.pct === null ? '–' : `${consistency.pct}%`, hue, 'mono', 'end'));
    if (!hideNames) {
      // The name and the frequency share what the icon and the number leave. The name keeps at least 55 % of it.
      const from = left + px(GRID.icon + GRID.inline);
      const to = right - textWidth('100%', px(GRID.meta), 'mono') - px(GRID.inline * 2);
      const gap = px(GRID.inline * 2);
      const freq = words.freq(activity);
      const freqWidth = Math.min(textWidth(freq, px(GRID.meta)), (to - from - gap) * 0.45);
      const name = fitText(activity.name, to - from - gap - freqWidth, px(GRID.name), 'medium');
      shapes.push(...text(from, rowTop, GRID.head, GRID.name, name, th.text, 'medium'));
      shapes.push(...text(to, rowTop, GRID.head, GRID.meta, fitText(freq, to - from - gap - textWidth(name, px(GRID.name), 'medium'), px(GRID.meta)), th.subtle, 'regular', 'end'));
    }
    const drawn = days.map((c, d) => ({ x: xs[d], y: rowTop + px(GRID.head + GRID.headGap), size: px(GRID.cell), state: c.state, hue, isToday: c.isToday }));
    rows.push({ id: activity.id, top: rowTop, cells: drawn });
    cells.push(...drawn);
  });
  shapes.push(...cellPaths(cells, unit, th, look));
  if (more > 0) shapes.push(...text(left, y + shown.length * pitch, HEADER.labelLine, HEADER.label, words.more(more), th.subtle));

  shapes.push(...footShapes(format, mark, th, words.brand, words.tagline));
  return { width, height, background: th.bg, shapes, unit, shrink, rows, more };
}
