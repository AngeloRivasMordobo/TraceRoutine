/**
 * The year as 12 months of miniature grids (TR-97): what the advanced stats draw on screen, and the image the year
 * is shared as through the month's export (TR-92). Each miniature is Month's grid for its month, through the shared
 * cell look.
 */
import { describe, expect, it, vi } from 'vitest';
import { addDays, aggregate, eachDay, type Activity, type CellState, type LogLookup, type LogState } from '../../engine';
import { yearHeatmap } from '../../stats/advancedModel';
import { cellLook, dark, light, withAppearance, type Theme } from '../tokens';
import { roundRect, type Shape } from './draw';
import { FOOT, FRAME, SHARE_FORMATS, WIDEST } from './frame';
import { heatmap, heatmapHeight, MINI, shareYearImage, YEAR_COLUMNS, type ShareYearInput } from './yearImage';

vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const TODAY = '2026-08-27';
const HUES = ['sky', 'amber', 'teal', 'accent'];
const activity = (i: number): Activity => ({ id: `a${i}`, name: `Secret ${i}`, icon: 'book', color: HUES[i % 4], record: 'check', start: '2025-10-05', end: null, freq: i % 3 === 1 ? { type: 'perWeek', times: 3 } : { type: 'daily' } });
/** Done two days in three since the activities started, a minimum on the 7th and a skip on the 14th of each month. */
const L: LogLookup = (_id, d) => (d < '2025-10-05' || d >= TODAY ? null : d.endsWith('-07') ? 'min' : d.endsWith('-14') ? 'skip' : Number(d.slice(8)) % 3 ? 'done' : null) as LogState | null;
const year = (rows: number) => yearHeatmap(Array.from({ length: rows }, (_, i) => activity(i)), TODAY, L);
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const label = (y: number, m: number, first: boolean) => (first || m === 1 ? `${SHORT[m - 1]} ${y}` : SHORT[m - 1]);
const WORDS: ShareYearInput['words'] = { title: 'Sep 2025 – Aug 2026', overall: 'Overall consistency · over the days that were due', label, more: (n) => `and ${n} more`, brand: 'TraceRoutine', tagline: 'Your routine, at your pace.' };
const texts = (shapes: readonly Shape[]) => shapes.flatMap((s) => (s.kind === 'text' ? [s] : []));
const paths = (shapes: readonly Shape[]) => shapes.flatMap((s) => (s.kind === 'path' ? [s] : []));

