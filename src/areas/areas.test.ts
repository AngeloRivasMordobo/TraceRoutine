/** Areas of life (TR-169): what there is to choose from, what is shown, and the areas side by side. */
import { describe, expect, it } from 'vitest';
import { activitiesCsv, parseBackup, toBackup } from '../data/backup';
import type { Activity, Consistency } from '../engine';
import { LANGS, t } from '../i18n';
import { AREAS, areaChoices, areaOf, areasInUse, compareAreas, inArea, shownArea, type Area } from './areas';

const a = (id: string, area?: string, over: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'run', color: 'sky', record: 'check', start: '2026-08-01', end: null, archived: false, ...(area ? { area } : {}), freq: { type: 'daily' }, ...over });
const c = (hits: number, expected: number): Consistency => ({ hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null });

describe('areas of life (TR-169)', () => {
  it('has a word for each in both languages', () => {
    for (const lang of LANGS) for (const area of [...AREAS, 'none', 'all']) expect(t(`areas.${area}`, undefined, lang)).not.toContain('areas.');
  });
  it('offers the ones in use, in the list\'s order, and none until there are two', () => {
    expect(areaChoices([a('gym', 'health'), a('read')])).toEqual([]);
    expect(areaChoices([a('mail', 'work'), a('gym', 'health'), a('run', 'health')])).toEqual(['health', 'work']);
    expect(areasInUse([a('old', 'home', { archived: true }), a('gym', 'health')])).toEqual(['health']); // not an archived one's
    expect(areaOf(a('x', 'garden'))).toBeNull(); // one a later build may have
  });
  it('shows everything again when the area picked is no longer there to pick', () => {
    const both = [a('gym', 'health'), a('mail', 'work')];
    expect([shownArea('work', both), shownArea('home', both), shownArea('work', [a('mail', 'work')]), shownArea(null, both)]).toEqual(['work', null, null, null]);
    expect(inArea(both, 'work').map((x) => x.id)).toEqual(['mail']);
    expect(inArea(both, null)).toBe(both); // the same list, so nothing is worked out again
  });
  it('compares them by days done over days due, the highest first and no area last', () => {
    const rows = [
      { activity: a('gym', 'health'), consistency: c(10, 20) }, { activity: a('walk', 'health'), consistency: c(8, 10) },
      { activity: a('mail', 'work'), consistency: c(9, 10) }, { activity: a('new', 'mind'), consistency: c(0, 0) }, { activity: a('read'), consistency: c(10, 10) },
    ];
    expect(compareAreas(rows).map((x) => [x.area, x.activities, x.consistency.pct])).toEqual([['work', 1, 90], ['health', 2, 60], ['mind', 1, null], [null, 1, 100]]);
    expect(compareAreas(rows.slice(0, 2))).toEqual([]); // one area alone is no comparison
  });
  it('goes in a backup and in the CSV, and a file with an area the app does not have still goes in', () => {
    const gym = a('gym', 'health');
    const back = parseBackup(toBackup([gym, a('read')], [], {}));
    expect(back.ok && back.backup.activities).toEqual([gym, a('read')]);
    const odd = parseBackup(toBackup([a('gym', 'garden')], [], {}));
    expect(odd.ok && odd.backup.activities).toEqual([a('gym')]);
    const words = (x: Activity) => { const area = areaOf(x); return area ? t(`areas.${area as Area}`, undefined, 'es') : ''; };
    expect(activitiesCsv([gym, a('read')], () => 'Cada día', words).split('\r\n')).toEqual([expect.stringMatching(/,archived,area$/), expect.stringMatching(/,0,Salud$/), expect.stringMatching(/,0,$/), '']);
  });
});
