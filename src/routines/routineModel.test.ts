/**
 * Routines (TR-94), the pure part: what a routine may hold, what happens to it when an activity is deleted, which
 * steps a run offers on a day, what Today offers to start, a step's timer counted from clock times, and what a step's
 * "Done" logs for each way of logging.
 */
import { describe, expect, it } from 'vitest';
import type { Activity, LogLookup, LogState } from '../engine';
import {
  clock, currentStep, goBack, goOn, isRunning, leftMs, minutesOfStep, moveItem, NO_TIMER, pauseTimer, ranMs, ROUTINE_ERROR_TEXT, routineErrors, routineTotals, runOver, runSteps,
  startRun, startTimer, STEP_MINUTES_MAX, STEP_SETTLE_MS, stepMinutesOf, stepsNow, tidyRoutine, tidyRoutines, timedValue, todayEntries, toggleTimer, tooSoon, withoutActivity, withoutStep,
  withStep, withStepMinutes, withStepMoved, type Routine,
} from './routineModel';
import { LANGS, t } from '../i18n';

/** A Wednesday. */
const TODAY = '2026-12-02';
const make = (id: string, more: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-11-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' }, ...more });
const water = make('water');
const stretch = make('stretch', { record: 'minutes' });
const read = make('read', { record: 'amount', unit: 'pages' });
/** Monday, Wednesday and Friday: due on TODAY, not the day after. */
const gym = make('gym', { freq: { type: 'weekdays', days: [1, 3, 5] } });
/** Tuesdays and Thursdays: not due on TODAY. */
const piano = make('piano', { freq: { type: 'weekdays', days: [2, 4] } });
const all = [water, stretch, read, gym, piano];
const known = new Set(all.map((a) => a.id));
const morning: Routine = { id: 'r1', name: 'Morning', activityIds: ['water', 'stretch', 'read'], stepMinutes: { stretch: 5, read: 20 } };
/** The logs of TODAY, by activity. */
const logged = (states: Record<string, LogState>): LogLookup => (id, date) => (date === TODAY ? (states[id] ?? null) : null);
const NONE = logged({});
const MIN = 60_000;

describe('what a routine may hold', () => {
  it('keeps a routine the app wrote as it is', () => {
    expect(tidyRoutine(morning, known)).toEqual(morning);
  });
  it('trims its name, and leaves out a step whose activity is gone, a step listed twice and the minutes of both', () => {
    const raw = { id: 'r', name: '  Evening  ', activityIds: ['read', 'ghost', 'water', 'read', 7], stepMinutes: { read: 10, ghost: 5, gym: 3 } };
    expect(tidyRoutine(raw, known)).toEqual({ id: 'r', name: 'Evening', activityIds: ['read', 'water'], stepMinutes: { read: 10 } });
  });
  it('keeps whole minutes from 1 to three hours, and no timer for anything else', () => {
    expect([5, 4.6, 0, -3, 0.4, 999, NaN, '5', null, undefined].map(stepMinutesOf)).toEqual([5, 5, null, null, null, STEP_MINUTES_MAX, null, null, null, null]);
    expect(tidyRoutine({ ...morning, stepMinutes: { water: 0, stretch: '5', read: 20.4 } }, known)?.stepMinutes).toEqual({ read: 20 });
    expect(tidyRoutine({ ...morning, stepMinutes: 'ten' }, known)?.stepMinutes).toEqual({});
  });
  it('is no routine with no name, no id, no step left, or not the shape of one', () => {
    for (const raw of [{ ...morning, name: '   ' }, { ...morning, id: '' }, { ...morning, id: 4 }, { ...morning, activityIds: ['ghost'] }, { ...morning, activityIds: 'water' }, { id: 'r', name: 'x' }, null, 'Morning', ['r1']]) {
      expect(tidyRoutine(raw, known), JSON.stringify(raw)).toBeNull();
    }
  });
  it('keeps each routine of a list once, the last copy of an id, and drops what is no routine', () => {
    const evening = { ...morning, id: 'r2', name: 'Evening' };
    expect(tidyRoutines([morning, null, evening, { ...morning, name: 'Morning again' }, { id: 'bad' }], known).map((r) => `${r.id}:${r.name}`)).toEqual(['r1:Morning again', 'r2:Evening']);
  });
});

describe('a routine when an activity is deleted', () => {
  const evening: Routine = { id: 'r2', name: 'Evening', activityIds: ['read'], stepMinutes: { read: 30 } };
  const gymOnly: Routine = { id: 'r3', name: 'Gym', activityIds: ['gym'] };
  it('loses that step and its timer, and keeps the others in their order', () => {
    expect(withoutActivity([morning, gymOnly], 'stretch')).toEqual([{ ...morning, activityIds: ['water', 'read'], stepMinutes: { read: 20 } }, gymOnly]);
  });
  it('is deleted when it is left with no step', () => {
    expect(withoutActivity([morning, evening, gymOnly], 'read').map((r) => r.id)).toEqual(['r1', 'r3']);
  });
  it('is the same list when no routine had the activity', () => {
    const list = [morning, evening];
    expect(withoutActivity(list, 'piano')).toBe(list);
  });
});

describe('the order of steps and of routines', () => {
  it('moves one earlier or later, the ones in between shifting by one', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c'], 1, 99)).toEqual(['a', 'c', 'b']);
  });
  it('is the same list when nothing moves or there is nothing at that place', () => {
    const list = ['a', 'b'];
    for (const [from, to] of [[0, 0], [5, 0], [-1, 1], [0.5, 1], [0, NaN]]) expect(moveItem(list, from, to)).toBe(list);
  });
  it("sets a step's timer, changes it and takes it off", () => {
    expect(minutesOfStep(morning, 'water')).toBeNull();
    const timed = withStepMinutes(morning, 'water', 3);
    expect(timed.stepMinutes).toEqual({ stretch: 5, read: 20, water: 3 });
    expect(withStepMinutes(timed, 'read', null).stepMinutes).toEqual({ stretch: 5, water: 3 });
    expect(withStepMinutes(timed, 'read', 0).stepMinutes).toEqual({ stretch: 5, water: 3 });
    expect(morning.stepMinutes).toEqual({ stretch: 5, read: 20 }); // never changed in place
  });
});

