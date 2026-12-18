/**
 * The year as 12 months of miniature grids (TR-97), pure: the heatmap the advanced stats draw on screen, and the
 * image it is shared as, through the month's own export (TR-92). A miniature is Month's grid for that month without
 * its row headers, every day painted through the shared cell look and scaled down: a month's days span its column,
 * so a day is the 9.5-point cell at whatever size that makes it. Over each one, the month's short name and its
 * overall number. All the days of the year are a few dozen paths, one per paint (`cellPaths`).
 */
import { aggregate, type CellState } from '../../engine';
import type { YearMonth } from '../../stats/advancedModel';
import { activityColor, cellLook, type CellLook, type Theme } from '../tokens';
import { cellPaths, type CellBox, type ImageModel, type Shape } from './draw';
import { fitBlock, footShapes, FRAME, GRID, HEADER, HEADER_HEIGHT, headerShapes, IMAGE_SIZE, textLine, WIDEST, type ShareFormat, type ShareMark } from './frame';

/** The miniatures, in points: the room between two columns and between two rows of months, and a month's label over its grid. */
export const MINI = { gutter: 16.8, rowGap: 14, label: 10.5, labelLine: 13, labelGap: 4 } as const;
/** How many months go side by side: two on screen and in a story, three in a square. */
export const YEAR_COLUMNS: Record<ShareFormat, number> = { square: 3, story: 2 };

export interface HeatmapInput {
  months: readonly YearMonth[];
  /** Where the block starts, how wide it is, and how many months go side by side. */
  left: number;
  top: number;
  width: number;
  columns: number;
  /** How many pixels a point is, for the labels and the room between months: 1 on screen. */
  point: number;
  theme: Theme;
  /** A month's label: "Aug", and "Jan 2027" for a January and for the first month. */
  label: (y: number, m: number, first: boolean) => string;
  /** The cell look; Month's own unless another style is passed in. */
  look?: (state: CellState, hue: string, th: Theme) => CellLook;
  /** The most rows a month draws; the activities past them are left out. */
  maxRows?: number;
}

/** One month as drawn: where its label starts, and each row's days. */
export interface DrawnMonth {
  y: number;
  m: number;
  left: number;
  top: number;
  rows: CellBox[][];
}

export interface Heatmap {
  shapes: Shape[];
  height: number;
  months: DrawnMonth[];
}

/** The height of `months` miniatures of `rows` rows each, `columns` side by side across `width`. */
export function heatmapHeight(rows: number, months: number, columns: number, width: number, point: number): number {
  const unit = (width - (columns - 1) * MINI.gutter * point) / columns / WIDEST;
  const mini = (MINI.labelLine + MINI.labelGap) * point + rows * GRID.cell * unit + Math.max(0, rows - 1) * GRID.gap * unit;
  const lines = Math.ceil(months / columns);
  return lines * mini + Math.max(0, lines - 1) * MINI.rowGap * point;
}

