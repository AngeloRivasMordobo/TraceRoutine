/**
 * Keeps the anonymous user properties fresh: how many activities are active and which
 * frequency types are in use. Counts and types only, never names.
 */
import { appStore } from '../store/appStore';
import { isAnalyticsOptedOut, setUserProperties } from './index';

function snapshot() {
  const s = appStore.getState();
  const active = s.activities.filter((a) => !a.archived);
  const types = [...new Set(active.map((a) => a.freq.type))].sort().join(',');
  return { active_activities: active.length, frequency_types: types, lang: s.lang, theme: s.themeMode, reminders_enabled: active.some((a) => !!a.reminder) };
}

export function watchStoreForAnalytics(): () => void {
  let last = '';
  const push = () => {
    // Nothing goes while the usage-stats switch is off, so nothing is taken as sent (TR-163). Turning it back on is a
    // store change, made once the switch has started PostHog (appStore.setAnalyticsOptOut), and its push registers
    // the properties of that moment: with a PostHog started mid-run, which has only `platform`, and after a change
    // made while the switch was off.
    if (isAnalyticsOptedOut()) return;
    const props = snapshot();
    const key = JSON.stringify(props);
    if (key === last) return;
    last = key;
    setUserProperties(props);
  };
  push();
  return appStore.subscribe(push);
}
