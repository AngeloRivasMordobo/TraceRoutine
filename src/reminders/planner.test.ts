import { describe, expect, it } from 'vitest';
import { addDays, type Activity, type LogLookup } from '../engine';
import { t } from '../i18n';
import { fireDate, planReminders, readTime } from './planner';

const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const texts = { dueToday: (n: string, s: string | null) => (s ? `${n} · ${s}` : n), summaryTitle: (n: number) => `${n} due`, summaryBody: (names: string[]) => names.join(', ') };
const mk = (id: string, freq: Activity['freq'], reminder: string, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(-10), end: null, reminder, freq, ...extra });
const NONE: LogLookup = () => null;

describe('reminder planner', () => {
  it('schedules one notification per due day and never on off days', () => {
    const a = mk('water', { type: 'everyN', n: 2, anchor: 'calendar' }, '18:00');
    const plan = planReminders([a], TODAY, NONE, { days: 4, morningSummary: false, morningTime: '08:00', texts });
    expect(plan.map((p) => p.date)).toEqual([TODAY, T(2)]);
    expect(plan[0].id).toBe(`act:water:${TODAY}`);
  });
  it('skips today when already logged and skips archived or reminder-less activities', () => {
    const a = mk('gym', { type: 'daily' }, '07:00');
    const b = mk('old', { type: 'daily' }, '07:00', { archived: true });
    const c = mk('silent', { type: 'daily' }, null as unknown as string);
    const L: LogLookup = (id, d) => (id === 'gym' && d === TODAY ? 'done' : null);
    const plan = planReminders([a, b, c], TODAY, L, { days: 2, morningSummary: false, morningTime: '08:00', texts });
    expect(plan.map((p) => `${p.activityId}:${p.date}`)).toEqual([`gym:${T(1)}`]);
  });
  it('folds early reminders into the morning summary and keeps later ones individual', () => {
    const gym = mk('gym', { type: 'daily' }, '06:30');
    const read = mk('read', { type: 'daily' }, '21:30');
    const plan = planReminders([gym, read], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts });
    expect(plan.map((p) => p.kind)).toEqual(['summary', 'activity']);
    expect(plan[0].body).toBe('gym');
    expect(plan[1].activityId).toBe('read');
  });
  it('includes the cycle step in the text and projects relative rules', () => {
    const gym = mk('gym', { type: 'cycle', anchor: 'relative', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Rest', rest: true }] }, '06:30', { start: T(-1) });
    const L: LogLookup = (id, d) => (id === 'gym' && d === T(-1) ? 'done' : null);
    const plan = planReminders([gym], TODAY, L, { days: 3, morningSummary: false, morningTime: '08:00', texts });
    expect(plan.map((p) => `${p.date}:${p.title}`)).toEqual([`${TODAY}:gym · Pull`, `${T(2)}:gym · Push`]);
  });
  it('drops notifications already in the past today and never fires with nothing due', () => {
    const a = mk('gym', { type: 'daily' }, '06:30');
    const plan = planReminders([a], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', now: { date: TODAY, time: '09:00' }, texts });
    expect(plan).toEqual([]);
    const off = mk('sat', { type: 'weekdays', days: [6] }, '09:00');
    expect(planReminders([off], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts })).toEqual([]);
  });
  it('fireDate builds a local date', () => {
    const d = fireDate({ id: 'x', date: '2026-08-27', time: '08:05', kind: 'summary', title: '', body: '' });
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 7, 27, 8, 5]);
  });
});

