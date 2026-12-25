/**
 * The goal that links an activity to the phone's health store (TR-101), and the numbers the editor offers for each.
 * Pure: the database and a backup read links through `tidyHealthLink`, the editor through `METRICS`.
 */
import type { HealthLink, HealthMetric } from '../engine/types';

/** What each metric counts: steps, minutes of one workout, hours of sleep. `goal` is what the editor starts at. */
export const METRICS: Record<HealthMetric, { goal: number; min: number; max: number; step: number }> = {
  steps: { goal: 8000, min: 1000, max: 40000, step: 500 },
  workout: { goal: 20, min: 5, max: 240, step: 5 },
  sleep: { goal: 7, min: 3, max: 12, step: 0.5 },
};
export const HEALTH_METRICS = Object.keys(METRICS) as HealthMetric[];

/** The goal a metric starts with as it is chosen. */
export const newLink = (metric: HealthMetric): HealthLink => ({ metric, goal: METRICS[metric].goal });

/**
 * A link as an activity keeps it, from anything that claims to be one (a backup's field, a row of the database), or
 * null: a metric the app knows, and its goal brought into the range the editor offers. One that fits neither is no
 * link, and the activity stays as it is.
 */
export function tidyHealthLink(raw: unknown): HealthLink | null {
  if (!raw || typeof raw !== 'object') return null;
  const { metric, goal } = raw as Partial<Record<keyof HealthLink, unknown>>;
  const known = HEALTH_METRICS.find((m) => m === metric);
  if (!known || typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0) return null;
  const { min, max } = METRICS[known];
  return { metric: known, goal: Math.min(max, Math.max(min, goal)) };
}
