/**
 * The sheet the home-screen widget draws from (TR-91): each day's states as Month and the engine give them, every
 * colour from the tokens, and the marks the widget draws on top until the app has logged them. The native side
 * (modules/widget) only looks things up in it, so what is wrong here is wrong on the home screen.
 */
import { describe, expect, it, vi } from 'vitest';
import { addDays, type Activity, type DateKey, type LogLookup, type LogState } from '../engine';
import { buildMonthGrid } from '../ui/month/gridModel';
import { activityColor, cellLook, dark, light, withAppearance } from '../ui/tokens';
import { hex8, marked, STATE_CODES, WIDGET_DAYS, WIDGET_ROWS, widgetSheet, type SheetInput, type WidgetSheet } from './model';

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default } }));

/** Friday 18 December 2026: its week runs from Monday 14 to Sunday 20. */
const TODAY: DateKey = '2026-12-18';
const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: `${id}!`, icon: 'star', color: 'sky', record: 'check', start: '2026-11-01', freq: { type: 'daily' }, ...extra });
const lookup = (logs: Record<string, LogState>): LogLookup => (id, date) => logs[`${id}|${date}`] ?? null;
const input = (activities: Activity[], extra: Partial<SheetInput> = {}): SheetInput => ({ activities, today: TODAY, lang: 'en', themeMode: 'dark', access: 'open', cellStyle: 'filled', accentMode: 'activity', ...extra });
const sheetOf = (activities: Activity[], logs: Record<string, LogState> = {}, extra: Partial<SheetInput> = {}): WidgetSheet => widgetSheet(input(activities, extra), lookup(logs));

describe("the sheet's days (TR-91)", () => {
  it('are today and the six days after, one a day', () => {
    const { days } = sheetOf([activity('read')]);
    expect(days).toHaveLength(WIDGET_DAYS);
    expect(days.map((d) => d.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(TODAY, i)));
    expect(days[0]).toMatchObject({ month: 'December', weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], weekToday: 4, monthToday: 17 });
    expect(days[3]).toMatchObject({ date: '2026-12-21', weekToday: 0, monthToday: 20 });
    expect(sheetOf([activity('read')], {}, { lang: 'es' }).days[0]).toMatchObject({ month: 'Diciembre', weekdays: ['L', 'M', 'X', 'J', 'V', 'S', 'D'] });
  });
  it('spell a week from Monday to Sunday and a month from the 1st, a letter a day', () => {
    const logs = { 'read|2026-12-14': 'done', 'read|2026-12-15': 'min', 'read|2026-12-16': 'skip' } as const;
    const [day] = sheetOf([activity('read')], logs).days;
    const row = day!.rows[0]!;
    expect(row).toMatchObject({ id: 'read', name: 'read!', hue: 'sky', mark: 'read!: mark as done' });
    expect(row.week).toBe('dmsxpff'); // Thursday missed, today to do, the weekend to come
    expect(row.month).toHaveLength(31);
    expect(row.month.slice(13, 20)).toBe(row.week);
    expect(row.month.slice(0, 13)).toBe('x'.repeat(13));
  });
  it("say what Month's own grid says, day for day, for every kind of frequency", () => {
    const activities = [
      activity('daily'),
      activity('twice', { freq: { type: 'perWeek', times: 2 } }),
      activity('every3', { freq: { type: 'everyN', n: 3, anchor: 'relative' } }),
      activity('mwf', { freq: { type: 'weekdays', days: [1, 3, 5] } }),
      activity('cycle', { freq: { type: 'cycle', anchor: 'calendar', steps: [{ label: 'A' }, { label: 'B' }, { label: 'Rest', rest: true }] } }),
    ];
    const logs = { 'twice|2026-12-15': 'done', 'every3|2026-12-12': 'done', 'mwf|2026-12-16': 'min', 'cycle|2026-12-17': 'skip' } as const;
    const { days } = sheetOf(activities, logs);
    for (const day of days) {
      const [y, m] = day.date.split('-').map(Number) as [number, number];
      const grid = buildMonthGrid(activities, y, m, day.date, lookup(logs));
      expect(day.rows.map((r) => r.month)).toEqual(grid.rows.map((r) => r.cells.map((c) => STATE_CODES[c.state]).join('')));
      // A week inside one month is that month's seven days.
      const from = day.monthToday - day.weekToday;
      if (from >= 0 && from + 7 <= day.rows[0]!.month.length) expect(day.rows.map((r) => r.week)).toEqual(day.rows.map((r) => r.month.slice(from, from + 7)));
    }
    expect(days[0]!.rows.find((r) => r.id === 'twice')!.week).toBe('adaaabb');
  });
  it('draw a week that reaches into the next month', () => {
    const [day] = widgetSheet(input([activity('read')], { today: '2026-12-30' }), lookup({ 'read|2026-12-28': 'done' })).days;
    expect(day).toMatchObject({ weekToday: 2, monthToday: 29 });
    expect(day!.rows[0]!.week).toBe('dxpffff'); // Monday 28 December to Sunday 3 January
    expect(day!.rows[0]!.month.slice(-4)).toBe('dxpf');
  });
  it('show a day nobody logged as missed from the next day on', () => {
    const { days } = sheetOf([activity('read')]);
    expect(days[0]!.rows[0]!.week[4]).toBe('p');
    expect(days[1]!.rows[0]!.week.slice(4, 6)).toBe('xp');
    expect(days[3]!.rows[0]!.week).toBe('pffffff'); // Monday 21: a new week
    expect(days[3]!.rows[0]!.month.slice(17, 21)).toBe('xxxp');
  });
  it(`draw the first ${WIDGET_ROWS} activities still active, in the app's order`, () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => activity(id));
    many[1] = activity('b', { archived: true });
    many[2] = activity('c', { end: '2026-12-19' });
    const { days } = sheetOf(many);
    expect(days[0]!.rows.map((r) => r.id)).toEqual(['a', 'c', 'd', 'e', 'f']);
    expect(days[2]!.rows.map((r) => r.id)).toEqual(['a', 'd', 'e', 'f', 'g']); // c ended the day before
  });
});

