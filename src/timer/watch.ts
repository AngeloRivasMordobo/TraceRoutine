/**
 * Logs a timer that reaches its end (TR-168), whatever screen is open: the day takes its minutes as if the user had
 * logged them, with the tap and the words that go with it. With the app closed or asleep the phone's own notification
 * says it is over (src/reminders/service.ts), and the day is logged as the app comes back.
 */
import { track } from '../analytics';
import { t } from '../i18n';
import { appStore } from '../store/appStore';
import type { AppStateEvents } from '../store/midnight';
import { haptic } from '../ui/haptics';
import { showToast } from '../ui/toast';
import { endsAt, hasEnded } from './timerModel';

/** Watches the timer from now on. The function returned stops it. */
export function watchTimer(appState: AppStateEvents): () => void {
  let wake: ReturnType<typeof setTimeout> | null = null;
  let seen: unknown;
  const clear = () => {
    if (wake) clearTimeout(wake);
    wake = null;
  };
  const check = () => {
    clear();
    const timer = appStore.timer();
    seen = appStore.getState().timer;
    if (!timer) return;
    const now = Date.now();
    if (hasEnded(timer, now)) {
      const logged = appStore.finishTimer(now);
      if (!logged) return;
      haptic.timeUp();
      showToast(t('timer.logged', { name: logged.activity.name, n: logged.minutes }));
      track('complete', { type: logged.activity.freq.type, source: 'timer' });
      return;
    }
    const end = endsAt(timer, now);
    if (end !== null) wake = setTimeout(check, end - now);
  };
  check();
  // A store change that is not the timer's leaves the wait as it is.
  const unsubscribe = appStore.subscribe(() => { if (appStore.getState().timer !== seen) check(); });
  // Timers do not run with the app in the background: what ended there is logged on the way back.
  const subscription = appState.addEventListener('change', (state) => (state === 'active' ? check() : clear()));
  return () => {
    unsubscribe();
    subscription.remove();
    clear();
  };
}
