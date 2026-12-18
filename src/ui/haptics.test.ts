/**
 * The app's haptics (TR-40): one feel per moment, never an error on the screen, nothing on the web. On Android, the
 * system's touch feedback, which its Touch feedback setting turns off, with a constant that Android version has.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from './haptics';

const device = vi.hoisted(() => ({ os: 'ios', api: 35, played: [] as string[], engine: true, throws: false }));
vi.mock('react-native', () => ({
  Platform: {
    get OS() { return device.os; },
    // An API level on Android, a version string on iOS, as React Native gives it.
    get Version() { return device.os === 'android' ? device.api : '26.0'; },
  },
}));
vi.mock('expo-haptics', () => {
  const played = async (kind: string) => {
    if (!device.engine) throw new Error('No haptics engine');
    device.played.push(kind);
  };
  // `throws`: the call itself throws, before any promise, as a function the module lacks would.
  const play = (kind: string) => {
    if (device.throws) throw new TypeError('not a function');
    return played(kind);
  };
  return {
    ImpactFeedbackStyle: { Light: 'light', Soft: 'soft' },
    NotificationFeedbackType: { Success: 'success' },
    notificationAsync: (type: string) => play(`notification:${type}`),
    AndroidHaptics: { Confirm: 'confirm', Virtual_Key: 'virtual-key', Clock_Tick: 'clock-tick', Segment_Tick: 'segment-tick' },
    impactAsync: (style: string) => play(`impact:${style}`),
    selectionAsync: () => play('selection'),
    // View.performHapticFeedback: no vibrator, and nothing while Touch feedback is off.
    performAndroidHapticsAsync: (type: string) => play(`android:${type}`),
  };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const allMoments = () => {
  haptic.done();
  haptic.saved();
  haptic.tick();
};

afterEach(() => {
  device.os = 'ios';
  device.api = 35;
  device.played = [];
  device.engine = true;
  device.throws = false;
});

describe('haptics', () => {
  it('gives each moment its own feel', () => {
    allMoments();
    expect(device.played).toEqual(['impact:light', 'impact:soft', 'selection']);
  });
  it('lets a phone without a haptics engine fail quietly', async () => {
    // An unhandled rejection would fail the run: each call has to catch its own.
    device.engine = false;
    expect(allMoments).not.toThrow();
    await settle();
    expect(device.played).toEqual([]);
  });
  it.each(['ios', 'android'])('never stops the screen with a haptics call that throws as it is made (%s)', (os) => {
    device.os = os;
    device.throws = true;
    expect(allMoments).not.toThrow();
    expect(device.played).toEqual([]);
  });
  it('does nothing on the web', () => {
    device.os = 'web';
    allMoments();
    expect(device.played).toEqual([]);
  });
});

describe('haptics on Android, which follow its Touch feedback setting (TR-40)', () => {
  // impactAsync and selectionAsync drive the vibrator, which ignores that setting: none of them is used on Android.
  it.each([34, 35, 36])('confirms done and a save, and ticks a Month tap between choices, from Android 14 (API %i)', (api) => {
    device.os = 'android';
    device.api = api;
    allMoments();
    expect(device.played).toEqual(['android:confirm', 'android:confirm', 'android:segment-tick']);
  });
  it.each([30, 31, 33])('ticks a Month tap as a clock does on Android 11 to 13 (API %i), which have no segment tick', (api) => {
    device.os = 'android';
    device.api = api;
    allMoments();
    expect(device.played).toEqual(['android:confirm', 'android:confirm', 'android:clock-tick']);
  });
  it.each([24, 29])('gives done and a save the click of a key on Android 10 and before (API %i), which have no Confirm', (api) => {
    // A constant the phone's Android lacks makes expo-haptics reject: it would feel nothing at all.
    device.os = 'android';
    device.api = api;
    allMoments();
    expect(device.played).toEqual(['android:virtual-key', 'android:virtual-key', 'android:clock-tick']);
  });
  it('lets an Android phone without the haptics module fail quietly', async () => {
    device.os = 'android';
    device.engine = false;
    expect(allMoments).not.toThrow();
    await settle();
    expect(device.played).toEqual([]);
  });
});

describe("the end of a routine step's timer (TR-94)", () => {
  it('plays the success notification on iOS, a feel of its own', () => {
    haptic.timeUp();
    expect(device.played).toEqual(['notification:success']);
  });
  it.each([[35, 'android:confirm'], [29, 'android:virtual-key']])('is the touch feedback of a confirm on Android (API %i), which follows its Touch feedback setting', (api, feel) => {
    device.os = 'android';
    device.api = api;
    haptic.timeUp();
    expect(device.played).toEqual([feel]);
  });
  it('never stops the screen: a phone with no haptics engine, a call that throws, the web', async () => {
    device.engine = false;
    expect(haptic.timeUp).not.toThrow();
    await settle();
    device.engine = true;
    device.throws = true;
    expect(haptic.timeUp).not.toThrow();
    device.throws = false;
    device.os = 'web';
    haptic.timeUp();
    expect(device.played).toEqual([]);
  });
});
