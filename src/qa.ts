/**
 * Whether this is a QA build (TR-161): one built with the `qa` profile of eas.json, which sets EXPO_PUBLIC_QA_BUILD=1,
 * or the one CI builds on its runner for the end-to-end flows (.github/workflows/e2e.yml, TR-76), which never leaves
 * it. Expo writes the value into this file as Metro transforms it, and metro.config.js puts every EXPO_PUBLIC_ value
 * into Metro's cache key, so a bundle never takes this file as it was transformed for the other kind of build (with CI
 * set, or under `expo export`, Metro reuses its cache: a store bundle made after a QA one came out a QA build). A build
 * is a QA build or not for good, and no store build is one: src/release/storeConfig.test.ts fails if the `production`
 * profile, or a build profile a submit profile sends, sets the variable, if any other file reads it, or if Metro's
 * cache key stops holding it.
 *
 * What a QA build does differently asks this flag, and nothing else reads the variable. Five things:
 * - a backup's import keeps every activity active, past the limit of 5 (`importSnapshot` in src/store/appStore.ts),
 *   so the device measurements of docs/performance.md can load 7 and 10 activities;
 * - the link traceroutine://qa/seed replaces the data with a fixed start and pins "today" to the link's date until the
 *   app is relaunched (src/navigation/qaSeed.ts, `seedForQa` in src/store/appStore.ts), the end-to-end tests' start
 *   (TR-76);
 * - that link's `pro=1` turns Pro on until the app is relaunched (src/purchases/owned.ts), so the Pro features can be
 *   tested without a purchase;
 * - that link's `store=demo` puts a made-up store behind the Pro screen until the app is relaunched
 *   (src/purchases/demo.ts, `setDemoStoreForQa` in src/purchases/config.ts): two plans at prices that read "DEMO",
 *   which charge nothing and keep nothing, so the purchase can be walked through with no store account and no key
 *   (TR-96);
 * - that link's `editor=conversation` opens a new activity in the conversational editor until the app is relaunched
 *   (src/store/experiments.ts), an experiment no store build shows yet (TR-98).
 */
export const QA_BUILD = process.env.EXPO_PUBLIC_QA_BUILD === '1';
