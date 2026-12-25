/**
 * Where each metric stands with the phone's health store, for the editor's health section (TR-101): asked when the user
 * picks it, and read again as the app comes back (Health Connect's own screen can give or take a permission).
 */
import { useSyncExternalStore } from 'react';
import type { HealthMetric } from '../engine';
import { loadHealthStore } from './native';
import type { HealthStatus, HealthStore } from './store';

type Statuses = Partial<Record<HealthMetric, HealthStatus>>;
let statuses: Statuses = {};
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function setHealthStatus(metric: HealthMetric, status: HealthStatus): void {
  if (statuses[metric] === status) return;
  statuses = { ...statuses, [metric]: status };
  listeners.forEach((l) => l());
}

/** A metric's status, or undefined until it has been read. */
export function useHealthStatus(metric: HealthMetric | undefined): HealthStatus | undefined {
  const read = () => (metric ? statuses[metric] : undefined);
  return useSyncExternalStore(subscribe, read, read);
}

type Load = () => Promise<HealthStore | null>;

/** Reads a metric's status without asking the user anything. With no library to ask, there is no health store here. */
export async function refreshHealth(metric: HealthMetric, load: Load = loadHealthStore): Promise<void> {
  try {
    setHealthStatus(metric, (await (await load())?.status(metric)) ?? 'unavailable');
  } catch {
    setHealthStatus(metric, 'unavailable');
  }
}

/** Asks the user for a metric with the system's own question, unless it already has its answer. */
export async function askHealth(metric: HealthMetric, load: Load = loadHealthStore): Promise<void> {
  try {
    const store = await load();
    if ((await store?.status(metric)) === 'ask') await store?.request(metric);
  } catch {
    // The status read next says what is left to do.
  }
  await refreshHealth(metric, load);
}

/** Android: opens Health Connect's own screen. */
export async function openHealthSettings(load: Load = loadHealthStore): Promise<void> {
  await load().then((store) => store?.openSettings?.()).catch(() => {});
}
