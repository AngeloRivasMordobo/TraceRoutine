/**
 * The app's haptics: one name per moment, so every screen that marks the same thing feels the same (TR-40).
 * - `done`: Today logs done or the minimum, with the check's pop. A light tap.
 * - `saved`: an activity is saved in the editor (TR-37).
 * - `tick`: a Month cell steps to its next state (TR-51).
 * - `timeUp`: the timer of a routine's step reaches its end (TR-94). iOS's "success" notification, two beats, since
 *   the phone is often out of the hand by then; Android's confirm.
 *
 * Each one is fire and forget. A phone without a haptics engine, or with system haptics turned off, feels
 * nothing, and no error reaches the screen. The web build has no haptics.
 *
 * On Android each moment is the system's touch feedback (`performAndroidHapticsAsync`, Android's
 * `View.performHapticFeedback`), which the phone's "Touch feedback" / "Vibration & haptics" setting turns off. The
 * impact and selection calls drive the vibrator, which ignores that setting. Done and a save confirm, and a Month tap
 * ticks between choices. An Android without a constant's field makes expo-haptics reject it, and the phone would feel
 * nothing, so an older Android gets one it has: before Android 11 (API 30) done and a save are a key's click, the click
 * stock Android plays for Confirm, and before Android 14 (API 34) a Month tap is a clock's tick.
 * expo-haptics still adds the normal VIBRATE permission (no prompt; see store/google-play/GOOGLE-PLAY-CONSOLE.md).
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Android 11, the first with `HapticFeedbackConstants.CONFIRM`. */
const CONFIRM_API = 30;
/** Android 14, the first with `HapticFeedbackConstants.SEGMENT_TICK`. */
const SEGMENT_TICK_API = 34;

const confirm = (api: number) => (api >= CONFIRM_API ? Haptics.AndroidHaptics.Confirm : Haptics.AndroidHaptics.Virtual_Key);
const segmentTick = (api: number) => (api >= SEGMENT_TICK_API ? Haptics.AndroidHaptics.Segment_Tick : Haptics.AndroidHaptics.Clock_Tick);

const ignore = () => {};
/** A moment: `ios` plays it on iOS, and `android` names its touch feedback for the phone's API level. */
const moment = (ios: () => Promise<void>, android: (api: number) => Haptics.AndroidHaptics) => () => {
  if (Platform.OS === 'web') return;
  try {
    const played = Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(android(Number(Platform.Version) || 0)) : ios();
    played.catch(ignore);
  } catch {
    // Thrown as it is called rather than rejected: the screen's handler still runs to its end.
  }
};

export const haptic = {
  done: moment(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), confirm),
  saved: moment(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft), confirm),
  tick: moment(() => Haptics.selectionAsync(), segmentTick),
  timeUp: moment(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), confirm),
};
