/** The hour an activity is usually logged at, and when Today offers to move its reminder there (TR-171). */
import { describe, expect, it } from 'vitest';
import { addDays, type Activity } from '../engine';
import { declinedAt, ENOUGH, forgotten, hourOffer, KEPT, readHours, usualMinutes, withoutTime, withTime, type Hours } from './learnedHour';

const DAY = '2026-11-02';
const gym: Activity = { id: 'gym', name: 'Gym', icon: 'run', color: 'sky', record: 'check', start: '2026-10-01', end: null, archived: false, reminder: '08:00', freq: { type: 'daily' } };
const logged = (...times: string[]): Hours => times.reduce<Hours>((hours, time, i) => withTime(hours, 'gym', addDays(DAY, i), time), {});
const week = (time: string) => logged(...Array.from({ length: ENOUGH }, () => time));
const OFF = { morningSummary: false, morningTime: '08:00', routines: [] };

describe('the usual hour (TR-171)', () => {
  it('is the middle of the last times, with enough of them and most of them near it', () => {
    expect(usualMinutes(['19:00', '19:05', '19:10', '19:10', '19:15', '19:20'])).toBeNull(); // six say nothing yet
    expect(usualMinutes(['19:00', '19:05', '19:10', '19:10', '19:15', '19:20', '07:00'])).toBe(19 * 60 + 10); // one odd day
    expect(usualMinutes(['07:00', '09:00', '12:00', '15:00', '18:00', '20:00', '22:00'])).toBeNull(); // no usual hour
  });
  it('keeps the last days alone, the first time each was logged at, and lets one go that is emptied', () => {
    const hours = Array.from({ length: KEPT + 3 }).reduce<Hours>((h, _, i) => withTime(h, 'gym', addDays(DAY, i), '19:00'), {});
    expect(Object.keys(hours.gym.at)).toHaveLength(KEPT);
    expect(hours.gym.at[DAY]).toBeUndefined();
    const last = addDays(DAY, KEPT + 2);
    expect(withTime(hours, 'gym', last, '23:00')).toBe(hours);
    expect(withoutTime(hours, 'gym', last).gym.at[last]).toBeUndefined();
    expect(forgotten(hours, 'gym')).toEqual({});
  });
  it('comes back from its setting, and is nothing for text that is not one', () => {
    const hours = declinedAt(week('19:10'), 'gym', '19:00');
    expect(readHours(JSON.stringify(hours))).toEqual(hours);
    expect([readHours(undefined), readHours(''), readHours('[1]'), readHours('{"gym":null}')]).toEqual([{}, {}, {}, { gym: { at: {} } }]);
    expect(readHours('{"gym":{"at":{"2026-11-02":"late","2026-11-03":"19:10"},"declined":7}}')).toEqual({ gym: { at: { '2026-11-03': '19:10' } } });
  });
});

describe('the offer to move a reminder (TR-171)', () => {
  it('names the usual hour and the quarter of an hour at or before it', () => {
    expect(hourOffer([gym], week('19:10'), OFF)).toEqual({ activity: gym, usual: '19:10', from: '08:00', to: '19:00' });
    expect(hourOffer([gym], week('08:40'), OFF)).toBeNull(); // near enough
  });
  it('is none with no reminder, for an archived activity, or one a routine reminds of', () => {
    const none = (a: Partial<Activity>, opts = {}) => hourOffer([{ ...gym, ...a }], week('19:10'), { ...OFF, ...opts });
    expect([none({ reminder: null }), none({ archived: true })]).toEqual([null, null]);
    const routine = { id: 'am', name: 'Morning', activityIds: ['gym'] };
    expect(none({}, { routines: [{ ...routine, reminder: '07:30' }] })).toBeNull();
    expect(none({}, { routines: [routine] })).not.toBeNull();
  });
  it('measures from when the reminder really comes: at the summary for one set before it', () => {
    const summary = { ...OFF, morningSummary: true };
    expect(hourOffer([{ ...gym, reminder: '06:00' }], week('07:30'), summary)).toBeNull(); // both come at 08:00
    expect(hourOffer([{ ...gym, reminder: '21:00' }], week('07:30'), summary)?.to).toBe('08:00');
    expect(hourOffer([{ ...gym, reminder: '21:00' }], week('06:00'), summary)).toBeNull(); // 08:00 would be late too
  });
  it('stays away once turned down, until the usual hour is far from that one too', () => {
    const no = declinedAt(week('19:10'), 'gym', '19:00');
    expect(hourOffer([gym], no, OFF)).toBeNull();
    expect(hourOffer([gym], { gym: { ...week('21:00').gym, declined: '19:00' } }, OFF)?.to).toBe('21:00');
  });
});
