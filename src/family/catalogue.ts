/**
 * The Trace family as TraceRoutine knows it: the catalogue of docs/trace-family-v1.md §1, copied as data. Each app's
 * key, its name (never translated), its link scheme in each build variant, and its production store ids. Checked on
 * 2026-12-16 against each repository's app config and the public store listings (the contract's own table).
 *
 * TraceRoutine has one build variant and one scheme, `traceroutine`, so every variant of a sibling may call it: a QA
 * build of TraceObjective sends `from=traceobjective-qa`, and the way back goes to that build (§1, "Variants").
 *
 * Pure data and lookups, no React Native: Vitest runs it in Node. plugins/withFamilyQueries.js keeps its own copy of
 * `QUERY_SCHEMES` (a config plugin cannot import TypeScript), and src/family/familyQueries.test.ts keeps both equal.
 */

/** The family's build variants (§1): production, QA and development. */
export type Variant = 'production' | 'qa' | 'development';
export const VARIANTS: readonly Variant[] = ['production', 'qa', 'development'];

export type FamilyKey = 'physique' | 'calorie' | 'routine' | 'costs' | 'emotion' | 'mastery' | 'objective' | 'agenda';
export const FAMILY_KEYS: readonly FamilyKey[] = ['physique', 'calorie', 'routine', 'costs', 'emotion', 'mastery', 'objective', 'agenda'];

export interface FamilyApp {
  key: FamilyKey;
  /** Its name, never translated ("TraceObjective"). */
  name: string;
  /** Its link scheme in each variant. */
  schemes: Readonly<Record<Variant, string>>;
  /** Its production app's Google Play package. */
  android: string;
  /** Its production app's App Store id; null while it is not on the App Store. */
  ios: string | null;
}

/** One scheme for every variant (TraceRoutine, TraceCosts). */
const shared = (scheme: string): Record<Variant, string> => ({ production: scheme, qa: scheme, development: scheme });
/** The family's pattern: `name`, `name-qa`, `name-dev`. */
const perVariant = (scheme: string): Record<Variant, string> => ({ production: scheme, qa: `${scheme}-qa`, development: `${scheme}-dev` });

export const FAMILY: Readonly<Record<FamilyKey, Readonly<FamilyApp>>> = {
  physique: { key: 'physique', name: 'TracePhysique', schemes: perVariant('tracephysique'), android: 'com.tracephysique.app', ios: '6825148794' },
  calorie: { key: 'calorie', name: 'TraceCalorie', schemes: perVariant('tracecalorie'), android: 'com.tracecalorie.app', ios: '6832439606' },
  routine: { key: 'routine', name: 'TraceRoutine', schemes: shared('traceroutine'), android: 'app.traceroutine', ios: '6825586710' },
  costs: { key: 'costs', name: 'TraceCosts', schemes: shared('tracecosts'), android: 'com.tracecosts.app', ios: '6825349103' },
  emotion: { key: 'emotion', name: 'TraceEmotion', schemes: perVariant('traceemotion'), android: 'com.traceemotion.app', ios: '6832832554' },
  mastery: { key: 'mastery', name: 'TraceMastery', schemes: perVariant('tracemastery'), android: 'com.tracemastery.app', ios: '6846588127' },
  objective: { key: 'objective', name: 'TraceObjective', schemes: perVariant('traceobjective'), android: 'com.traceobjective.app', ios: '6846552944' },
  agenda: { key: 'agenda', name: 'TraceAgenda', schemes: perVariant('traceagenda'), android: 'com.traceagenda.app', ios: null },
};

/** TraceRoutine itself: its one scheme, which every link to it carries and the way back names as `app`. */
export const OWN_KEY: FamilyKey = 'routine';
export const OWN_SCHEME = FAMILY.routine.schemes.production;

/**
 * The apps that send TraceRoutine a habit to create in this version (§5): TraceObjective's actions (TO-71) and
 * TraceMastery's skills. A habit made from one of their links shows «Abrir en …», so these are the schemes TraceRoutine
 * asks the system about (§3, F6), every variant of each, since TraceRoutine's one variant serves all of theirs.
 */
export const CALLERS: readonly FamilyKey[] = ['objective', 'mastery'];

/** The schemes the build declares to the system (Android `<queries>`, iOS `LSApplicationQueriesSchemes`), in order. */
export const QUERY_SCHEMES: readonly string[] = CALLERS.flatMap((key) => VARIANTS.map((v) => FAMILY[key].schemes[v]));

export const isFamilyKey = (value: unknown): value is FamilyKey => (FAMILY_KEYS as readonly unknown[]).includes(value);

/**
 * The app a scheme belongs to, in any variant, or null when it is no catalogue scheme. Schemes are matched as written
 * (lower case): a link's `from` names a scheme the caller declared, never a variation of it.
 */
export function appOfScheme(scheme: unknown): FamilyKey | null {
  if (typeof scheme !== 'string') return null;
  for (const key of FAMILY_KEYS) if (VARIANTS.some((v) => FAMILY[key].schemes[v] === scheme)) return key;
  return null;
}

/**
 * The production app's store page for the phone's system (§1, "Store pages"): the App Store on iOS, Google Play on
 * Android, nothing on the web (F5) or for an app with no store id on that system (TraceAgenda on iOS).
 */
export function storeUrl(key: FamilyKey, platform: string): string | null {
  const app = FAMILY[key];
  if (platform === 'ios') return app.ios && /^\d+$/.test(app.ios) ? `https://apps.apple.com/app/id${app.ios}` : null;
  if (platform === 'android') return `https://play.google.com/store/apps/details?id=${encodeURIComponent(app.android)}`;
  return null;
}
