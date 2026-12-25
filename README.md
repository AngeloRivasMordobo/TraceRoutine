<p align="center">
  <img src="brand/trace-icon.svg" width="96" alt="TraceRoutine — three cells done, the next one waiting" />
</p>

# TraceRoutine

Any activity. Your real frequency. No guilt.

A routine tracker where the frequency is the point: daily, every other day, every N days (anchored to the calendar or counted from the last time), fixed weekdays, X times a week, or rotating cycles with rest days. Local-first, no account, ES/EN. A small non-personalised AdMob banner at the end of Today and Stats (TR-165).

## Run

```bash
npm install
npx expo start          # then press i (iOS simulator) or a (Android emulator)
npm test                # engine + i18n suite (Vitest)
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
```

Analytics and crash reporting are off until you create `.env` from `.env.example` (PostHog key + host, Sentry DSN, org and project). `SENTRY_AUTH_TOKEN` goes to EAS as a secret, never in the app. Sentry adds native code: rebuild the dev client after enabling it.

## Layout

```
app/                 expo-router routes: (tabs)/{index,month,stats,settings}, editor (modal), onboarding;
                     on feat/v1.1 also advanced-stats, routines, routine, run
src/engine/          frequency engine — pure TypeScript, no React/SQLite/Intl (TR-20 … TR-30)
src/i18n/            es.json, en.json, t(), own date formatting, freqLabel (TR-18)
src/ui/              Nocturne tokens, theme provider, base components (TR-15)
src/data/            SQLite schema, migrations, driver, repositories (TR-16)
src/store/           Wave 1 in-memory store + sample data (replaced by SQLite in Wave 2)
src/family/          Trace family links, contract trace-family/v1 (docs/trace-family-v1.md, TR-166)
docs/                how-we-work.md (TR-83)
```

## Engine in one minute

```ts
import { isDue, nextDue, consistency, cellState } from '@/src/engine';

isDue(activity, '2026-08-27', lookup);            // is it due today?
nextDue(activity, '2026-08-27', lookup);          // "the next one is Thursday"
consistency(activity, first, last, today, lookup); // { hits, expected, pct } over scheduled days
cellState(activity, date, today, lookup);         // done | min | skip | pending | missed | future | flex | flex-future | none
```

"Today" is always passed in explicitly, so the engine is testable and the widget (v1.1) can reuse it unchanged.

## Wave 5 status (v1.1, on `feat/v1.1`)

In code on the branch `feat/v1.1` (a draft pull request), on top of the 1.0.1 release branch, and waiting for device QA. Nothing published or in review sells Pro yet: the stores' keys are in the code since 2026-12-24, so builds made from `feat/v1.2` since then do, and the first two are with the testers since 2026-12-25 (TestFlight and Google Play's internal testing). In a build without the keys the Pro features show only in a QA build opened with the seed link's `&pro=1` (`CLAUDE.md`).

