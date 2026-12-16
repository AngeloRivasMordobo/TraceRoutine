/**
 * Lets TraceRoutine ask the system whether the Trace apps that send it habits are installed (docs/trace-family-v1.md
 * §3), so a habit made from one of their links can hide «Abrir en <app>» once that app is gone.
 *
 * `Linking.canOpenURL('traceobjective://')` only answers for the schemes an app declares:
 *  · Android 11+ (package visibility): one `<intent>` per scheme under `<queries>` in AndroidManifest.xml, with the
 *    VIEW action and the scheme (what React Native's canOpenURL resolves);
 *  · iOS: the scheme in Info.plist's `LSApplicationQueriesSchemes` (without it canOpenURL rejects).
 * Opening an app does not need them; telling "installed" from "not installed" does.
 *
 * Only the callers' schemes are declared, never any other app's, and never QUERY_ALL_PACKAGES: TraceObjective's and
 * TraceMastery's, in each of their three variants, since TraceRoutine has one build variant and a QA or development
 * build of either may send it a habit. The list is src/family/catalogue.ts's `QUERY_SCHEMES` (a config plugin cannot
 * import TypeScript); src/family/familyQueries.test.ts keeps the two equal. The plugin only adds: whatever other
 * plugins or libraries put in `<queries>` or in `LSApplicationQueriesSchemes` stays, and running it twice changes
 * nothing. `<queries>` needs no declaration in Play Console and is no permission.
 *
 * It also marks the config (`extra.familyQueries: true`, next to whatever `extra` holds), which reaches the app as
 * `Constants.expoConfig.extra`: src/family/native.ts believes a "not installed" only from a build with the
 * declarations, because without them Android 11+ answers no even for an installed app.
 *
 * Registered in app.json `plugins` as "./plugins/withFamilyQueries". A native change: it reaches a phone with the next
 * build, not with an update. Ported from TraceObjective's plugins/withFamilyQueries.js, without its variants.
 */
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

/** TraceObjective's and TraceMastery's schemes, production, QA and development. */
const FAMILY_SCHEMES = Object.freeze([
  'traceobjective',
  'traceobjective-qa',
  'traceobjective-dev',
  'tracemastery',
  'tracemastery-qa',
  'tracemastery-dev',
]);

const VIEW = 'android.intent.action.VIEW';

/** Whether an `<intent>` of `<queries>` is the VIEW intent for `scheme`. */
function isViewOf(intent, scheme) {
  const actions = (intent.action ?? []).map((a) => a?.$?.['android:name']);
  const schemes = (intent.data ?? []).map((d) => d?.$?.['android:scheme']);
  return actions.includes(VIEW) && schemes.includes(scheme);
}

/** Adds a `<queries>` VIEW intent for each scheme the manifest does not declare yet. */
function addQueries(manifest, schemes) {
  const root = manifest.manifest;
  root.queries = Array.isArray(root.queries) && root.queries.length > 0 ? root.queries : [{}];
  const declared = (scheme) => root.queries.some((q) => (q.intent ?? []).some((intent) => isViewOf(intent, scheme)));
  const queries = root.queries[0];
  for (const scheme of schemes) {
    if (declared(scheme)) continue;
    queries.intent = [...(queries.intent ?? []), { action: [{ $: { 'android:name': VIEW } }], data: [{ $: { 'android:scheme': scheme } }] }];
  }
  return manifest;
}

/** Adds the schemes to Info.plist's `LSApplicationQueriesSchemes`, keeping the ones already there. */
function addQueriesSchemes(infoPlist, schemes) {
  const current = Array.isArray(infoPlist.LSApplicationQueriesSchemes) ? infoPlist.LSApplicationQueriesSchemes : [];
  infoPlist.LSApplicationQueriesSchemes = [...current, ...schemes.filter((s) => !current.includes(s))];
  return infoPlist;
}

function withFamilyQueries(config) {
  config = { ...config, extra: { ...config.extra, familyQueries: true } };
  config = withAndroidManifest(config, (c) => {
    c.modResults = addQueries(c.modResults, FAMILY_SCHEMES);
    return c;
  });
  return withInfoPlist(config, (c) => {
    c.modResults = addQueriesSchemes(c.modResults, FAMILY_SCHEMES);
    return c;
  });
}

module.exports = withFamilyQueries;
module.exports.FAMILY_SCHEMES = FAMILY_SCHEMES;
module.exports.addQueries = addQueries;
module.exports.addQueriesSchemes = addQueriesSchemes;
