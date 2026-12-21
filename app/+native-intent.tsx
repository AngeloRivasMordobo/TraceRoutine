import type { NativeIntent } from 'expo-router';
import { noteLaunch, openLink, resolveSystemPath } from '@/src/navigation/links';
import { openQaSeed, readQaSeed } from '@/src/navigation/qaSeed';
import { QA_BUILD } from '@/src/qa';

/**
 * Every URL that opens the app, at launch and while it is open, passes through here before expo-router routes it
 * (TR-144, TR-145): traceroutine://today and traceroutine://new name no route of their own (src/navigation/links.ts).
 * The launch URL is noted too, before any screen draws: a link that names a screen wins over the tab the app was
 * left on (TR-146). A link while the app is open waits, while an editor has unsaved changes, for the question the
 * editor's back asks, and goes on only on "Discard" (TR-158): expo-router waits for the promise, and drops a link
 * that resolves to null. A QA build also takes traceroutine://qa/seed, the end-to-end tests' fixed start (TR-76,
 * src/navigation/qaSeed.ts); any other build leaves it as it came. An error thrown here would crash the app, so
 * anything unexpected opens Today.
 */
export const redirectSystemPath: NonNullable<NativeIntent['redirectSystemPath']> = ({ path, initial }) => {
  try {
    const seed = QA_BUILD ? readQaSeed(path) : null;
    if (seed) return openQaSeed(seed, path, initial);
    if (!initial) return openLink(path);
    noteLaunch(path);
    return resolveSystemPath(path);
  } catch {
    return '/';
  }
};
