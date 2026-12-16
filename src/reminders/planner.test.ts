import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, eachDay, isDue, type Activity, type LogLookup } from '../engine';
import { LANGS, localizedCycleSteps, t, type Lang } from '../i18n';
import { courseDay, fireDate, planReminders, readTime, type CourseDay, type PlanOptions } from './planner';

const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const texts = {
  dueToday: (n: string, s: string | null) => (s ? `${n} · ${s}` : n),
  dayOf: (d: CourseDay) => `${d.n}/${d.total}`,
  summaryTitle: (n: number) => `${n} due`,
  summaryBody: (names: string[]) => names.join(', '),
};
const mk = (id: string, freq: Activity['freq'], reminder: string, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(-10), end: null, reminder, freq, ...extra });
const NONE: LogLookup = () => null;
/** The texts src/reminders/service.ts gives the planner, in `lang`. */
const words = (lang: Lang): PlanOptions['texts'] => ({
  dueToday: (name, step, day) => {
    if (day) return step ? t('reminders.dueTodayStepOf', { name, step, ...day }, lang) : t('reminders.dueTodayOf', { name, ...day }, lang);
    return step ? t('reminders.dueTodayStep', { name, step }, lang) : t('reminders.dueToday', { name }, lang);
  },
  dayOf: (day) => t('reminders.dayOf', { ...day }, lang),
  summaryTitle: (n) => t('reminders.summaryTitle', { n }, lang),
  summaryBody: (names) => t('reminders.summaryBody', { names: names.join(', ') }, lang),
});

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
    const walk = mk('walk', { type: 'daily' }, '07:45');
    const read = mk('read', { type: 'daily' }, '21:30');
    const plan = planReminders([gym, walk, read], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts });
    expect(plan.map((p) => p.kind)).toEqual(['summary', 'activity']);
    expect(plan[0]).toMatchObject({ id: `sum:${TODAY}`, time: '08:00', title: '2 due', body: 'gym, walk' });
    expect(plan[1]).toMatchObject({ activityId: 'read', time: '21:30' });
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
  it('folds them into one notification a day at the summary time when each is due at or before it', () => {
    const p = plan('07:00', true);
    // Day 10 has only Water due: a summary of one goes as Water's own reminder, which has Done and Minimum (TR-110).
    expect(p.map((n) => n.id)).toEqual(Array.from({ length: 14 }, (_, i) => (i === 10 ? `act:water:${D(10)}` : `sum:${D(i)}`)));
    expect(p.every((n) => n.time === '08:00' && n.kind === (n.date === D(10) ? 'activity' : 'summary'))).toBe(true);
    expect(p[2].body).toBe('water, meds, guitar');
    expect(p[5]).toMatchObject({ title: '6 due', body: 'water, plants, meds, guitar, read, lift (Legs)' });
    expect(p[10]).toEqual({ id: `act:water:${D(10)}`, date: D(10), time: '08:00', kind: 'activity', activityId: 'water', title: 'water', body: 'water' });
  });
  it('plans the same notifications, each once, however many times it runs', () => {
    for (const [time, morningSummary] of [['09:00', false], ['07:00', true]] as const) {
      const runs = Array.from({ length: 10 }, () => plan(time, morningSummary));
      for (const run of runs) expect(run).toEqual(runs[0]);
      const ids = runs[0].map((n) => n.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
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
  const five = (freq: Activity['freq']) => [
    mk('gym', { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] }, '08:00', { name: 'Gym', start: '2026-11-01' }),
    ...['Read', 'Treatment', 'Water', 'Walk'].map((name) => mk(name.toLowerCase(), freq, '08:00', { name, start: '2026-11-01' })),
  ];

  it('sends one notification for five activities due at 08:00, with their real names and the cycle step', () => {
    const p = planReminders(five({ type: 'daily' }), DAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts: words('en') });
    expect(p).toEqual([{ id: `sum:${DAY}`, date: DAY, time: '08:00', kind: 'summary', title: '5 due today', body: 'Gym (Legs), Read, Treatment, Water, Walk' }]);
  });
  it('sends nothing on a day when none of them is due', () => {
    const offDays = five({ type: 'daily' }).map((a) => ({ ...a, freq: { type: 'weekdays' as const, days: [6] } })); // Saturdays only
    expect(planReminders(offDays, DAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts: words('en') })).toEqual([]);
  });
});

