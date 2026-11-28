/**
 * The focus ring is Nocturne's `:focus-visible`: keyboard focus only (TR-150). A click focuses a web control too, so in
 * a browser the last input decides; on a phone a touch never focuses a control, so focus there is the keyboard's. A
 * text field is the exception, as it is for `:focus-visible`: it holds focus while it is typed in, so it rings a tap's.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

describe('a pressed look on every control (TR-150)', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  /** A word of the source as a whole word, for a RegExp. */
  const word = (name: string) => `\\b${name.replace(/\$/g, '\\$')}\\b`;

  it('says a control is pressed or hovered while it is, and runs its own handlers', async () => {
    os.OS = 'android';
    const { usePressState } = await load();
    const heard: string[] = [];
    const use = () => usePressState({ onPressIn: () => heard.push('in'), onPressOut: () => heard.push('out') });
    expect(use()).toMatchObject({ pressed: false, hovered: false });
    use().handlers.onPressIn?.(event);
    expect(use().pressed).toBe(true);
    use().handlers.onPressOut?.(event);
    use().handlers.onHoverIn?.(event);
    expect(use()).toMatchObject({ pressed: false, hovered: true });
    use().handlers.onHoverOut?.(event);
    expect(use().hovered).toBe(false);
    expect(heard).toEqual(['in', 'out']);
  });
  it('gives every Pressable of the app a look while pressed or hovered, from tokens.ts', () => {
    // The editor's icons, colours and weekdays, a Today row's name and line, the close of Today's hint and Android's
    // toggle tracked their state for the focus ring alone, so a press changed nothing. Each Pressable now hands the
    // state it tracks (usePressState), or a value made from it, to a look of tokens.ts (stateFill, stateLine, stateInk)
    // in its own component, reads its `pressed`, gives it to the parts that draw it (the tab bar's TabState), or
    // shrinks while pressed (pressScale). Left out: a sheet's backdrop, which only closes the sheet.
    const bare: string[] = [];
    for (const dir of ['app', 'src']) {
      for (const rel of readdirSync(join(root, dir), { recursive: true }) as string[]) {
        if (!rel.endsWith('.tsx') || rel.includes('.test.')) continue;
        const source = readFileSync(join(root, dir, rel), 'utf8');
        /** Where each top-level function (a component) starts. */
        const starts = [...source.matchAll(/^(?:export (?:default )?)?function \w+/gm)].map((m) => m.index);
        for (const m of source.matchAll(/<Pressable\b/g)) {
          const rest = source.slice(m.index);
          // Its props, up to its end or to its first child that closes itself; and the whole of it, children included.
          const tag = rest.slice(0, Math.min(...['</Pressable>', '/>'].map((close) => rest.indexOf(close)).filter((i) => i >= 0)));
          if (tag.includes("accessibilityLabel={t('app.close')}")) continue;
          const element = rest.slice(0, rest.indexOf('</Pressable>'));
          const from = starts.filter((s) => s <= m.index).at(-1) ?? 0;
          const component = source.slice(from, starts.find((s) => s > m.index) ?? source.length);
          const state = /\{\.\.\.(\w+)\.handlers\}/.exec(tag)?.[1];
          const names = state ? [state, ...[...component.matchAll(new RegExp(`const (\\w+) = [^;\\n]*${word(state)}`, 'g'))].map((a) => a[1])] : [];
          const looks = [...component.matchAll(/\b(?:stateFill|stateLine|stateInk)\(([^)]*)/g)].map((call) => call[1]);
          const draws =
            element.includes('pressScale(') ||
            (!!state &&
              (looks.some((args) => names.some((n) => new RegExp(word(n)).test(args))) ||
                component.includes(`${state}.pressed`) ||
                component.includes(`Provider value={${state}}`)));
          if (!draws) bare.push(`${dir}/${rel}:${source.slice(0, m.index).split('\n').length}`);
        }
      }
    }
    expect(bare, 'Pressables that look the same pressed: hand usePressState() to stateFill, stateLine or stateInk (src/ui/tokens.ts)').toEqual([]);
  });
});
