/**
 * Which interaction state a control is in, for the looks defined once in tokens.ts (TR-150): pressed, under a mouse or
 * trackpad (Android and the web), or holding keyboard focus. A control spreads `handlers` on its Pressable and reads
 * `pressed`, `hovered` and `focused`. The control's own handlers, passed in, still run. A text field reads whether it
 * holds focus from `useFieldFocus` instead.
 */
import { useState } from 'react';
import { Platform, type PressableProps, type TextInputProps } from 'react-native';
import type { InteractionState } from './tokens';

type Handlers = Pick<PressableProps, 'onPressIn' | 'onPressOut' | 'onHoverIn' | 'onHoverOut' | 'onFocus' | 'onBlur'>;
type FieldHandlers = Pick<TextInputProps, 'onFocus' | 'onBlur'>;

/**
 * Nocturne rings keyboard focus only (`:focus-visible`). On a phone a touch never gives a control focus, so focus there
 * comes from a keyboard; in a browser a click does too, so there the last input decides, as `:focus-visible` does.
 */
let fromKeyboard = true;
let watching = false;
function watchInput(): void {
  if (watching || Platform.OS !== 'web' || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('keydown', () => { fromKeyboard = true; }, true);
  for (const pointer of ['mousedown', 'pointerdown', 'touchstart']) document.addEventListener(pointer, () => { fromKeyboard = false; }, true);
}

/** Whether a control that gains focus now gains it from the keyboard, and so shows the focus ring. */
export function focusFromKeyboard(): boolean {
  watchInput();
  return fromKeyboard;
}

export function usePressState(own: Handlers = {}): Required<InteractionState> & { handlers: Handlers } {
  watchInput();
  const [state, setState] = useState({ pressed: false, hovered: false, focused: false });
  const set = (key: keyof typeof state, on: boolean) => setState((s) => (s[key] === on ? s : { ...s, [key]: on }));
  return {
    ...state,
    handlers: {
      onPressIn: (e) => { set('pressed', true); own.onPressIn?.(e); },
      onPressOut: (e) => { set('pressed', false); own.onPressOut?.(e); },
      onHoverIn: (e) => { set('hovered', true); own.onHoverIn?.(e); },
      onHoverOut: (e) => { set('hovered', false); own.onHoverOut?.(e); },
      onFocus: (e) => { if (focusFromKeyboard()) set('focused', true); own.onFocus?.(e); },
      onBlur: (e) => { set('focused', false); own.onBlur?.(e); },
    },
  };
}

/**
 * Whether a text field holds focus, for its focused look (`fieldFocus` in tokens.ts). A field holds focus while it is
 * typed in, so the look follows every focus, a tap's included, as `:focus-visible` matches a text field focused by a
 * click; a control's ring stays the keyboard's (`usePressState`). The field spreads `handlers` on its TextInput; its
 * own handlers, passed in, still run.
 */
export function useFieldFocus(own: FieldHandlers = {}): { focused: boolean; handlers: FieldHandlers } {
  const [focused, setFocused] = useState(false);
  return {
    focused,
    handlers: {
      onFocus: (e) => { setFocused(true); own.onFocus?.(e); },
      onBlur: (e) => { setFocused(false); own.onBlur?.(e); },
    },
  };
}
