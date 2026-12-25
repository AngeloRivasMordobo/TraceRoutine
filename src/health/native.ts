/**
 * The phone's health store, or null where there is none to read (TR-101): the web, and the tests. native.ios.ts and
 * native.android.ts load the real one, and only in a build made with EXPO_PUBLIC_HEALTH=1.
 */
import type { HealthStore } from './store';

export async function loadHealthStore(): Promise<HealthStore | null> {
  return null;
}
