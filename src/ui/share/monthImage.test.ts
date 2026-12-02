/**
 * The image "Share month" makes (TR-92), as its pure model lays it out: what is drawn where for each format, with and
 * without names, for 1 to 7 or more rows, in both themes. The days take the shared cell look, so they are Month's own.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { addDays, type Activity, type CellState, type LogLookup, type LogState } from '../../engine';
import { CELL_STYLES } from '../appearance';
import { buildMonthGrid } from '../month/gridModel';
import { accentRamp, cellLook, dark, light, withAppearance, type Theme } from '../tokens';
import { bottomHalf, cellPaths, DASH, fitText, markShapes, markWidth, roundRect, textWidth, type Shape } from './draw';
import { exportLayout, FOOT, FRAME, IMAGE_SIZE, previewFit, SHARE_FORMATS, shareMonthImage, type ShareFormat, type ShareMark, type ShareMonthInput } from './monthImage';

vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const TODAY = '2026-08-27';
const HUES = ['sky', 'amber', 'teal', 'accent'];
const activity = (i: number, extra: Partial<Activity> = {}): Activity => ({
  id: `a${i}`, name: `Activity ${i}`, icon: 'book', color: HUES[i % HUES.length], record: 'check', start: '2026-07-01', end: null, freq: i % 3 === 1 ? { type: 'perWeek', times: 3 } : { type: 'daily' }, ...extra,
});
/** Every activity done until the 20th, the minimum on the 21st, skipped on the 22nd and left empty since. */
const L: LogLookup = (_id, date) => (date <= '2026-08-20' ? 'done' : date === '2026-08-21' ? 'min' : date === '2026-08-22' ? 'skip' : null) as LogState | null;
const WORDS: ShareMonthInput['words'] = {
  title: 'August 2026',
  overall: 'Overall consistency · over the days that were due',
  freq: (a) => (a.freq.type === 'daily' ? 'Every day' : '3 times a week'),
  more: (n) => `and ${n} more`,
  brand: 'TraceRoutine',
  tagline: 'Your routine, at your pace.',
};
const image = (rows: number, format: ShareFormat, over: Partial<ShareMonthInput> = {}, month = 8) =>
  shareMonthImage({ grid: buildMonthGrid(Array.from({ length: rows }, (_, i) => activity(i)), 2026, month, TODAY, L), format, hideNames: false, mark: 'discreet', theme: dark, words: WORDS, ...over });
const texts = (shapes: readonly Shape[]) => shapes.flatMap((s) => (s.kind === 'text' ? [s] : []));
const icons = (shapes: readonly Shape[]) => shapes.flatMap((s) => (s.kind === 'icon' ? [s] : []));
const paths = (shapes: readonly Shape[]) => shapes.flatMap((s) => (s.kind === 'path' ? [s] : []));
const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 13, 20];
const MARKS: ShareMark[] = ['discreet', 'visible'];

