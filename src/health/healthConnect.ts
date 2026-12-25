/** Health Connect (TR-101), read only, through react-native-health-connect. */
import type { HealthMetric } from '../engine';
import { longestWorkout, minutesCovered, spanOf, type Span } from './health';
import type { HealthStore } from './store';

/** The calls this adapter makes. */
export type HealthConnectLibrary = Pick<
  typeof import('react-native-health-connect'),
  'getSdkStatus' | 'initialize' | 'getGrantedPermissions' | 'requestPermission' | 'aggregateRecord' | 'readRecords' | 'openHealthConnectSettings'
>;

const RECORD = { steps: 'Steps', workout: 'ExerciseSession', sleep: 'SleepSession' } as const satisfies Record<HealthMetric, string>;
/** SdkAvailabilityStatus. 2 is both "not installed" and "needs an update". */
const UPDATE_REQUIRED = 2;
const AVAILABLE = 3;
/** SleepStageType: asleep, light, deep and REM. Awake, out of bed and unknown are not sleep. */
const ASLEEP: readonly number[] = [2, 4, 5, 6];

const spanOfTimes = (t: { startTime: string; endTime: string }): Span => ({ from: new Date(t.startTime), to: new Date(t.endTime) });

export function healthConnectStore(connect: HealthConnectLibrary): HealthStore {
  /** Every record of a type in `span`: Health Connect hands them over a page at a time. */
  async function records<T extends 'ExerciseSession' | 'SleepSession'>(type: T, span: Span) {
    const timeRangeFilter = { operator: 'between', startTime: span.from.toISOString(), endTime: span.to.toISOString() } as const;
    const all = [];
    let pageToken: string | undefined;
    do {
      const page = await connect.readRecords(type, { timeRangeFilter, ...(pageToken ? { pageToken } : {}) });
      all.push(...page.records);
      pageToken = page.pageToken || undefined;
    } while (pageToken);
    return all;
  }
  return {
    async status(metric) {
      const sdk = await connect.getSdkStatus();
      if (sdk !== AVAILABLE) return sdk === UPDATE_REQUIRED ? 'install' : 'unavailable';
      await connect.initialize();
      const granted = await connect.getGrantedPermissions();
      return granted.some((p) => p.recordType === RECORD[metric] && p.accessType === 'read') ? 'ready' : 'ask';
    },
    async request(metric) {
      await connect.initialize();
      await connect.requestPermission([{ accessType: 'read', recordType: RECORD[metric] }]);
    },
    async read(day) {
      const span = spanOf(day);
      if (day.metric === 'steps') {
        // Health Connect's own sum, which counts once what the watch and the phone both walked.
        const { COUNT_TOTAL } = await connect.aggregateRecord({
          recordType: 'Steps',
          timeRangeFilter: { operator: 'between', startTime: span.from.toISOString(), endTime: span.to.toISOString() },
        });
        return Math.round(COUNT_TOTAL ?? 0);
      }
      if (day.metric === 'workout') {
        const sessions = (await records('ExerciseSession', span)).map(spanOfTimes);
        return longestWorkout(sessions.map(({ from, to }) => ({ from, minutes: (to.getTime() - from.getTime()) / 60_000 })), span);
      }
      const nights = await records('SleepSession', span);
      // A session written with no stages is sleep from end to end; with them, only the stages asleep are.
      return minutesCovered(nights.flatMap((n) => (n.stages?.length ? n.stages.filter((s) => ASLEEP.includes(s.stage)).map(spanOfTimes) : [spanOfTimes(n)])), span);
    },
    openSettings: () => connect.openHealthConnectSettings(),
  };
}
