/**
 * What Siri, the Shortcuts app and Android's launcher are told, and what becomes of a day marked from them (TR-172).
 * The sheet an iPhone answers from is written here and read by Swift: on a Mac the app's own TodaySheet.swift is
 * compiled and asked; anywhere else only its field names are checked.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, isDue, type Activity, type LogLookup, type LogState } from '../engine';
import { LANGS, setLang, t } from '../i18n';
import { launcherShortcuts, markMessage, markResult, readMarks, SHEET_DAYS, siriPhrases, todaySheet, type TodaySheet } from './model';

const TODAY = '2026-12-16'; // a Wednesday
const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'sky', record: 'check', start: '2026-12-01', freq: { type: 'daily' }, ...extra });
const logs = (entries: Record<string, LogState>): LogLookup => (id, date) => entries[`${id}|${date}`] ?? null;

const read = activity('read', { name: 'Leer' });
const gym = activity('gym', { name: 'Entrenar', freq: { type: 'everyN', n: 2, anchor: 'relative' } });
const yoga = activity('yoga', { name: 'Yoga', freq: { type: 'weekdays', days: [1, 5] } });
const swim = activity('swim', { name: 'Nadar', freq: { type: 'perWeek', times: 1 } });
const walk = activity('walk', { name: 'Caminar', record: 'minutes', pauses: [{ from: TODAY, to: addDays(TODAY, 1) }] });
const old = activity('old', { archived: true });
const over = activity('over', { end: addDays(TODAY, -1) });
const ALL = [read, gym, yoga, swim, walk, old, over];

describe('the sheet Siri answers from (TR-172)', () => {
  const L = logs({ [`gym|${addDays(TODAY, -1)}`]: 'done', [`read|${TODAY}`]: 'min' });
  const sheet = todaySheet(ALL, TODAY, L, 'es');

  it('names the activities one can ask for: none archived or ended', () => {
    expect(sheet.activities).toEqual([read, gym, yoga, swim, walk].map(({ id, name }) => ({ id, name })));
  });
  it('holds today and the six days after, each with what the engine has due, pauses included', () => {
    const days = Array.from({ length: SHEET_DAYS }, (_, i) => addDays(TODAY, i));
    expect(Object.keys(sheet.days)).toEqual(days);
    for (const date of days) expect(sheet.days[date].due, date).toEqual([read, gym, yoga, swim, walk].filter((a) => isDue(a, date, L)).map((a) => a.id));
    expect(sheet.days[TODAY].due).toEqual(['read', 'swim']); // gym was done yesterday, yoga is on Friday, walk is paused
    expect(sheet.days['2026-12-18'].due).toEqual(['read', 'gym', 'yoga', 'swim', 'walk']);
  });
  it('says what is logged today, whatever it is', () => {
    expect(sheet.days[TODAY].logged).toEqual({ read: 'min' });
  });
  it("brings the answers in the app's language, with their names left to fill in", () => {
    for (const lang of LANGS) {
      const { texts, states } = todaySheet([], TODAY, L, lang);
      for (const text of [texts.done, texts.already, texts.notDue]) expect(text).toContain('{name}');
      expect(texts.already).toContain('{state}');
      expect(texts.left).toMatch(/\{n\}.*\{names\}/);
      expect(texts.leftOne).toContain('{names}');
      for (const text of [...Object.values(texts), ...Object.values(states)]) expect(text, lang).not.toMatch(/^(shortcuts|states|today)\./);
    }
    expect(sheet.texts.notDue).toBe('Hoy no toca {name}. Nada cambia.');
    expect(sheet.states).toEqual({ done: 'hecha', min: 'mínima', skip: 'omitida' });
  });
  it('has the fields TodaySheet.swift reads', () => {
    const swift = readFileSync(SWIFT, 'utf8');
    const fieldsOf = (struct: string) => {
      const body = new RegExp(`struct ${struct}: Decodable \\{\\n([\\s\\S]*?)\\n {2}\\}`).exec(swift)?.[1] ?? '';
      return [...body.matchAll(/let ([\w, ]+):/g)].flatMap((m) => m[1].split(', ')).sort();
    };
    expect(fieldsOf('Activity')).toEqual(Object.keys(sheet.activities[0]).sort());
    expect(fieldsOf('Day')).toEqual(Object.keys(sheet.days[TODAY]).sort());
    expect(fieldsOf('Texts')).toEqual(Object.keys(sheet.texts).sort());
    for (const field of Object.keys(sheet)) expect(swift).toMatch(new RegExp(`^ {2}let ${field}: `, 'm'));
  });
});

const SWIFT = fileURLToPath(new URL('../../modules/shortcuts/ios/TodaySheet.swift', import.meta.url));
const hasSwift = process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'swiftc']).status === 0;

describe.skipIf(!hasSwift)('what Siri answers, as TodaySheet.swift says it (only on a Mac)', () => {
  type Question = { mark?: string; on: string; marks?: { activityId: string; date: string }[] };
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'trace-sheet-'));
    writeFileSync(
      join(dir, 'main.swift'),
      `import Foundation
struct Question: Decodable { let mark: String?; let on: String; let marks: [Mark]? }
func load<T: Decodable>(_ at: Int) -> T { try! JSONDecoder().decode(T.self, from: Data(CommandLine.arguments[at].utf8)) }
let sheet: TodaySheet = load(1)
for q in load(2) as [Question] {
  if let id = q.mark {
    let r = sheet.marking(id, on: q.on, marks: q.marks ?? [])
    print((r.log ? "LOG " : "") + r.answer)
  } else {
    print(sheet.left(on: q.on, marks: q.marks ?? []))
  }
}
print(dayKey(Date(timeIntervalSince1970: 1_797_400_800)))
`,
    );
    execFileSync('xcrun', ['swiftc', '-swift-version', '5', SWIFT, join(dir, 'main.swift'), '-o', join(dir, 'ask')]);
  }, 180_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const ask = (sheet: TodaySheet, questions: Question[], tz = 'UTC') =>
    execFileSync(join(dir, 'ask'), [JSON.stringify(sheet), JSON.stringify(questions)], { encoding: 'utf8', env: { ...process.env, TZ: tz } }).trim().split('\n');
  const L = logs({ [`gym|${addDays(TODAY, -1)}`]: 'done', [`read|${TODAY}`]: 'min' });
  const marked = (activityId: string, date = TODAY) => [{ activityId, date }];

  it('marks what is due and has nothing logged, once, and says why it changes nothing otherwise', () => {
    const sheet = todaySheet(ALL, TODAY, L, 'es');
    expect(ask(sheet, [
      { mark: 'swim', on: TODAY },
      { mark: 'swim', on: TODAY, marks: marked('swim') },
      { mark: 'read', on: TODAY },
      { mark: 'yoga', on: TODAY },
      { mark: 'walk', on: TODAY },
      { mark: 'old', on: TODAY },
    ]).slice(0, -1)).toEqual([
      'LOG Nadar: hecha por hoy.',
      'Nadar ya tiene registro hoy: hecha. Nada cambia.',
      'Leer ya tiene registro hoy: mínima. Nada cambia.',
      'Hoy no toca Yoga. Nada cambia.',
      'Hoy no toca Caminar. Nada cambia.',
      'Esa actividad ya no está en TraceRoutine.',
    ]);
  });
  it('says what is left, what was marked a moment ago left out, and a free day as the app does', () => {
    const none = logs({});
    const sheet = todaySheet([read, gym, swim], TODAY, none, 'en');
    expect(ask(sheet, [{ on: TODAY }, { on: TODAY, marks: marked('gym') }, { on: TODAY, marks: [...marked('gym'), ...marked('read')] }, { on: TODAY, marks: ['gym', 'read', 'swim'].flatMap((id) => marked(id)) }]).slice(0, -1)).toEqual([
      '3 left today: Leer, Entrenar, and Nadar.',
      '2 left today: Leer and Nadar.',
      '1 left today: Nadar.',
      'Nothing left for today.',
    ]);
    expect(ask(todaySheet([read, gym, swim], TODAY, none, 'es'), [{ on: TODAY }])[0]).toBe('Hoy te quedan 3: Leer, Entrenar y Nadar.');
    expect(ask(todaySheet([yoga], TODAY, none, 'es'), [{ on: TODAY }])[0]).toBe('Hoy no toca nada. No te inventamos tareas.');
  });
  it('answers for the days after without the app, and asks to open it past the last one, before the first or with an older mark waiting', () => {
    const sheet = todaySheet(ALL, TODAY, L, 'es');
    const stale = 'Abre TraceRoutine una vez para ponerla al día y vuelve a intentarlo.';
    const friday = addDays(TODAY, 2);
    expect(ask(sheet, [
      { mark: 'yoga', on: friday },
      { mark: 'read', on: addDays(TODAY, 1) }, // today's log is today's
      { mark: 'read', on: addDays(TODAY, SHEET_DAYS) },
      { on: addDays(TODAY, SHEET_DAYS) },
      { on: addDays(TODAY, -1) },
      { mark: 'yoga', on: friday, marks: marked('swim') }, // the app has not heard of it: Friday may have changed
      { on: friday, marks: marked('swim') },
    ]).slice(0, -1)).toEqual(['LOG Yoga: hecha por hoy.', 'LOG Leer: hecha por hoy.', stale, stale, stale, stale, stale]);
  });
  it("takes the day on the phone's clock, as the app does", () => {
    // 2026-12-16 at 06:00 UTC: already Wednesday in Madrid, still Tuesday night in Los Angeles.
    const day = (tz: string) => ask(todaySheet([], TODAY, L, 'en'), [], tz).at(-1);
    expect([day('Europe/Madrid'), day('America/Los_Angeles')]).toEqual(['2026-12-16', '2026-12-15']);
  });
});

describe("the app icon's shortcuts on Android (TR-172)", () => {
  it('are the first four activities due today with nothing logged', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => activity(id));
    expect(launcherShortcuts(six, TODAY, logs({ [`b|${TODAY}`]: 'skip' }))).toEqual(['a', 'c', 'd', 'e']);
    expect(launcherShortcuts(ALL, TODAY, logs({ [`gym|${addDays(TODAY, -1)}`]: 'done' }))).toEqual(['read', 'swim']);
    expect(launcherShortcuts([], TODAY, logs({}))).toEqual([]);
  });
});

describe('a day marked from outside the app (TR-172)', () => {
  const none = logs({});
  it('is read as the native side keeps it, anything else left out', () => {
    expect(readMarks(`[{"activityId":"read","date":"${TODAY}"},{"activityId":"gym"}]`)).toEqual([{ activityId: 'read', date: TODAY }, { activityId: 'gym' }]);
    expect(readMarks('[null,{"date":"2026-12-16"},{"activityId":3}]')).toEqual([]);
    for (const text of ['', '{}', 'null', '[']) expect(readMarks(text)).toEqual([]);
  });
  it('logs the day Siri answered for, even once it is over', () => {
    expect(markResult({ activityId: 'read', date: addDays(TODAY, -1) }, ALL, TODAY, none)).toEqual({ kind: 'done', activity: read, date: addDays(TODAY, -1) });
  });
  it('never writes over a log', () => {
    for (const state of ['done', 'min', 'skip'] as const) {
      const L = logs({ [`read|${TODAY}`]: state });
      expect(markResult({ activityId: 'read', date: TODAY }, ALL, TODAY, L)).toEqual({ kind: 'already', activity: read, state });
      expect(markResult({ activityId: 'read' }, ALL, TODAY, L)).toEqual({ kind: 'already', activity: read, state });
    }
  });
  it("from Android's launcher is today's, only when it is due: the launcher can still offer yesterday's", () => {
    expect(markResult({ activityId: 'read' }, ALL, TODAY, none)).toEqual({ kind: 'done', activity: read, date: TODAY });
    expect(markResult({ activityId: 'yoga' }, ALL, TODAY, none)).toEqual({ kind: 'notDue', activity: yoga });
    expect(markResult({ activityId: 'old' }, ALL, TODAY, none)).toEqual({ kind: 'gone' });
  });
  it('is dropped when its activity is gone', () => {
    expect(markResult({ activityId: 'deleted', date: TODAY }, ALL, TODAY, none)).toEqual({ kind: 'gone' });
  });
  it('is confirmed in words', () => {
    setLang('es');
    expect(markMessage({ kind: 'done', activity: read, date: TODAY })).toBe('Leer: hecha por hoy.');
    expect(markMessage({ kind: 'already', activity: read, state: 'skip' })).toBe('Leer ya tiene registro hoy: omitida. Nada cambia.');
    expect(markMessage({ kind: 'notDue', activity: yoga })).toBe('Hoy no toca Yoga. Nada cambia.');
    expect(markMessage({ kind: 'gone' })).toBe(t('shortcuts.gone'));
  });
});

describe("Settings' example phrases (TR-172)", () => {
  it('are two Siri knows, with an activity in the first', () => {
    setLang('es');
    expect(siriPhrases('Leer')).toEqual(['Marca Leer en TraceRoutine', 'Qué me queda hoy en TraceRoutine']);
    setLang('en');
    expect(siriPhrases('Read')).toEqual(['Mark Read in TraceRoutine', "What's left today in TraceRoutine"]);
  });
});
