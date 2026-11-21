/**
 * The app's links (TR-17): traceroutine://today, traceroutine://month and traceroutine://new, and the tab the app
 * reopens on (TR-146). Pure TypeScript, no React Native: `app/+native-intent.tsx` applies it to every URL that
 * opens the app, the tabs layout restores the tab with it, and Vitest tests it.
 */
import { peekOpenRequest } from '../reminders/openRequest';

/** traceroutine://<path><query or fragment>, the scheme in any case, with two slashes or three. */
const APP_LINK = /^traceroutine:\/\/([^?#]*)([\s\S]*)$/i;

/**
 * Link names that are not routes of their own: Today is the index tab ('/'), and "new" opens the editor over the
 * tabs, as the "+" does. The tab `app/(tabs)/new.tsx` hands over to the editor with a <Redirect>, which replaces
 * the tabs, and doing that while a link focused the tab crashed the app (TR-144); /today had no route (TR-145).
 */
export const ALIASES: Readonly<Record<string, string>> = { today: '/', new: '/editor' };

/**
 * The path expo-router should open for a URL the system hands the app: an alias's route, with the link's query kept
 * (traceroutine://new?name=Read opens the editor with the name filled in); every other URL as it came.
 */
export function resolveSystemPath(url: string): string {
  const m = APP_LINK.exec(url);
  if (!m) return url;
  const name = m[1].replace(/^\/+|\/+$/g, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] + m[2] : url;
}

/**
 * The id of an editor route, for the root Stack (`dangerouslySingular` in app/_layout.tsx): a new activity's editor
 * has one, an edit none. traceroutine://new while an activity is being edited opens a new activity's editor over it,
 * and closing that one goes back to the edit as it was. Without the id the link landed on the edit itself and swapped
 * its params for the link's (TR-144). A new activity's editor already open, the "+"'s or the first activity's, stays
 * the only one. An edit keeps no id, as before: a route found by its id under another screen is moved up to the top,
 * which expo-router warns can freeze the native stack.
 */
export function editorScreenId(_screen: string, params: Readonly<Record<string, string | string[] | undefined>>): string | undefined {
  return typeof params.id === 'string' && params.id !== '' ? undefined : 'new';
}

/** The four tabs of the bottom bar, by route name. The "+" between them opens the editor; it is no tab to reopen on. */
export const TABS = ['index', 'month', 'stats', 'settings'] as const;
export type TabKey = (typeof TABS)[number];

export const isTab = (value: unknown): value is TabKey => (TABS as readonly unknown[]).includes(value);

/** A tab's path, for `router.navigate`. */
export const tabHref = (tab: TabKey) => (tab === 'index' ? '/' : (`/${tab}` as const));

/** Whether the app was launched by a link that names a screen (see `noteLaunch`). */
let openedByLink = false;
/** Whether this launch's tabs have yet to show: only the first of them reopen on the saved tab (see `noteTabsShown`). */
let restorePending = true;

/**
 * The URL the app was launched with, which `redirectSystemPath` gets once (`initial`). A link that names a screen
 * (traceroutine://today, ://month, ://new, or one the app has no screen for) chose where the app opens, so the tab
 * it was left on is not restored over it. The app opened from its icon gets the bare traceroutine:/// and a
 * development build its launcher's URL (…://expo-development-client/?url=…): neither names a screen.
 */
export function noteLaunch(url: string): void {
  const m = APP_LINK.exec(url);
  const first = m ? m[1].replace(/^\/+/, '').split('/')[0].toLowerCase() : '';
  openedByLink = first !== '' && first !== 'expo-development-client';
  restorePending = true;
}

/**
 * The tab to reopen on: the one the app was left on, as this launch's tabs first show, unless a launch link chose the
 * screen, or a tapped reminder that asks for Today is waiting (TR-152, src/reminders/openRequest.ts); none for Today,
 * where the tabs open. Read as the tabs draw, so it changes nothing: they say they have shown with `noteTabsShown`.
 */
export function tabToRestore(saved: TabKey): Exclude<TabKey, 'index'> | null {
  return !restorePending || openedByLink || peekOpenRequest() || saved === 'index' ? null : saved;
}

/**
 * The tabs have shown, on the saved tab or not: tabs that mount later in this launch open where they were sent. A
 * screen opened over the tabs can replace itself with a second copy of them (the first activity's "Not now", its
 * editor's way to Month), and that copy jumped to the saved tab instead (TR-146).
 */
export function noteTabsShown(): void {
  restorePending = false;
}
