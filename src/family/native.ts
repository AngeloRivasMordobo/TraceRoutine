/**
 * The family on the phone (docs/trace-family-v1.md): React Native's `Linking` as the adapter, the installed-callers
 * watcher and its hook, and the two things the editor does. The one file of src/family that imports React Native;
 * everything it puts together is pure and tested on its own (client.ts, installs.ts, links.ts).
 *
 *  · `Linking.openURL` hands a URL to the system and rejects when no app handles it; `Linking.canOpenURL` answers for
 *    the schemes this build declared (plugins/withFamilyQueries.js). On the web it would say yes to everything, so the
 *    client never asks there (F5).
 *  · Whether the build declared them: the plugin marks the config it runs on (`extra.familyQueries`), which reaches
 *    the app as `Constants.expoConfig.extra`. Expo Go never has the declarations, whatever its config says.
 *  · The declarations are native: they reach a phone with the next build, not with an over-the-air update.
 */
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { FamilyOrigin } from '../engine/types';
import type { FamilyAdapter } from './adapter';
import { installedAll, openInOrigin, sendLinked, type OpenResult } from './client';
import { createInstallsWatcher, type Installs } from './installs';

/** Whether this build declared the callers' schemes (§3): marked by plugins/withFamilyQueries.js; never in Expo Go. */
export function familyQueriesDeclared(): boolean {
  return String(Constants.executionEnvironment) !== 'storeClient' && Constants.expoConfig?.extra?.familyQueries === true;
}

export const nativeAdapter: FamilyAdapter = {
  get platform() {
    return Platform.OS;
  },
  get declared() {
    return familyQueriesDeclared();
  },
  canOpen: (url) => Linking.canOpenURL(url),
  open: async (url) => {
    await Linking.openURL(url);
  },
};

/** Which callers are installed, asked again whenever the app comes back to the foreground. */
export const installs = createInstallsWatcher(
  () => installedAll(nativeAdapter),
  (run) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => subscription.remove();
  },
);

/** Whether the app of `scheme` is installed: null while nobody can tell (and always on the web). */
export function useInstalled(scheme: string | null | undefined): boolean | null {
  const all: Installs = useSyncExternalStore(installs.subscribe, installs.get, installs.get);
  return scheme ? (all[scheme] ?? null) : null;
}

/** The way back, once, right after a habit from a `new` link is created (§2). */
export const sendLinkedBack = (origin: FamilyOrigin | null | undefined, id: string): Promise<boolean> => sendLinked(nativeAdapter, origin, id);

/** «Abrir en <app>» (§2). */
export const openOrigin = (origin: FamilyOrigin | null | undefined): Promise<OpenResult> => openInOrigin(nativeAdapter, origin);
