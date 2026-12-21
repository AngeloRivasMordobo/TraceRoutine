import { describe, expect, it } from 'vitest';
import type { Activity, Log } from '../engine/types';
import { sampleActivities, sampleLogs } from '../store/sample';
import { newDraft } from '../ui/editor/editorModel';
import { activitiesCsv, backupSummary, logsCsv, parseBackup, toBackup } from './backup';

const a: Activity = { id: 'read', name: 'Leer, "novela"', icon: 'book', color: 'accent', record: 'amount', unit: 'páginas', start: '2026-08-01', end: null, freq: { type: 'perWeek', times: 3 } };
const logs: Log[] = [{ activityId: 'read', date: '2026-08-05', state: 'done', value: 12 }, { activityId: 'read', date: '2026-08-03', state: 'skip', reason: 'noTime' }];

describe('backup formats', () => {
  it('writes CSV with BOM, escaping and sorted logs', () => {
    const csv = activitiesCsv([a], () => '3 veces por semana');
    expect(csv.startsWith('\uFEFFid,name')).toBe(true);
    expect(csv).toContain('"Leer, ""novela"""');
    const l = logsCsv(logs, () => 'Leer');
    expect(l.split('\r\n')[1]).toBe('2026-08-03,Leer,skip,,noTime,');
  });
  it('round-trips a JSON backup and validates it', () => {
    const json = toBackup([a], logs, { lang: 'es' });
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.backup.activities[0].name).toBe(a.name);
      expect(backupSummary(parsed.backup)).toEqual({ activities: 1, logs: 2, from: '2026-08-03', to: '2026-08-05' });
    }
    expect(parseBackup('{')).toEqual({ ok: false, error: 'invalid_json' });
    expect(parseBackup('{"hello":1}')).toEqual({ ok: false, error: 'not_a_backup' });
    expect(parseBackup(JSON.stringify({ version: 99, activities: [], logs: [] }))).toEqual({ ok: false, error: 'newer_version' });
  });
  it('keeps the day an activity was archived, so a restored history still ends there (TR-115)', () => {
    const parsed = parseBackup(toBackup([{ ...a, archived: true, archivedOn: '2026-08-20' }], logs, {}));
    expect(parsed.ok && parsed.backup.activities[0]).toMatchObject({ archived: true, archivedOn: '2026-08-20' });
  });
  it('drops logs that point to unknown activities or have bad dates', () => {
    const p = parseBackup(JSON.stringify({ version: 1, activities: [a], logs: [...logs, { activityId: 'ghost', date: '2026-08-01', state: 'done' }, { activityId: 'read', date: 'nope', state: 'done' }] }));
    expect(p.ok && p.backup.logs.length).toBe(2);
  });
});

