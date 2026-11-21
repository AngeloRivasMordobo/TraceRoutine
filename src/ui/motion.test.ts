/**
 * Motion (TR-40): the system's Reduce Motion setting, asked once and followed, and the canvas's pop.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rn = vi.hoisted(() => ({
  asked: 0,
  /** Resolves the pending `isReduceMotionEnabled()`. */
  answer: (() => {}) as (on: boolean) => void,
  changes: [] as ((on: boolean) => void)[],
  timings: [] as Record<string, unknown>[],
  played: 0,
}));
vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: () => {
      rn.asked += 1;
      return new Promise<boolean>((resolve) => { rn.answer = resolve; });
    },
    addEventListener: (event: string, listener: (on: boolean) => void) => {
      if (event === 'reduceMotionChanged') rn.changes.push(listener);
      return { remove: () => {} };
    },
  },
  Animated: {
    timing: (_value: unknown, config: Record<string, unknown>) => { rn.timings.push(config); return config; },
    sequence: () => ({ start: () => { rn.played += 1; } }),
  },
  Easing: { bezier: (...points: number[]) => `bezier(${points.join(', ')})` },
}));

/** A fresh copy of the module: it keeps the one subscription the app makes. */
const load = async () => {
  vi.resetModules();
  return import('./motion');
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const systemSays = (on: boolean) => rn.changes.forEach((listener) => listener(on));

beforeEach(() => {
  rn.asked = 0;
  rn.changes = [];
  rn.timings = [];
  rn.played = 0;
});

describe('Reduce Motion', () => {
  it('asks the system nothing until a screen listens, then asks once and follows it', async () => {
    const { reduceMotionSetting } = await load();
    expect(rn.asked).toBe(0);
    let heard = 0;
    const stop = reduceMotionSetting.subscribe(() => { heard += 1; });
    reduceMotionSetting.subscribe(() => {});
    expect(rn.asked).toBe(1);
    expect(rn.changes).toHaveLength(1);
    expect(reduceMotionSetting.current()).toBe(false);

    rn.answer(true);
    await settle();
    expect(reduceMotionSetting.current()).toBe(true);
    expect(heard).toBe(1);

    systemSays(false);
    expect(reduceMotionSetting.current()).toBe(false);
    expect(heard).toBe(2);

    stop();
    systemSays(true);
    expect(reduceMotionSetting.current()).toBe(true);
    expect(heard).toBe(2);
  });
  it('keeps a change heard before the first answer', async () => {
    const { reduceMotionSetting } = await load();
    reduceMotionSetting.subscribe(() => {});
    systemSays(true);
    rn.answer(false);
    await settle();
    expect(reduceMotionSetting.current()).toBe(true);
  });
});

describe('pop', () => {
  it("plays the canvas's trPop: 0.8 to 1.08 in 150 ms, back to 1 in 100 ms, with CSS ease", async () => {
    const { pop } = await load();
    const scale = { setValue: vi.fn() };
    pop(scale as never);
    expect(scale.setValue).toHaveBeenCalledWith(0.8);
    const ease = 'bezier(0.25, 0.1, 0.25, 1)';
    expect(rn.timings).toEqual([
      { toValue: 1.08, duration: 150, easing: ease, useNativeDriver: true },
      { toValue: 1, duration: 100, easing: ease, useNativeDriver: true },
    ]);
    expect(rn.played).toBe(1);
  });
});
