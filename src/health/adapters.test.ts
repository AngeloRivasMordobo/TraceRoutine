/**
 * The two adapters against stand-ins for their libraries (TR-101): what each asks for, how it reads the answers, and
 * that nothing is ever asked to be written.
 */
import { describe, expect, it, vi } from 'vitest';
import { spanOf } from './health';
import { healthConnectStore, type HealthConnectLibrary } from './healthConnect';
import { healthKitStore, type HealthKitLibrary } from './healthKit';

const TODAY = '2026-12-16';
const at = (h: number, min = 0, day = 16) => new Date(2026, 11, day, h, min);
const iso = (from: Date, to: Date) => ({ startTime: from.toISOString(), endTime: to.toISOString() });

describe('Apple Health (TR-101)', () => {
  const kit = (over: Record<string, unknown> = {}) => {
    const fake = {
      isHealthDataAvailable: vi.fn(() => true),
      getRequestStatusForAuthorization: vi.fn(async () => 1),
      requestAuthorization: vi.fn(async () => true),
      queryStatisticsForQuantity: vi.fn(async () => ({ sources: [], sumQuantity: { unit: 'count', quantity: 8123.6 } })),
      queryWorkoutSamples: vi.fn(async () => [] as unknown[]),
      queryCategorySamples: vi.fn(async () => [] as unknown[]),
      ...over,
    };
    return { fake, store: healthKitStore(fake as unknown as HealthKitLibrary) };
  };
  it('is ready once the system has asked, which is all iOS tells, and not there where HealthKit is not', async () => {
    for (const [asked, status] of [[0, 'ask'], [1, 'ask'], [2, 'ready']] as const) expect(await kit({ getRequestStatusForAuthorization: async () => asked }).store.status('steps')).toBe(status);
    const none = kit({ isHealthDataAvailable: () => false });
    expect(await none.store.status('steps')).toBe('unavailable');
    expect(none.fake.getRequestStatusForAuthorization).not.toHaveBeenCalled();
  });
  it('asks for the metric linked alone, and only to read it', async () => {
    const { fake, store } = kit();
    for (const [metric, type] of [['steps', 'HKQuantityTypeIdentifierStepCount'], ['workout', 'HKWorkoutTypeIdentifier'], ['sleep', 'HKCategoryTypeIdentifierSleepAnalysis']] as const) {
      await store.request(metric);
      expect(fake.requestAuthorization).toHaveBeenLastCalledWith({ toRead: [type] });
      await store.status(metric);
      expect(fake.getRequestStatusForAuthorization).toHaveBeenLastCalledWith({ toRead: [type] });
    }
  });
  it("reads the day's steps as HealthKit adds them up, and none as 0", async () => {
    const { fake, store } = kit();
    expect(await store.read({ metric: 'steps', date: TODAY })).toBe(8124);
    expect(fake.queryStatisticsForQuantity).toHaveBeenCalledWith('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], { unit: 'count', filter: { date: { startDate: at(0), endDate: at(0, 0, 17), strictStartDate: true } } });
    expect(await kit({ queryStatisticsForQuantity: async () => ({ sources: [] }) }).store.read({ metric: 'steps', date: TODAY })).toBe(0);
  });
  it('reads the longest workout in minutes, from the seconds HealthKit gives', async () => {
    const workout = (from: Date, seconds: number) => ({ startDate: from, duration: { unit: 's', quantity: seconds } });
    const { store } = kit({ queryWorkoutSamples: async () => [workout(at(7), 600), workout(at(18), 1500)] });
    expect(await store.read({ metric: 'workout', date: TODAY })).toBe(25);
  });
  it('reads the time asleep: not in bed, nor awake', async () => {
    const night = (value: number, from: Date, to: Date) => ({ value, startDate: from, endDate: to });
    const { store } = kit({ queryCategorySamples: async () => [night(0, at(22, 0, 15), at(8)), night(3, at(23, 0, 15), at(2)), night(2, at(2), at(3)), night(4, at(3), at(4)), night(5, at(4), at(5)), night(1, at(5), at(6))] });
    expect(await store.read({ metric: 'sleep', date: TODAY })).toBe(6 * 60);
  });
});

describe('Health Connect (TR-101)', () => {
  const connect = (over: Record<string, unknown> = {}) => {
    const fake = {
      getSdkStatus: vi.fn(async () => 3),
      initialize: vi.fn(async () => true),
      getGrantedPermissions: vi.fn(async () => [{ accessType: 'read', recordType: 'Steps' }]),
      requestPermission: vi.fn(async () => []),
      aggregateRecord: vi.fn(async () => ({ COUNT_TOTAL: 9001, dataOrigins: [] })),
      readRecords: vi.fn(async () => ({ records: [] as unknown[] })),
      openHealthConnectSettings: vi.fn(),
      ...over,
    };
    return { fake, store: healthConnectStore(fake as unknown as HealthConnectLibrary) };
  };
  it('says when it is not on the phone or needs an update, before touching its client', async () => {
    for (const [sdk, status] of [[1, 'unavailable'], [2, 'install']] as const) {
      const { fake, store } = connect({ getSdkStatus: async () => sdk });
      expect(await store.status('steps')).toBe(status);
      expect(fake.initialize).not.toHaveBeenCalled();
    }
  });
  it('is ready for the metric allowed, and only that one', async () => {
    const { store } = connect();
    expect([await store.status('steps'), await store.status('sleep'), await store.status('workout')]).toEqual(['ready', 'ask', 'ask']);
    expect(await connect({ getGrantedPermissions: async () => [{ accessType: 'write', recordType: 'Steps' }] }).store.status('steps')).toBe('ask');
  });
  it('asks for the metric linked alone, and only to read it', async () => {
    const { fake, store } = connect();
    for (const [metric, recordType] of [['steps', 'Steps'], ['workout', 'ExerciseSession'], ['sleep', 'SleepSession']] as const) {
      await store.request(metric);
      expect(fake.requestPermission).toHaveBeenLastCalledWith([{ accessType: 'read', recordType }]);
    }
    store.openSettings!();
    expect(fake.openHealthConnectSettings).toHaveBeenCalledOnce();
  });
  it("reads the day's steps as Health Connect adds them up, and none as 0", async () => {
    const { fake, store } = connect();
    expect(await store.read({ metric: 'steps', date: TODAY })).toBe(9001);
    const { from, to } = spanOf({ metric: 'steps', date: TODAY });
    expect(fake.aggregateRecord).toHaveBeenCalledWith({ recordType: 'Steps', timeRangeFilter: { operator: 'between', ...iso(from, to) } });
    expect(await connect({ aggregateRecord: async () => ({ dataOrigins: [] }) }).store.read({ metric: 'steps', date: TODAY })).toBe(0);
  });
  it('reads every page of workouts, and takes the longest', async () => {
    const pages: Record<string, unknown> = { first: { records: [iso(at(7), at(7, 10))], pageToken: 'second' }, second: { records: [iso(at(18), at(18, 25))], pageToken: '' } };
    const { fake, store } = connect({ readRecords: vi.fn(async (_type: string, options: { pageToken?: string }) => pages[options.pageToken ?? 'first']) });
    expect(await store.read({ metric: 'workout', date: TODAY })).toBe(25);
    expect(fake.readRecords).toHaveBeenCalledTimes(2);
  });
  it('reads the time asleep by its stages, and from end to end for a night written without them', async () => {
    const staged = { ...iso(at(23, 0, 15), at(6)), stages: [{ ...iso(at(23, 0, 15), at(2)), stage: 4 }, { ...iso(at(2), at(3)), stage: 1 }, { ...iso(at(3), at(5)), stage: 5 }, { ...iso(at(5), at(6)), stage: 6 }] };
    expect(await connect({ readRecords: async () => ({ records: [staged] }) }).store.read({ metric: 'sleep', date: TODAY })).toBe(6 * 60);
    expect(await connect({ readRecords: async () => ({ records: [{ ...iso(at(23, 0, 15), at(6)), stages: [] }] }) }).store.read({ metric: 'sleep', date: TODAY })).toBe(7 * 60);
  });
});