- [x] TR-98 Appearance in Settings: cell style (filled, outlined, dots), Today as a list or as blocks, colours per activity or a single one; a conversational editor as an experiment no store build shows
- [x] TR-92 Share a month as an image, square or story, with or without the activities' names; once each calendar month on the free plan
- [x] TR-97 Advanced stats (Pro): activities compared, the year month by month, which can be shared as an image, the weekly average; optional streaks with grace days, off by default
- [x] TR-93 Routine templates (Pro): a gallery in the new-activity screen that creates a set of activities, each one editable first
- [x] TR-95 Mood and sleep, optional and off by default: one tap a day on Today, a row in Month, a card in Stats; never an activity and never in a count
- [x] TR-94 Routines: activities run in order with a step-by-step screen and an optional timer; a routine never changes what is due
- [x] TR-91 home-screen widget (on top of 1.2; on iOS only in a build made with `IOS_WIDGET=1`)
- [x] TR-96 the Pro purchase (RevenueCat: a year or a month at the store's prices, never one payment since 2026-12-25, restore, no account), on top of 1.2; a build sells where it carries that store's key (`src/purchases/revenuecat.json`), and both keys are in since 2026-12-24
- [x] TR-166 Trace family links (an activity asked for by TraceObjective or TraceMastery, its id handed back, "Open in" that app), on top of 1.2 since 2026-12-21
- [ ] Device review on iOS and Android; what remains is listed in `docs/backlog.md` → Progress

## Wave 3 status

- [x] TR-55 … TR-57 Stats: month consistency overall and per activity (tap to focus one; an archived activity keeps its row in the months it was active but counts in no total, so the month's number is Month's; a row logged in minutes or an amount adds the month's average, TR-44), best month, best/worst weekday over due days only (14 scheduled days, and a weekday due 3 times), 12-week trend with a text summary; no number before a week of logs, counted in calendar days from the first log (TR-115, TR-117)
- [x] TR-58 … TR-62 Reminders: pure planner (one notification per due day, morning summary folding, today skipped when logged, projection for relative rules, past times dropped) + native service (permission pre-prompt, Android channel, Done/Minimum actions that log without opening the app, also with it closed: an Android background task through expo-task-manager, and on iOS the tap that launched the app (TR-151), idempotent rescheduling on every store change and on foreground). Pending: BOOT_COMPLETED, device verification
- [x] TR-63 … TR-69 Settings: language, theme (dark/light/auto), reminder permission state, morning summary and time, export CSV (UTF-8 BOM), JSON backup and import (replace/merge with preview), archived list with unarchive, delete all with double confirmation (typed DELETE), free limit of 5 with counter and guard in the editor, Pro section with interest capture, analytics opt-out, feedback email, version
- [x] TR-70, TR-71 Onboarding in two steps illustrated with real cells, language switch, skip; guided first activity with 4 profile suggestions that prefill the editor (lands on Month)
- [x] TR-73 empty states; TR-74 `docs/glossary.md`; TR-76 ten Maestro flows of the critical paths, each from a QA seed link, run on CI on a QA build (`.maestro/`, `.github/workflows/e2e.yml`)
- [x] TR-77 analytics and crash reporting: PostHog sink (named events only, whitelisted properties, anonymous user properties) and Sentry (crashes only, no PII, no tracing), both behind the same opt-out; configured through `.env` (see `.env.example`), source maps through `metro.config.js` + `app.config.js`. Without keys the app sends nothing.
- [ ] TR-75 accessibility audit on device; TR-78 performance measurements; native date/time pickers

## Wave 2 status

- [x] TR-31 … TR-38 Activity editor: fields, minimum, presets, 5 frequency types, calendar vs. since-last-time cards with live examples, month preview from the engine, dates with duration shortcuts, reminder, inline validation, edit/archive/delete
- [x] TR-39 … TR-47 Today: tap = done, long-press = minimum, swipe left = skip with reason, value sheet for minutes/amounts, gesture hint, contextual subtitles, Free day + Coming up, accessible menu and actions
- [x] TR-48 … TR-54 Month grid: days down / activities across, sticky header with icon + % + name, 9 cell states (style A), today row, month navigation, edit the past by tapping, long-press full edit, cycle letters (P/U/L) and projection, overall consistency, header opens the editor
- [x] TR-72 Logo (direction "Trace"): app icon, Android adaptive + monochrome, splash, favicon and Google Play's 512 icon, exported from `brand/trace-icon.svg` by `node scripts/export-icons.mjs`
- [x] Persistence: SQLite on device (memory on web), write-through store, dev-only sample seed
- [ ] Device review on iOS and Android; native date/time pickers (text inputs for now); Inter font loading

## Wave 1 status

- [x] TR-14 Expo project (SDK 57, TypeScript strict, expo-router)
- [x] TR-15 Nocturne tokens, light theme, base components (Inter font loading pending)
- [x] TR-16 SQLite schema v1, migrations, repositories (device test pending)
- [x] TR-17 Navigation: 4 tabs, editor modal, onboarding gate, `traceroutine://` scheme
- [x] TR-18 ES/EN dictionaries, hot switch, own date formatting
- [x] TR-19 CI workflow (lint, typecheck, tests) + EAS preview job (needs `EXPO_TOKEN`)
- [x] TR-20 … TR-30 Frequency engine with a 49-case suite (56 with i18n)
- [x] TR-90 design decisions recorded as built, and TR-85's interviews closed as superseded (`docs/backlog.md`)
- [x] TR-83 roles, a Kanban board without sprints, sizes and the definition of done (`docs/how-we-work.md`)
- [x] TR-84 product page at the root of the GitHub Pages site (`docs/index.html`), without a waitlist or analytics
- [ ] TR-86: name check — a human task
