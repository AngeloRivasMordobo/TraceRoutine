/**
 * The app's one toast (TR-132): shown for the canvas's 2.6 s, replaced by the next one, said once to a screen reader,
 * on iOS once the screen it closes has gone. And words told to a screen reader with no toast (TR-75).
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What the screen reader was told, and how: at once, or queued behind what VoiceOver is reading. */
const rn = vi.hoisted(() => ({ OS: 'android', said: [] as string[], queued: [] as boolean[], fails: false }));
vi.mock('react-native', () => ({
  Platform: { get OS() { return rn.OS; } },
  AccessibilityInfo: {
    announceForAccessibility: (message: string) => {
      if (rn.fails) throw new Error('No screen reader here');
      rn.said.push(message);
      rn.queued.push(false);
    },
    announceForAccessibilityWithOptions: (message: string, options: { queue?: boolean }) => {
      if (rn.fails) throw new Error('No screen reader here');
      rn.said.push(message);
      rn.queued.push(!!options.queue);
    },
  },
}));

/** A fresh copy of the module: it keeps the toast on screen between calls. */
const load = async () => {
  vi.resetModules();
  return import('./toast');
};

beforeEach(() => {
  vi.useFakeTimers();
  rn.OS = 'android';
  rn.said = [];
  rn.queued = [];
  rn.fails = false;
});
afterEach(() => vi.useRealTimers());

describe('the toast', () => {
  it('shows a message for 2.6 s, as the canvas does, and says it once to a screen reader', async () => {
    const { currentToast, showToast, TOAST_MS } = await load();
    expect(TOAST_MS).toBe(2600);
    expect(currentToast()).toBeNull();
    showToast('Changes saved');
    expect(currentToast()).toBe('Changes saved');
    expect(rn.said).toEqual(['Changes saved']);
    vi.advanceTimersByTime(2599);
    expect(currentToast()).toBe('Changes saved');
    vi.advanceTimersByTime(1);
    expect(currentToast()).toBeNull();
    expect(rn.said).toEqual(['Changes saved']);
  });
  it('replaces the one on screen with the next, which gets its own 2.6 s', async () => {
    const { currentToast, showToast } = await load();
    showToast('Backup imported');
    vi.advanceTimersByTime(2000);
    showToast('Data deleted');
    expect(currentToast()).toBe('Data deleted');
    vi.advanceTimersByTime(2000); // the first one's time is up, not the second's
    expect(currentToast()).toBe('Data deleted');
    vi.advanceTimersByTime(600);
    expect(currentToast()).toBeNull();
    expect(rn.said).toEqual(['Backup imported', 'Data deleted']);
  });
  it('can stay for another time', async () => {
    const { currentToast, showToast } = await load();
    showToast('Due Thursday', 1000);
    vi.advanceTimersByTime(1000);
    expect(currentToast()).toBeNull();
  });
  it('can be taken off screen at once, and its time stops with it', async () => {
    const { currentToast, hideToast, showToast } = await load();
    showToast('Backup imported');
    vi.advanceTimersByTime(1000);
    hideToast();
    expect(currentToast()).toBeNull();
    showToast('Data deleted');
    vi.advanceTimersByTime(1600); // when the first one would have gone: the second one stays
    expect(currentToast()).toBe('Data deleted');
    vi.advanceTimersByTime(1000);
    expect(currentToast()).toBeNull();
    expect(() => hideToast()).not.toThrow(); // nothing on screen
  });
  it('is still shown when there is no screen reader to tell', async () => {
    const { ANNOUNCE_DELAY_MS, currentToast, showToast } = await load();
    rn.fails = true;
    expect(() => showToast('Activity created')).not.toThrow();
    expect(currentToast()).toBe('Activity created');
    rn.OS = 'ios';
    showToast('Changes saved');
    expect(() => vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)).not.toThrow();
    expect(currentToast()).toBe('Changes saved');
  });
  it('is said on iOS once the screen it closes has gone, queued behind what VoiceOver reads there', async () => {
    const { ANNOUNCE_DELAY_MS, currentToast, showToast } = await load();
    rn.OS = 'ios';
    expect(ANNOUNCE_DELAY_MS).toBe(750); // past the half second a sheet or the editor takes to close
    showToast('Changes saved');
    expect(currentToast()).toBe('Changes saved'); // drawn at once
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS - 1);
    expect(rn.said).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(rn.said).toEqual(['Changes saved']);
    expect(rn.queued).toEqual([true]);
  });
  it('says only the last of two toasts shown before iOS said the first', async () => {
    const { ANNOUNCE_DELAY_MS, showToast } = await load();
    rn.OS = 'ios';
    showToast('Due Thursday');
    vi.advanceTimersByTime(300);
    showToast('Off day on Friday');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(rn.said).toEqual(['Off day on Friday']);
  });
  it('is said at once elsewhere, as before', async () => {
    const { showToast } = await load();
    showToast('Data deleted');
    expect(rn.said).toEqual(['Data deleted']);
    expect(rn.queued).toEqual([false]);
  });
  it('tells a screen reader words a screen shows, with no toast, at once on both platforms and queued on iOS (TR-75)', async () => {
    // The editor's first error: the screen stays, so iOS has nothing to wait for, but it must not cut VoiceOver off.
    const { currentToast, tellScreenReader } = await load();
    tellScreenReader('Give the activity a name.');
    expect(rn.said).toEqual(['Give the activity a name.']);
    expect(rn.queued).toEqual([false]);
    rn.OS = 'ios';
    tellScreenReader('Pick at least one weekday.');
    expect(rn.said).toEqual(['Give the activity a name.', 'Pick at least one weekday.']);
    expect(rn.queued).toEqual([false, true]);
    expect(currentToast()).toBeNull();
    rn.fails = true; // no screen reader to tell
    expect(() => tellScreenReader('Give the activity a name.')).not.toThrow();
    rn.OS = 'android';
    expect(() => tellScreenReader('Give the activity a name.')).not.toThrow();
  });
  it('gives a screen the toast on screen, with a new id each time, even for the same words', async () => {
    const { showToast, useToast } = await load();
    let seen: { id: number; message: string } | null = null;
    const Probe = () => {
      seen = useToast();
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    expect(seen).toBeNull();
    showToast('Changes saved');
    renderToStaticMarkup(createElement(Probe));
    const first = seen as { id: number; message: string } | null;
    expect(first?.message).toBe('Changes saved');
    showToast('Changes saved');
    renderToStaticMarkup(createElement(Probe));
    expect((seen as { id: number } | null)?.id).not.toBe(first?.id);
  });
});