describe('a routine being made', () => {
  it('needs a name and at least one step, and says which is missing first in the order of its form', () => {
    expect(routineErrors(morning)).toEqual([]);
    expect(routineErrors({ ...morning, name: '  ' })).toEqual(['name']);
    expect(routineErrors({ ...morning, activityIds: [] })).toEqual(['steps']);
    expect(routineErrors({ id: 'new', name: '', activityIds: [] })).toEqual(['name', 'steps']);
  });
  it('takes an activity as its last step, once', () => {
    const more = withStep(morning, 'gym');
    expect(more.activityIds).toEqual(['water', 'stretch', 'read', 'gym']);
    expect(withStep(more, 'gym')).toBe(more);
    expect(morning.activityIds).toEqual(['water', 'stretch', 'read']); // never changed in place
  });
  it('lets a step go with its timer, and keeps the others', () => {
    expect(withoutStep(morning, 'stretch')).toEqual({ ...morning, activityIds: ['water', 'read'], stepMinutes: { read: 20 } });
    expect(withoutStep(morning, 'gym')).toBe(morning);
  });
  it('moves a step, each one keeping its timer', () => {
    expect(withStepMoved(morning, 2, 0)).toEqual({ ...morning, activityIds: ['read', 'water', 'stretch'] });
    expect(withStepMoved(morning, 1, 1)).toBe(morning);
  });
  it('words each error in both languages', () => {
    for (const lang of LANGS) for (const key of Object.values(ROUTINE_ERROR_TEXT)) expect(t(key, undefined, lang), `${key} (${lang})`).not.toBe(key);
    expect(t(ROUTINE_ERROR_TEXT.name, undefined, 'en')).toBe('Give the routine a name.');
    expect(t(ROUTINE_ERROR_TEXT.steps, undefined, 'es')).toBe('Agrega al menos una actividad.');
  });
  it('is named in its list by the steps it runs and the minutes of their timers, an archived activity left out', () => {
    expect(routineTotals(morning, all)).toEqual({ steps: 3, minutes: 25 });
    expect(routineTotals(morning, all.map((a) => (a.id === 'read' ? { ...a, archived: true } : a)))).toEqual({ steps: 2, minutes: 5 });
    expect(routineTotals({ id: 'x', name: 'X', activityIds: ['water'] }, all)).toEqual({ steps: 1, minutes: 0 });
  });
});

