/**
 * The app's links (TR-17): traceroutine://today, traceroutine://month and traceroutine://new, the Trace family's
 * traceroutine://item/<id> and family/… (docs/trace-family-v1.md §2), the editors' unsaved changes a link must not
 * take away (TR-158), and the tab the app reopens on (TR-146). Pure TypeScript, no React Native:
 * `app/+native-intent.tsx` applies it to every URL that opens the app, the editor holds its changes with it, the tabs
 * layout restores the tab with it, and Vitest tests it.
 */
import { isContractPath, readItemLink } from '../family/links';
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
 * The Trace family's routes (docs/trace-family-v1.md §2): traceroutine://item/<id>?v=1 opens that activity's editor,
 * where every other screen opens an activity; whether one has that id is the editor's to check (an id it does not
 * know closes it onto the tabs). traceroutine://family/linked and family/open name nothing in TraceRoutine, and an
 * item link of another version or with an id outside the contract's pattern carries nothing it can read: they open
 * the app on its first screen, as traceroutine:// does, never the screen for a link the app has no screen for.
 * Null for any other path.
 */
function familyPath(path: string, query: string): string | null {
  if (!isContractPath(path)) return null;
  const id = readItemLink(path, query);
  return id ? `${ALIASES.new}?id=${id}` : '/';
}

/**
 * The path expo-router should open for a URL the system hands the app: an alias's route, with the link's query kept
 * (traceroutine://new?name=Read opens the editor with the name filled in), or a family route's (`familyPath`);
 * every other URL as it came.
 */
export function resolveSystemPath(url: string): string {
  const m = APP_LINK.exec(url);
  if (!m) return url;
  const name = m[1].replace(/^\/+|\/+$/g, '').toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ALIASES, name)) return ALIASES[name] + m[2];
  return familyPath(m[1], m[2]) ?? url;
}

/**
 * An editor with unsaved changes (TR-158), as `openLink` sees it: app/editor.tsx holds one with `holdDraft` from the
 * first change until it closes.
 */
export interface Draft {
  /** Whether its changes are still unsaved: false once they are saved or let go, as the editor closes. */
  unsaved(): boolean;
  /** Puts the question the editor's back asks, "You have unsaved changes": true for Discard, false for Keep editing. */
  ask(): Promise<boolean>;
  /** Discard: the changes are let go, so nothing asks again as the editor closes. */
  discard(): void;
  /** Closes every editor, back to the tabs (or into them, with nothing under the editor), once each has let go. */
  close(): void;
}

/** The editors holding unsaved changes, the one opened last at the end. */
const drafts: Draft[] = [];

/** Holds an editor's changes against the links that come while the app is open, until the function returned is called. */
export function holdDraft(draft: Draft): () => void {
  drafts.push(draft);
  return () => {
    const i = drafts.indexOf(draft);
    if (i >= 0) drafts.splice(i, 1);
  };
}

/**
 * Whether an editor other than `own` still has unsaved changes: the edit under a new activity's editor that
 * traceroutine://new opened over it (TR-144). Create there goes back to it rather than to Month (TR-37).
 */
export const heldElsewhere = (own: Draft): boolean => drafts.some((d) => d !== own && d.unsaved());

/**
 * traceroutine://new's route, its query or fragment kept: a new activity's editor, which a link reaches without closing
 * it (TR-144). An activity's own editor (traceroutine://item/<id>, which names an `id`) is not: it asks first, as a
 * tab's link does, so an edit with changes is never put under a second one.
 */
const opensEditor = (path: string) =>
  (path === ALIASES.new || path.startsWith(`${ALIASES.new}?`) || path.startsWith(`${ALIASES.new}#`)) && !/[?&]id=/.test(path);

/** The link waiting for the answer to an editor's question, and how it goes on: with its path, or dropped (null). */
let waiting: { path: string; settle: (path: string | null) => void } | null = null;

/**
 * The path for a link that comes while the app is open: `resolveSystemPath`'s, at once. While an editor has unsaved
 * changes, every link but the editor's own (traceroutine://new) would take them away: one that opens a tab closes the
 * editor as the tabs come up, before any of the editor's guards hears of it, and one the app has no screen for covers it
 * with a screen whose "Go to Today" closes it (TR-158). Such a link waits for the question the editor's back asks:
 * "Keep editing" drops it (null), so the app stays on the editor; "Discard" lets every editor's changes go, closes
 * them, and lets the link on, which then opens what it names over the tabs. A link that comes while the question is up
 * waits for the same answer, and only the newest goes on. If the question cannot be put, the link goes on as before.
 */
export function openLink(url: string): string | Promise<string | null> {
  let path: string;
  try {
    path = resolveSystemPath(url);
  } catch {
    path = '/'; // a URL that cannot be read opens Today (app/+native-intent.tsx), which would close the editor too
  }
  const asker = drafts.findLast((d) => d.unsaved());
  if (!asker || opensEditor(path)) return path;
  return new Promise<string | null>((settle) => {
    const asking = waiting !== null;
    waiting?.settle(null);
    waiting = { path, settle };
    if (asking) return;
    /** Discard (true), Keep editing (false), or no answer at all (null): the link goes on as it would have. */
    const reply = (discard: boolean | null) => {
      const link = waiting;
      waiting = null;
      if (!link) return;
      if (discard) {
        try {
          const held = drafts.filter((d) => d.unsaved());
          for (const d of held) d.discard();
          held.at(-1)?.close();
        } catch {
          // The link goes on all the same: one that opens a tab closes the editors itself as the tabs come up.
        }
      }
      link.settle(discard === false ? null : link.path);
    };
    try {
      asker.ask().then(reply, () => reply(null));
    } catch {
      reply(null);
    }
  });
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
  // A family link that opens the app on its first screen (family/linked, family/open, an item link it cannot read)
  // opens it as the app's icon does, on the tab it was left on.
  const plainOpen = !!m && familyPath(m[1], m[2]) === '/';
  openedByLink = first !== '' && first !== 'expo-development-client' && !plainOpen;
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
