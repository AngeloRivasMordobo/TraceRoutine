/**
 * The focus ring is Nocturne's `:focus-visible`: keyboard focus only (TR-150). A click focuses a web control too, so in
 * a browser the last input decides; on a phone a touch never focuses a control, so focus there is the keyboard's. A
 * text field is the exception, as it is for `:focus-visible`: it holds focus while it is typed in, so it rings a tap's.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const os = vi.hoisted(() => ({ OS: 'web' }));
vi.mock('react-native', () => ({ Platform: os }));
/**
 * React's useState for one component at a time, so a hook can run outside a renderer: the state a call sets is the
 * state the next call returns, as a component keeps it between two renders. `fresh()` starts another component.
 */
const component = vi.hoisted(() => ({ state: undefined as unknown, started: false }));
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    if (!component.started) {
      component.state = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      component.started = true;
    }
    const set = (next: unknown) => {
      component.state = typeof next === 'function' ? (next as (was: unknown) => unknown)(component.state) : next;
    };
    return [component.state, set];
  },
}));
const fresh = () => {
  component.started = false;
};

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
/** A focus or blur event: the hooks read nothing from it. */
const event = {} as never;

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  os.OS = 'web';
  fresh();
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

describe("a text field's focus (TR-150)", () => {
  it('in a browser, rings a field a click focused, while a control a click focused still shows no ring', async () => {
    const send = fakeDocument();
    const { useFieldFocus, usePressState } = await load();
    usePressState(); // a control on screen, which starts watching the input
    send.mousedown();
    usePressState().handlers.onFocus?.(event);
    expect(usePressState().focused).toBe(false);
    fresh();
    const useField = () => useFieldFocus();
    expect(useField().focused).toBe(false);
    useField().handlers.onFocus?.(event);
    expect(useField().focused).toBe(true);
    useField().handlers.onBlur?.(event);
    expect(useField().focused).toBe(false);
  });
  it("on a phone, rings a field a tap focused until it lets go, and runs the field's own handlers", async () => {
    os.OS = 'android';
    const { useFieldFocus } = await load();
    const heard: string[] = [];
    const useField = () => useFieldFocus({ onFocus: () => heard.push('focus'), onBlur: () => heard.push('blur') });
    useField().handlers.onFocus?.(event);
    expect(useField().focused).toBe(true);
    useField().handlers.onBlur?.(event);
    expect(useField().focused).toBe(false);
    expect(heard).toEqual(['focus', 'blur']);
  });
});
