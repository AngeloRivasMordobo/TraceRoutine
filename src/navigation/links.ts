/**
 * The app's links (TR-17): traceroutine://today, traceroutine://month and traceroutine://new. Pure TypeScript,
 * no React Native: `app/+native-intent.tsx` applies it to every URL that opens the app, and Vitest tests it.
 */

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
