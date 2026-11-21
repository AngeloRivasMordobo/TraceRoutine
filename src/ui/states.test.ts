/**
 * The focus ring is Nocturne's `:focus-visible`: keyboard focus only (TR-150). A click focuses a web control too, so in
 * a browser the last input decides; on a phone a touch never focuses a control, so focus there is the keyboard's.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const os = vi.hoisted(() => ({ OS: 'web' }));
vi.mock('react-native', () => ({ Platform: os }));

/** A document that keeps its listeners, so a test can send it a key or a click. */
function fakeDocument() {
  const listeners: Record<string, () => void> = {};
  (globalThis as Record<string, unknown>).document = { addEventListener: (type: string, listener: () => void) => { listeners[type] = listener; } };
  return listeners;
}
/** A fresh copy of the module, which starts watching the input on its first use. */
const load = async () => {
  vi.resetModules();
  return import('./states');
};

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  os.OS = 'web';
});

describe('the focus ring', () => {
  it('in a browser, rings a control focused from the keyboard and not one focused by a click or a touch', async () => {
    const send = fakeDocument();
    const { focusFromKeyboard } = await load();
    expect(focusFromKeyboard()).toBe(true); // nothing pressed yet
    send.mousedown();
    expect(focusFromKeyboard()).toBe(false);
    send.keydown();
    expect(focusFromKeyboard()).toBe(true);
    send.touchstart();
    expect(focusFromKeyboard()).toBe(false);
  });
  it('on a phone, rings every focus, which only a keyboard gives, and listens to nothing', async () => {
    os.OS = 'ios';
    const send = fakeDocument();
    const { focusFromKeyboard } = await load();
    expect(focusFromKeyboard()).toBe(true);
    expect(Object.keys(send)).toEqual([]);
  });
});
