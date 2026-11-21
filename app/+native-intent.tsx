import type { NativeIntent } from 'expo-router';
import { noteLaunch, resolveSystemPath } from '@/src/navigation/links';

/**
 * Every URL that opens the app, at launch and while it is open, passes through here before expo-router routes it
 * (TR-144, TR-145): traceroutine://today and traceroutine://new name no route of their own (src/navigation/links.ts).
 * The launch URL is noted too, before any screen draws: a link that names a screen wins over the tab the app was
 * left on (TR-146). An error thrown here would crash the app, so anything unexpected opens Today.
 */
export const redirectSystemPath: NonNullable<NativeIntent['redirectSystemPath']> = ({ path, initial }) => {
  try {
    if (initial) noteLaunch(path);
    return resolveSystemPath(path);
  } catch {
    return '/';
  }
};
