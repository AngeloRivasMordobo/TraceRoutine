/**
 * Motion: the design canvas's animations, and the system's Reduce Motion setting that turns them off
 * (iOS: Accessibility → Motion → Reduce Motion; Android: Accessibility → Remove animations). TR-40 pops
 * the check with it; TR-75 and TR-150 read the same setting.
 */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

let reduce = false;
let started = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (next === reduce) return;
  reduce = next;
  listeners.forEach((listener) => listener());
}

/**
 * The app asks the system once, when the first screen listens, and keeps that one subscription. A change
 * heard before the first answer arrives is newer than that answer, so the answer is then dropped.
 */
function start() {
  if (started) return;
  started = true;
  let heard = false;
  AccessibilityInfo.addEventListener('reduceMotionChanged', (on: boolean) => {
    heard = true;
    set(on);
  });
  AccessibilityInfo.isReduceMotionEnabled().then(
    (on) => {
      if (!heard) set(on);
    },
    () => {},
  );
}

/** The setting as a store: what `useReduceMotion` reads. */
export const reduceMotionSetting = {
  subscribe(listener: () => void): () => void {
    start();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  current: (): boolean => reduce,
};

/** True while the system asks for less motion; false until it has answered, and when rendered outside an app. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(reduceMotionSetting.subscribe, reduceMotionSetting.current, () => false);
}

/**
 * The canvas's `trPop`, played on a scale value: from 0.8 to 1.08 at 60 % of 0.25 s, then back to 1, each
 * part with CSS `ease`. The canvas plays it when a check turns done or minimum. Callers skip it under
 * Reduce Motion.
 */
export function pop(scale: Animated.Value): void {
  const ease = Easing.bezier(0.25, 0.1, 0.25, 1);
  scale.setValue(0.8);
  Animated.sequence([
    Animated.timing(scale, { toValue: 1.08, duration: 150, easing: ease, useNativeDriver: true }),
    Animated.timing(scale, { toValue: 1, duration: 100, easing: ease, useNativeDriver: true }),
  ]).start();
}