describe('the image of a shared month (TR-92)', () => {
  it('is a square of 1080 or a story of 1080 by 1920, on the ground of the theme it is shared in', () => {
    expect(IMAGE_SIZE).toEqual({ square: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 } });
    for (const th of [dark, light]) {
      expect(image(3, 'square', { theme: th })).toMatchObject({ width: 1080, height: 1080, background: th.bg });
      expect(image(3, 'story', { theme: th })).toMatchObject({ width: 1080, height: 1920, background: th.bg });
    }
  });

  it('draws the month, its overall bar and number, what the number is, and the days 1, every fifth and today', () => {
    const img = image(2, 'square');
    const said = texts(img.shapes).map((s) => s.text);
    // Month's own number for these two activities: 86 %.
    const overall = buildMonthGrid([activity(0), activity(1)], 2026, 8, TODAY, L).overall.pct;
    expect(overall).toBe(86);
    expect(said.slice(0, 3)).toEqual(['August 2026', '86%', 'Overall consistency · over the days that were due']);
    expect(said.slice(3, 11)).toEqual(['1', '5', '10', '15', '20', '25', '27', '30']);
    // The bar is Month's: its track, and over it the theme's gradient as far as the number goes.
    const [track, fill] = img.shapes.flatMap((s) => (s.kind === 'rect' ? [s] : []));
    expect(track).toMatchObject({ fill: dark.surface2, x: FRAME.square.side });
    expect(fill).toMatchObject({ gradient: dark.meterGradient, x: track.x, y: track.y, h: track.h });
    expect(fill.w / track.w).toBeCloseTo(0.86, 5);
    // Today's label takes the accent text, as on screen, and the others the subtle ink.
    const days = texts(img.shapes).slice(3, 11);
    expect(days.map((d) => d.fill)).toEqual(['1', '5', '10', '15', '20', '25', '27', '30'].map((d) => (d === '27' ? dark.accentText : dark.subtle)));
  });
  it('draws no fill on the bar and "–" when nothing was due', () => {
    const img = image(2, 'square', {}, 6); // June: before the activities start
    expect(texts(img.shapes)[1].text).toBe('–');
    expect(img.shapes.filter((s) => s.kind === 'rect')).toHaveLength(1);
  });

  it('draws a row per activity: its icon in its hue, its name, its frequency and its number', () => {
    for (const th of [dark, light]) {
      const img = image(3, 'story', { theme: th });
      expect(icons(img.shapes).map((s) => [s.name, s.color])).toEqual([['book', th.hues.sky], ['book', th.hues.amber], ['book', th.hues.teal]]);
      const said = texts(img.shapes);
      for (const [i, freq] of [[0, 'Every day'], [1, '3 times a week'], [2, 'Every day']] as const) {
        const row = img.rows[i];
        const line = said.filter((s) => s.y > row.top && s.y < row.cells[0].y);
        expect(line.map((s) => s.text.replace(/^\d+%$/, 'n%')).sort()).toEqual([`Activity ${i}`, freq, 'n%'].sort());
        expect(line.find((s) => s.text === `Activity ${i}`)).toMatchObject({ fill: th.text, font: 'medium', anchor: 'start' });
        expect(line.find((s) => s.text === freq)).toMatchObject({ fill: th.subtle, anchor: 'end' });
        expect(line.find((s) => /%$/.test(s.text))).toMatchObject({ fill: icons(img.shapes)[i].color, font: 'mono', anchor: 'end' });
      }
    }
  });

  it('with names hidden, draws icons and numbers only: no name and no frequency of any activity', () => {
    for (const format of SHARE_FORMATS) {
      const named = image(9, format);
      const hidden = image(9, format, { hideNames: true });
      const said = texts(hidden.shapes).map((s) => s.text).join(' | ');
      expect(said).not.toMatch(/Activity|Every day|times a week/);
      expect(texts(named.shapes).map((s) => s.text).join(' | ')).toMatch(/Activity 0.*Every day/);
      expect(icons(hidden.shapes)).toEqual(icons(named.shapes));
      expect(hidden.rows).toEqual(named.rows);
      expect(texts(hidden.shapes).filter((s) => /^\d+%$/.test(s.text))).toHaveLength(hidden.rows.length + 1);
    }
  });

  it('keeps everything inside the frame, each row under the one before, for 1 to 20 activities', () => {
    for (const format of SHARE_FORMATS) for (const mark of MARKS) for (const hideNames of [false, true]) for (const n of ROWS) {
      const img = image(n, format, { mark, hideNames });
      const where = `${n} rows, ${format}, ${mark}`;
      const frame = FRAME[format];
      const footTop = img.height - frame.bottom - FOOT[mark].height;
      for (const s of texts(img.shapes)) {
        expect(s.x, where).toBeGreaterThanOrEqual(frame.side);
        expect(s.x, where).toBeLessThanOrEqual(img.width - frame.side + 0.01);
        expect(s.y - s.size * 0.8, where).toBeGreaterThanOrEqual(frame.top - 0.01); // its tallest letters
        expect(s.y, where).toBeLessThanOrEqual(img.height - frame.bottom);
      }
      const boxes = img.rows.flatMap((r) => r.cells);
      for (const c of boxes) {
        expect(c.x, where).toBeGreaterThanOrEqual(frame.side);
        expect(c.x + c.size, where).toBeLessThanOrEqual(img.width - frame.side + 0.01);
        expect(c.y + c.size, where).toBeLessThan(footTop);
      }
      img.rows.forEach((row, i) => {
        if (i) expect(row.top, where).toBeGreaterThan(img.rows[i - 1].cells[0].y + img.rows[i - 1].cells[0].size);
        expect(row.cells[0].y, where).toBeGreaterThan(row.top);
      });
      // The grid, and the line that counts the rest, end clear of the brand mark.
      const lowest = Math.max(...boxes.map((c) => c.y + c.size), ...texts(img.shapes).filter((s) => /more$/.test(s.text)).map((s) => s.y));
      expect(footTop - lowest, where).toBeGreaterThanOrEqual(40 - 0.01);
    }
  });

  it('draws five activities, the free plan\'s most, at full size in a square: the widest month spans the content width', () => {
    for (const mark of MARKS) {
      const img = image(5, 'square', { mark });
      expect(img.shrink).toBe(1);
      const row = img.rows[0].cells;
      expect(row).toHaveLength(31);
      // August 2026 has five Sundays before its last day, so it is the widest a month gets.
      expect(row[30].x + row[30].size).toBeCloseTo(img.width - FRAME.square.side, 5);
    }
    expect(image(12, 'story').shrink).toBeLessThan(1);
    expect(image(1, 'story').shrink).toBe(1);
  });
  it('shrinks the whole block together when the rows need it, flush left', () => {
    const [full, small] = [image(5, 'square'), image(8, 'square')];
    expect(small.shrink).toBeLessThan(1);
    expect(small.unit).toBeCloseTo(full.unit * small.shrink, 8);
    const [title, smallTitle] = [texts(full.shapes)[0], texts(small.shapes)[0]];
    expect(smallTitle.size / title.size).toBeCloseTo(small.shrink, 8);
    expect(smallTitle.x).toBe(FRAME.square.side);
    expect(small.rows[0].cells[0].x).toBe(FRAME.square.side);
    expect(small.rows[0].cells[0].size / full.rows[0].cells[0].size).toBeCloseTo(small.shrink, 8);
  });
  it('draws 8 rows in a square and 12 in a story, and counts the rest in a last line', () => {
    for (const [format, most] of [['square', 8], ['story', 12]] as const) {
      expect(FRAME[format].maxRows).toBe(most);
      const exact = image(most, format);
      expect([exact.rows.length, exact.more]).toEqual([most, 0]);
      expect(texts(exact.shapes).some((s) => /more$/.test(s.text))).toBe(false);
      const over = image(most + 3, format, { hideNames: true });
      expect([over.rows.length, over.more]).toEqual([most, 3]);
      expect(over.rows.map((r) => r.id)).toEqual(Array.from({ length: most }, (_, i) => `a${i}`));
      const line = texts(over.shapes).find((s) => s.text === 'and 3 more');
      expect(line).toMatchObject({ fill: dark.subtle, x: FRAME[format].side });
      expect(line?.y).toBeGreaterThan(over.rows[most - 1].cells[0].y + over.rows[most - 1].cells[0].size);
    }
  });

  it("lays the days out as Month does: 9.5 wide, 1.5 apart and 3.5 after a Sunday, today's alone ringed", () => {
    const img = image(2, 'square');
    const u = img.unit;
    const row = img.rows[0].cells;
    for (const c of row) expect(c.size).toBeCloseTo(9.5 * u, 8);
    const gaps = row.slice(1).map((c, i) => (c.x - row[i].x - row[i].size) / u);
    // Sundays of August 2026: the 2nd, 9th, 16th, 23rd and 30th.
    gaps.forEach((gap, i) => expect(gap, `after day ${i + 1}`).toBeCloseTo([2, 9, 16, 23, 30].includes(i + 1) ? 3.5 : 1.5, 6));
    expect(row.filter((c) => c.isToday).map((c) => row.indexOf(c) + 1)).toEqual([27]);
    const ring = paths(img.shapes).filter((s) => s.stroke === dark.kicker);
    expect(ring).toHaveLength(1);
    expect(ring[0].strokeWidth).toBeCloseTo(1.5 * u, 8);
    expect(ring[0].d.match(/M/g)).toHaveLength(2); // one ring per row, on the 27th
    // A month that does not hold today rings no day, and a shorter month is narrower, its days the same size.
    const feb = image(2, 'square', {}, 2);
    expect(paths(feb.shapes).some((s) => s.stroke === dark.kicker)).toBe(false);
    expect(feb.rows[0].cells).toHaveLength(28);
    expect(feb.rows[0].cells[0].size).toBe(row[0].size);
  });

  it('paints every day through the shared cell look, in both themes', () => {
    const states: CellState[] = ['done', 'min', 'skip', 'pending', 'missed', 'future', 'flex', 'flex-future', 'none'];
    for (const th of [dark, light]) for (const state of states) {
      const hue = th.hues.teal;
      const look = cellLook(state, hue, th);
      const drawn = paths(cellPaths([{ x: 10, y: 20, size: 30, state, hue, isToday: false }], 3, th, cellLook));
      const where = `${state}, ${th.name}`;
      expect(drawn.filter((s) => s.fill).map((s) => s.fill), where).toEqual([look.fill === 'transparent' ? [] : [look.fill], look.half ? [hue] : [], look.dash ? [look.dash] : []].flat());
      expect(drawn.filter((s) => s.stroke).map((s) => [s.stroke, s.strokeWidth]), where).toEqual(look.line === 'transparent' ? [] : [[look.line, 3]]);
    }
    // The fill is the day's whole box, with Cell's corners: 30 % of its side.
    expect(cellPaths([{ x: 10, y: 20, size: 30, state: 'done', hue: dark.hues.sky, isToday: false }], 3, dark, cellLook)).toEqual([{ kind: 'path', d: roundRect(10, 20, 30, 30, 9), fill: dark.hues.sky }]);
    // A missed day's line lies inside its box, and a skipped day's dash is half the cell wide across its middle.
    expect(paths(cellPaths([{ x: 0, y: 0, size: 30, state: 'missed', hue: dark.hues.sky, isToday: false }], 3, dark, cellLook))[0].d).toBe(roundRect(1.5, 1.5, 27, 27, 7.5));
    expect(paths(cellPaths([{ x: 0, y: 0, size: 30, state: 'skip', hue: dark.hues.sky, isToday: false }], 3, dark, cellLook))[1].d).toBe(roundRect(7.5, 13.5, 15, 3, 1.5));
  });
  it('merges the days of one paint into one path, and draws what the month holds', () => {
    const img = image(1, 'square');
    const done = paths(img.shapes).find((s) => s.fill === dark.hues.sky && s.d.match(/M/g)?.length === 20);
    expect(done, 'the 20 done days of the row, in its hue').toBeDefined();
    // 2 rows of 31 days are a handful of shapes, not 62 rectangles.
    expect(image(2, 'square').shapes.length).toBeLessThan(40);
  });
  it('takes another cell look when one is passed in, so a cell style flows through', () => {
    const marker = (state: CellState, hue: string, th: Theme) => ({ ...cellLook(state, hue, th), fill: state === 'done' ? 'marker' : 'transparent', line: 'transparent', half: false, dash: null });
    const img = image(1, 'square', { look: marker });
    expect(paths(img.shapes).filter((s) => s.fill && s.opacity === undefined).map((s) => s.fill)).toEqual(['marker']);
  });

  it("cuts a name too long for its line with an ellipsis, and never the frequency's room below a part of it", () => {
    const long = activity(0, { name: 'Physiotherapy exercises for the left shoulder, as prescribed in March' });
    const img = shareMonthImage({ grid: buildMonthGrid([long], 2026, 8, TODAY, L), format: 'square', hideNames: false, mark: 'discreet', theme: dark, words: WORDS });
    const [name, freq] = [texts(img.shapes).find((s) => s.font === 'medium' && s.text.startsWith('Physio')), texts(img.shapes).find((s) => s.text === 'Every day')];
    expect(name?.text.endsWith('…')).toBe(true);
    expect(freq).toBeDefined();
    expect((name?.x ?? 0) + textWidth(name?.text ?? '', name?.size ?? 0, 'medium')).toBeLessThan((freq?.x ?? 0) - textWidth('Every day', freq?.size ?? 0));
  });
  it('measures a line near enough to cut it: the short stays whole, the long ends in an ellipsis, an emoji is never split', () => {
    expect(fitText('Read', 500, 30)).toBe('Read');
    expect(fitText('Water the plants on the balcony', 200, 30)).toMatch(/^Water the p?\S*…$/);
    expect(textWidth(fitText('Water the plants on the balcony', 200, 30), 30)).toBeLessThanOrEqual(200);
    expect(fitText('🏃🏃🏃🏃🏃🏃', 120, 30)).toBe('🏃🏃…');
    expect(fitText('Read', 1, 30)).toBe('');
    expect(textWidth('100%', 10, 'mono')).toBeCloseTo(24.8, 5);
    expect(textWidth('Wm', 10)).toBeGreaterThan(textWidth('il', 10) * 3);
  });
});