describe('the steps a run offers', () => {
  const week: Routine = { id: 'w', name: 'Week', activityIds: ['piano', 'gym', 'water', 'gone'], stepMinutes: { gym: 45 } };
  it('are the activities due today, in the order of the routine, with their timers', () => {
    expect(runSteps(week, all, TODAY, NONE).map((s) => [s.activity.id, s.minutes, s.state])).toEqual([['gym', 45, null], ['water', null, null]]);
    // The day after, a Thursday: piano is due, gym is not.
    expect(runSteps(week, all, '2026-12-03', NONE).map((s) => s.activity.id)).toEqual(['piano', 'water']);
  });
  it('pass over an archived activity while it is archived, and offer it again once it is brought back', () => {
    const archived = all.map((a) => (a.id === 'gym' ? { ...a, archived: true, archivedOn: TODAY } : a));
    expect(runSteps(week, archived, TODAY, NONE).map((s) => s.activity.id)).toEqual(['water']);
    expect(runSteps(week, all, TODAY, NONE).map((s) => s.activity.id)).toEqual(['gym', 'water']);
  });
  it('pass over an activity before its start or after its end', () => {
    const ended = all.map((a) => (a.id === 'water' ? { ...a, end: '2026-12-01' } : a));
    expect(runSteps(week, ended, TODAY, NONE).map((s) => s.activity.id)).toEqual(['gym']);
  });
  it('show a step already logged today as what it was logged as', () => {
    const steps = runSteps(morning, all, TODAY, logged({ water: 'done', stretch: 'min', read: 'skip' }));
    expect(steps.map((s) => s.state)).toEqual(['done', 'min', 'skip']);
  });
  it("name the step of a cycle that is due today, and pass over its rest day", () => {
    const lift = make('lift', { start: TODAY, freq: { type: 'cycle', steps: [{ label: 'Push' }, { label: 'Rest', rest: true }, { label: 'Pull' }] } });
    const routine: Routine = { id: 'c', name: 'Lift', activityIds: ['lift', 'water'] };
    expect(runSteps(routine, [lift, water], TODAY, NONE).map((s) => [s.activity.id, s.cycle])).toEqual([['lift', 'Push'], ['water', null]]);
    expect(runSteps(routine, [lift, water], '2026-12-03', NONE).map((s) => s.activity.id)).toEqual(['water']);
    expect(runSteps(routine, [lift, water], '2026-12-04', NONE)[0]).toMatchObject({ cycle: 'Pull' });
  });
  it('offer an activity that counts from the last time only once its days have passed', () => {
    const plants = make('plants', { freq: { type: 'everyN', n: 3, anchor: 'relative' } });
    const routine: Routine = { id: 'p', name: 'Plants', activityIds: ['plants'] };
    const doneYesterday: LogLookup = (id, date) => (id === 'plants' && date === '2026-12-01' ? 'done' : null);
    expect(runSteps(routine, [plants], TODAY, doneYesterday)).toEqual([]);
    expect(runSteps(routine, [plants], '2026-12-04', doneYesterday).map((s) => s.activity.id)).toEqual(['plants']);
  });
  it('stay the ones a run started with: a step no longer due today is still its step, and each shows what today has for it now', () => {
    const plants = make('plants', { freq: { type: 'everyN', n: 3, anchor: 'relative' } });
    const routine: Routine = { id: 'p', name: 'Plants', activityIds: ['water', 'plants', 'read'] };
    const offered = runSteps(routine, [water, plants, read], TODAY, NONE);
    expect(offered.map((s) => s.activity.id)).toEqual(['water', 'plants', 'read']);
    // While the run is open: its own "Done" on Water, and a reminder's "Done" for Plants from the day before, which
    // leaves Plants not due today.
    const since: LogLookup = (id, date) => ((id === 'plants' && date === '2026-12-01') || (id === 'water' && date === TODAY) ? 'done' : null);
    expect(runSteps(routine, [water, plants, read], TODAY, since).map((s) => s.activity.id)).toEqual(['water', 'read']);
    const now = stepsNow(offered, TODAY, since);
    expect(now.map((s) => [s.activity.id, s.state])).toEqual([['water', 'done'], ['plants', null], ['read', null]]);
    // A step nothing happened to is the same step, and with nothing logged they all are.
    expect(now[2]).toBe(offered[2]);
    expect(stepsNow(offered, TODAY, NONE)).toEqual(offered);
    // A log taken back (Today's undo) shows the step as still to do again.
    expect(stepsNow(now, TODAY, NONE).map((s) => s.state)).toEqual([null, null, null]);
  });
});

