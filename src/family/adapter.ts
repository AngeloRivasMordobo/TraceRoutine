/**
 * The one seam between the family logic and the phone (ported from TraceObjective's src/integrations/adapter.ts). The
 * app's adapter is React Native's `Linking` (src/family/native.ts); the tests use `createFakeAdapter`, which behaves
 * as the systems do:
 *  · `canOpen` — a reliable answer only for the schemes the build declared (docs/trace-family-v1.md §3,
 *    plugins/withFamilyQueries.js). Without them iOS rejects, and Android 11+ answers no even for an installed app (its
 *    package visibility hides every app the manifest's `<queries>` does not name). A yes is always true. The web
 *    always says yes;
 *  · `open` — resolves once the system opened the URL; rejects when no app handles it (the app is not installed).
 * So the client believes a no only from a build that `declared` the scheme it asked about.
 *
 * Phase 1 only opens links: nothing here reads another app's data.
 */
export interface FamilyAdapter {
  /** `Platform.OS`: 'ios', 'android' or 'web'. */
  readonly platform: string;
  /** Whether this build declared the callers' schemes to the system: false in Expo Go and in a build without the plugin. */
  readonly declared: boolean;
  /** Whether an installed app handles the URL, as the system answers (see `declared`). */
  canOpen(url: string): Promise<boolean>;
  /** Hands the URL to the system; rejects when nothing can open it. */
  open(url: string): Promise<void>;
}

export interface FakeAdapterOptions {
  platform?: string;
  /** The schemes of the apps "installed" on the fake phone ('traceobjective'). */
  installed?: readonly string[];
  /** The build did not declare the schemes (Expo Go, a build without the plugin). */
  undeclared?: boolean;
  /** Opening a store page fails too (no store app, a managed phone). */
  noStore?: boolean;
}

export interface FakeAdapter extends FamilyAdapter {
  /** Every URL opened, in order. */
  readonly opened: string[];
  /** Every URL asked about, in order. */
  readonly asked: string[];
  install(scheme: string): void;
  uninstall(scheme: string): void;
}

const schemeOfUrl = (url: string) => /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1].toLowerCase() ?? '';

/** A phone for the tests: the apps in `installed` open, the others reject; https pages open. */
export function createFakeAdapter(options: FakeAdapterOptions = {}): FakeAdapter {
  const platform = options.platform ?? 'android';
  const installed = new Set(options.installed ?? []);
  const opened: string[] = [];
  const asked: string[] = [];
  const handles = (url: string) => {
    const scheme = schemeOfUrl(url);
    return scheme === 'https' ? !options.noStore : installed.has(scheme);
  };
  return {
    platform,
    declared: !options.undeclared,
    opened,
    asked,
    install: (scheme) => void installed.add(scheme),
    uninstall: (scheme) => void installed.delete(scheme),
    async canOpen(url) {
      asked.push(url);
      if (platform === 'web') return true;
      if (options.undeclared) {
        // iOS: React Native's Linking rejects a scheme missing from LSApplicationQueriesSchemes. Android 11+: without
        // <queries> the app is not visible, so canOpenURL resolves false.
        if (platform === 'ios') throw new Error(`Unable to open URL: ${url}. Add the scheme to LSApplicationQueriesSchemes.`);
        return false;
      }
      return handles(url);
    },
    async open(url) {
      if (platform !== 'web' && !handles(url)) throw new Error(`No app handles ${url}`);
      opened.push(url);
    },
  };
}