describe('the heatmap of the year on screen (TR-97)', () => {
  const map = (rows: number, th: Theme = dark, columns = 2, width = 356) => heatmap({ months: year(rows), left: 0, top: 0, width, columns, point: 1, theme: th, label });

  it('draws the 12 months two by two, oldest first, each under its short name and its number', () => {
    const drawn = map(5);
    expect(drawn.months.map((m) => `${m.y}-${m.m}`)).toEqual(['2025-9', '2025-10', '2025-11', '2025-12', '2026-1', '2026-2', '2026-3', '2026-4', '2026-5', '2026-6', '2026-7', '2026-8']);
    const columnWidth = (356 - MINI.gutter) / 2;
    drawn.months.forEach((m, i) => {
      expect(m.left, `month ${i}`).toBeCloseTo((i % 2) * (columnWidth + MINI.gutter), 8);
      if (i >= 2) expect(m.top).toBeGreaterThan(drawn.months[i - 2].rows[4][0].y + drawn.months[i - 2].rows[4][0].size);
    });
    // A January and the first month say their year.
    const said = texts(drawn.shapes).map((s) => s.text);
    expect(said.filter((_, i) => i % 2 === 0)).toEqual(['Sep 2025', 'Oct', 'Nov', 'Dec', 'Jan 2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']);
    // Each month's number is Month's own for that month, "–" before anything was due.
    expect(said.filter((_, i) => i % 2 === 1)).toEqual(year(5).map((m) => (m.grid.overall.pct === null ? '–' : `${m.grid.overall.pct}%`)));
    expect(said[1]).toBe('–');
    expect(texts(drawn.shapes)[1]).toMatchObject({ fill: dark.subtle, anchor: 'end', font: 'mono', x: columnWidth });
    expect(texts(drawn.shapes)[3]).toMatchObject({ fill: dark.text, anchor: 'end', font: 'mono' });
    expect(texts(drawn.shapes)[0]).toMatchObject({ fill: dark.muted, x: 0, size: MINI.label });
  });
  it("makes each miniature Month's grid scaled to its column: a row per activity, a day per day, the wider gap after a Sunday", () => {
    const drawn = map(5);
    const unit = (356 - MINI.gutter) / 2 / WIDEST;
    const august = drawn.months[11];
    expect(august.rows).toHaveLength(5);
    expect(august.rows[0]).toHaveLength(31);
    for (const c of august.rows[0]) expect(c.size).toBeCloseTo(9.5 * unit, 8);
    const gaps = august.rows[0].slice(1).map((c, i) => (c.x - august.rows[0][i].x - c.size) / unit);
    gaps.forEach((gap, i) => expect(gap, `after day ${i + 1}`).toBeCloseTo([2, 9, 16, 23, 30].includes(i + 1) ? 3.5 : 1.5, 6));
    // The widest month spans its column, and the rows are 1.5 of those points apart.
    expect(august.rows[0][30].x + august.rows[0][30].size).toBeCloseTo(august.left + (356 - MINI.gutter) / 2, 6);
    expect((august.rows[1][0].y - august.rows[0][0].y) / unit).toBeCloseTo(11, 6);
    expect(drawn.months[5].rows[0]).toHaveLength(28); // February
    // Every day sits inside the block.
    for (const m of drawn.months) for (const row of m.rows) for (const c of row) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.size).toBeLessThanOrEqual(356 + 0.01);
      expect(c.y + c.size).toBeLessThanOrEqual(drawn.height + 0.01);
    }
    expect(drawn.height).toBeCloseTo(heatmapHeight(5, 12, 2, 356, 1), 8);
  });
  it('paints the days through the shared cell look in each theme, a few dozen paths for the whole year, and rings today', () => {
    for (const th of [dark, light]) {
      const drawn = map(5, th);
      const fills = paths(drawn.shapes).map((s) => s.fill ?? s.stroke);
      for (const state of ['done', 'min', 'skip', 'missed', 'none'] as const) {
        const look = cellLook(state, th.hues.sky, th);
        expect(fills, `${state}, ${th.name}`).toContain(look.fill === 'transparent' ? look.line : look.fill);
      }
      // 5 rows of 365 days: one path per paint, not 1,825 rectangles.
      expect(paths(drawn.shapes).length).toBeLessThan(40);
      const ring = paths(drawn.shapes).filter((s) => s.stroke === th.kicker);
      expect(ring).toHaveLength(1);
      expect(ring[0].d.match(/M/g)).toHaveLength(5); // today's column of the last month, in each row
    }
    const marker = (state: CellState, hue: string, th: Theme) => ({ ...cellLook(state, hue, th), fill: 'marker', line: 'transparent', half: false, dash: null });
    const styled = heatmap({ months: year(2), left: 0, top: 0, width: 356, columns: 2, point: 1, theme: dark, label, look: marker });
    expect(paths(styled.shapes).filter((s) => s.fill).map((s) => s.fill)).toEqual(['marker']);
  });
  it('draws its days in the cell style Settings → Appearance chose, which the theme carries: circles for dots, lines for outlined (TR-98)', () => {
    const unit = (356 - MINI.gutter) / 2 / WIDEST;
    // The first done day of the first activity: 5 October 2025, the day it starts.
    const first = (drawn: ReturnType<typeof map>) => drawn.months[1].rows[0][4];
    const sky = (drawn: ReturnType<typeof map>) => paths(drawn.shapes).filter((s) => (s.fill ?? s.stroke) === dark.hues.sky);
    const filled = map(2);
    const corner = Math.max(2 * unit, Math.round(9.5 * 0.3) * unit);
    expect(sky(filled)[0].d.startsWith(roundRect(first(filled).x, first(filled).y, 9.5 * unit, 9.5 * unit, corner))).toBe(true);
    const dots = map(2, withAppearance(dark, { cellStyle: 'dots' }));
    expect(dots.months).toEqual(filled.months); // the same days in the same places
    expect(sky(dots)[0]).toMatchObject({ fill: dark.hues.sky });
    expect(sky(dots)[0].d.startsWith(roundRect(first(dots).x, first(dots).y, 9.5 * unit, 9.5 * unit, (9.5 * unit) / 2))).toBe(true);
    expect(sky(dots)[0].d).not.toBe(sky(filled)[0].d);
    // Outlined: no day filled with its hue; the done days a line of 1.5 points, the minimums the same line dashed.
    const outlined = map(2, withAppearance(dark, { cellStyle: 'outlined' }));
    expect(sky(outlined).map((s) => [s.fill, s.strokeWidth, s.dash])).toEqual([[undefined, 1.5 * unit, undefined], [undefined, 1.5 * unit, [3 * (1.5 * unit), 3 * (1.5 * unit)]]]);
  });
});