describe('the brand mark on a shared image (TR-92)', () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  it('is the shapes of brand/trace-icon.svg, without its ground and its glow', () => {
    const svg = readFileSync(`${root}brand/trace-icon.svg`, 'utf8');
    const rects = [...svg.matchAll(/<rect ([^>]*)\/>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
    const cells = rects.filter((r) => r.width === '128' && r.fill === '#968ae0');
    const outline = rects.find((r) => r.stroke);
    expect(cells.map((r) => [Number(r.x), Number(r['fill-opacity'] ?? 1)])).toEqual([[184, 1], [348, 0.75], [512, 0.32]]);
    const drawn = paths(markShapes(184, 448, 128));
    expect(drawn.slice(0, 3)).toEqual(cells.map((r) => ({ kind: 'path', d: roundRect(Number(r.x), Number(r.y), 128, 128, Number(r.rx)), fill: r.fill, opacity: Number(r['fill-opacity'] ?? 1) })));
    expect(drawn[3]).toEqual({ kind: 'path', d: roundRect(Number(outline?.x), Number(outline?.y), Number(outline?.width), Number(outline?.height), Number(outline?.rx)), stroke: outline?.stroke, strokeWidth: Number(outline?.['stroke-width']) });
    expect([accentRamp[500], accentRamp[600]]).toEqual(['#968ae0', outline?.stroke]);
    expect(markWidth(128)).toBe(676 + 128 - 184); // from the first cell's left edge to the outlined one's right
  });
  it('sits flush left at the foot: discreet with Pro, larger with the name in full ink and the tagline on the free share', () => {
    for (const format of SHARE_FORMATS) for (const th of [dark, light]) {
      const [quiet, loud] = MARKS.map((mark) => image(3, format, { mark, theme: th }));
      const frame = FRAME[format];
      const name = (img: typeof quiet) => texts(img.shapes).find((s) => s.text === 'TraceRoutine');
      expect(name(quiet)).toMatchObject({ size: 24, fill: th.subtle, font: 'medium' });
      expect(name(loud)).toMatchObject({ size: 38, fill: th.text, font: 'medium' });
      expect(texts(quiet.shapes).some((s) => s.text === WORDS.tagline)).toBe(false);
      const tagline = texts(loud.shapes).find((s) => s.text === WORDS.tagline);
      expect(tagline).toMatchObject({ x: frame.side, fill: th.muted });
      expect(tagline?.y).toBeLessThanOrEqual(loud.height - frame.bottom);
      expect(tagline?.y).toBeGreaterThan(name(loud)?.y ?? 0);
      // The four cells start at the frame's left edge, the name after them, in the brand's colours in both themes.
      for (const [img, cell] of [[quiet, 18], [loud, 30]] as const) {
        const cells = paths(img.shapes).slice(-4);
        expect(cells.map((s) => s.fill ?? s.stroke)).toEqual([accentRamp[500], accentRamp[500], accentRamp[500], accentRamp[600]]);
        expect(cells[0].d.startsWith(`M${Math.round((frame.side + cell * (33 / 128)) * 100) / 100} `)).toBe(true);
        expect(name(img)?.x).toBeGreaterThan(frame.side + markWidth(cell));
      }
    }
  });
});

describe('how the image is laid out to be exported (TR-92)', () => {
  it('asks Android for the pixels themselves and iOS for the points that make them at the screen\'s scale', () => {
    expect(exportLayout('android', 2.625, IMAGE_SIZE.story)).toEqual({ layout: { width: 1080 / 2.625, height: 1920 / 2.625 }, options: { width: 1080, height: 1920 } });
    expect(exportLayout('ios', 3, IMAGE_SIZE.story)).toEqual({ layout: { width: 360, height: 640 }, options: { width: 360, height: 640 } });
    expect(exportLayout('ios', 2, IMAGE_SIZE.square)).toEqual({ layout: { width: 540, height: 540 }, options: { width: 540, height: 540 } });
    expect(exportLayout('android', 0, IMAGE_SIZE.square).layout).toEqual({ width: 1080, height: 1080 });
  });
  it('shows the view whole in its preview box, scaled from its top left corner', () => {
    // A story laid out at 360 × 640 in a box 300 high: 168.75 wide, its top left corner where the box starts.
    const fit = previewFit({ width: 360, height: 640 }, { width: 340, height: 300 });
    expect(fit.scale).toBeCloseTo(0.46875, 8);
    expect([fit.width, fit.height]).toEqual([168.75, 300]);
    // Scaled about its centre, the view's corner moves in by half of what it lost; the shift puts it back.
    expect(fit.translateX).toBeCloseTo(-(360 - 168.75) / 2, 8);
    expect(fit.translateY).toBeCloseTo(-(640 - 300) / 2, 8);
    expect(previewFit({ width: 540, height: 540 }, { width: 340, height: 300 }).scale).toBeCloseTo(300 / 540, 8);
  });
});

describe('a shared month in the cell style Settings → Appearance chose (TR-92, TR-98)', () => {
  // The style rides on the theme (`th.cellStyle`), as it does for Month's own cells: the sheet hands the image the
  // theme it draws with, so the image's days are filled, outlined or dots as the grid on screen is. A day of 30
  // pixels at 3 pixels a point stands for any: Cell.tsx's corners are 9 there, and a circle's 15.
  const STATES: CellState[] = ['done', 'min', 'skip', 'pending', 'missed', 'future', 'flex', 'flex-future', 'none'];
  const day = (state: CellState, hue: string, isToday = false) => [{ x: 10, y: 20, size: 30, state, hue, isToday }];
  const styled = (style: (typeof CELL_STYLES)[number], base: Theme = dark) => withAppearance(base, { cellStyle: style });

  it('draws the dots style in circles: each day, the lower half of the minimum and the ring round today', () => {
    const th = styled('dots');
    const hue = th.hues.sky;
    expect(cellPaths(day('done', hue), 3, th, cellLook)).toEqual([{ kind: 'path', d: roundRect(10, 20, 30, 30, 15), fill: hue }]);
    // The same day in the filled style keeps Cell's corners: the style is the only difference.
    expect(cellPaths(day('done', hue), 3, dark, cellLook)).toEqual([{ kind: 'path', d: roundRect(10, 20, 30, 30, 9), fill: hue }]);
    expect(roundRect(10, 20, 30, 30, 15)).toBe('M25 20h0a15 15 0 0 1 15 15v0a15 15 0 0 1 -15 15h0a15 15 0 0 1 -15 -15v0a15 15 0 0 1 15 -15z');
    // The minimum: the soft tint as a circle, and over it the lower half of the circle its 1-point line leaves.
    expect(paths(cellPaths(day('min', hue), 3, th, cellLook)).map((s) => [s.fill, s.d])).toEqual([
      [cellLook('min', hue, th).fill, roundRect(10, 20, 30, 30, 15)],
      [hue, bottomHalf(13, 23, 24, 24, 12)],
    ]);
    // A missed day's line and an off day's are circles inside the box, and today's ring a circle round it.
    expect(paths(cellPaths(day('missed', hue), 3, th, cellLook))).toEqual([{ kind: 'path', d: roundRect(11.5, 21.5, 27, 27, 13.5), stroke: th.missedLine, strokeWidth: 3 }]);
    expect(paths(cellPaths(day('pending', hue, true), 3, th, cellLook)).at(-1)).toEqual({ kind: 'path', d: roundRect(7.75, 17.75, 34.5, 34.5, 17.25), stroke: th.kicker, strokeWidth: 4.5 });
  });

  it('draws the outlined style in outlines: a done day a firm line over a wash of its hue, the minimum a dashed line, a skipped day a neutral line with its dash', () => {
    const th = styled('outlined');
    const hue = th.hues.sky;
    // The line is 1.5 points wide, inside the box: its middle runs 0.75 of a point in.
    const line = roundRect(12.25, 22.25, 25.5, 25.5, 6.75);
    const done = cellLook('done', hue, th);
    expect(done.fill).not.toBe(hue); // a wash, never the solid fill of the filled style
    expect(cellPaths(day('done', hue), 3, th, cellLook)).toEqual([
      { kind: 'path', d: roundRect(10, 20, 30, 30, 9), fill: done.fill },
      { kind: 'path', d: line, stroke: hue, strokeWidth: 4.5 },
    ]);
    // The minimum is no half fill here but a dashed line: dashes and gaps of three line widths, as a dashed border is.
    expect(DASH).toBe(3);
    expect(cellPaths(day('min', hue), 3, th, cellLook)).toEqual([{ kind: 'path', d: line, stroke: hue, strokeWidth: 4.5, dash: [13.5, 13.5] }]);
    expect(cellPaths(day('skip', hue), 3, th, cellLook)).toEqual([
      { kind: 'path', d: roundRect(17.5, 33.5, 15, 3, 1.5), fill: th.faint },
      { kind: 'path', d: line, stroke: th.line, strokeWidth: 4.5 },
    ]);
    // The filled style dashes nothing, in either theme.
    for (const base of [dark, light]) for (const state of STATES) for (const s of paths(cellPaths(day(state, hue), 3, base, cellLook))) expect(s.dash, state).toBeUndefined();
  });

  it("draws every state as Month's own cell does in each style and theme: its fill, its line at its width, dashed where the cell's is", () => {
    for (const base of [dark, light]) for (const style of CELL_STYLES) {
      const th = styled(style, base);
      for (const state of STATES) {
        const hue = th.hues.teal;
        const look = cellLook(state, hue, th);
        const where = `${state}, ${style}, ${base.name}`;
        expect(look, where).toEqual(cellLook(state, hue, base, style)); // the theme's style, with nothing passed
        const drawn = paths(cellPaths(day(state, hue), 3, th, cellLook));
        const r = look.round ? 15 : 9;
        const w = look.lineWidth * 3;
        expect(drawn.filter((s) => s.fill).map((s) => [s.fill, s.d]), where).toEqual([
          ...(look.fill === 'transparent' ? [] : [[look.fill, roundRect(10, 20, 30, 30, r)]]),
          ...(look.half ? [[hue, bottomHalf(10 + w, 20 + w, 30 - 2 * w, 30 - 2 * w, r - w)]] : []),
          ...(look.dash ? [[look.dash, roundRect(17.5, 33.5, 15, 3, 1.5)]] : []),
        ]);
        expect(drawn.filter((s) => s.stroke).map((s) => [s.stroke, s.strokeWidth, s.dash, s.d]), where).toEqual(
          look.line === 'transparent' ? [] : [[look.line, w, look.dashed ? [3 * w, 3 * w] : undefined, roundRect(10 + w / 2, 20 + w / 2, 30 - w, 30 - w, r - w / 2)]],
        );
      }
    }
  });

  it('changes nothing but the days of the image: the same words, icons, bar and layout in the three styles', () => {
    const filled = image(3, 'square');
    for (const style of CELL_STYLES) {
      const th = styled(style);
      const img = image(3, 'square', { theme: th });
      expect(img.shapes.filter((s) => s.kind !== 'path'), style).toEqual(filled.shapes.filter((s) => s.kind !== 'path'));
      expect(img.rows, style).toEqual(filled.rows);
      // Its days are the ones `cellPaths` draws for the theme's style, and no other style's.
      const cells = img.rows.flatMap((row) => row.cells);
      const days = cellPaths(cells, img.unit, th, cellLook);
      for (const shape of days) expect(img.shapes, style).toContainEqual(shape);
      for (const other of CELL_STYLES) if (other !== style) expect(days, `${style} against ${other}`).not.toEqual(cellPaths(cells, img.unit, styled(other), cellLook));
    }
    // Outlined: the 20 done days of a row are one line in its hue, 1.5 points wide, and the minimum's one dashed line.
    const outlined = image(1, 'square', { theme: styled('outlined') });
    const lines = paths(outlined.shapes).filter((s) => s.stroke === dark.hues.sky);
    const firm = 1.5 * outlined.unit;
    expect(lines.map((s) => [s.d.match(/M/g)?.length, s.strokeWidth, s.dash])).toEqual([[20, firm, undefined], [1, firm, [3 * firm, 3 * firm]]]);
    expect(paths(outlined.shapes).some((s) => s.fill === dark.hues.sky)).toBe(false);
    // Dots: every done day a circle, its corners half its side.
    const dots = image(1, 'square', { theme: styled('dots') });
    const size = dots.rows[0].cells[0].size;
    expect(paths(dots.shapes).find((s) => s.fill === dark.hues.sky)?.d).toBe(dots.rows[0].cells.slice(0, 20).map((c) => roundRect(c.x, c.y, size, size, size / 2)).join(''));
  });

  it('draws every activity in the accent with "One color", in both themes: its icon, its number and its days', () => {
    for (const base of [dark, light]) {
      const th = withAppearance(base, { accentMode: 'mono' });
      const img = image(3, 'square', { theme: th });
      expect(icons(img.shapes).map((s) => s.color)).toEqual([th.hues.accent, th.hues.accent, th.hues.accent]);
      for (const row of img.rows) for (const c of row.cells) expect(c.hue).toBe(th.hues.accent);
      expect(paths(img.shapes).some((s) => s.fill === th.hues.sky || s.fill === th.hues.amber || s.fill === th.hues.teal)).toBe(false);
    }
  });
});

describe('how long the image takes to lay out (TR-92)', () => {
  it('builds a month of 12 activities well inside the second the whole share may take', () => {
    const acts = Array.from({ length: 12 }, (_, i) => activity(i, { start: addDays(TODAY, -365) }));
    const times: number[] = [];
    for (let run = 0; run < 9; run++) {
      const t0 = performance.now();
      const grid = buildMonthGrid(acts, 2026, 8, TODAY, (id, date) => L(id, date));
      shareMonthImage({ grid, format: 'story', hideNames: false, mark: 'visible', theme: dark, words: WORDS });
      times.push(performance.now() - t0);
    }
    expect(times.sort((a, b) => a - b)[4]).toBeLessThan(50);
  });
});
