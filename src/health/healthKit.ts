/** Apple Health (TR-101), read only, through @kingstinct/react-native-healthkit. */
import type { HealthMetric } from '../engine';
import { longestWorkout, minutesCovered, spanOf } from './health';
import type { HealthStore } from './store';

/** The calls this adapter makes. */
export type HealthKitLibrary = Pick<
  typeof import('@kingstinct/react-native-healthkit'),
  'isHealthDataAvailable' | 'getRequestStatusForAuthorization' | 'requestAuthorization' | 'queryStatisticsForQuantity' | 'queryWorkoutSamples' | 'queryCategorySamples'
>;

const STEPS = 'HKQuantityTypeIdentifierStepCount';
const WORKOUT = 'HKWorkoutTypeIdentifier';
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const TYPE = { steps: STEPS, workout: WORKOUT, sleep: SLEEP } as const satisfies Record<HealthMetric, string>;

/** AuthorizationRequestStatus.unnecessary: the system has asked already. */
const ASKED = 2;
/** HKCategoryValueSleepAnalysis: asleep, core, deep and REM. In bed (0) and awake (2) are not sleep. */
const ASLEEP: readonly number[] = [1, 3, 4, 5];
/** The library's "every sample". */
const ALL = 0;

export function healthKitStore(kit: HealthKitLibrary): HealthStore {
  return {
    async status(metric) {
      if (!kit.isHealthDataAvailable()) return 'unavailable';
      return (await kit.getRequestStatusForAuthorization({ toRead: [TYPE[metric]] })) === ASKED ? 'ready' : 'ask';
    },
    async request(metric) {
      await kit.requestAuthorization({ toRead: [TYPE[metric]] });
    },
    async read(day) {
      const span = spanOf(day);
      const date = { startDate: span.from, endDate: span.to };
      if (day.metric === 'steps') {
        // HealthKit's own sum, which counts once what the watch and the phone both walked.
        const { sumQuantity } = await kit.queryStatisticsForQuantity(STEPS, ['cumulativeSum'], { unit: 'count', filter: { date: { ...date, strictStartDate: true } } });
        return Math.round(sumQuantity?.quantity ?? 0);
      }
      if (day.metric === 'workout') {
        const workouts = await kit.queryWorkoutSamples({ limit: ALL, filter: { date } });
        // `duration` leaves out the time a workout was paused. Its unit is seconds.
        return longestWorkout(workouts.map((w) => ({ from: w.startDate, minutes: w.duration.quantity / 60 })), span);
      }
      const samples = await kit.queryCategorySamples(SLEEP, { limit: ALL, filter: { date } });
      return minutesCovered(samples.filter((s) => ASLEEP.includes(s.value)).map((s) => ({ from: s.startDate, to: s.endDate })), span);
    },
  };
}