describe('what Today offers to start', () => {
  const evening: Routine = { id: 'r2', name: 'Evening', activityIds: ['piano'] };
  const gymDay: Routine = { id: 'r3', name: 'Gym day', activityIds: ['gym', 'water'], stepMinutes: { gym: 45 } };
  it('is each routine with a step due today and not logged yet, with its steps and the minutes of their timers', () => {
    expect(todayEntries([morning, evening, gymDay], all, TODAY, NONE).map((e) => [e.routine.name, e.steps, e.minutes])).toEqual([['Morning', 3, 25], ['Gym day', 2, 45]]);
  });
  it('counts what is left: a step logged already, as done, the minimum or skipped, is not counted again', () => {
    const [entry] = todayEntries([morning], all, TODAY, logged({ stretch: 'min' }));
    expect([entry.steps, entry.minutes]).toEqual([2, 20]);
    expect(todayEntries([morning], all, TODAY, logged({ water: 'done', stretch: 'done', read: 'skip' }))).toEqual([]);
  });
  it('is nothing with no routine, with nothing due today, or with every activity archived', () => {
    expect(todayEntries([], all, TODAY, NONE)).toEqual([]);
    expect(todayEntries([evening], all, TODAY, NONE)).toEqual([]);
    expect(todayEntries([morning], all.map((a) => ({ ...a, archived: true })), TODAY, NONE)).toEqual([]);
  });
});

describe("a step's timer", () => {
  const T0 = Date.UTC(2026, 11, 2, 7, 0, 0);
  it('counts from clock times: an hour in the background is an hour, with no tick in between', () => {
    const running = startTimer(NO_TIMER, T0, 90);
    expect(ranMs(running, T0 + 61 * MIN, 90)).toBe(61 * MIN);
    expect(leftMs(running, T0 + 61 * MIN, 90)).toBe(29 * MIN);
    expect(isRunning(running, T0 + 61 * MIN, 90)).toBe(true);
  });
  it('keeps the time it ran through a pause, and goes on from there', () => {
    const paused = pauseTimer(startTimer(NO_TIMER, T0, 10), T0 + 4 * MIN, 10);
    expect(paused).toEqual({ ranMs: 4 * MIN, since: null });
    expect(isRunning(paused, T0 + 30 * MIN, 10)).toBe(false);
    expect(ranMs(paused, T0 + 30 * MIN, 10)).toBe(4 * MIN); // paused time does not count
    const again = startTimer(paused, T0 + 30 * MIN, 10);
    expect(leftMs(again, T0 + 32 * MIN, 10)).toBe(4 * MIN);
  });
  it('stops at its end, however late the app comes back, and does not start again', () => {
    const running = startTimer(NO_TIMER, T0, 5);
    expect(ranMs(running, T0 + 3 * 60 * MIN, 5)).toBe(5 * MIN);
    expect(leftMs(running, T0 + 3 * 60 * MIN, 5)).toBe(0);
    expect(isRunning(running, T0 + 3 * 60 * MIN, 5)).toBe(false);
    const ended = pauseTimer(running, T0 + 3 * 60 * MIN, 5);
    expect(startTimer(ended, T0 + 4 * 60 * MIN, 5)).toBe(ended);
  });
  it('is not started twice, and a clock set back never runs it backwards', () => {
    const running = startTimer(NO_TIMER, T0, 5);
    expect(startTimer(running, T0 + MIN, 5)).toBe(running);
    expect(ranMs(running, T0 - 10 * MIN, 5)).toBe(0);
  });
  it('reads as minutes and seconds, a second begun counting whole, and 0:00 only at its end', () => {
    expect([10 * MIN, 10 * MIN - 1, 9 * MIN + 5000, 1000, 1, 0, -500].map(clock)).toEqual(['10:00', '10:00', '9:05', '0:01', '0:01', '0:00', '0:00']);
    expect(clock(62 * MIN + 30_000)).toBe('1:02:30');
    expect(clock(STEP_MINUTES_MAX * MIN)).toBe('3:00:00');
  });
});

describe('what "Done" logs on a step', () => {
  const T0 = 1_000_000;
  const ran = (ms: number) => pauseTimer(startTimer(NO_TIMER, T0, 30), T0 + ms, 30);
  it('for an activity logged in minutes, the minutes its timer ran, rounded, and at least 1', () => {
    expect(timedValue(stretch, ran(12 * MIN + 20_000), T0, 30)).toBe(12);
    expect(timedValue(stretch, ran(12 * MIN + 40_000), T0, 30)).toBe(13);
    expect(timedValue(stretch, ran(8_000), T0, 30)).toBe(1);
    expect(timedValue(stretch, ran(45 * MIN), T0, 30)).toBe(30); // the timer stopped at its 30 minutes
  });
  it('counts a timer still running up to now', () => {
    expect(timedValue(stretch, startTimer(NO_TIMER, T0, 30), T0 + 7 * MIN, 30)).toBe(7);
  });
  it('no value when no timer ran: a step with no timer, or one never started', () => {
    expect(timedValue(stretch, undefined, T0, null)).toBeNull();
    expect(timedValue(stretch, undefined, T0, 30)).toBeNull();
    expect(timedValue(stretch, NO_TIMER, T0, 30)).toBeNull();
  });
  it('no value for an activity logged as an amount or as a check, whatever its timer ran', () => {
    expect(timedValue(read, ran(20 * MIN), T0, 30)).toBeNull();
    expect(timedValue(water, ran(20 * MIN), T0, 30)).toBeNull();
  });
});

