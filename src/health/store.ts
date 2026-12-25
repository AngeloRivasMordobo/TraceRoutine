/**
 * What the app needs of a phone's health store (TR-101): HealthKit on iOS, Health Connect on Android. Each adapter takes
 * its library as an argument, so the tests hand it a stand-in, and src/health/native.* loads the real one.
 */
import type { HealthMetric } from '../engine';
import type { HealthDay } from './health';

/**
 * - `unavailable`: this phone has no health store.
 * - `install`: Android, where Health Connect is missing or too old.
 * - `ask`: the system has not asked the user about this metric yet or, on Android, they said no.
 * - `ready`: it can be read. On iOS it only means the user was asked: the system never tells an app they said no.
 */
export type HealthStatus = 'unavailable' | 'install' | 'ask' | 'ready';

export interface HealthStore {
  /** Asks for nothing. */
  status(metric: HealthMetric): Promise<HealthStatus>;
  /** Shows the system's own question, for this metric alone and to read it alone. */
  request(metric: HealthMetric): Promise<void>;
  /** Steps, minutes of the longest workout, or minutes asleep. Only once `ready`. */
  read(day: HealthDay): Promise<number>;
  /** Android: Health Connect's own screen, where a permission refused twice is given. */
  openSettings?(): void;
}