describe('fourteen days of reminders for six frequencies (TR-59)', () => {
  // Wednesday 18 November to Tuesday 1 December 2026; every activity started on Sunday 1 November.
  const DAY0 = '2026-11-18';
  const D = (o: number) => addDays(DAY0, o);
  const at = (time: string) => [
    mk('water', { type: 'daily' }, time, { start: '2026-11-01' }),
    mk('plants', { type: 'everyN', n: 2, anchor: 'calendar' }, time, { start: '2026-11-01' }),
    mk('meds', { type: 'everyN', n: 3, anchor: 'relative' }, time, { start: '2026-11-01' }),
    mk('guitar', { type: 'weekdays', days: [1, 3, 5] }, time, { start: '2026-11-01' }),
    mk('read', { type: 'perWeek', times: 2 }, time, { start: '2026-11-01' }),
    mk('lift', { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] }, time, { start: '2026-11-01' }),
  ];
  // Meds counts from the last time: done yesterday, so it is next due in three days, then every three.
  const L: LogLookup = (id, d) => (id === 'meds' && d === D(-1) ? 'done' : null);
  const plan = (time: string, morningSummary: boolean) => planReminders(at(time), DAY0, L, { days: 14, morningSummary, morningTime: '08:00', texts });

  it('notifies exactly what is due, one per activity and day, and nothing on off days', () => {
    // Plants every 2 days from 1 November; Guitar on Monday, Wednesday and Friday; Read twice in each Monday-to-Sunday
    // week, on its first days while you keep up; Lift steps Push, Pull, Legs, then rests, from 1 November.
    const expected = [
      [0, ['water', 'guitar', 'read', 'lift']],
      [1, ['water', 'plants', 'read', 'lift']],
      [2, ['water', 'meds', 'guitar']],
      [3, ['water', 'plants', 'lift']],
      [4, ['water', 'lift']],
      [5, ['water', 'plants', 'meds', 'guitar', 'read', 'lift']],
      [6, ['water', 'read']],
      [7, ['water', 'plants', 'guitar', 'lift']],
      [8, ['water', 'meds', 'lift']],
      [9, ['water', 'plants', 'guitar', 'lift']],
      [10, ['water']],
      [11, ['water', 'plants', 'meds', 'lift']],
      [12, ['water', 'guitar', 'read', 'lift']],
      [13, ['water', 'plants', 'read', 'lift']],
    ] as const;
    const ids = expected.flatMap(([o, names]) => names.map((name) => `act:${name}:${D(o)}`));
    const p = plan('09:00', false);
    expect(p.map((n) => n.id)).toEqual(ids);
    expect(p.every((n) => n.kind === 'activity' && n.time === '09:00')).toBe(true);
    // The cycle names its step, rest days aside.
    expect(p.filter((n) => n.activityId === 'lift').slice(0, 4).map((n) => n.title)).toEqual(['lift · Pull', 'lift · Legs', 'lift · Push', 'lift · Pull']);
  });
  it('folds them into one morning summary a day when each is due at or before it', () => {
    const p = plan('07:00', true);
    expect(p.map((n) => n.id)).toEqual(Array.from({ length: 14 }, (_, i) => `sum:${D(i)}`));
    expect(p.every((n) => n.kind === 'summary' && n.time === '08:00')).toBe(true);
    expect(p[2].body).toBe('water, meds, guitar');
    expect(p[5]).toMatchObject({ title: '6 due', body: 'water, plants, meds, guitar, read, lift (Legs)' });
    expect(p[10].body).toBe('water');
  });
  it('plans the same notifications, each once, however many times it runs', () => {
    const runs = Array.from({ length: 10 }, () => plan('09:00', false));
    for (const run of runs) expect(run).toEqual(runs[0]);
    const ids = runs[0].map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('waits two days after a day done today for an activity every 2 days counting from the last time', () => {
    const a = mk('run', { type: 'everyN', n: 2, anchor: 'relative' }, '18:00', { start: '2026-11-01' });
    const done: LogLookup = (id, d) => (id === 'run' && d === DAY0 ? 'done' : null);
    const p = planReminders([a], DAY0, done, { days: 7, morningSummary: false, morningTime: '08:00', texts });
    expect(p.map((n) => n.date)).toEqual([D(2), D(4), D(6)]);
  });
});

describe('the morning summary (TR-60)', () => {
  // Thursday 19 November 2026, in the app's English: Gym's cycle, started on 1 November, is on Legs.
  const DAY = '2026-11-19';
  const words = {
    dueToday: (name: string, step: string | null) => (step ? t('reminders.dueTodayStep', { name, step }, 'en') : t('reminders.dueToday', { name }, 'en')),
    summaryTitle: (n: number) => (n === 1 ? t('reminders.summaryTitleOne', undefined, 'en') : t('reminders.summaryTitle', { n }, 'en')),
    summaryBody: (names: string[]) => t('reminders.summaryBody', { names: names.join(', ') }, 'en'),
  };
  const five = (freq: Activity['freq']) => [
    mk('gym', { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] }, '08:00', { name: 'Gym', start: '2026-11-01' }),
    ...['Read', 'Treatment', 'Water', 'Walk'].map((name) => mk(name.toLowerCase(), freq, '08:00', { name, start: '2026-11-01' })),
  ];

  it('sends one notification for five activities due at 08:00, with their real names and the cycle step', () => {
    const p = planReminders(five({ type: 'daily' }), DAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts: words });
    expect(p).toEqual([{ id: `sum:${DAY}`, date: DAY, time: '08:00', kind: 'summary', title: '5 due today', body: 'Gym (Legs), Read, Treatment, Water, Walk' }]);
  });
  it('sends nothing on a day when none of them is due', () => {
    const offDays = five({ type: 'daily' }).map((a) => ({ ...a, freq: { type: 'weekdays' as const, days: [6] } })); // Saturdays only
    expect(planReminders(offDays, DAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts: words })).toEqual([]);
  });
});

