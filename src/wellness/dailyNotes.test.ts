import { describe, expect, it } from 'vitest';
import { changeNote, isDailyNote, isMood, isSleepHours, mergeNotes, monthNotes, MOODS, SLEEP_OPTIONS, tapped, type DailyNote } from './dailyNotes';

describe("what a day's mood and sleep can be (TR-95)", () => {
  it('offers five faces and the hours of sleep from 4 to 10, in half hours', () => {
    expect(MOODS).toEqual([1, 2, 3, 4, 5]);
    expect(SLEEP_OPTIONS).toEqual([4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);
  });
  it('takes only what it offers', () => {
    expect([0, 1, 5, 6, 2.5, '3', null].map(isMood)).toEqual([false, true, true, false, false, false, false]);
    expect([3.5, 4, 7.5, 10, 10.5, 7.25, '8', null].map(isSleepHours)).toEqual([false, true, true, true, false, false, false, false]);
    expect(isDailyNote({ date: '2026-08-03', mood: 4, sleepHours: null })).toBe(true);
    expect(isDailyNote({ date: '2026-08-03', sleepHours: 6.5 })).toBe(true);
    expect(isDailyNote({ date: '2026-08-03', mood: null, sleepHours: null })).toBe(false); // a day with neither is no note
    expect(isDailyNote({ date: '2026-13-01', mood: 4 })).toBe(false);
  });
});

describe('one tap (TR-95)', () => {
  const day = '2026-08-27';

  it('logs the option tapped, and a second tap on the chosen one clears it', () => {
    expect(tapped(null, 4)).toBe(4);
    expect(tapped(3, 4)).toBe(4);
    expect(tapped(4, 4)).toBeNull();
    expect(tapped(7.5, 7.5)).toBeNull();
  });
  it('changes the mood or the hours of sleep and keeps the other', () => {
    const mood = changeNote(null, day, { mood: 4 });
    expect(mood).toEqual({ date: day, mood: 4, sleepHours: null });
    const both = changeNote(mood, day, { sleepHours: 7.5 });
    expect(both).toEqual({ date: day, mood: 4, sleepHours: 7.5 });
    expect(changeNote(both, day, { mood: null })).toEqual({ date: day, mood: null, sleepHours: 7.5 });
    expect(changeNote(both, day, {})).toEqual(both);
    expect(mood).toEqual({ date: day, mood: 4, sleepHours: null }); // a new note each time, never a change in place
  });
  it('leaves no note on a day with neither', () => {
    expect(changeNote({ date: day, mood: 4, sleepHours: null }, day, { mood: null })).toBeNull();
    expect(changeNote(undefined, day, { sleepHours: null })).toBeNull();
    expect(changeNote({ date: day, mood: 2, sleepHours: 6 }, day, { mood: null, sleepHours: null })).toBeNull();
  });
});

describe("a backup's days merged into the phone's (TR-95)", () => {
  const here: Record<string, DailyNote> = {
    '2026-08-01': { date: '2026-08-01', mood: 2, sleepHours: 6 },
    '2026-08-02': { date: '2026-08-02', mood: 5, sleepHours: null },
  };

  it('takes each value the backup has and keeps one only the phone has', () => {
    const { notes, written } = mergeNotes(here, [{ date: '2026-08-01', mood: 4, sleepHours: null }, { date: '2026-08-02', mood: null, sleepHours: 7 }, { date: '2026-08-03', mood: 3, sleepHours: 8 }]);
    expect(notes).toEqual({
      '2026-08-01': { date: '2026-08-01', mood: 4, sleepHours: 6 },
      '2026-08-02': { date: '2026-08-02', mood: 5, sleepHours: 7 },
      '2026-08-03': { date: '2026-08-03', mood: 3, sleepHours: 8 },
    });
    expect(written).toEqual(Object.values(notes));
    expect(here['2026-08-01']).toEqual({ date: '2026-08-01', mood: 2, sleepHours: 6 }); // the phone's own object is left as it was
  });
  it('writes only the days the backup touched, each once', () => {
    const { notes, written } = mergeNotes(here, [{ date: '2026-08-02', mood: 1, sleepHours: null }, { date: '2026-08-02', mood: null, sleepHours: 9 }]);
    expect(written).toEqual([{ date: '2026-08-02', mood: 1, sleepHours: 9 }]);
    expect(notes['2026-08-01']).toBe(here['2026-08-01']);
  });
  it('onto nothing, as a Replace, is the backup as it is', () => {
    const incoming: DailyNote[] = [{ date: '2026-08-03', mood: null, sleepHours: 8 }];
    expect(mergeNotes({}, incoming)).toEqual({ notes: { '2026-08-03': incoming[0] }, written: incoming });
    expect(mergeNotes(here, [])).toEqual({ notes: here, written: [] });
  });
});

describe('the days of Month\'s "Mood and sleep" row (TR-95)', () => {
  const today = '2026-08-27';
  const notes: Record<string, DailyNote> = {
    '2026-08-03': { date: '2026-08-03', mood: 4, sleepHours: null },
    '2026-08-26': { date: '2026-08-26', mood: null, sleepHours: 6.5 },
    '2026-08-27': { date: '2026-08-27', mood: 5, sleepHours: 8 },
    '2026-07-31': { date: '2026-07-31', mood: 1, sleepHours: 4 },
  };

  it('has one per day of the month, marked when the day has a mood or hours of sleep', () => {
    const days = monthNotes(notes, 2026, 8, today);
    expect(days).toHaveLength(31);
    expect(days.map((d) => d.day)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(days.filter((d) => d.marked).map((d) => d.day)).toEqual([3, 26, 27]);
    expect(days[2]).toEqual({ date: '2026-08-03', day: 3, mood: 4, sleepHours: null, marked: true, editable: true, isToday: false });
    expect(days[25]).toMatchObject({ mood: null, sleepHours: 6.5, marked: true });
    expect(days[0]).toMatchObject({ date: '2026-08-01', mood: null, sleepHours: null, marked: false });
  });
  it('lets today and the days before it be edited, never a day to come', () => {
    const days = monthNotes(notes, 2026, 8, today);
    expect(days.filter((d) => d.editable).map((d) => d.day)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(days.filter((d) => d.isToday).map((d) => d.day)).toEqual([27]);
    expect(monthNotes(notes, 2026, 9, today).some((d) => d.editable)).toBe(false);
    expect(monthNotes(notes, 2026, 7, today).every((d) => d.editable)).toBe(true);
    expect(monthNotes(notes, 2026, 2, today)).toHaveLength(28);
  });
});