describe('a run', () => {
  const steps = (states: Record<string, LogState> = {}) => runSteps(morning, all, TODAY, logged(states));
  const T0 = 5_000_000;
  it('starts at the first step still to do, and at its end when none is', () => {
    expect(startRun(steps())).toEqual({ stepIds: ['water', 'stretch', 'read'], at: 0, timers: {} });
    expect(startRun(steps({ water: 'done', stretch: 'skip' })).at).toBe(2);
    const over = startRun(steps({ water: 'done', stretch: 'done', read: 'min' }));
    expect([over.at, runOver(over), currentStep(over)]).toEqual([3, true, null]);
    expect(runOver(startRun([]))).toBe(true);
  });
  it('goes on step by step to its end, and back from there', () => {
    let run = startRun(steps());
    expect(currentStep(run)).toBe('water');
    run = goOn(run, T0, null);
    run = goOn(run, T0, 5);
    expect(currentStep(run)).toBe('read');
    run = goOn(run, T0, 20);
    expect(runOver(run)).toBe(true);
    expect(goOn(run, T0, null)).toBe(run);
    run = goBack(run, T0, null);
    expect(currentStep(run)).toBe('read');
    run = goBack(goBack(run, T0, 20), T0, 5);
    expect(currentStep(run)).toBe('water');
    expect(goBack(run, T0, null)).toBe(run);
  });
  it('takes a tap that comes right after the step changed as the end of the tap that changed it', () => {
    // The step a run opened on: no tap changed it.
    expect(tooSoon(null, T0)).toBe(false);
    expect([0, 1, STEP_SETTLE_MS - 1].map((ms) => tooSoon(T0, T0 + ms))).toEqual([true, true, true]);
    expect([STEP_SETTLE_MS, 1000].map((ms) => tooSoon(T0, T0 + ms))).toEqual([false, false]);
    // Long enough for a double tap, short enough that going through steps one tap after another is never held up.
    expect(STEP_SETTLE_MS).toBeGreaterThanOrEqual(250);
    expect(STEP_SETTLE_MS).toBeLessThanOrEqual(400);
    // A clock set back while the step is on screen does not refuse taps until it catches up.
    expect(tooSoon(T0, T0 - 60 * MIN)).toBe(false);
  });
  it("starts and pauses the timer of the step on screen, and pauses it when the step is left", () => {
    let run = goOn(startRun(steps()), T0, null); // on Stretch, 5 min
    run = toggleTimer(run, T0, 5);
    expect(isRunning(run.timers.stretch, T0 + MIN, 5)).toBe(true);
    run = toggleTimer(run, T0 + 2 * MIN, 5);
    expect(run.timers.stretch).toEqual({ ranMs: 2 * MIN, since: null });
    run = toggleTimer(run, T0 + 10 * MIN, 5);
    const left = goOn(run, T0 + 11 * MIN, 5);
    expect(left.timers.stretch).toEqual({ ranMs: 3 * MIN, since: null });
    expect(currentStep(left)).toBe('read');
    const back = goBack(toggleTimer(left, T0 + 12 * MIN, 20), T0 + 13 * MIN, 20);
    expect(back.timers).toEqual({ stretch: { ranMs: 3 * MIN, since: null }, read: { ranMs: MIN, since: null } });
  });
  it('has no timer to start on a step without one, or at its end', () => {
    const run = startRun(steps());
    expect(toggleTimer(run, T0, null)).toBe(run);
    const over = goOn(goOn(goOn(run, T0, null), T0, 5), T0, 20);
    expect(toggleTimer(over, T0, 5)).toBe(over);
  });
  it('leaves a timer that reached its end as it is', () => {
    let run = goOn(startRun(steps()), T0, null);
    run = toggleTimer(run, T0, 5);
    expect(toggleTimer(run, T0 + 9 * MIN, 5)).toBe(run);
    expect(timedValue(stretch, run.timers.stretch, T0 + 9 * MIN, 5)).toBe(5);
  });
});
