/**
 * The app's haptics: one name per moment, so every screen that marks the same thing feels the same (TR-40).
 * - `done`: Today logs done or the minimum, with the check's pop. A light tap.
 * - `saved`: an activity is saved in the editor (TR-37).
 * - `tick`: a Month cell steps to its next state (TR-51).
 *
 * Each one is fire and forget. A phone without a haptics engine, or with system haptics turned off, feels
 * nothing, and no error reaches the screen. The web build has no haptics. On Android, expo-haptics adds
 * the normal VIBRATE permission (no prompt; see store/google-play/GOOGLE-PLAY-CONSOLE.md).
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const ignore = () => {};
const fire = (run: () => Promise<void>) => () => {
  if (Platform.OS === 'web') return;
  run().catch(ignore);
};

export const haptic = {
  done: fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  saved: fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  tick: fire(() => Haptics.selectionAsync()),
};
