/**
 * What TraceRoutine does with the family links on a phone, through a `FamilyAdapter` (src/family/adapter.ts), so the
 * tests run it on a fake phone: hand a habit's id back to the app that asked for it, once; tell whether that app is
 * still installed; and open it with «Abrir en <app>», or its store page when it does not open.
 *
 * Which apps are installed never leaves the phone (docs/trace-family-v1.md §3): nothing here logs, tracks or reports
 * it, and src/family/family.test.ts keeps this folder free of the analytics and of `console`.
 */
import type { FamilyOrigin } from '../engine/types';
import type { FamilyAdapter } from './adapter';
import { QUERY_SCHEMES, storeUrl } from './catalogue';
import { linkedUrl, openUrl, originApp, readOrigin } from './links';

/** The habits whose id went back already, in this run of the app. */
const linked = new Set<string>();

/**
 * The way back (§2), sent once per habit, right after it is created from a `new` link: only to a catalogue scheme
 * (the link's `from`, checked by `linkedUrl`), never on the web (F5), never twice for the same habit, and never for
 * an id the caller would refuse. Opening it brings the caller to the front; if the caller has gone, nothing happens.
 * Resolves to whether it was handed to the system.
 */
export async function sendLinked(adapter: FamilyAdapter, origin: FamilyOrigin | null | undefined, id: string): Promise<boolean> {
  const url = linkedUrl(origin, id);
  if (!url || adapter.platform === 'web' || linked.has(id)) return false;
  linked.add(id);
  try {
    await adapter.open(url);
    return true;
  } catch {
    return false;
  }
}

/** For the tests: forget which habits went back. */
export function resetLinked(): void {
  linked.clear();
}

/**
 * Whether the app of `scheme` is installed: true, false, or null when that is not known — on the web, when the system
 * fails, or when it says no for a scheme this build did not declare (Expo Go, a build without the plugin, a caller
 * outside `QUERY_SCHEMES`), since Android 11+ then says no even for an installed app.
 */
export async function installedOf(adapter: FamilyAdapter, scheme: string): Promise<boolean | null> {
  if (adapter.platform === 'web') return null;
  try {
    if (await adapter.canOpen(`${scheme}://`)) return true;
    return adapter.declared && QUERY_SCHEMES.includes(scheme) ? false : null;
  } catch {
    return null;
  }
}

/** Every declared caller scheme, asked one by one. */
export async function installedAll(adapter: FamilyAdapter): Promise<Record<string, boolean | null>> {
  const out: Record<string, boolean | null> = {};
  for (const scheme of QUERY_SCHEMES) out[scheme] = await installedOf(adapter, scheme);
  return out;
}

/**
 * Whether a habit shows «Abrir en <app>»: it came from a catalogue app, and that app is installed or nobody can tell
 * (§3: the button then falls back to the store page). Hidden once the app is known to be gone, and on the web.
 */
export function showsOpenIn(origin: FamilyOrigin | null | undefined, installed: boolean | null, platform: string): boolean {
  return platform !== 'web' && readOrigin(origin) !== null && installed !== false;
}

export type OpenResult = 'opened' | 'store' | 'none';

/**
 * «Abrir en <app>»: what the habit's `ref` names, in the build of the app it came from. When that does not open (the
 * app has gone and nobody could tell), the production app's store page; nothing when there is none on this system.
 */
export async function openInOrigin(adapter: FamilyAdapter, origin: FamilyOrigin | null | undefined): Promise<OpenResult> {
  const url = openUrl(origin);
  const o = readOrigin(origin);
  if (!url || !o || adapter.platform === 'web') return 'none';
  try {
    await adapter.open(url);
    return 'opened';
  } catch {
    // Not installed after all: its store page, as a family card's unknown state does (§4).
  }
  const store = storeUrl(originApp(o), adapter.platform);
  if (!store) return 'none';
  try {
    await adapter.open(store);
    return 'store';
  } catch {
    return 'none';
  }
}