describe('what a backup may hold (TR-66)', () => {
  // An activity as SQLite reads it back: every field there, the empty ones null.
  const gym: Activity = {
    id: 'gym', name: 'Gym', icon: 'barbell', color: 'coral', record: 'minutes', unit: null, minimal: '10 min', start: '2026-08-01', end: '2026-12-31',
    reminder: '06:30', archived: true, archivedOn: '2026-10-02', freq: { type: 'cycle', anchor: 'relative', steps: [{ label: 'Push', rest: false }, { label: 'Rest', rest: true }] },
  };
  const file = (activities: unknown[], logs: unknown[] = []) => JSON.stringify({ version: 1, exportedAt: '', activities, logs, settings: {} });

  it('takes every backup the app writes: the sample activities, one new from the editor, one as SQLite reads it back', () => {
    const today = '2026-11-21';
    for (const lang of ['en', 'es'] as const) {
      const activities = sampleActivities(today, lang);
      const logs = sampleLogs(activities, today);
      const parsed = parseBackup(toBackup(activities, logs, {}));
      expect(parsed.ok && [parsed.backup.activities.length, parsed.backup.logs.length], lang).toEqual([activities.length, logs.length]);
    }
    const parsed = parseBackup(toBackup([{ ...newDraft('walk', today), name: 'Walk' }, gym], [{ activityId: 'gym', date: '2026-08-02', state: 'done', value: 30, note: 'easy', reason: null }], {}));
    expect(parsed.ok && [parsed.backup.activities.length, parsed.backup.logs.length]).toEqual([2, 1]);
  });
  it("takes build 1.0.0's: no archive day", () => {
    const { archivedOn: _archivedOn, ...old } = gym;
    expect(parseBackup(file([old])).ok).toBe(true);
  });
  it('takes a backup with the appearance choices among its settings, with ones this build does not know, and one from before they existed (TR-98)', () => {
    // An import brings activities and logs: the settings ride along, as the theme does, and are never applied, so a
    // value no build knows refuses nothing.
    const withSettings = (settings: Record<string, string>) => parseBackup(toBackup([gym], [], settings));
    const files: Record<string, string>[] = [{ themeMode: 'light', cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' }, { cellStyle: 'hexagons', todayLayout: '', accentMode: 'rainbow' }, { lang: 'es', themeMode: 'dark' }];
    for (const settings of files) {
      const parsed = withSettings(settings);
      expect(parsed.ok && parsed.backup.settings, JSON.stringify(settings)).toEqual(settings);
      expect(parsed.ok && parsed.backup.activities).toEqual([gym]);
    }
  });
  it('takes a reminder time a hand-edited file carries ("7:30 pm"), which readTime reads', () => {
    expect(parseBackup(file([{ ...gym, reminder: '7:30 pm' }])).ok).toBe(true);
  });
  it('takes no file with an activity the app could not keep, rather than leave that one and its history out', () => {
    const broken: Record<string, unknown>[] = [
      { icon: undefined }, { color: 3 }, { record: 'steps' }, { start: 'soon' }, { start: '2026-02-30' }, { end: 'tomorrow' },
      { archivedOn: 5 }, { archived: 'yes' }, { unit: 7 }, { minimal: {} }, { reminder: 830 }, { freq: undefined }, { freq: 'daily' },
      { freq: { type: 'monthly' } }, { freq: { type: 'everyN', n: '2' } }, { freq: { type: 'perWeek', times: null, anchor: 'weekly' } },
      { freq: { type: 'weekdays', days: ['mon'] } }, { freq: { type: 'cycle', steps: [{ label: 3 }] } }, { freq: { type: 'cycle', steps: [{ label: 'Push', rest: 'no' }] } },
    ];
    for (const change of broken) expect(parseBackup(file([gym, { ...gym, id: 'other', ...change }])), JSON.stringify(change)).toEqual({ ok: false, error: 'not_a_backup' });
    for (const thing of [null, 'gym', ['gym']]) expect(parseBackup(file([thing])), JSON.stringify(thing)).toEqual({ ok: false, error: 'not_a_backup' });
  });
  it('leaves out a log whose value, note or reason is not of its type, as it leaves out one on no real day', () => {
    const p = parseBackup(file([gym], [
      { activityId: 'gym', date: '2026-08-02', state: 'done', value: 30, note: 'easy', reason: null },
      { activityId: 'gym', date: '2026-08-03', state: 'done', value: '30' },
      { activityId: 'gym', date: '2026-08-04', state: 'skip', reason: 4 },
      { activityId: 'gym', date: '2026-08-05', state: 'min', note: ['x'] },
      { activityId: 'gym', date: '2026-08-06', state: 'maybe' },
      { activityId: 'gym', date: '2026-02-30', state: 'done' },
      'gym',
    ]));
    expect(p.ok && p.backup.logs.map((l) => l.date)).toEqual(['2026-08-02']);
  });
});

describe("a day's mood and hours of sleep in a backup (TR-95)", () => {
  const notes = [{ date: '2026-08-03', mood: 4 as const, sleepHours: 7.5 }, { date: '2026-08-04', mood: null, sleepHours: 6 }, { date: '2026-08-05', mood: 1 as const, sleepHours: null }];
  const file = (extra: Record<string, unknown>) => JSON.stringify({ version: 1, exportedAt: '', activities: [a], logs, settings: {}, ...extra });

  it('are written with the rest and read back as they were', () => {
    const json = toBackup([a], logs, {}, notes);
    expect(JSON.parse(json).dailyNotes).toEqual(notes);
    const parsed = parseBackup(json);
    expect(parsed.ok && parsed.backup.dailyNotes).toEqual(notes);
    expect(parsed.ok && parsed.backup.version).toBe(1); // a field more, the same version: an older build still takes the file
  });
  it('a backup with none says so, and one made before them still imports, with none', () => {
    expect(JSON.parse(toBackup([a], logs, {})).dailyNotes).toEqual([]);
    const old = parseBackup(file({}));
    expect(old.ok && old.backup.dailyNotes).toEqual([]);
    expect(old.ok && [old.backup.activities.length, old.backup.logs.length]).toEqual([1, 2]);
    for (const odd of [null, 'none', { '2026-08-03': 4 }, 7]) {
      const parsed = parseBackup(file({ dailyNotes: odd }));
      expect(parsed.ok && parsed.backup.dailyNotes, JSON.stringify(odd)).toEqual([]);
    }
  });
  it('leaves out a day that does not fit, as it leaves out a log, and takes the rest of the file', () => {
    const parsed = parseBackup(file({
      dailyNotes: [
        ...notes,
        { date: '2026-02-30', mood: 3, sleepHours: 7 }, // no such day
        { date: 'yesterday', mood: 3 },
        { date: '2026-08-06', mood: 6, sleepHours: 7 }, // five faces, no sixth
        { date: '2026-08-07', mood: 2.5 },
        { date: '2026-08-08', mood: '4' },
        { date: '2026-08-09', sleepHours: 3.5 }, // the picker starts at 4
        { date: '2026-08-10', sleepHours: 10.5 }, // and ends at 10
        { date: '2026-08-11', sleepHours: 7.25 }, // in half hours
        { date: '2026-08-12', sleepHours: '8' },
        { date: '2026-08-13', mood: null, sleepHours: null }, // neither
        { date: '2026-08-14' },
        { mood: 3, sleepHours: 7 },
        'good',
        null,
        ['2026-08-15', 3, 7],
      ],
    }));
    expect(parsed.ok && parsed.backup.dailyNotes).toEqual(notes);
    expect(parsed.ok && parsed.backup.logs).toHaveLength(2);
  });
  it('reads a day written with only one of the two, and keeps the last copy of a day listed twice', () => {
    const parsed = parseBackup(file({ dailyNotes: [{ date: '2026-08-03', mood: 2 }, { date: '2026-08-04', sleepHours: 10 }, { date: '2026-08-03', sleepHours: 4 }] }));
    expect(parsed.ok && parsed.backup.dailyNotes).toEqual([{ date: '2026-08-03', mood: null, sleepHours: 4 }, { date: '2026-08-04', mood: null, sleepHours: 10 }]);
  });
  it('carries nothing but the day, the mood and the hours, whatever else a file puts in a day', () => {
    const parsed = parseBackup(file({ dailyNotes: [{ date: '2026-08-03', mood: 3, sleepHours: 8, note: 'slept badly', weight: 70 }] }));
    expect(parsed.ok && parsed.backup.dailyNotes).toEqual([{ date: '2026-08-03', mood: 3, sleepHours: 8 }]);
  });
});

describe("a backup of 1.1: the days' mood and sleep and the routines in one file (TR-95, TR-94)", () => {
  const notes = [{ date: '2026-08-03', mood: 4 as const, sleepHours: 7.5 }, { date: '2026-08-04', mood: null, sleepHours: 6 }];
  const evening = { id: 'evening', name: 'Evening', activityIds: ['read'], stepMinutes: { read: 20 } };
  const at = new Date('2026-12-02T08:30:00.000Z');

  it('takes the days, then the routines, then the clock, and reads all of it back', () => {
    const json = toBackup([a], logs, { lang: 'es' }, notes, [evening], at);
    expect(JSON.parse(json)).toMatchObject({ version: 1, exportedAt: '2026-12-02T08:30:00.000Z', settings: { lang: 'es' }, dailyNotes: notes, routines: [evening] });
    const parsed = parseBackup(json);
    expect(parsed.ok && [parsed.backup.exportedAt, parsed.backup.dailyNotes, parsed.backup.routines]).toEqual(['2026-12-02T08:30:00.000Z', notes, [evening]]);
    expect(parsed.ok && [parsed.backup.activities.length, parsed.backup.logs.length]).toEqual([1, 2]);
  });
  it('with one of the two lists brings none of the other, and a backup made before both still imports', () => {
    const days = parseBackup(toBackup([a], logs, {}, notes));
    expect(days.ok && [days.backup.dailyNotes, days.backup.routines]).toEqual([notes, []]);
    const routines = parseBackup(toBackup([a], logs, {}, [], [evening]));
    expect(routines.ok && [routines.backup.dailyNotes, routines.backup.routines]).toEqual([[], [evening]]);
    const old = parseBackup(JSON.stringify({ version: 1, exportedAt: '', activities: [a], logs, settings: {} }));
    expect(old.ok && [old.backup.activities.length, old.backup.dailyNotes, old.backup.routines]).toEqual([1, [], []]);
  });
});

describe('the Trace app an activity was created for, in a backup (docs/trace-family-v1.md §2)', () => {
  const habit: Activity = { ...newDraft('a_mj4k2', '2026-12-16'), name: 'Ensayar en voz alta 10 min', family: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' } };
  const file = (activities: unknown[]) => JSON.stringify({ version: 1, exportedAt: '', activities, logs: [], settings: {} });

  it('travels with the activity, in the same file version, so a restored habit still opens its goal', () => {
    const parsed = parseBackup(toBackup([habit, a], [], {}));
    expect(parsed.ok && parsed.backup.version).toBe(1);
    expect(parsed.ok && parsed.backup.activities.map((x) => x.family ?? null)).toEqual([habit.family, null]);
    // A file from before the family links has none, and is taken as it was.
    const old = parseBackup(file([a]));
    expect(old.ok && old.backup.activities[0]).toEqual(a);
  });
  it('drops an origin the catalogue does not hold and keeps the activity: only the link back is lost', () => {
    for (const family of [{ app: 'objective', ref: 'to:g1:a1', scheme: 'javascript' }, { app: 'objective', ref: '<b>', scheme: 'traceobjective' }, 'to:g1:a1', 7, { app: 'routine', ref: 'x', scheme: 'traceroutine' }]) {
      const parsed = parseBackup(file([{ ...habit, family }]));
      expect(parsed.ok, JSON.stringify(family)).toBe(true);
      expect(parsed.ok && parsed.backup.activities[0], JSON.stringify(family)).not.toHaveProperty('family');
      expect(parsed.ok && parsed.backup.activities[0].name).toBe(habit.name);
    }
    const none = parseBackup(file([{ ...habit, family: null }]));
    expect(none.ok && none.backup.activities[0].family).toBeNull();
  });
  it('is not in the spreadsheet: the CSV keeps its columns', () => {
    const csv = activitiesCsv([habit], () => 'Lu, Mi, Sá');
    expect(csv.split('\r\n')[0]).toBe('﻿id,name,frequency,record,unit,minimal,start,end,reminder,archived,area');
    expect(csv).not.toMatch(/family|traceobjective|to:g1:a1/);
  });
});
