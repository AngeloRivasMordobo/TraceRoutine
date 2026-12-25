# Performance and size (TR-78)

What TR-78 asks for, what the code does about it, what has been measured and what is still to measure on devices. Device rows are filled in during QA on a release build: the EAS `qa` profile for the rows that import a backup of 7 or 10 activities (see [The QA build](#the-qa-build-tr-161)), and `preview` or `production` for the others. A development client loads its JavaScript from Metro, so it is not representative.

## Targets

| Area | Target (TR-78) |
| --- | --- |
| Cold start | Under 2 s on a mid-range Android (reference: a two-year-old Samsung Galaxy A) and under 1.5 s on a three-year-old iPhone |
| Month grid | No dropped frames while scrolling and tapping cells with 10 activities × 31 days |
| Month grid render | Under 50 ms for 7 activities × 31 days (TR-48) |
| Download size | Under 40 MB on both stores |
| Share month | The image of a month generated in under 1 s on a mid-range phone (TR-92) |
| The year's heatmap | The 12 months of miniature grids worked out in under 200 ms in Node, for 7 activities with a year of history (TR-97) |
| Battery | No background work beyond rescheduling the daily reminders |
| Build | Hermes on; optimised images and fonts; no charting library |

## What the code does

- **Hermes.** Expo SDK 57 uses Hermes by default and `app.json` does not change `jsEngine`. `expo export` writes Hermes bytecode (`.hbc`) for both platforms.
- **No charting library.** Stats draws its trend line with `react-native-svg` (`Polyline`), and `package.json` has no chart dependency.
- **Icons one file at a time.** `src/ui/icons.tsx` imports each of its 45 Phosphor icons from `phosphor-react-native/src/icons/<Name>`. The package root re-exports about 1,500 icons, each with six weights. Types still come from the root, through `import type`.
- **Fonts one weight at a time.** `app/_layout.tsx` loads Inter 400 and 500 from `@expo-google-fonts/inter/400Regular` and `/500Medium`. The package root requires all 18 font files (6.2 MB). These are the same two font files as before, so text looks exactly the same.
- **The engine reads each history once per log lookup** (TR-78 and TR-48, commit 0b083ed). The store hands out one lookup per logs object. The rules that count from the last time keep what they work out per lookup and activity, instead of walking the history again for every cell.

## Measured: JavaScript and assets per platform

Measured with `EXPO_NO_TELEMETRY=1 npx expo export --platform android --platform ios`. 1 MB is 1,000,000 bytes, as `expo export` prints it. Measured on 2026-11-21 with Expo SDK 57.0.17, React Native 0.86.3, hermes-compiler 250829098.0.17, phosphor-react-native 3.0.6 and @expo-google-fonts/inter 0.4.2. "Before" is commit 0b083ed, "after" is the commit that added this file (same code, new imports).

| Platform | | Before (0b083ed) | After | Budget (CI) |
| --- | --- | --- | --- | --- |
| Android | Bundle | 13.01 MB (13,005,010 B) | 6.90 MB (6,896,739 B) | 8 MB |
| Android | Assets | 7.20 MB, 45 files | 1.67 MB, 29 files | 2 MB |
| Android | Total | 20.21 MB | 8.57 MB | |
| iOS | Bundle | 12.79 MB (12,792,337 B) | 6.68 MB (6,681,634 B) | 8 MB |
| iOS | Assets | 6.24 MB, 41 files | 0.71 MB, 25 files | 2 MB |
| iOS | Total | 19.03 MB | 7.39 MB | |

The source maps of the new export show what ships. On each platform that is the 45 icon files with their weight definitions and Phosphor's shared base, nothing from the package root, and Inter 400 and 500 (685 KB).

Each Phosphor icon file still imports its types from the package root (`import { type Icon, … }`), and Babel drops that import today. If a toolchain change ever kept it, the whole package would come back, and the budget would fail.

What is left in the assets:

- **Android: Material Symbols 400 (964 KB).** expo-router's native-tabs code requires `expo-symbols`, which loads this font on Android. The app never draws with it. Removing it means changing expo-router or stubbing the module in Metro. That has not been done. Because of this font, Android sits 0.33 MB under the asset budget.
- **Both platforms: about 23 KB of PNGs** from expo-router and React Navigation.

### With the purchase SDK (TR-96, measured 2026-12-20)

`react-native-purchases` 11.1.1 carries a second implementation for where there is no native module (Expo Go, the web), built on RevenueCat's web SDK (`@revenuecat/purchases-js-hybrid-mappings`, 1.05 MB of JavaScript), and requires it as it loads on every platform. A phone's build never runs it. `metro.config.js` resolves that package to an empty module on iOS and Android; the app asks for the SDK only where its native module is linked (`src/purchases/sdk.native.ts`), and with that module the SDK never takes its browser mode. `src/release/bundleSize.test.ts` keeps both halves.

| Platform | Bundle before the SDK | With the SDK whole | With its web half left out | Budget (CI) |
| --- | --- | --- | --- | --- |
| Android | 7.71 MB | 9.65 MB (9,648,486 B) | 7.88 MB (7,876,250 B) | 8 MB |
| iOS | 7.48 MB | 9.41 MB (9,414,825 B) | 7.64 MB (7,641,349 B) | 8 MB |

With the Trace family links on top (TR-166, measured 2026-12-21): Android 7.90 MB (7,897,741 B) and iOS 7.66 MB (7,663,606 B), 0.02 MB more on each.

Android is 0.10 MB under the bundle budget: the next feature of any size has to find its room, or the budget be raised with a measurement on the devices below.

These are the JavaScript and assets that a build embeds. The store download also carries the native code (Hermes, React Native, the Expo modules), so download size is measured in the stores (see the device table).

## Measured: the engine, in Node (not on a device)

Setup: Node 22.23 on an Apple M5 Max. 10 activities with a year of history (2,103 logs), covering every kind of frequency: daily, every N days (following the calendar and counting from the last time), set weekdays, times per week, and cycles (following the calendar and counting from the last time). Month: November 2026. Each number is the median of 21 runs (11 for Stats), and three separate runs agreed to within 0.8 ms.

| What | 738c76f (before 0b083ed) | 0b083ed |
| --- | --- | --- |
| Month grid, with a new lookup (what a tap triggers) | 21 ms | 2.0 ms |
| Month grid, same lookup (a re-render with no new log) | 21 ms | 1.5 ms |
| All of Stats (month, best month, weekday pattern, 12-week trend), new lookup | 87 ms | 8.4 ms |

A phone running Hermes is several times slower than this. For TR-48's 50 ms and TR-78's frames, only the device rows count.

### The shared month's image (TR-92)

Sharing a month has three steps: laying the image out, drawing it, and making the PNG. Only the first is JavaScript, and it is the only one Node can measure: `buildMonthGrid` and `shareMonthImage` (`src/ui/share/monthImage.ts`), as a story, with a year of history and a new lookup each run. Measured on 2026-12-02 with Node 22.23 on the same machine, median of 21 runs:

| What | Time | Shapes drawn |
| --- | --- | --- |
| 5 activities (1,384 logs) | 1.2 ms | 48 |
| 12 activities (3,327 logs) | 2.5 ms | 76 |

`src/ui/share/monthImage.test.ts` fails over 50 ms. The image is a few dozen shapes, since the days of one paint are one path. Drawing it and making the PNG are react-native-svg's (`toDataURL`), in native code: a bitmap of 1080 × 1080 or 1080 × 1920 pixels, compressed as PNG. Only the device rows say how long that takes.

### The year's heatmap (TR-97)

The advanced stats draw the last 12 months as 12 miniature grids, and can share them as an image. The model is `yearHeatmap` (`src/stats/advancedModel.ts`), which builds Month's own grid for each of the 12 months, and the drawing is laid out by `heatmap` (`src/ui/share/yearImage.ts`). Measured on 2026-12-02 with Node 22.23 on the same machine, for 7 activities with a year of history (2,047 logs, one activity of each kind of frequency) and a new lookup each run, median of 21 runs:

| What | Time |
| --- | --- |
| The 12 grids (`yearHeatmap`) | 10.6 ms |
| The heatmap laid out on the screen's card (`heatmap`) | 2.2 ms |
| The year's image laid out, as a story (`shareYearImage`) | 2.2 ms |

`src/stats/advancedModel.test.ts` and `src/ui/share/yearImage.test.ts` fail over 200 ms. The 12 grids are 2,555 days drawn as 31 shapes, since all the days of one paint are one path; those paths hold 377 KB of path data, which react-native-svg parses in native code as the screen opens. Node cannot measure that: the device rows do.

## What CI checks

The "Lint · typecheck · tests" job in `.github/workflows/ci.yml` runs two more steps after the tests:

1. `EXPO_NO_TELEMETRY=1 npx expo export --platform android --platform ios --output-dir dist` bundles both platforms the way a release does. So every pull request also proves that native bundling still works.
2. `node scripts/bundle-budget.mjs dist` fails when a platform has more than 8 MB of bundle or 2 MB of assets, or when the export is missing a platform.

`npm test` also runs `src/release/bundleSize.test.ts`. It checks four things:

- No import takes a value from the root of `phosphor-react-native` or `@expo-google-fonts/inter`.
- Every icon comes from a file that the installed package publishes.
- Inter loads only 400 and 500.
- The budget script itself works, and CI and this file quote the same limits.

To check locally, run the same two commands (`dist/` is gitignored).

## Changing icons, fonts or the budget

- **Adding an icon.** Import it in `src/ui/icons.tsx` from `phosphor-react-native/src/icons/<Name>` (the file name, without "Icon"). Never import it from the package root. `tsconfig.json` maps these paths to the package's `.d.ts` files. Without that mapping, a checkout with no `expo-env.d.ts` (it is not in git, so CI never has one) type-checks Phosphor's own source and fails on its `className` prop (`icon-base.tsx:48`).
- **Adding a font weight.** Nocturne uses Inter 400 and 500 only. Each extra weight adds about 0.34 MB of assets, and on Android one more is enough to go over the 2 MB budget.
- **Raising a limit.** Only do it on purpose. Change `BUDGET` in `scripts/bundle-budget.mjs`, update the numbers in "What CI checks" above (the test reads them), and add a line under "Changes" saying what grew and why.

## Device measurements (to fill in during QA)

| Measure | How | Target | Device | OS | Build | Result | Date |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Cold start, Android | `adb shell am force-stop app.traceroutine`, then `adb shell am start -W -n app.traceroutine/.MainActivity`. Take `TotalTime`, median of 5 runs | < 2,000 ms | | | | | |
| Cold start, iPhone | Xcode › Instruments › App Launch, on the device, median of 5 runs | < 1,500 ms | | | | | |
| Month grid, 5 activities, Android | `adb shell dumpsys gfxinfo app.traceroutine reset`. Then scroll the grid, change months and tap cells for 10 s. Then `adb shell dumpsys gfxinfo app.traceroutine` and read "Janky frames" | 0 janky frames | | | | | |
| Month grid, 10 activities, Android | The same, on a QA build, after importing a JSON backup that has 10 active activities ("Import backup" › "Replace everything") | 0 janky frames | | | | | |
| Month grid, 10 activities, iPhone | Instruments › Animation Hitches, same QA build, backup and gestures | No hitches | | | | | |
| Month grid render, 7 activities, Android (TR-48) | Import a JSON backup that has 7 active activities and a year of logs ("Import backup" › "Replace everything"). Use a QA build with the grid timer (see below). Tap 5 past cells, then change months 5 times with ‹ ›. Read the lines with `adb logcat -s ReactNativeJS`. Take the median of the taps and of the month changes | < 50 ms for each | | | | | |
| Month grid render, 7 activities, iPhone (TR-48) | The same backup, build and gestures. Read the lines in Console.app, with the iPhone connected and Action › Include Info Messages on, searching for "grid ms" | < 50 ms for each | | | | | |
| Share month, Android (TR-92) | A QA build with the share timer (see below), on the sample data. Month › the share button › Share, as a square and as a story, 5 times each. Read the lines with `adb logcat -s ReactNativeJS`, searching for "share ms". Take the median of each format | < 1,000 ms for each | | | | | |
| Share month, iPhone (TR-92) | The same build and taps. Read the lines in Console.app, searching for "share ms" | < 1,000 ms for each | | | | | |
| Advanced stats, 7 activities, Android (TR-97) | A QA build opened with the seed link and `&pro=1`, then a JSON backup that has 7 active activities and a year of logs ("Import backup" › "Replace everything"). Stats › "Advanced stats", 5 times, with the screen timer (see below). Read the lines with `adb logcat -s ReactNativeJS`, searching for "advanced ms". Then scroll the screen for 10 s and read "Janky frames" as for the Month grid | No target in TR-97: note the median, and 0 janky frames | | | | | |
| Advanced stats, 7 activities, iPhone (TR-97) | The same build, backup and taps. Read the lines in Console.app, searching for "advanced ms" | The same | | | | | |
| Download size, Google Play | Play Console › App bundle explorer › download size of the release | < 40 MB | | | | | |
| Download size, App Store | App Store Connect › TestFlight › the build › App Store file sizes | < 40 MB | | | | | |
| Background work | Android: `adb shell dumpsys alarm` and `adb shell dumpsys jobscheduler` list only the reminders. iPhone: Settings › Battery after a day with reminders on | Reminders only | | | | | |

The grid timer for the TR-48 rows is temporary and never committed. In `MonthGrid` (`src/ui/month/MonthGrid.tsx`), add `const t0 = performance.now()` as its first line and `useLayoutEffect(() => console.log('grid ms', performance.now() - t0))` after its last hook, with `useLayoutEffect` imported from `react`. It runs from the start of the render, which builds the grid, to the moment React has committed the new cells. A release build needs these two calls: `console.time` prints nothing there, and React's Profiler reports only in a profiling build.

The share timer for the TR-92 rows is temporary too. In `ShareSheet` (`src/ui/share/ShareSheet.tsx`), in `share`, add `const t0 = performance.now()` before the `shareSvg` call, and pass it `send: async (name, png) => { console.log('share ms', performance.now() - t0); await shareImage(name, png); }`. It runs from the tap on Share to the moment the PNG is ready for the share sheet, so it leaves out the time the system share sheet takes to come up.

The screen timer for the TR-97 rows is temporary as well. In `AdvancedStats` (`app/advanced-stats.tsx`), add `const t0 = performance.now()` as its first line and `useLayoutEffect(() => console.log('advanced ms', performance.now() - t0))` after its last hook. It runs from the start of the render, which builds the 12 grids, to the moment React has committed the screen; the native drawing of the heatmap's paths comes after it, so watch the screen open too.

## The QA build (TR-161)

A store build brings in no more active activities than the limit of 5 allows when it imports a backup, as everywhere else: the ones over the limit come in archived (TR-161). The rows above that load 7 or 10 activities need a build that keeps them all active:

```sh
npx eas build --profile qa --platform android
npx eas build --profile qa --platform ios
```

- **What it is.** The `qa` profile of `eas.json` is a release build, like `preview`: the JavaScript is bundled into the app as Hermes bytecode, with no Metro. It is built for internal distribution: EAS gives a link to install it. On Android it is an APK. On an iPhone it is an ad hoc build, so the iPhone has to be registered first (`npx eas device:create`). If Android refuses to install it over the Google Play build (they are signed with different keys), uninstall the Play build first; its data goes with it.
- **What changes.** The profile sets `EXPO_PUBLIC_QA_BUILD=1`, which Expo writes into the bundle as Metro transforms `src/qa.ts`. `metro.config.js` puts every `EXPO_PUBLIC_` value into Metro's cache key, so a bundle never takes that file as it was transformed for the other kind of build: with `CI` set Expo skips the cache reset Gradle and Xcode ask for, and `npx expo export` keeps its cache unless run with `--clear`, so before that key a store bundle made on a machine after a QA one came out a QA build. `src/qa.ts` reads it (`QA_BUILD`), and in such a build an import keeps every activity of the backup active. It also takes the end-to-end tests' link, `traceroutine://qa/seed?today=YYYY-MM-DD&lang=es|en`, which replaces all the data with a fixed start and keeps "today" on that date until the app is relaunched (TR-76, `src/navigation/qaSeed.ts`): never open it on a phone whose data matters. Nothing else changes. To check that a build is one: import a backup with more than 5 active activities. A QA build's preview never says that some will come in archived.
- **It never reaches a store.** `src/release/storeConfig.test.ts` fails if the `production` profile, or a build profile named like a submit profile, sets the variable (also through `extends`), if any code other than `src/qa.ts` reads it, or if Metro's cache key stops holding it. A test cannot see the EAS environment variables on expo.dev, so never set `EXPO_PUBLIC_QA_BUILD` there. Submit only `production` builds: if a QA build was made after the one to submit, name that build with `eas submit --id` rather than `--latest`. The end-to-end workflow (`.github/workflows/e2e.yml`, TR-76) makes its own QA builds on GitHub's runner, with no EAS, and keeps none of them: only a failure's screenshots, logs and video (`src/release/e2eCi.test.ts`).

## Changes

- 2026-11-21: per-icon and per-weight imports, plus the CI budget (8 MB of bundle and 2 MB of assets per platform). Android went from 20.21 to 8.57 MB, iOS from 19.03 to 7.39 MB.
- 2026-11-21 (0b083ed): the engine reads each history once per log lookup. Month grid 21 → 2.0 ms and Stats 87 → 8.4 ms in Node.
- 2026-11-28 (TR-161): an import brings in no more active activities than the limit of 5 allows, so the rows that load 7 or 10 use the new `qa` profile.
- 2026-12-02 (TR-92): the image of a shared month is laid out in 1.2 ms in Node for 5 activities; its device rows are to fill in.
- 2026-12-02 (TR-97): the advanced stats' 12 months of grids build in 10.6 ms in Node for 7 activities with a year of history, against a target of 200 ms; its device rows are to fill in.
- 2026-12-20 (TR-96): the purchase SDK, with its web half resolved to an empty module on phones. Android 7.71 → 7.88 MB of bundle, iOS 7.48 → 7.64 MB; with that half in, 9.65 and 9.41 MB.
- 2026-12-21 (TR-166): the Trace family links joined 1.2. Android 7.88 → 7.90 MB of bundle, iOS 7.64 → 7.66 MB.
