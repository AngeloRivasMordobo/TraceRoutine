import type { HealthStore } from './store';

/** The flag is read here, written out in full, so a bundle made without it leaves both files out (see flag.ts). */
export async function loadHealthStore(): Promise<HealthStore | null> {
  return process.env.EXPO_PUBLIC_HEALTH === '1' ? (await import('./healthConnect')).healthConnectStore(await import('react-native-health-connect')) : null;
}