describe("a morning summary of one is that activity's own reminder (TR-110)", () => {
  // Thursday 19 November 2026: Gym's cycle, started on 1 November, is on its third step (Legs, Pierna). With the
  // defaults, the reminder at 08:00 and the summary at 08:00, every reminder folded into the summary, which has no
  // Done or Minimum: with one activity due, its buttons never showed.
  const DAY = '2026-11-19';
  const gym = (lang: Lang, reminder = '08:00') => mk('gym', { type: 'cycle', anchor: 'calendar', steps: localizedCycleSteps(lang) }, reminder, { name: 'Gym', start: '2026-11-01' });
  const read = (reminder: string, freq: Activity['freq'] = { type: 'daily' }) => mk('read', freq, reminder, { name: 'Read', start: '2026-11-01' });
  const opts = (lang: Lang, extra: Partial<PlanOptions> = {}): PlanOptions => ({ days: 1, morningSummary: true, morningTime: '08:00', texts: words(lang), ...extra });
  const own = (lang: Lang, date = DAY) => {
    const [title, body] = { en: ['Gym is due today · Legs', 'Gym · Legs'], es: ['Hoy toca Gym · Pierna', 'Gym · Pierna'] }[lang];
    return { id: `act:gym:${date}`, date, time: '08:00', kind: 'activity', activityId: 'gym', title, body };
  };

  it('sends it at the summary time with the title and body of its own reminder, the step included, in both languages', () => {
    for (const lang of LANGS) {
      for (const reminder of ['08:00', '06:30']) expect(planReminders([gym(lang, reminder)], DAY, NONE, opts(lang)), `${lang} ${reminder}`).toEqual([own(lang)]);
    }
  });
  it('still folds two or more into one summary, and sends the one left as its own once the other is logged today', () => {
    expect(planReminders([gym('en'), read('07:00')], DAY, NONE, opts('en'))).toEqual([{ id: `sum:${DAY}`, date: DAY, time: '08:00', kind: 'summary', title: '2 due today', body: 'Gym (Legs), Read' }]);
    const readDone: LogLookup = (id, d) => (id === 'read' && d === DAY ? 'done' : null);
    expect(planReminders([gym('en'), read('07:00')], DAY, readDone, opts('en'))).toEqual([own('en')]);
  });
  it('keeps a later reminder of the day at its own time, and drops it at the summary time once that has passed today', () => {
    const at = (p: PlanOptions) => planReminders([gym('en'), read('21:30')], DAY, NONE, p).map((n) => `${n.id} ${n.time} ${n.kind}`);
    expect(at(opts('en'))).toEqual([`act:gym:${DAY} 08:00 activity`, `act:read:${DAY} 21:30 activity`]);
    // Gym rests on the 20th.
    expect(at(opts('en', { days: 3, now: { date: DAY, time: '08:00' } }))).toEqual([
      `act:read:${DAY} 21:30 activity`, 'act:read:2026-11-20 21:30 activity', 'act:gym:2026-11-21 08:00 activity', 'act:read:2026-11-21 21:30 activity',
    ]);
  });
  it('sends one notification a day at the summary time over the 14 days, the same each time it plans', () => {
    // Read on Mondays, Wednesdays and Fridays; Gym rests on the fourth day of its cycle (20, 24 and 28 November, 2
    // December). From Thursday 19 November both are due on four days, one of them on eight, and neither on two.
    const plan = () => planReminders([gym('en'), read('07:00', { type: 'weekdays', days: [1, 3, 5] })], DAY, NONE, opts('en', { days: 14 }));
    const p = plan();
    expect(plan()).toEqual(p);
    expect(p.every((n) => n.time === '08:00')).toBe(true);
    const byDay = p.map((n) => `${n.date.slice(8)} ${n.kind}: ${n.kind === 'summary' ? n.body : n.activityId}`);
    expect(byDay).toEqual([
      '19 activity: gym', '20 activity: read', '21 activity: gym', '22 activity: gym', '23 summary: Gym (Legs), Read', '25 summary: Gym (Push), Read',
      '26 activity: gym', '27 summary: Gym (Legs), Read', '29 activity: gym', '30 summary: Gym (Pull), Read', '01 activity: gym', '02 activity: read',
    ]);
  });
});