export function heatmap({ months, left, top, width, columns, point, theme: th, label, look = cellLook, maxRows = Infinity }: HeatmapInput): Heatmap {
  const columnWidth = (width - (columns - 1) * MINI.gutter * point) / columns;
  // A point of Month's grid in this column: the widest month spans it.
  const unit = columnWidth / WIDEST;
  const rowCount = Math.min(maxRows, Math.max(0, ...months.map((month) => month.grid.rows.length)));
  const mini = (MINI.labelLine + MINI.labelGap) * point + rowCount * GRID.cell * unit + Math.max(0, rowCount - 1) * GRID.gap * unit;
  const shapes: Shape[] = [];
  const cells: CellBox[] = [];
  const drawn: DrawnMonth[] = months.map(({ y, m, grid }, i) => {
    const x0 = left + (i % columns) * (columnWidth + MINI.gutter * point);
    const y0 = top + Math.floor(i / columns) * (mini + MINI.rowGap * point);
    shapes.push(...textLine(x0, y0, MINI.labelLine * point, MINI.label * point, label(y, m, i === 0), th.muted));
    const pct = grid.overall.pct;
    shapes.push(...textLine(x0 + columnWidth, y0, MINI.labelLine * point, MINI.label * point, pct === null ? '–' : `${pct}%`, pct === null ? th.subtle : th.text, 'mono', 'end'));
    // Each day's x in this month: Month's gaps, the wider one after a Sunday.
    const xs: number[] = [];
    let x = x0;
    grid.days.forEach((d, day) => {
      xs.push(x);
      x += (GRID.cell + (day === grid.days.length - 1 ? 0 : d.isWeekEnd ? GRID.weekGap : GRID.gap)) * unit;
    });
    const rows = grid.rows.slice(0, rowCount).map(({ activity, cells: days }, row) => {
      const hue = activityColor(activity.color, th);
      const rowTop = y0 + (MINI.labelLine + MINI.labelGap) * point + row * (GRID.cell + GRID.gap) * unit;
      return days.map((c, day) => ({ x: xs[day], y: rowTop, size: GRID.cell * unit, state: c.state, hue, isToday: c.isToday }));
    });
    for (const row of rows) cells.push(...row);
    return { y, m, left: x0, top: y0, rows };
  });
  shapes.push(...cellPaths(cells, unit, th, look));
  return { shapes, height: heatmapHeight(rowCount, months.length, columns, width, point), months: drawn };
}

export interface ShareYearInput {
  /** The 12 months, oldest first (`yearHeatmap`). */
  months: readonly YearMonth[];
  format: ShareFormat;
  mark: ShareMark;
  theme: Theme;
  words: {
    /** "Sep 2025 – Aug 2026" */
    title: string;
    /** "Overall consistency · over the days that were due" */
    overall: string;
    label: (y: number, m: number, first: boolean) => string;
    /** "and 3 more", for the activities past the rows a month draws. */
    more: (n: number) => string;
    brand: string;
    tagline: string;
  };
  look?: (state: CellState, hue: string, th: Theme) => CellLook;
}

export interface ShareYearImage extends ImageModel {
  unit: number;
  shrink: number;
  months: DrawnMonth[];
  /** Activities left out of every month and counted in the last line. */
  more: number;
}

/**
 * The image the year is shared as (TR-97): the 12 months it covers as its title, the overall bar and number over all
 * of them, and the miniatures, three side by side in a square and two in a story, with the brand mark at the foot.
 * It carries no activity's name. Like the month's image it shrinks as a block to fit, and draws 12 rows a month at
 * most, counting the rest.
 */
export function shareYearImage({ months, format, mark, theme: th, words, look = cellLook }: ShareYearInput): ShareYearImage {
  const { width, height } = IMAGE_SIZE[format];
  const columns = YEAR_COLUMNS[format];
  const maxRows = FRAME.story.maxRows;
  const all = Math.max(0, ...months.map((month) => month.grid.rows.length));
  const more = Math.max(0, all - maxRows);
  const blockPoints = heatmapHeight(Math.min(all, maxRows), months.length, columns, WIDEST, 1) + (more ? MINI.rowGap + HEADER.labelLine : 0);
  const { unit, shrink, left, top } = fitBlock(format, mark, HEADER_HEIGHT + blockPoints);
  // The year's number: every month's hits over every month's due days.
  const overall = aggregate(months.map((month) => month.grid.overall));
  const shapes: Shape[] = headerShapes(left, top, unit, th, words.title, overall.pct, words.overall);
  const map = heatmap({ months, left, top: top + HEADER_HEIGHT * unit, width: WIDEST * unit, columns, point: unit, theme: th, label: words.label, look, maxRows });
  shapes.push(...map.shapes);
  if (more) shapes.push(...textLine(left, top + HEADER_HEIGHT * unit + map.height + MINI.rowGap * unit, HEADER.labelLine * unit, HEADER.label * unit, words.more(more), th.subtle));
  shapes.push(...footShapes(format, mark, th, words.brand, words.tagline));
  return { width, height, background: th.bg, shapes, unit, shrink, months: map.months, more };
}
