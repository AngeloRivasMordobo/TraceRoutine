/**
 * The iOS widget's own reading of the sheet (targets/widget/Sheet.swift), run against the app's (TR-91): which day it
 * draws, what a mark changes, and which calendar day a moment is. The Swift is compiled and run here, so this runs
 * only where there is a Swift compiler: on a Mac, not on CI's Linux, where the suite skips it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays, type Activity, type DateKey, type LogLookup, type LogState } from '../engine';
import { marked, widgetSheet, type WidgetDay, type WidgetMark, type WidgetSheet } from './model';

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default } }));

const root = fileURLToPath(new URL('../..', import.meta.url));
const hasSwift = process.platform === 'darwin' && spawnSync('swiftc', ['--version'], { stdio: 'ignore' }).status === 0;

const TODAY: DateKey = '2026-12-30';
const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: `${id}!`, icon: 'star', color: 'sky', record: 'check', start: '2026-11-01', freq: { type: 'daily' }, ...extra });
const lookup = (logs: Record<string, LogState>): LogLookup => (id, date) => logs[`${id}|${date}`] ?? null;
const activities = [activity('read'), activity('gym', { color: 'amber', freq: { type: 'perWeek', times: 2 } }), activity('walk', { color: 'teal', freq: { type: 'everyN', n: 2, anchor: 'relative' } })];
const sheetFor = (access: WidgetSheet['access']) =>
  widgetSheet({ activities, today: TODAY, lang: 'es', themeMode: 'auto', access, cellStyle: 'outlined', accentMode: 'activity' }, lookup({ 'read|2026-12-28': 'done', 'gym|2026-12-29': 'min' }));

type Answer = { day: WidgetDay | null; open: boolean; stale: boolean; waits: boolean };
/** The app's own answer, in the shape the Swift gives it. */
const drawn = (sheet: WidgetSheet, i: number, marks: WidgetMark[]) => {
  const { waits, ...day } = marked(sheet, i, marks);
  return { day, open: true, waits };
};
type Case = { today: DateKey; marks: WidgetMark[] };

describe.skipIf(!hasSwift)("the iOS widget's reading of the sheet (TR-91)", () => {
  let folder = '';
  let binary = '';
  const ask = (sheet: WidgetSheet, cases: Case[], moments: number[] = [], zone = 'UTC'): { cases: Answer[]; days: string[] } => {
    const file = join(folder, 'check.json');
    writeFileSync(file, JSON.stringify({ sheet, cases, moments }));
    return JSON.parse(execFileSync(binary, [file], { encoding: 'utf8', env: { ...process.env, TZ: zone } })) as { cases: Answer[]; days: string[] };
  };

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'trace-widget-'));
    binary = join(folder, 'sheetcheck');
    execFileSync('swiftc', ['-O', join(root, 'targets/widget/Sheet.swift'), join(root, 'modules/widget/checks/main.swift'), '-o', binary], { stdio: 'pipe' });
  }, 120_000);
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it('draws each day of the sheet as the app would, with the marks on it, for every day a mark can be made on', () => {
    const sheet = sheetFor('open');
    const marks: WidgetMark[][] = [
      [],
      [{ activityId: 'read', date: TODAY }],
      [{ activityId: 'read', date: TODAY }, { activityId: 'gym', date: addDays(TODAY, 2) }],
      [{ activityId: 'walk', date: addDays(TODAY, 1) }, { activityId: 'walk', date: addDays(TODAY, 1) }],
      [{ activityId: 'gone', date: TODAY }, { activityId: 'read', date: '2026-11-01' }, { activityId: 'gym', date: addDays(TODAY, 6) }],
      // Rows whose days move with what is logged, marked on an earlier day: they wait for the app.
      [{ activityId: 'walk', date: TODAY }],
      [{ activityId: 'gym', date: addDays(TODAY, 1) }, { activityId: 'read', date: addDays(TODAY, 1) }],
      [{ activityId: 'walk', date: addDays(TODAY, 3) }, { activityId: 'walk', date: TODAY }, { activityId: 'gym', date: addDays(TODAY, 2) }],
    ];
    const cases = marks.flatMap((m) => sheet.days.map((d) => ({ today: d.date, marks: m })));
    const answers = ask(sheet, cases).cases;
    expect(answers).toHaveLength(cases.length);
    answers.forEach((answer, n) => {
      const one = cases[n]!;
      const i = sheet.days.findIndex((d) => d.date === one.today);
      expect(answer, `${one.today} with ${JSON.stringify(one.marks)}`).toEqual({ ...drawn(sheet, i, one.marks), stale: false });
    });
    expect(answers.filter((answer) => answer.waits).length).toBeGreaterThan(10);
    // A week that reaches into January, and a month that ends: the cases above cross both.
    expect(sheet.days.map((d) => d.month)).toEqual(['Diciembre', 'Diciembre', 'Enero', 'Enero', 'Enero', 'Enero', 'Enero']);
  });
  it('draws the first day before the sheet starts, and the last one, saying so, once it has run out', () => {
    const sheet = sheetFor('open');
    const mark = [{ activityId: 'read', date: TODAY }];
    const [before, after, later] = ask(sheet, [{ today: addDays(TODAY, -3), marks: mark }, { today: addDays(TODAY, 7), marks: mark }, { today: '2027-03-01', marks: [] }]).cases;
    expect(before).toEqual({ ...drawn(sheet, 0, mark), stale: false });
    expect(after).toEqual({ ...drawn(sheet, 6, mark), stale: true });
    expect(later).toEqual({ day: sheet.days[6], open: true, stale: true, waits: false });
  });
  it('draws the sample, with no mark on it, for someone without Pro', () => {
    for (const access of ['locked', 'hidden'] as const) {
      const sheet = sheetFor(access);
      const [answer] = ask(sheet, [{ today: TODAY, marks: [{ activityId: 'gym', date: TODAY }] }]).cases;
      expect(answer).toEqual({ day: sheet.preview, open: false, stale: false, waits: false });
    }
  });
  it("names a moment's day as the app does: the phone's own calendar day, on the Gregorian calendar", () => {
    const at = (iso: string) => Date.parse(iso) / 1000;
    const moments = [at('2026-12-31T23:59:59Z'), at('2027-01-01T00:00:00Z'), at('2027-03-28T00:30:00Z'), at('2026-02-28T23:00:00Z')];
    expect(ask(sheetFor('open'), [], moments, 'UTC').days).toEqual(['2026-12-31', '2027-01-01', '2027-03-28', '2026-02-28']);
    expect(ask(sheetFor('open'), [], moments, 'America/Santiago').days).toEqual(['2026-12-31', '2026-12-31', '2027-03-27', '2026-02-28']);
    expect(ask(sheetFor('open'), [], moments, 'Europe/Madrid').days).toEqual(['2027-01-01', '2027-01-01', '2027-03-28', '2026-03-01']);
    expect(ask(sheetFor('open'), [], moments, 'Pacific/Kiritimati').days).toEqual(['2027-01-01', '2027-01-01', '2027-03-28', '2026-03-01']);
  });
});
