import type { NativeIntent } from 'expo-router';
import { resolveSystemPath } from '@/src/navigation/links';

/**
 * Every URL that opens the app, at launch and while it is open, passes through here before expo-router routes it
 * (TR-144, TR-145): traceroutine://today and traceroutine://new name no route of their own (src/navigation/links.ts).
 * An error thrown here would crash the app, so anything unexpected opens Today.
 */
export const redirectSystemPath: NonNullable<NativeIntent['redirectSystemPath']> = ({ path }) => {
  try {
    return resolveSystemPath(path);
  } catch {
    return '/';
  }
};