describe('which of its due days a reminder is, for an activity with an end that follows the calendar (TR-59)', () => {
  // A course from Monday 2 November 2026.
  const START = '2026-11-02';
  const PULL_LEGS: Activity['freq'] = { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] };
  const course = (freq: Activity['freq'], end: string | null, extra: Partial<Activity> = {}) => mk('treat', freq, '09:00', { name: 'Treatment', start: START, end, ...extra });
  const opts = (lang: Lang, extra: Partial<PlanOptions> = {}): PlanOptions => ({ days: 1, morningSummary: false, morningTime: '08:00', texts: words(lang), ...extra });

  it('counts its due days from its start through the day, and to its end, by its rule alone', () => {
    // Every 2 days to Friday 20: due on the 2nd, 4th, … and 20th, 10 days; Friday 6 is the 3rd. The same every day to Wednesday 11.
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20'), '2026-11-06')).toEqual({ n: 3, total: 10 });
    expect(courseDay(course({ type: 'daily' }, '2026-11-11'), '2026-11-04')).toEqual({ n: 3, total: 10 });
    // Monday, Wednesday and Friday for four weeks: 12 days; Wednesday 11 is the 5th.
    expect(courseDay(course({ type: 'weekdays', days: [1, 3, 5] }, '2026-11-29'), '2026-11-11')).toEqual({ n: 5, total: 12 });
    // Push, Pull, Legs and a rest, on the calendar, for 12 days: 9 due; Sunday 8 (Legs) is the 6th.
    expect(courseDay(course(PULL_LEGS, '2026-11-13'), '2026-11-08')).toEqual({ n: 6, total: 9 });
    // With no anchor, a rule follows the calendar.
    expect(courseDay(course({ type: 'everyN', n: 2 }, '2026-11-20'), '2026-11-06')).toEqual({ n: 3, total: 10 });
  });
  it('gives none with no end, for a rule that counts from the last time or a number of times a week, and on a day it is not due', () => {
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'calendar' }, null), '2026-11-06')).toBeNull();
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'relative' }, '2026-11-20'), '2026-11-06')).toBeNull();
    expect(courseDay(course({ ...PULL_LEGS, anchor: 'relative' }, '2026-11-20'), '2026-11-02')).toBeNull();
    expect(courseDay(course({ type: 'perWeek', times: 3 }, '2026-11-20'), '2026-11-02')).toBeNull();
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20'), '2026-11-05')).toBeNull(); // an off day
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20'), '2026-11-22')).toBeNull(); // after its end
    expect(courseDay(course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20'), '2026-11-01')).toBeNull(); // before its start
    // A rule the editor refuses, which only a hand-edited backup carries: every 2.5 days.
    expect(courseDay(course({ type: 'everyN', n: 2.5, anchor: 'calendar' }, '2026-11-20'), START)).toBeNull();
  });
  it('gives on every due day of a course what a walk over each of its days gives', () => {
    const rules: Activity['freq'][] = [
      { type: 'daily' }, { type: 'everyN', n: 1 }, { type: 'everyN', n: 3, anchor: 'calendar' }, { type: 'everyN', n: 7 }, { type: 'everyN', n: 30, anchor: 'calendar' },
      { type: 'weekdays', days: [1, 3, 5] }, { type: 'weekdays', days: [0, 6] }, { type: 'weekdays', days: [2] }, PULL_LEGS,
      { type: 'cycle', steps: [{ label: 'Run' }, { label: 'Rest', rest: true }, { label: 'Rest', rest: true }] }, { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Swim' }] },
    ];
    let checked = 0;
    for (const freq of rules) {
      for (const start of [START, '2026-11-05']) {
        for (const length of [1, 2, 6, 7, 8, 31, 61, 100]) {
          const a = course(freq, addDays(start, length - 1), { start });
          const due = eachDay(start, a.end!).filter((d) => isDue(a, d, NONE));
          due.forEach((d, i) => expect(courseDay(a, d), `${JSON.stringify(freq)} ${start} ${length} ${d}`).toEqual({ n: i + 1, total: due.length }));
          checked += due.length;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
  it('leaves the days of a pause out of the count and of the total, as a walk over its days does (TR-167)', () => {
    const pauses = [{ from: '2026-11-03', to: '2026-11-06' }, { from: '2026-11-15', to: '2026-11-22' }, { from: '2026-12-01', to: null }];
    for (const freq of [{ type: 'daily' }, { type: 'everyN', n: 3 }, { type: 'weekdays', days: [1, 3, 5] }, PULL_LEGS] as Activity['freq'][]) {
      for (const some of [pauses.slice(0, 1), pauses.slice(0, 2), pauses]) {
        const a = course(freq, '2026-12-20', { pauses: some });
        const due = eachDay(START, a.end!).filter((d) => isDue(a, d, NONE));
        due.forEach((d, i) => expect(courseDay(a, d), `${JSON.stringify(freq)} ${some.length} ${d}`).toEqual({ n: i + 1, total: due.length }));
        expect(courseDay(a, '2026-11-04'), JSON.stringify(freq)).toBeNull(); // a paused day
      }
    }
    expect(courseDay(course({ type: 'daily' }, '9999-12-31', { pauses: pauses.slice(0, 1) }), '2026-11-07')).toEqual({ n: 2, total: daysBetween(START, '9999-12-31') + 1 - 4 });
  });
  it('counts a course that ends years away exactly, without walking every day to its end', () => {
    // The editor takes any end date. Walking the 2.9 million days to this one takes seconds, on every plan.
    const far = '9999-12-31';
    expect(courseDay(course({ type: 'daily' }, far), '2026-11-04')).toEqual({ n: 3, total: daysBetween(START, far) + 1 });
    expect(courseDay(course({ type: 'everyN', n: 3, anchor: 'calendar' }, far), '2026-11-08')).toEqual({ n: 3, total: Math.floor(daysBetween(START, far) / 3) + 1 });
  });
  it("says it in its reminder's title and body, after the cycle's step, in both languages", () => {
    const expected = {
      en: [['Treatment is due today · 3 of 10', 'Treatment · 3 of 10'], ['Gym is due today · Legs · 6 of 9', 'Gym · Legs · 6 of 9']],
      es: [['Hoy toca Tratamiento · 3 de 10', 'Tratamiento · 3 de 10'], ['Hoy toca Gym · Pierna · 6 de 9', 'Gym · Pierna · 6 de 9']],
    };
    for (const lang of LANGS) {
      const treatment = course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20', { name: { en: 'Treatment', es: 'Tratamiento' }[lang] });
      const gym = course({ ...PULL_LEGS, steps: localizedCycleSteps(lang) }, '2026-11-13', { id: 'gym', name: 'Gym' });
      const [a] = planReminders([treatment], '2026-11-06', NONE, opts(lang));
      const [b] = planReminders([gym], '2026-11-08', NONE, opts(lang));
      expect([[a.title, a.body], [b.title, b.body]], lang).toEqual(expected[lang]);
    }
  });
  it('counts up over the plan and stops with the course', () => {
    const p = planReminders([course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20')], '2026-11-10', NONE, opts('en', { days: 14 }));
    expect(p.map((n) => `${n.date} ${n.title}`)).toEqual([5, 6, 7, 8, 9, 10].map((n, i) => `${addDays('2026-11-10', 2 * i)} Treatment is due today · ${n} of 10`));
  });
  it('keeps the reminder of any other activity as it was', () => {
    const plain = (freq: Activity['freq'], end: string | null) => planReminders([course(freq, end)], START, NONE, opts('en'))[0].title;
    expect(plain({ type: 'everyN', n: 2, anchor: 'calendar' }, null)).toBe('Treatment is due today');
    expect(plain({ type: 'everyN', n: 2, anchor: 'relative' }, '2026-11-20')).toBe('Treatment is due today');
    expect(plain({ type: 'perWeek', times: 3 }, '2026-11-20')).toBe('Treatment is due today');
  });
  it('leaves the summary as it was, its names alone, and counts in the reminder a summary of one becomes (TR-110)', () => {
    const treatment = course({ type: 'everyN', n: 2, anchor: 'calendar' }, '2026-11-20', { reminder: '07:00' });
    const gym = course(PULL_LEGS, '2026-11-13', { id: 'gym', name: 'Gym', reminder: '07:30' });
    const summary = opts('en', { morningSummary: true });
    expect(planReminders([treatment, gym], '2026-11-06', NONE, summary)).toEqual([{ id: 'sum:2026-11-06', date: '2026-11-06', time: '08:00', kind: 'summary', title: '2 due today', body: 'Treatment, Gym (Push)' }]);
    expect(planReminders([treatment], '2026-11-06', NONE, summary)).toEqual([
      { id: 'act:treat:2026-11-06', date: '2026-11-06', time: '08:00', kind: 'activity', activityId: 'treat', title: 'Treatment is due today · 3 of 10', body: 'Treatment · 3 of 10' },
    ]);
  });
});

describe('a pause in the reminder plan (TR-167)', () => {
  it('sends nothing on its days, not even in the summary, and starts again the day after it', () => {
    const away = (a: Activity): Activity => ({ ...a, pauses: [{ from: '2026-11-04', to: '2026-11-06' }] });
    const start = '2026-11-01';
    const list = [away(mk('gym', { type: 'daily' }, '09:00', { start })), away(mk('plants', { type: 'everyN', n: 2, anchor: 'relative' }, '08:00', { start })), mk('read', { type: 'daily' }, '21:00', { start })];
    for (const morningSummary of [true, false]) {
      const plan = planReminders(list, '2026-11-02', NONE, { days: 14, morningSummary, morningTime: '08:00', texts: words('en') });
      const inside = plan.filter((n) => n.date >= '2026-11-04' && n.date <= '2026-11-06');
      expect(inside.length).toBe(3); // Read, on its own, each day
      for (const n of inside) expect(n.body, n.date).not.toMatch(/Gym|gym|Plants|plants/);
      expect(plan.filter((n) => n.date === '2026-11-07').map((n) => n.body).join(' ').toLowerCase()).toContain('gym');
    }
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
    const water = mk('water', { type: 'daily' }, '06:00');
    const read = mk('read', { type: 'daily' }, '9 pm');
    const soon = mk('soon', { type: 'daily' }, 'soon');
    const plan = planReminders([walk, water, read, soon], TODAY, NONE, { days: 1, morningSummary: true, morningTime: '08:00', texts });
    expect(plan.map((p) => `${p.kind}:${p.time}:${p.kind === 'summary' ? p.body : p.activityId}`)).toEqual(['summary:08:00:walk, water', 'activity:21:00:read']);
    expect(plan.every((p) => !Number.isNaN(fireDate(p).getTime()))).toBe(true);
  });
  it('never plans one of today that has already passed, which iOS refuses and which stopped every reminder after it', () => {
    const walk = mk('walk', { type: 'daily' }, '7:30');
    const plan = planReminders([walk], TODAY, NONE, { days: 2, morningSummary: false, morningTime: '08:00', now: { date: TODAY, time: '08:15' }, texts });
    expect(plan.map((p) => `${p.date} ${p.time}`)).toEqual([`${T(1)} 07:30`]);
  });
});

describe("a routine's one reminder (TR-170)", () => {
  const water = mk('water', { type: 'daily' }, '07:00');
  const stretch = mk('stretch', { type: 'everyN', n: 2, anchor: 'calendar' }, ''); // due today, then in 2 days
  const read = mk('read', { type: 'daily' }, '21:00');
  const morning = { id: 'am', name: 'Morning', activityIds: ['stretch', 'water'], stepMinutes: {}, reminder: '07:30' };
  const opts: PlanOptions = { days: 2, morningSummary: true, morningTime: '08:00', routines: [morning], texts: { ...words('en'), routineTitle: (name) => t('reminders.routineTitle', { name }, 'en') } };
  const brief = (plan: ReturnType<typeof planReminders>) => plan.map((p) => `${p.date === TODAY ? 'today' : 'next'} ${p.time} ${p.id.split(':')[0]}: ${p.body}`);

  it('comes once a day at its time naming the steps due, in their order, in place of their own reminders', () => {
    const plan = planReminders([water, stretch, read], TODAY, NONE, opts);
    expect(brief(plan)).toEqual(['today 07:30 rou: stretch, water', 'today 21:00 act: read', 'next 07:30 rou: water', 'next 21:00 act: read']);
    expect(plan[0]).toMatchObject({ kind: 'routine', routineId: 'am', title: 'Time for Morning' });
  });
  it('leaves out a step already logged, and is not sent once none is left or its time has passed', () => {
    const has = (...ids: string[]): LogLookup => (id, date) => (date === TODAY && ids.includes(id) ? 'done' : null);
    expect(brief(planReminders([water, stretch], TODAY, has('stretch'), opts))[0]).toBe('today 07:30 rou: water');
    expect(brief(planReminders([water, stretch], TODAY, has('stretch', 'water'), opts))).toEqual(['next 07:30 rou: water']);
    expect(brief(planReminders([water, stretch], TODAY, NONE, { ...opts, now: { date: TODAY, time: '07:30' } }))).toEqual(['next 07:30 rou: water']);
  });
  it('has no step that is archived or paused, and leaves the steps their own with no reminder of its own', () => {
    expect(planReminders([{ ...water, archived: true }, { ...stretch, pauses: [{ from: TODAY, to: null }] }], TODAY, NONE, opts)).toEqual([]);
    const plan = planReminders([water, stretch], TODAY, NONE, { ...opts, routines: [{ ...morning, reminder: null }] });
    expect(plan.map((p) => p.kind)).toEqual(['activity', 'activity']);
  });
});
