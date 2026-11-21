/**
 * The app's haptics (TR-40): one feel per moment, never an error on the screen, nothing on the web.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from './haptics';

const device = vi.hoisted(() => ({ os: 'ios', played: [] as string[], engine: true }));
vi.mock('react-native', () => ({ Platform: { get OS() { return device.os; } } }));
vi.mock('expo-haptics', () => {
  const play = async (kind: string) => {
    if (!device.engine) throw new Error('No haptics engine');
    device.played.push(kind);
  };
  return {
    ImpactFeedbackStyle: { Light: 'light', Soft: 'soft' },
    impactAsync: (style: string) => play(`impact:${style}`),
    selectionAsync: () => play('selection'),
  };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  device.os = 'ios';
  device.played = [];
  device.engine = true;
});

describe('haptics', () => {
  it('gives each moment its own feel', () => {
    haptic.done();
    haptic.saved();
    haptic.tick();
    expect(device.played).toEqual(['impact:light', 'impact:soft', 'selection']);
  });
  it('feels the same on Android', () => {
    device.os = 'android';
    haptic.done();
    expect(device.played).toEqual(['impact:light']);
  });
  it('lets a phone without a haptics engine fail quietly', async () => {
    // An unhandled rejection would fail the run: each call has to catch its own.
    device.engine = false;
    expect(() => [haptic.done(), haptic.saved(), haptic.tick()]).not.toThrow();
    await settle();
    expect(device.played).toEqual([]);
  });
  it('does nothing on the web', () => {
    device.os = 'web';
    haptic.done();
    haptic.tick();
    expect(device.played).toEqual([]);
  });
});