describe('what is left today (TR-91)', () => {
  it('counts every activity due with nothing logged, the ones not drawn too', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => activity(id));
    const [day] = sheetOf(many, { 'a|2026-12-18': 'done', 'b|2026-12-18': 'skip' }).days;
    expect(day!.due).toEqual(['c', 'd', 'e', 'f', 'g']);
    expect(day!.left).toEqual(['Done for today', '1 due today', '2 due today', '3 due today', '4 due today', '5 due today']);
    expect(sheetOf(many, {}, { lang: 'es' }).days[0]!.left.slice(0, 3)).toEqual(['Hoy ya está', '1 pendiente hoy', '2 pendientes hoy']);
  });
  it('says a free day when nothing was due at all', () => {
    const [day] = sheetOf([activity('later', { start: '2026-12-25' })]).days;
    expect(day).toMatchObject({ due: [], left: ['Free day'] });
    expect(sheetOf([]).days[0]).toMatchObject({ due: [], left: ['Free day'], rows: [] });
  });
});

describe("the sheet's colours (TR-91)", () => {
  it('reads every colour the tokens write', () => {
    expect(hex8('#9184D9')).toBe('#9184d9ff');
    expect(hex8('rgb(22, 24, 38)')).toBe('#161826ff');
    expect(hex8('rgba(130, 167, 230, 0.14)')).toBe('#82a7e624');
    expect(hex8('transparent')).toMatch(/^#[0-9a-f]{6}00$/);
    expect(() => hex8('red')).toThrow();
  });
  it('are each theme\'s own, with a look for every state of every hue a row names', () => {
    const sheet = sheetOf([activity('read'), activity('gym', { color: 'amber' })]);
    for (const [name, th] of [['dark', dark], ['light', light]] as const) {
      const theme = sheet.themes[name];
      expect(theme).toMatchObject({ bg: hex8(th.bg), text: hex8(th.text), muted: hex8(th.muted), ring: hex8(th.kicker), onHue: hex8(th.onAccent) });
      for (const row of [...sheet.days[0]!.rows, ...sheet.preview.rows]) {
        const looks = theme.hues[row.hue]!;
        expect(theme.inks[row.hue]).toBe(hex8(activityColor(row.hue, th)));
        expect(Object.keys(looks).sort()).toEqual(Object.values(STATE_CODES).sort());
        for (const [state, code] of Object.entries(STATE_CODES)) {
          const hue = activityColor(row.hue, th);
          const want = cellLook(state as keyof typeof STATE_CODES, hue, th);
          expect(looks[code]).toMatchObject({ f: hex8(want.fill), l: hex8(want.line), w: want.lineWidth });
          expect(looks[code]!.h).toBe(want.half ? hex8(hue) : undefined);
          expect(looks[code]!.k).toBe(want.dash ? hex8(want.dash) : undefined);
          expect(looks[code]!.b).toBe(want.bars ? hex8(want.bars) : undefined);
        }
      }
    }
    expect(JSON.stringify(sheet)).toMatch(/^[^]*$/);
    for (const colour of JSON.stringify(sheet.themes).match(/#[^"]*/g) ?? []) expect(colour).toMatch(/^#[0-9a-f]{8}$/);
  });
  it("follow Settings' appearance: the cell style and one colour for every activity", () => {
    const sheet = sheetOf([activity('gym', { color: 'amber' })], {}, { cellStyle: 'outlined', accentMode: 'mono', themeMode: 'auto' });
    const th = withAppearance(dark, { cellStyle: 'outlined', accentMode: 'mono' });
    const done = cellLook('done', activityColor('amber', th), th);
    expect(sheet.scheme).toBe('auto');
    expect(sheet.themes.dark.hues.amber!.d).toMatchObject({ f: hex8(done.fill), l: hex8(th.hues.accent), w: 1.5 });
    expect(sheet.themes.dark.hues.amber!.m).toMatchObject({ x: true });
    expect(sheet.themes.dark.inks.amber, 'one colour for every activity').toBe(hex8(th.hues.accent));
    expect(sheetOf([activity('gym')], {}, { cellStyle: 'dots' }).themes.light.hues.sky!.d).toMatchObject({ r: true });
  });
});

describe('without Pro (TR-91)', () => {
  it('carries a sample week and month, and words about Pro only where the app may say them', () => {
    const open = sheetOf([activity('read')]);
    expect(open).toMatchObject({ access: 'open', texts: { locked: '', empty: 'Open TraceRoutine to create your first activity', stale: 'Open TraceRoutine to see your days' } });
    expect(open.preview.rows.map((r) => r.name)).toEqual(['Gym', 'Read', 'Treatment', 'Water plants']);
    expect(open.preview.rows.every((r) => r.week.length === 7 && r.month.length === 31)).toBe(true);
    expect(sheetOf([], {}, { access: 'locked', lang: 'es' })).toMatchObject({ access: 'locked', texts: { locked: 'Con TraceRoutine Pro' } });
    expect(sheetOf([], {}, { access: 'hidden' })).toMatchObject({ access: 'hidden', texts: { locked: '' } });
  });
});

describe('a day marked on the widget, before the app has logged it (TR-91)', () => {
  const sheet = sheetOf([activity('read'), activity('gym')]);
  it('is drawn as done that day, and is no longer due', () => {
    const day = marked(sheet, 0, [{ activityId: 'read', date: TODAY }]);
    expect(day.rows[0]!.week).toBe('xxxxdff');
    expect(day.rows[0]!.month[17]).toBe('d');
    expect(day.rows[1]).toEqual(sheet.days[0]!.rows[1]);
    expect(day.due).toEqual(['gym']);
    expect(day.left[day.due.length]).toBe('1 due today');
  });
  it('stays done on the days after, where the sheet alone would call it missed', () => {
    const next = marked(sheet, 1, [{ activityId: 'read', date: TODAY }]);
    expect(sheet.days[1]!.rows[0]!.week).toBe('xxxxxpf');
    expect(next.rows[0]!.week).toBe('xxxxdpf');
    expect(next.rows[0]!.month.slice(17, 19)).toBe('dp');
    expect(next.due).toEqual(['read', 'gym']); // the next day is its own
    const monday = marked(sheet, 3, [{ activityId: 'read', date: TODAY }]);
    expect(monday.rows[0]!.week).toBe('pffffff'); // last week's Friday is not in this week
    expect(monday.rows[0]!.month.slice(17, 21)).toBe('dxxp');
  });
  it('changes nothing for a day the sheet does not hold, a later day, or an activity it does not draw', () => {
    const asItIs = { ...sheet.days[0], waits: false };
    expect(marked(sheet, 0, [{ activityId: 'read', date: '2026-12-01' }])).toEqual(asItIs);
    expect(marked(sheet, 0, [{ activityId: 'read', date: addDays(TODAY, 1) }])).toEqual(asItIs);
    expect(marked(sheet, 0, [{ activityId: 'other', date: TODAY }])).toEqual(asItIs);
  });
  it('leaves the month alone when the marked day was in the month before', () => {
    const end = widgetSheet(input([activity('read')], { today: '2026-12-31' }), lookup({}));
    const newYear = marked(end, 1, [{ activityId: 'read', date: '2026-12-31' }]);
    expect(newYear.date).toBe('2027-01-01');
    expect(newYear.rows[0]!.week).toBe('xxxdpff');
    expect(newYear.rows[0]!.month).toBe(end.days[1]!.rows[0]!.month);
  });
});

describe('a row whose days move with what is logged (TR-91)', () => {
  const walk = activity('walk', { freq: { type: 'everyN', n: 2, anchor: 'relative' } });
  const rows = [activity('read'), walk, activity('gym', { freq: { type: 'perWeek', times: 2 } })];
  const sheet = sheetOf(rows);
  const mark = [{ activityId: 'walk', date: TODAY }];
  const row = (day: { rows: { id: string; week: string; month: string }[] }, id: string) => day.rows.find((r) => r.id === id)!;

  it('is one that counts from the last time, or a number of times a week, and no other', () => {
    const moves = (freq: Activity['freq']) => sheetOf([activity('a', { freq })]).days[0]!.rows[0]!.moves;
    const steps = [{ label: 'A' }, { label: 'B' }, { label: 'Rest', rest: true }];
    expect([moves({ type: 'everyN', n: 2, anchor: 'relative' }), moves({ type: 'cycle', anchor: 'relative', steps }), moves({ type: 'perWeek', times: 3 })]).toEqual([true, true, true]);
    expect([moves({ type: 'daily' }), moves({ type: 'weekdays', days: [1, 3, 5] }), moves({ type: 'everyN', n: 2, anchor: 'calendar', anchorDate: '2026-11-01' }), moves({ type: 'cycle', anchor: 'calendar', anchorDate: '2026-11-01', steps })]).toEqual([false, false, false, false]);
  });
  it("is the reason for the rule: the next day's sheet calls it due, and the app, with the day logged, does not", () => {
    expect(sheet.days[0]!.due).toContain('walk');
    expect(sheet.days[1]!.due).toContain('walk'); // worked out as if Friday was not done
    expect(sheetOf(rows, { [`walk|${TODAY}`]: 'done' }).days[1]!.due).not.toContain('walk');
  });
  it('is done on the day it is marked, like any other, with nothing waiting', () => {
    const day = marked(sheet, 0, mark);
    expect(row(day, 'walk').week[4]).toBe('d');
    expect(row(day, 'walk').week.slice(5)).toBe(row(sheet.days[0]!, 'walk').week.slice(5));
    expect(day.due).toEqual(['read', 'gym']);
    expect(day.waits).toBe(false);
  });
  it('waits for the app from the next day on: nothing after the marked day, not due, no tap, and the day says so', () => {
    const next = marked(sheet, 1, mark);
    expect(row(next, 'walk').week).toBe(`${row(sheet.days[1]!, 'walk').week.slice(0, 4)}d--`);
    expect(row(next, 'walk').month).toBe(`${row(sheet.days[1]!, 'walk').month.slice(0, 17)}d${'-'.repeat(13)}`);
    expect(next.due).toEqual(['read', 'gym']);
    expect(next.left[next.due.length]).toBe('2 due today');
    expect(next.waits).toBe(true);
    // The rows that follow the calendar are as the sheet says, and keep their taps.
    expect(row(next, 'read')).toEqual(row(sheet.days[1]!, 'read'));
    expect(row(next, 'gym')).toEqual(row(sheet.days[1]!, 'gym'));
  });
  it('has nothing to show of a week or a month that starts after the marked day', () => {
    const monday = marked(sheet, 3, mark);
    expect(row(monday, 'walk').week).toBe('-------');
    expect(row(monday, 'walk').month.slice(17)).toBe(`d${'-'.repeat(13)}`);
    const end = widgetSheet(input([walk], { today: '2026-12-31' }), lookup({}));
    const newYear = marked(end, 1, [{ activityId: 'walk', date: '2026-12-31' }]);
    // Thursday the 31st is in Friday's week, and in no day of January.
    expect(newYear.rows[0]).toMatchObject({ week: `${end.days[1]!.rows[0]!.week.slice(0, 3)}d---`, month: '-'.repeat(31) });
  });
  it('is the same whatever order its marks come in, and keeps every marked day done', () => {
    const two = [{ activityId: 'walk', date: TODAY }, { activityId: 'walk', date: addDays(TODAY, 1) }];
    const a = marked(sheet, 2, two);
    expect(marked(sheet, 2, [...two].reverse())).toEqual(a);
    expect(row(a, 'walk').week.slice(4)).toBe('dd-');
    expect(a.waits).toBe(true);
  });
  it('is also a number of times a week, whose goal a marked day may have met', () => {
    const next = marked(sheet, 1, [{ activityId: 'gym', date: TODAY }]);
    expect(row(next, 'gym').week.slice(4)).toBe('d--');
    expect(next.due).toEqual(['read', 'walk']);
    expect(next.waits).toBe(true);
  });
  it('does not wait for a row that follows the calendar, however many days it was marked on', () => {
    const days = [0, 1, 2].map((n) => ({ activityId: 'read', date: addDays(TODAY, n) }));
    const day = marked(sheet, 3, days);
    expect(row(day, 'read').month.slice(17, 21)).toBe('dddp');
    expect(day.due).toContain('read');
    expect(day.waits).toBe(false);
  });
});

describe('the sheet as a file (TR-91)', () => {
  it('is JSON of a few kilobytes, the same for the same day', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => activity(id, { color: ['sky', 'amber', 'teal', 'accent'][i % 4]! }));
    const json = JSON.stringify(sheetOf(many));
    expect(JSON.parse(json)).toEqual(sheetOf(many));
    expect(json.length).toBeLessThan(24_000);
  });
});
