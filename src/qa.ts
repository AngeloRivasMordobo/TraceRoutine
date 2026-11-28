/**
 * Whether this is a QA build (TR-161): one built with the `qa` profile of eas.json, which sets EXPO_PUBLIC_QA_BUILD=1,
 * or the one CI builds on its runner for the end-to-end flows (.github/workflows/e2e.yml, TR-76), which never leaves
 * it. Expo writes the value into the bundle as it is built, so a build is a QA build or not for good, and no store
 * build is one: src/release/storeConfig.test.ts fails if the `production` profile, or a build profile a submit profile
 * sends, sets the variable, or if any other file reads it.
 *
 * What a QA build does differently asks this flag, and nothing else reads the variable. Two things:
 * - a backup's import keeps every activity active, past the limit of 5 (`importSnapshot` in src/store/appStore.ts),
 *   so the device measurements of docs/performance.md can load 7 and 10 activities;
 * - the link traceroutine://qa/seed replaces the data with a fixed start and pins "today" to the link's date until the
 *   app is relaunched (src/navigation/qaSeed.ts, `seedForQa` in src/store/appStore.ts), the end-to-end tests' start
 *   (TR-76).
 */
export const QA_BUILD = process.env.EXPO_PUBLIC_QA_BUILD === '1';
