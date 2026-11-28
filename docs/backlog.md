# TraceRoutine · Jira backlog (project TR)

English index of the 103 tickets, grouped by wave. Every ticket in Jira carries context, scope and acceptance criteria; this file is the map. Labels: phase (`mvp`, `v1-1`, `v2`), wave (`wave-1` … `wave-6`) and area (`engine`, `editor`, `today`, `month`, `stats`, `notifications`, `settings`, `onboarding`, `infra`, `qa`, `business`, `design`, `i18n`). Titles are prefixed `[Wn]` so the wave is visible on every card.

Project: [https://mordobo.atlassian.net/browse/TR](https://mordobo.atlassian.net/browse/TR)

## Waves at a glance

| Wave | Tickets | Timing | What it covers |
|---|---|---|---|
| Wave 1 · Foundations & engine | 22 | weeks 1–3 | Expo project, Nocturne tokens, SQLite, navigation, ES/EN, CI; the whole frequency engine with its test suite; work rhythm, landing, interviews, name check and the design decisions that gate Wave 2. |
| Wave 2 · Core screens | 25 | weeks 4–7 | Activity editor with live preview, Today with its three gestures, the month grid, and the logo. |
| Wave 3 · Complete the MVP | 23 | weeks 8–10 | Stats, local reminders, Settings and the Free/Pro model, onboarding and identity, E2E tests, analytics, performance. |
| Wave 4 · Beta & launch | 7 | weeks 11–14 | Closed beta, store listings, privacy and terms, public launch, pricing, entry niche, metrics dashboard. |
| Wave 5 · v1.1 | 8 | weeks 15–20 | Widget, share the month, templates, guided routine, mood and sleep, Pro purchase, advanced stats, UI variants. |
| Wave 6 · v2 | 5 | after retention proves out | Optional account and sync, shared routines, Health integration, voice logging, push. |

**Total:** 13 epics · 90 stories and tasks · 103 tickets

## Epics

| Epic | Waves | Status |
|---|---|---|
| [TR-1](https://mordobo.atlassian.net/browse/TR-1) E1 · Technical foundations | W1 | In Progress |
| [TR-2](https://mordobo.atlassian.net/browse/TR-2) E2 · Frequency engine | W1 | In Progress |
| [TR-3](https://mordobo.atlassian.net/browse/TR-3) E3 · Activity editor | W2 | In Review |
| [TR-4](https://mordobo.atlassian.net/browse/TR-4) E4 · Today screen | W2 | In Review |
| [TR-5](https://mordobo.atlassian.net/browse/TR-5) E5 · Month grid | W2 | In Review |
| [TR-6](https://mordobo.atlassian.net/browse/TR-6) E6 · Stats | W3 | In Review |
| [TR-7](https://mordobo.atlassian.net/browse/TR-7) E7 · Local reminders | W3 | In Review |
| [TR-8](https://mordobo.atlassian.net/browse/TR-8) E8 · Settings, local data and Free/Pro model | W3 | In Review |
| [TR-9](https://mordobo.atlassian.net/browse/TR-9) E9 · Onboarding, identity and languages | W2, W3 | In Review |
| [TR-10](https://mordobo.atlassian.net/browse/TR-10) E10 · Quality, beta and launch | W3, W4 | In Progress |
| [TR-11](https://mordobo.atlassian.net/browse/TR-11) E11 · Validation, brand and business | W1, W4 | To Do |
| [TR-12](https://mordobo.atlassian.net/browse/TR-12) E12 · v1.1 — Widget, sharing, templates and Pro | W5 | To Do |
| [TR-13](https://mordobo.atlassian.net/browse/TR-13) E13 · v2 — Account, sync and integrations | W6 | To Do |

## Wave 1 · Foundations & engine — weeks 1–3

Expo project, Nocturne tokens, SQLite, navigation, ES/EN, CI; the whole frequency engine with its test suite; work rhythm, landing, interviews, name check and the design decisions that gate Wave 2.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-14](https://mordobo.atlassian.net/browse/TR-14) | Task | Create the Expo project (React Native + TypeScript) with the base structure | TR-1 | infra | Ready QA |
| [TR-15](https://mordobo.atlassian.net/browse/TR-15) | Task | Implement the Nocturne design tokens and base components | TR-1 | design, infra | Ready QA |
| [TR-16](https://mordobo.atlassian.net/browse/TR-16) | Task | Local SQLite database: schema, migrations and repositories | TR-1 | infra | Ready QA |
| [TR-17](https://mordobo.atlassian.net/browse/TR-17) | Task | Navigation: Today / Month / Stats / Settings tabs, editor modal and onboarding flow | TR-1 | infra | Ready QA |
| [TR-18](https://mordobo.atlassian.net/browse/TR-18) | Task | ES/EN language infrastructure and neutral-Spanish date formatting | TR-1 | i18n, infra | Ready QA |
| [TR-19](https://mordobo.atlassian.net/browse/TR-19) | Task | CI with GitHub Actions and EAS preview builds | TR-1 | infra | Ready QA |
| [TR-20](https://mordobo.atlassian.net/browse/TR-20) | Story | Engine data model and types (Activity, FrequencyRule, Log, Cycle) and date utilities | TR-2 | engine | Ready QA |
| [TR-21](https://mordobo.atlassian.net/browse/TR-21) | Story | isDue: daily frequency, fixed weekdays and start/end window | TR-2 | engine | Ready QA |
| [TR-22](https://mordobo.atlassian.net/browse/TR-22) | Story | isDue: every N days anchored to the calendar (every other day = N 2) | TR-2 | engine | Ready QA |
| [TR-23](https://mordobo.atlassian.net/browse/TR-23) | Story | isDue: every N days since the last time you did it | TR-2 | engine | Ready QA |
| [TR-24](https://mordobo.atlassian.net/browse/TR-24) | Story | isDue: X times per week (flexible, you pick the days) | TR-2 | engine | Ready QA |
| [TR-25](https://mordobo.atlassian.net/browse/TR-25) | Story | Rotating cycle with steps and rest days: calendar mode and "wait until you do it" mode | TR-2 | engine | Ready QA |
| [TR-26](https://mordobo.atlassian.net/browse/TR-26) | Story | nextDue and future projection assuming completion | TR-2 | engine | Ready QA |
| [TR-27](https://mordobo.atlassian.net/browse/TR-27) | Story | Consistency calculation over scheduled days (minimums count, off days never hurt) | TR-2 | engine | Ready QA |
| [TR-28](https://mordobo.atlassian.net/browse/TR-28) | Story | Cell state and rules for editing the past | TR-2 | engine | Ready QA |
| [TR-29](https://mordobo.atlassian.net/browse/TR-29) | Story | Frequency presets, active-preset detection and a readable label for any rule | TR-2 | engine | Ready QA |
| [TR-30](https://mordobo.atlassian.net/browse/TR-30) | Story | Automated engine test suite (≥ 40 cases, edge cases and properties) | TR-2 | engine, qa | Ready QA |
| [TR-83](https://mordobo.atlassian.net/browse/TR-83) | Task | Work rhythm: team, roles, 2-week sprints and definition of done | TR-11 | business | To Do |
| [TR-84](https://mordobo.atlassian.net/browse/TR-84) | Task | ES/EN landing page with waitlist, domain and analytics | TR-11 | business | To Do |
| [TR-85](https://mordobo.atlassian.net/browse/TR-85) | Task | 10 interviews with the clickable prototype (script, profiles and report) | TR-11 | business, design | To Do |
| [TR-86](https://mordobo.atlassian.net/browse/TR-86) | Task | Verify TraceRoutine availability (stores, domain, social handles) and register the trademark | TR-11 | business | To Do |
| [TR-90](https://mordobo.atlassian.net/browse/TR-90) | Task | Pending design decisions after the interviews (cells, Today layout, orientation, minimum, editor, logo) | TR-11 | business, design | To Do |

## Wave 2 · Core screens — weeks 4–7

Activity editor with live preview, Today with its three gestures, the month grid, and the logo.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-31](https://mordobo.atlassian.net/browse/TR-31) | Story | New/Edit activity screen: name, icon, color and record type | TR-3 | editor | Ready QA |
| [TR-32](https://mordobo.atlassian.net/browse/TR-32) | Story | Minimum version field with help text and suggestions | TR-3 | editor | Ready QA |
| [TR-33](https://mordobo.atlassian.net/browse/TR-33) | Story | Frequency selector: presets, types and parameters (N, days, times per week, cycle steps) | TR-3 | editor | Ready QA |
| [TR-34](https://mordobo.atlassian.net/browse/TR-34) | Story | "If you miss a day" switch: follows the calendar vs. counts from the last time | TR-3 | editor | Ready QA |
| [TR-35](https://mordobo.atlassian.net/browse/TR-35) | Story | Live month preview with summary ("Due 15 days · Next: Wed 26") | TR-3 | editor | Ready QA |
| [TR-36](https://mordobo.atlassian.net/browse/TR-36) | Story | Start and end dates (X-day treatments) and the activity reminder | TR-3 | editor | Ready QA |
| [TR-37](https://mordobo.atlassian.net/browse/TR-37) | Story | Inline validation, errors and save confirmation | TR-3 | editor | Ready QA |
| [TR-38](https://mordobo.atlassian.net/browse/TR-38) | Story | Edit, archive (without losing history) and delete an activity | TR-3 | editor | Ready QA |
| [TR-39](https://mordobo.atlassian.net/browse/TR-39) | Story | List of what is due today with header, date and counter | TR-4 | today | Ready QA |
| [TR-40](https://mordobo.atlassian.net/browse/TR-40) | Story | Mark as done with one tap (big check, animation and haptics) | TR-4 | today | Ready QA |
| [TR-41](https://mordobo.atlassian.net/browse/TR-41) | Story | Minimum version with long-press (and an accessible alternative) | TR-4 | today | Ready QA |
| [TR-42](https://mordobo.atlassian.net/browse/TR-42) | Story | Skip with a swipe and an optional reason ("the next one is Thursday") | TR-4 | today | Ready QA |
| [TR-43](https://mordobo.atlassian.net/browse/TR-43) | Story | Segmented day progress bar | TR-4 | today | Ready QA |
| [TR-44](https://mordobo.atlassian.net/browse/TR-44) | Story | Log a value on completion (minutes or amount) without breaking the one-tap flow | TR-4 | today | Ready QA |
| [TR-45](https://mordobo.atlassian.net/browse/TR-45) | Story | Contextual subtitles for each activity (cycle, week, interval, end date, pending since) | TR-4 | today | Ready QA |
| [TR-46](https://mordobo.atlassian.net/browse/TR-46) | Story | "Free day" state and "Coming up" section (7 days) | TR-4 | today | Ready QA |
| [TR-47](https://mordobo.atlassian.net/browse/TR-47) | Story | First-time gesture hint (tap / hold / swipe) | TR-4 | today | Ready QA |
| [TR-48](https://mordobo.atlassian.net/browse/TR-48) | Story | Month grid: structure, phone orientation and sticky per-activity header | TR-5 | month | Ready QA |
| [TR-49](https://mordobo.atlassian.net/browse/TR-49) | Story | Cell styles per state (style A filled by default) and legend | TR-5 | month | Ready QA |
| [TR-50](https://mordobo.atlassian.net/browse/TR-50) | Story | Today row, month navigation and auto-scroll | TR-5 | month | Ready QA |
| [TR-51](https://mordobo.atlassian.net/browse/TR-51) | Story | Edit the past by tapping cells (done → minimum → skipped → empty) | TR-5 | month | Ready QA |
| [TR-52](https://mordobo.atlassian.net/browse/TR-52) | Story | Cycle letters in cells and future projection for relative frequencies | TR-5 | month | Ready QA |
| [TR-53](https://mordobo.atlassian.net/browse/TR-53) | Story | Overall month consistency, bar and per-activity percentage | TR-5 | month | Ready QA |
| [TR-54](https://mordobo.atlassian.net/browse/TR-54) | Story | Open the editor and the quick menu from the grid header | TR-5 | month | Ready QA |
| [TR-72](https://mordobo.atlassian.net/browse/TR-72) | Task | Logo, app icon and splash: choose between Trace / Monogram / Wordmark and produce every size | TR-9 | design | To Do |

## Wave 3 · Complete the MVP — weeks 8–10

Stats, local reminders, Settings and the Free/Pro model, onboarding and identity, E2E tests, analytics, performance.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-55](https://mordobo.atlassian.net/browse/TR-55) | Story | Stats screen: month consistency, overall and per activity | TR-6 | stats | Ready QA |
| [TR-56](https://mordobo.atlassian.net/browse/TR-56) | Story | Best month, best weekday and the weekday you miss most | TR-6 | stats | Ready QA |
| [TR-57](https://mordobo.atlassian.net/browse/TR-57) | Story | 12-week trend with an accessible text summary | TR-6 | stats | Ready QA |
| [TR-58](https://mordobo.atlassian.net/browse/TR-58) | Story | Notification permission asked at the right moment and status in Settings | TR-7 | notifications | Ready QA |
| [TR-59](https://mordobo.atlassian.net/browse/TR-59) | Story | Schedule local notifications per activity only on due days (14 days, idempotent) | TR-7 | notifications | Ready QA |
| [TR-60](https://mordobo.atlassian.net/browse/TR-60) | Story | Single morning summary with what is due today | TR-7 | notifications | Ready QA |
| [TR-61](https://mordobo.atlassian.net/browse/TR-61) | Story | Quick actions from the notification (Done / Minimum) without opening the app | TR-7 | notifications | Ready QA |
| [TR-62](https://mordobo.atlassian.net/browse/TR-62) | Story | Rescheduling after reboot, time-zone change and days without opening the app | TR-7 | notifications | Ready QA |
| [TR-63](https://mordobo.atlassian.net/browse/TR-63) | Story | Settings screen: language, theme, reminders, your data, Pro and about | TR-8 | settings | Ready QA |
| [TR-64](https://mordobo.atlassian.net/browse/TR-64) | Story | Complete light theme (and automatic option following the system) | TR-8 | design, settings | Ready QA |
| [TR-65](https://mordobo.atlassian.net/browse/TR-65) | Story | Export CSV (activities and logs) through the system share sheet | TR-8 | settings | Ready QA |
| [TR-66](https://mordobo.atlassian.net/browse/TR-66) | Story | Local JSON backup and import (switch phones without losing data) | TR-8 | settings | Ready QA |
| [TR-67](https://mordobo.atlassian.net/browse/TR-67) | Story | Delete all data with double confirmation and a backup suggestion | TR-8 | settings | Ready QA |
| [TR-68](https://mordobo.atlassian.net/browse/TR-68) | Story | Free-plan limit of 5 active activities (archiving frees a slot) | TR-8 | business, settings | Ready QA |
| [TR-69](https://mordobo.atlassian.net/browse/TR-69) | Story | TraceRoutine Pro section (benefits and interest capture, no purchase in the MVP) | TR-8 | business, settings | Ready QA |
| [TR-70](https://mordobo.atlassian.net/browse/TR-70) | Story | Two-step onboarding ("Not everything is daily" and "Bad days count too") | TR-9 | onboarding | Ready QA |
| [TR-71](https://mordobo.atlassian.net/browse/TR-71) | Story | Guided first activity after onboarding (profile suggestions, "Every other day" preselected) | TR-9 | onboarding | Ready QA |
| [TR-73](https://mordobo.atlassian.net/browse/TR-73) | Story | Splash and empty states for every screen | TR-9 | design, onboarding | To Do |
| [TR-74](https://mordobo.atlassian.net/browse/TR-74) | Task | Complete ES/EN copy review and state glossary | TR-9 | design, i18n | Ready QA |
| [TR-75](https://mordobo.atlassian.net/browse/TR-75) | Story | Baseline accessibility: touch targets, screen reader, reduce motion and font scaling | TR-9 | design, qa | To Do |
| [TR-76](https://mordobo.atlassian.net/browse/TR-76) | Task | E2E tests of the 10 critical flows on iOS and Android | TR-10 | qa | To Do |
| [TR-77](https://mordobo.atlassian.net/browse/TR-77) | Task | Minimal analytics without PII (PostHog) and crash reporting (Sentry) with opt-out | TR-10 | infra, qa | Ready QA |
| [TR-78](https://mordobo.atlassian.net/browse/TR-78) | Task | Performance and size: cold start, smooth grid and app under 40 MB | TR-10 | qa | To Do |

## Wave 4 · Beta & launch — weeks 11–14

Closed beta, store listings, privacy and terms, public launch, pricing, entry niche, metrics dashboard.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-79](https://mordobo.atlassian.net/browse/TR-79) | Task | Closed beta with 50–100 users (TestFlight and Play) and findings report | TR-10 | business, qa | To Do |
| [TR-80](https://mordobo.atlassian.net/browse/TR-80) | Task | ES/EN store listings: screenshots, description and the 20-second grid video | TR-10 | business, design | To Do |
| [TR-81](https://mordobo.atlassian.net/browse/TR-81) | Task | Privacy, terms, store data declarations and non-medical positioning | TR-10 | business | To Do |
| [TR-82](https://mordobo.atlassian.net/browse/TR-82) | Task | Public launch v1.0 with checklist, staged rollout and 72-hour monitoring | TR-10 | business, qa | To Do |
| [TR-87](https://mordobo.atlassian.net/browse/TR-87) | Task | Define pricing (annual and one-time, regional) and create the products in the stores and RevenueCat | TR-11 | business | To Do |
| [TR-88](https://mordobo.atlassian.net/browse/TR-88) | Task | Entry niche and content plan for the first 1,000 users | TR-11 | business | To Do |
| [TR-89](https://mordobo.atlassian.net/browse/TR-89) | Task | Success metrics dashboard (activation, D7/D30, average consistency, Pro interest and conversion) | TR-11 | business | To Do |

## Wave 5 · v1.1 — weeks 15–20

Widget, share the month, templates, guided routine, mood and sleep, Pro purchase, advanced stats, UI variants.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-91](https://mordobo.atlassian.net/browse/TR-91) | Story | Home-screen widget with the grid (iOS WidgetKit and Android Glance) — Pro | TR-12 | month | To Do |
| [TR-92](https://mordobo.atlassian.net/browse/TR-92) | Story | Share the month as an image (viral loop) — Pro | TR-12 | business, month | To Do |
| [TR-93](https://mordobo.atlassian.net/browse/TR-93) | Story | Routine templates (push/pull/legs, skincare, medication, morning, study) — Pro | TR-12 | editor | To Do |
| [TR-94](https://mordobo.atlassian.net/browse/TR-94) | Story | Guided routine mode (ordered group of activities with a timer per step) | TR-12 | today | To Do |
| [TR-95](https://mordobo.atlassian.net/browse/TR-95) | Story | One-tap mood and sleep logging with a correlation in Stats | TR-12 | stats, today | To Do |
| [TR-96](https://mordobo.atlassian.net/browse/TR-96) | Story | TraceRoutine Pro purchase with RevenueCat (annual and one-time, restore, feature gating) | TR-12 | business | To Do |
| [TR-97](https://mordobo.atlassian.net/browse/TR-97) | Story | Advanced stats (comparison, annual heatmap) and optional streaks with grace days — Pro | TR-12 | stats | To Do |
| [TR-98](https://mordobo.atlassian.net/browse/TR-98) | Story | Configurable UI variants (cell style, Today layout, accent) and the conversational-editor experiment | TR-12 | design | To Do |

## Wave 6 · v2 — after retention proves out

Optional account and sync, shared routines, Health integration, voice logging, push.

| Key | Type | Title | Epic | Labels | Status |
|---|---|---|---|---|---|
| [TR-99](https://mordobo.atlassian.net/browse/TR-99) | Story | Optional account and cross-device sync with Supabase (lossless migration) | TR-13 | infra | To Do |
| [TR-100](https://mordobo.atlassian.net/browse/TR-100) | Story | Shared routines with a friend (accountability without ranking or pressure) | TR-13 |  | To Do |
| [TR-101](https://mordobo.atlassian.net/browse/TR-101) | Story | Apple Health and Health Connect integration to auto-complete activities | TR-13 |  | To Do |
| [TR-102](https://mordobo.atlassian.net/browse/TR-102) | Story | Voice logging ("I did legs and read 20 pages") with confirmation | TR-13 | today | To Do |
| [TR-103](https://mordobo.atlassian.net/browse/TR-103) | Story | Push notifications (only with an account and sync; reminders stay local) | TR-13 | notifications | To Do |

## Gate

The gate is closed. Wave 2 was to wait for TR-90's design decisions, taken with the findings of ten interviews (TR-85). The interviews were never held: the decisions were taken with the design canvas, built (the screens followed the canvas from 2026-09-08) and shipped (Google Play, 2026-09-17). On 2026-11-27 Angelo closed TR-85 as superseded and TR-90 with its decisions as built ([below](#the-design-decisions-of-tr-90-closed-2026-11-27)). What the interviews were to find out now comes from the people using the app: the beta (TR-79), the stores and, once it is on, analytics ([`metrics.md`](metrics.md), TR-89).

## Decisions recorded while building the backlog

### The design decisions of TR-90 (closed 2026-11-27)

TR-90 listed seven choices the design file left open on purpose, to be settled with the interviews (TR-85) and the beta (TR-79). They were settled with the design canvas instead: each one was built as the canvas draws it, shipped in 1.0.0 (on Google Play since 2026-09-17) and drawn in the App Store screenshots (`store/app-store/screenshots/`). On 2026-11-27 Angelo, who decides product and design, closed TR-90 with them as built, and TR-85 as superseded. Changing one is a ticket of its own; the alternatives wait in TR-98 (v1.1). Cell style, Today's layout and the grid's orientation are pure functions, so changing one is small.

| # | TR-90 asked | Decided | Owner and date | Evidence | Tickets |
|---|---|---|---|---|---|
| 1 | Default cell style: A filled (design 1b), B outlined (1c) or C dots (1d) | **A, "relleno suave"**: each state filled, the minimum fills the bottom half, a missed day is a neutral outline and today has an accent ring | Angelo, 2026-11-27. Built 2026-08-27 (`1c793df`), in the canvas's look 2026-09-08 (`59532d2`) | The canvas's default; `src/ui/Cell.tsx` and Month's legend; screenshot `05-month` | TR-49; B and C in TR-98 |
| 2 | Today's layout: a list with a big check (1e) or blocks with a ring (1f) | **The list** ("Lista"): one row per activity, with the large check | Angelo, 2026-11-27. Built 2026-08-27 (`1c793df`), in the canvas's look 2026-09-08 (`59532d2`) | The canvas's default; `app/(tabs)/index.tsx`; screenshots `01-today` and `04-minimum` | TR-39, TR-40; blocks in TR-98 |
| 3 | The grid's orientation on a phone: days going down (prototype) or activities going down (plan) | **Rows = activities, one column per day**, as the plan and the canvas draw it. It fits, by the canvas's measure: 31 cells of 9.5 points with their gaps take about 349 of the 396 points of the content width | Angelo, 2026-11-27. Built 2026-09-08 (`59532d2`); Wave 2 had the days going down | The canvas; `src/ui/month/gridModel.ts`, `src/ui/month/MonthGrid.tsx`; screenshot `05-month` | TR-48 (the cells' size is TR-155) |
| 4 | The minimum: a long-press (design, "in the real app"), a visible "Mín" chip (prototype) or both | **A long-press on the row**, with the row's menu and a screen-reader action as the accessible way, and a first-time hint (tap · hold · swipe); no chip. A skip is a swipe to the left | Angelo, 2026-11-27. Built 2026-08-27 (`1c793df`), kept 2026-09-08 (`59532d2`) | The canvas's own assumptions say the real app uses a long-press and a swipe; `app/(tabs)/index.tsx`; `todayGestures` in `store/app-store/app-store-declarations.json`; screenshot `04-minimum` | TR-41, TR-47 |
| 5 | The editor: a form with a preview (1g) or a conversational one ("I want to meditate every 2 days, counting from the last time", 1h) | **The form with the live month preview**. The conversational editor stays an experiment for v1.1 | Angelo, 2026-11-27. Built 2026-08-27 (`1c793df`) | The canvas's 1g; `app/editor.tsx` and `previewSummary` in `src/ui/editor/editorModel.ts`; screenshots `02-frequency` and `03-miss-a-day` | TR-33, TR-35; 1h in TR-98 |
| 6 | The side of Today's check: left ("one hand", 1e) or right (prototype) | **Left** | Angelo, 2026-11-27. Built 2026-09-08 (`59532d2`); Wave 2 had it on the right | The canvas's 1e; `app/(tabs)/index.tsx`; screenshot `01-today` | TR-40 |
| 7 | The logo: Trace (1i), Monogram (1j) or Wordmark (1k) | **Trace** for the app icon, the splash and the mark inside the app. The wordmark (1k) stays in `brand/` for the name set in text; the Monogram (1j) is not used | Angelo, 2026-11-27. Built 2026-08-27 (`1c793df`) | `brand/trace-icon.svg`, `brand/wordmark.svg`, `src/ui/Logo.tsx`, `assets/images/icon.png`; the icon on Google Play since 2026-09-17 | TR-72 (still open there: the icon approved on a real home screen, and the share-month watermark) |

### Other decisions

- **Export CSV**: free in the MVP (TR-65), behind Pro once the purchase exists (TR-96).
- **Pro purchase**: interest capture only in the MVP (TR-69); RevenueCat integration in v1.1 (TR-96); store products created in TR-87.
- **Today's minimum and skip**: the canvas draws them as a "Mín" chip and an arrow, and notes in its own assumptions that the real app uses long-press and swipe. The code keeps the gestures.
- **Today's skipped row**: the canvas keeps the frequency in the sub-line and says when the next one is due in a passing toast ("No stress — the next one is Thursday."). The app says it in the sub-line, with how to undo ("the next one is Thursday 27 · tap the circle to undo"; "whenever you choose this week" for a number of times a week), so it stays on screen for as long as the skip does (TR-42, TR-128). That line wraps onto as many lines as the text size needs, where the other rows' sub-lines stop at two: at a larger text size the cut fell on how to undo (TR-75).
- **Icons**: Phosphor everywhere, as the Nocturne readme requires (`phosphor-react-native` over `react-native-svg`), replacing expo-symbols. Each icon is imported from its own file, and Inter one weight at a time (400 and 500): the package roots shipped every icon and all 18 font files, about 11.6 MB per platform (TR-78, `docs/performance.md`). The glyphs and fonts are the same files, so nothing on screen changes.
- **Minimum suggestions** (TR-32, TR-138): the canvas's minimum field has none. Under the field's help, while it is empty, the editor offers the minimum that fits a word of the name ("Run 5 km": "Walk 10 min"; read: "1 page"; meditate: "3 breaths"; in Spanish too), as chips in the presets' style. A tap fills the field in; nothing is filled in on its own.
- **Logged days an edit leaves on off days** (TR-38, TR-131): the canvas's editor has no such notice. When an edit's frequency or dates leave logged days on off days, a line of help under the month preview says how many and that they stay in the history ("With this frequency, 2 days you logged are now off days. They stay in your history."). It follows the edit as it changes; there is no dialog, and the logs are not touched.
- **On/off switches** (TR-135, TR-111): on Android the editor's reminder and Settings' morning summary and usage stats draw the canvas's toggle (a 40 × 23 track, accent-600 when on and neutral-800 when off, an 18-point neutral-100 knob, a 0.2 s slide that Reduce Motion turns off), because Android's system switch named its state in the phone's language ("ACTIVAR" in an English app). iOS keeps the system switch in the same colours. Both carry the row's label for the screen reader. The canvas's editor shows only the time field for the reminder; the app keeps the switch beside it, as before.
- **A cycle's steps** (TR-137, TR-33): the canvas names a cycle only by its preset ("P/U/L cycle") and the preview's legend, with no list of steps. The editor lists them as chips, and a tap removes one, as before. A hold of 300 ms lifts a step (an accent ring and the md shadow over the others) and a drag puts it where it is let go, the step it would land on ringed in the accent; the form does not scroll while a step is held, and a hold let go without moving no longer removes it. A line of help under the chips says so ("Tap a step to remove it. Hold and drag to change the order."), and a screen reader gets "Move earlier" / "Move later" on each step.
- **Stats' 12-week trend** (TR-57): the canvas draws twelve weeks of sample data from edge to edge, on a band that starts at 40 %. The app keeps the whole 0–100 % band, draws only the weeks that have a number, each at its own week's place (a week with nothing due is left out, not drawn at zero), so with less history the line starts further right, and shows the trend once two weeks have a log, as its empty state says ("Two weeks of logs and the trend will appear."). The line is accent-400 on the dark ground, as in the canvas, and accent-700 on the light one. Stats shows no number before a week of logs (TR-117): the ring reads "–" and the card says it is too early; with no activity, the card invites to create the first one with the "New activity" button, as Month does (TR-55). The canvas draws neither state.
- **A day Month can't edit** (TR-120, TR-52): the canvas gives every cell a hover title (its day and state) and no tap on a day to come. A phone has no hover, so a tap on a day to come, or off the schedule, says what it is in the toast ("Due Friday 28 · Legs", "Available Friday 28", "Off day on Saturday 29") and changes nothing; a long-press there opens nothing. A cycle's day names its step in full to a screen reader ("Gym, Aug 28: due · Legs"), where it gave the letter. The cells keep the canvas's look, with no letter painted in them (TR-119).
- **Month's overall number** (TR-118, TR-53): the canvas's number, bar and label take no tap. In the app they open Stats on the month Month shows, also when nothing was due ("–"). Nothing changes on screen; a screen reader hears the number and "Opens Stats".
- **A Month row's quick menu** (TR-116, TR-54): the canvas's row header takes no long-press, and the canvas has no Archive. A tap on the header still opens the editor; a long-press of 0.4 s opens the app's bottom sheet, titled with the activity's name, with Edit, Archive and View stats (Stats on that month and that activity), as Today's row menu is built. A screen reader finds Archive and View stats among the header's actions. An archived row fades out over 0.15 s and the rows under it move up over 0.2 s; Reduce Motion skips both.
- **Month with no activity** (TR-73): the canvas draws no empty Month. Under the month's number, where the grid goes, the app draws the month's days in three rows, each a canvas hue (sky, amber, teal) as the grid draws a done day, at 35 %, and keeps the invitation ("Tap + to create your first activity" and "New activity") centred below, so its words never sit on the cells. The rows take no tap and a screen reader skips them. Archived activities alone leave Month empty too.
- **Links and the tab the app reopens on** (TR-144, TR-145, TR-146, TR-17): the canvas has neither. traceroutine://today opens Today, traceroutine://month Month and traceroutine://new the editor over the tabs, as the "+" does, with the app closed or open; a link the app has no screen for shows "This screen does not exist." and "Go to Today", which goes back to the tabs, on Today. Opened by traceroutine://new while closed, the editor shows alone, as before, and closing it lands on Today. With an activity's editor open, traceroutine://new opens a new activity's editor over it, and closing that one goes back to the edit as it was; with a new activity's editor already open (the "+"'s or the first activity's), the link leaves it as it is. Closed and opened again, the app reopens on the tab it was left on (sent to the background, it stays where it was, as before); a launch link wins over that tab, and Delete all data forgets it. It does so once, as the app opens: tabs that a screen opens later (the first activity's "Not now") open where they are sent.
- **Done and Minimum on a reminder** (TR-151, TR-110): the canvas draws no notification. Both buttons log the day without opening the app, with it open, in the background or closed, and the day's reminder for that activity is planned no more. On Android a background task takes them with the app closed, the notification goes, and the system's own short toast says what was logged ("Gym: done"): the app's toast is drawn on its screens, which are not on show. iOS removes the notification itself and allows nothing more without opening the app.
- **A reminder tapped on its body** (TR-152): the canvas draws no notification and no row pointed out. The tap opens Today, scrolls the activity's row into view and gives it, for 2.5 s, the look the canvas gives a chosen icon in the editor, in the activity's own colour: the whole colour on the border and 12 % of it on the ground (the ground stays opaque, as the swipe's label sits behind the row). It then goes without a transition. With the editor or the first activity open the tap changes nothing, so a draft is never lost; an activity not due today opens Today with nothing pointed out. A tap on the morning summary opens Today with nothing pointed out (TR-153); the summary keeps no buttons, since it lists several activities.
- **Interaction states** (TR-150): the canvas draws only hovers, and a phone has none. The app defines each state once (`src/ui/tokens.ts`), after the Nocturne readme. Pressed, a button, a chip or a segment takes Nocturne's `:active` tint of its ink (the accent at 22 % on a primary, 18 % on a ghost, the text at 14 % on a secondary), where a chip took the accent at 10 % and the "+" 14 %; an outlined round control (Button's icon variant of TR-148, which draws the month arrows, the editor's back and its preview's arrows at the canvas's sizes, the steppers, the onboarding language pill) turns its line accent-400, Nocturne's pressed step on the dark ground (accent-600 on the light one), where they took the base accent, a tint of it or accent-600; words alone (Settings' rows, Unarchive, Skip, Not now) turn accent-300, the canvas's hover on Settings' rows, where the rows faded to 60 % and the links went white; so does a tab of the tab bar that is not shown, icon and label, the canvas's hover on the bar, where React Navigation showed nothing pressed on iOS and a black ripple on Android; the danger row and buttons take the danger at Nocturne's tints. With a mouse (Android, the web) the hovers are the canvas's and Nocturne's: their lighter tints, the accent-600 line, the accent-300 words. Keyboard focus draws Nocturne's 2-point accent ring, 2 off the control, on every control of the app; inside one that clips or sits against its neighbours (a segment, Today's check and name, a Month row header, a Stats row, a tab of the tab bar, a Month cell, whose ring is a layer over its minimum half), 2 inside it. The tabs' labels are drawn by the app for this, so on iOS each tab keeps the name React Navigation gave it for VoiceOver ("Today, tab, 1 of 5", the "+" counted), now in the app's language ("Hoy, pestaña, 1 de 5"). On a done day that ring takes the ink drawn on a solid hue (`onAccent`), since the accent all but vanished on the hue (1.0 to 1.6:1); on every other day it stays the accent. A disabled control is at Nocturne's 45 %: a stepper at the end of its range now dims, and Delete all data before its word is typed goes from 40 % to 45 %. Under Reduce Motion, Today's check and Month's cells no longer shrink while pressed. Nothing else changes at rest.
- **The toast at a larger text size** (TR-132, TR-75): the canvas's toast is one line, cut with an ellipsis past 340 px. At the default text size every toast of the app fits on that line and looks as the canvas draws it. Words that do not fit (a larger system text size, a long cycle step in a Month tip) wrap instead, up to three lines, centred, and the pill's round ends become the cards' 14-point corners, which wrapped words do not run into: the toast takes no tap and goes in 2.6 s, so a cut line could not be read anywhere else.
- **Activity palette**: the canvas's four hues (#82a7e6, #d0a976, #74c4b2, #968ae0). The earlier six-colour set maps onto them for activities already stored.
- **JSON backup** (TR-66) was added to the MVP: with no sync until v2 it is the only way to switch phones without losing data.
- **Work rhythm** (TR-83) was added because the plan leaves the team size open. On 2026-11-27 the owner chose a Kanban board without sprints, with sizes S, M and L instead of points ([`how-we-work.md`](how-we-work.md)).

## Progress

- Wave 1: E1 and E2 delivered in code (TR-14 … TR-30), pending device review; TR-83 documented in `docs/how-we-work.md` (roles, a Kanban board without sprints, sizes S/M/L and how tickets move, 2026-11-27); TR-84 is the product page `docs/index.html` (no waitlist, domain or analytics: owner decision, 2026-11-27); TR-86 is a human task. TR-90's decisions are recorded as built and TR-85 is closed as superseded (2026-11-27, [above](#the-design-decisions-of-tr-90-closed-2026-11-27)).
- Wave 2: editor, Today, month grid and logo delivered in code (E3, E4, E5 In Review); TR-72 assets in `/brand` and `/assets/images`.
- 2026-09-08 (`59532d2`): the UI was realigned to the design canvas (grid rows = activities, filled cells, Today's check on the left, 5-slot nav with the centre "+", three-step onboarding, Phosphor icons, Inter actually loaded). TR-49 … TR-71, TR-74 and TR-77 moved to Ready QA.
- Wave 4, 2026-11-27: the success metrics are defined in [`metrics.md`](metrics.md) (TR-89; analytics stays off until TR-104, never on iOS v1); the open-source licenses are on [`licenses.html`](licenses.html), linked from the support page, which says the App Store's standard license agreement applies (TR-81); the Google Play texts are in `store/google-play/LISTING.md`, as live (TR-80). Still to do there: a legal read of the policy (TR-81); the screenshot captions, the grid video and light-theme screenshots (TR-80).
- Still open in Waves 2–3, and why: **TR-72** needs the icon approved on a real home screen and the share-month watermark, and depends on TR-86; **TR-73** has empty states on Today, Month and Stats but not on every screen; **TR-75** covers touch targets and the screen reader but not reduce-motion or font scaling; **TR-76** has 3 Maestro flows of the 10; **TR-78** has its bundle and engine numbers and a CI budget (`docs/performance.md`), but cold start, frames, the month grid's render time (TR-48's 50 ms) and store sizes are still to be measured on devices.