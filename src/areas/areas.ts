/**
 * Areas of life (TR-169): an optional word on each activity, from a fixed list, to keep a long list in order. Today,
 * Month and Stats show one area at a time once two are in use, and the advanced stats compare them. It changes nothing
 * about when an activity is due.
 *
 * Pure TypeScript. The words are in the dictionaries (`areas.<id>`), so a label reads in the app's language.
 */
import { aggregate, type Activity, type Consistency } from '../engine';

export const AREAS = ['health', 'mind', 'home', 'work', 'people', 'fun'] as const;
export type Area = (typeof AREAS)[number];

export const isArea = (v: unknown): v is Area => (AREAS as readonly unknown[]).includes(v);

/** An activity's area, or null for none or for one this build does not know. */
export const areaOf = (a: Pick<Activity, 'area'>): Area | null => (isArea(a.area) ? a.area : null);

/** The areas with an activity that is not archived, in the list's own order. */
export function areasInUse(activities: readonly Activity[]): Area[] {
  const used = new Set(activities.filter((a) => !a.archived).map(areaOf));
  return AREAS.filter((area) => used.has(area));
}

/** The areas to choose from over a list: none until two are in use, since one alone sorts nothing out. */
export function areaChoices(activities: readonly Activity[]): Area[] {
  const used = areasInUse(activities);
  return used.length >= 2 ? used : [];
}

/** The area a list is showing: the one picked, as long as it is still there to pick, or null for every activity. */
export function shownArea(picked: Area | null, activities: readonly Activity[]): Area | null {
  return picked && areaChoices(activities).includes(picked) ? picked : null;
}

/** The activities of `area`, or the same list when none is picked. */
export function inArea<T extends Pick<Activity, 'area'>>(activities: T[], area: Area | null): T[] {
  return area ? activities.filter((a) => areaOf(a) === area) : activities;
}

export interface ComparedArea {
  /** Null for the activities with no area, which come last. */
  area: Area | null;
  activities: number;
  consistency: Consistency;
}

/**
 * The areas side by side, from the activities' own numbers: hits over due days, summed over each area's activities as
 * the month's number sums every activity. The highest first, those with nothing due yet after them, and the activities
 * with no area last. Empty until two areas are in use.
 */
export function compareAreas(rows: readonly { activity: Activity; consistency: Consistency }[]): ComparedArea[] {
  if (!areaChoices(rows.map((r) => r.activity)).length) return [];
  const of = (area: Area | null): ComparedArea => {
    const own = rows.filter((r) => areaOf(r.activity) === area);
    return { area, activities: own.length, consistency: aggregate(own.map((r) => r.consistency)) };
  };
  const named = AREAS.map(of).filter((x) => x.activities).sort((a, b) => (b.consistency.pct ?? -1) - (a.consistency.pct ?? -1));
  const none = of(null);
  return none.activities ? [...named, none] : named;
}