describe('the image of a shared year (TR-97)', () => {
  const image = (rows: number, format: (typeof SHARE_FORMATS)[number], over: Partial<ShareYearInput> = {}) => shareYearImage({ months: year(rows), format, mark: 'discreet', theme: dark, words: WORDS, ...over });

  it('is a square or a story on the ground of the theme, with the 12 months as its title and their number over all of them', () => {
    for (const th of [dark, light]) {
      expect(image(5, 'square', { theme: th })).toMatchObject({ width: 1080, height: 1080, background: th.bg });
      expect(image(5, 'story', { theme: th })).toMatchObject({ width: 1080, height: 1920, background: th.bg });
    }
    const overall = aggregate(year(5).map((m) => m.grid.overall));
    expect(overall.expected).toBeGreaterThan(900);
    expect(texts(image(5, 'square').shapes).slice(0, 3).map((s) => s.text)).toEqual(['Sep 2025 – Aug 2026', `${overall.pct}%`, WORDS.overall]);
  });
  it('lays the months three by three in a square and two by two in a story', () => {
    expect(YEAR_COLUMNS).toEqual({ square: 3, story: 2 });
    for (const format of SHARE_FORMATS) {
      const img = image(5, format);
      const firstLine = img.months.filter((m) => m.top === img.months[0].top);
      expect(firstLine).toHaveLength(YEAR_COLUMNS[format]);
      expect(img.months).toHaveLength(12);
    }
  });
  it("carries no activity's name: the months, their numbers and the brand are all its words", () => {
    for (const format of SHARE_FORMATS) for (const mark of ['discreet', 'visible'] as const) {
      const said = texts(image(7, format, { mark }).shapes).map((s) => s.text);
      expect(said.join(' | ')).not.toMatch(/Secret/);
      expect(said.filter((w) => !/^\d+%$|^–$/.test(w))).toEqual([WORDS.title, WORDS.overall, 'Sep 2025', 'Oct', 'Nov', 'Dec', 'Jan 2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'TraceRoutine', ...(mark === 'visible' ? [WORDS.tagline] : [])]);
      expect(image(7, format, { mark }).shapes.some((s) => s.kind === 'icon')).toBe(false);
    }
  });
  it('keeps everything inside the frame and clear of the brand mark, for 1 to 20 activities', () => {
    for (const format of SHARE_FORMATS) for (const mark of ['discreet', 'visible'] as const) for (const n of [1, 3, 5, 7, 12, 13, 20]) {
      const img = image(n, format, { mark });
      const where = `${n} rows, ${format}, ${mark}`;
      const frame = FRAME[format];
      const footTop = img.height - frame.bottom - FOOT[mark].height;
      const boxes = img.months.flatMap((m) => m.rows.flat());
      for (const c of boxes) {
        expect(c.x, where).toBeGreaterThanOrEqual(frame.side);
        expect(c.x + c.size, where).toBeLessThanOrEqual(img.width - frame.side + 0.01);
        expect(c.y, where).toBeGreaterThan(frame.top);
      }
      const lowest = Math.max(...boxes.map((c) => c.y + c.size), ...texts(img.shapes).filter((s) => /more$/.test(s.text)).map((s) => s.y));
      expect(footTop - lowest, where).toBeGreaterThanOrEqual(40 - 0.01);
      for (const s of texts(img.shapes)) expect(s.y, where).toBeLessThanOrEqual(img.height - frame.bottom);
    }
  });
  it('draws 12 rows a month at most and counts the rest, and shrinks as a block when a story needs it', () => {
    const twelve = image(12, 'story');
    expect([twelve.months[0].rows.length, twelve.more]).toEqual([12, 0]);
    expect(texts(twelve.shapes).some((s) => /more$/.test(s.text))).toBe(false);
    const fifteen = image(15, 'story');
    expect([fifteen.months[0].rows.length, fifteen.more]).toEqual([12, 3]);
    expect(texts(fifteen.shapes).find((s) => s.text === 'and 3 more')).toMatchObject({ x: FRAME.story.side, fill: dark.subtle });
    expect(image(5, 'square').shrink).toBe(1);
    expect(image(5, 'story').shrink).toBe(1);
    expect(fifteen.shrink).toBeLessThan(1);
    expect(fifteen.months[0].left).toBe(FRAME.story.side);
  });
  it('lays out a year of 7 activities, grids included, in well under 200 ms', () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ ...activity(i), start: addDays(TODAY, -365) }));
    const map = new Map<string, LogState>();
    for (const a of seven) for (const d of eachDay(a.start, addDays(TODAY, -1))) if ((d.charCodeAt(9) + a.id.charCodeAt(1)) % 4) map.set(`${a.id}|${d}`, 'done');
    const times: number[] = [];
    for (let run = 0; run < 9; run++) {
      const fresh: LogLookup = (id, d) => map.get(`${id}|${d}`) ?? null;
      const t0 = performance.now();
      const months = yearHeatmap(seven, TODAY, fresh);
      heatmap({ months, left: 0, top: 0, width: 356, columns: 2, point: 1, theme: dark, label });
      times.push(performance.now() - t0);
    }
    expect(times.sort((a, b) => a - b)[4]).toBeLessThan(200);
  });
});
