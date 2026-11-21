/**
 * Which interaction state a control is in, for the looks defined once in tokens.ts (TR-150): pressed, under a mouse or
 * trackpad (Android and the web), or holding keyboard focus. A control spreads `handlers` on its Pressable and reads
 * `pressed`, `hovered` and `focused`. The control's own handlers, passed in, still run.
 */
import { useState } from 'react';
import type { PressableProps } from 'react-native';
import type { InteractionState } from './tokens';

type Handlers = Pick<PressableProps, 'onPressIn' | 'onPressOut' | 'onHoverIn' | 'onHoverOut' | 'onFocus' | 'onBlur'>;

export function usePressState(own: Handlers = {}): Required<InteractionState> & { handlers: Handlers } {
  const [state, setState] = useState({ pressed: false, hovered: false, focused: false });
  const set = (key: keyof typeof state, on: boolean) => setState((s) => (s[key] === on ? s : { ...s, [key]: on }));
  return {
    ...state,
    handlers: {
      onPressIn: (e) => { set('pressed', true); own.onPressIn?.(e); },
      onPressOut: (e) => { set('pressed', false); own.onPressOut?.(e); },
      onHoverIn: (e) => { set('hovered', true); own.onHoverIn?.(e); },
      onHoverOut: (e) => { set('hovered', false); own.onHoverOut?.(e); },
      onFocus: (e) => { set('focused', true); own.onFocus?.(e); },
      onBlur: (e) => { set('focused', false); own.onBlur?.(e); },
    },
  };
}
