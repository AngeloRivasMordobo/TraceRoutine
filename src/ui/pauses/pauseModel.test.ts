/** Pauses in words, and the form's choices (TR-167). */
import { describe, expect, it } from 'vitest';
import type { Activity } from '../../engine';
import { LANGS, t } from '../../i18n';
import { pauseDates, pauseNames, pauseOf, pauseUntil, pausesByTime, UNTILS } from './pauseModel';

const a = (id: string, over: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'run', color: 'sky', record: 'check', start: '2026-08-01', end: null, archived: false, freq: { type: 'daily' }, ...over });

describe('the pause a form describes (TR-167)', () => {
  it('lasts a week, two, until a day picked or until resumed, its first day counted', () => {
    expect(UNTILS.map((u) => pauseOf('2026-08-27', u, '2026-08-30').to)).toEqual(['2026-09-02', '2026-09-09', '2026-08-30', null]);
    expect(pauseOf('2026-08-27', 'pick', '2026-08-01')).toEqual({ from: '2026-08-27', to: '2026-08-27' }); // the first day moved past the last
    for (const lang of LANGS) for (const u of UNTILS) expect(t(`pauses.${u}`, undefined, lang)).not.toContain('pauses.');
  });
});
describe('a pause in words (TR-167)', () => {
  it('says its dates', () => {
    expect([{ from: '2026-08-03', to: '2026-08-10' }, { from: '2026-08-03', to: '2026-08-03' }, { from: '2026-08-03', to: null }].map((p) => [pauseDates(p, 'es'), pauseDates(p, 'en')])).toEqual([
      ['del 3 ago al 10 ago', 'Aug 3 to Aug 10'], ['el 3 ago', 'Aug 3'], ['desde el 3 ago', 'from Aug 3'],
    ]);
    expect([pauseUntil({ from: '2026-08-03', to: '2026-08-10' }, 'es'), pauseUntil({ from: '2026-08-03', to: null }, 'es')]).toEqual(['hasta el 10 ago', 'hasta que reanudes']);
  });
  it('says whose it is: all of them, their names, or the first three and how many more', () => {
    const five = ['Gym', 'Read', 'Walk', 'Paint', 'Sleep'].map((n) => a(n));
    expect(pauseNames(five, 5, 'es')).toBe('Todas');
    expect(pauseNames(five.slice(0, 2), 5, 'es')).toBe('Gym, Read');
    expect(pauseNames(five, 6, 'es')).toBe('Gym, Read, Walk y 2 más');
    expect(pauseNames([five[0]], 1, 'en')).toBe('Gym'); // "All" says nothing with one activity
  });
});
describe('the pauses by when they are (TR-167)', () => {
  it('lists those on now, to come and over, and none of an archived activity', () => {
    const list = [a('gym', { pauses: [{ from: '2026-08-01', to: '2026-08-05' }, { from: '2026-08-20', to: null }] }), a('read', { pauses: [{ from: '2026-09-20', to: '2026-09-21' }] }), a('old', { archived: true, pauses: [{ from: '2026-08-20', to: null }] }), a('walk', { pauses: [{ from: '2026-09-01', to: null }] })];
    const { now, next, past } = pausesByTime(list, '2026-08-27');
    expect(now.map((g) => g.activities.map((x) => x.id))).toEqual([['gym']]);
    expect(next.map((g) => g.pause.from)).toEqual(['2026-09-01', '2026-09-20']);
    expect(past.map((g) => g.pause.from)).toEqual(['2026-08-01']);
  });
});