describe('reminder times not written "HH:MM", as a hand-edited backup may carry them (TR-107)', () => {
  it('reads each as the time it says, and text that says no time as none', () => {
    const cases: [string | null | undefined, string | null][] = [
      ['08:00', '08:00'], ['23:59', '23:59'], ['00:00', '00:00'], ['7:30', '07:30'], [' 7:30 ', '07:30'], ['19.30', '19:30'], ['8h30', '08:30'],
      ['8', '08:00'], ['20', '20:00'], ['8am', '08:00'], ['8 pm', '20:00'], ['7:30 PM', '19:30'], ['12 am', '00:00'], ['12:15 p.m.', '12:15'],
      ['8 p. m.', '20:00'], ['24:00', null], ['7:60', null], ['13 pm', null], ['0 am', null], ['7:5', null], ['830', null], ['08:00:00', null],
      ['08:00g', null], ['abc', null], ['', null], [null, null], [undefined, null],
    ];
    for (const [raw, time] of cases) expect(readTime(raw), String(raw)).toBe(time);
  });
  it('plans each at the time it says, folds an early one into the morning summary, and plans nothing for one it cannot read', () => {
    const walk = mk('walk', { type: 'daily' }, '7:30'); // before 08:00, though "7:30" > "08:00" as text
    const read = mk('read', { type: 'daily' }, '9 pm');
    const soon = mk('soon', { type: 'daily' }, 'soon');
    const plan = planReminders([walk, read, soon], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts });
    expect(plan.map((p) => `${p.kind}:${p.time}:${p.kind === 'summary' ? p.body : p.activityId}`)).toEqual(['summary:08:00:walk', 'activity:21:00:read']);
    expect(plan.every((p) => !Number.isNaN(fireDate(p).getTime()))).toBe(true);
  });
  it('never plans one of today that has already passed, which iOS refuses and which stopped every reminder after it', () => {
    const walk = mk('walk', { type: 'daily' }, '7:30');
    const plan = planReminders([walk], TODAY, NONE, { days: 2, morningSummary: false, morningTime: '08:00', now: { date: TODAY, time: '08:15' }, texts });
    expect(plan.map((p) => `${p.date} ${p.time}`)).toEqual([`${T(1)} 07:30`]);
  });
});
