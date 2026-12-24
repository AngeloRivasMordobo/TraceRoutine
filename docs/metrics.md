# Success metrics (TR-89)

What TraceRoutine counts as success, how each number is defined and computed, and what can be read today. The targets come from the plan (§12): activation, retention, average consistency, use of the minimum and the skip, the free limit, interest in Pro, crashes, and, from v1.1, shared months and Pro conversion. Angelo owns them; they are read in 15 minutes once a week ([Every week](#every-week), [`how-we-work.md`](how-we-work.md)).

## Where things stand

- **Analytics is off.** No build sends an event today. Android is allowed to (`analyticsAllowed('android')` in `src/analytics/policy.ts`), but the EAS `production` environment carries no PostHog or Sentry key, so the app keeps its console sink and sends nothing, and Google Play's Data safety says no data is collected. It stays off until TR-104 sets PostHog and Sentry up, and before a key ships, Data safety, `docs/privacy.html` and [`store/google-play/GOOGLE-PLAY-CONSOLE.md`](../store/google-play/GOOGLE-PLAY-CONSOLE.md) change first (conflict 3 there).
- **Never on iOS v1.** iOS collects nothing ("Data Not Collected" on the App Store): `analyticsAllowed('ios')` is `false`, so PostHog and Sentry do not start on iOS whatever keys a build carries. Every number below that comes from events is an Android number. Turning analytics on for iOS is a release decision of its own (`docs/RELEASE-IOS.md` §5).
- **Until then**, what can be measured comes from the stores: [What can be measured today](#what-can-be-measured-today-without-analytics).

## What a metric may use

No metric here needs personal data, and none may.

- An **installation** is PostHog's anonymous id, random and kept by the app on the phone: there is no account, no name, and no device or advertising id. A reinstall is a new installation. PostHog runs with GeoIP off (`disableGeoip`), so there is no location either.
- **Events** are the names in `EventName` (`src/analytics/index.ts`), with only the properties `ALLOWED_PROPS` lets through. `sanitize()` drops any other property and any string with a space or longer than 24 characters, so an activity's name or a note never leaves the phone.
- **Crash reports** carry no breadcrumb that can name an activity (TR-163): Sentry's `beforeBreadcrumb` (`src/analytics/sentry.ts`) drops the console ones and the taps its touch boundary records around the app, each tap (`touch`) and each rage tap (`ui.multiClick`), which carried the tapped control's label or text ("Walk: mark as done").
- **Super properties** travel with every event: `active_activities`, `frequency_types`, `lang`, `theme` and `reminders_enabled` (`src/analytics/watch.ts`), and `platform` (`src/analytics/posthog.ts`). Counts and types, never names.
- **Opt-out**: with Settings → "Share anonymous usage stats" off, `track` drops every event before it is sent, so the people who opt out are in no number. Nothing else leaves the phone either (TR-163): a launch with the switch off starts no PostHog, which would ask its servers for the project's settings, and gives Sentry no DSN, since both wait for the store to read the switch; turning it off stops PostHog capturing, drops what it had queued and not sent yet, which PostHog's own opt-out would still send, and closes Sentry at once, its native SDK, sessions and crash reports with it. Turned back on, PostHog starts at once, with the super properties of that moment, and Sentry at the next launch.
- **No app-open events**: PostHog runs with `captureAppLifecycleEvents: false` and no screen tracking; the one screen the app counts is Month (`open_grid`). An installation that opens the app and logs nothing sends at most `open_grid` and `reminders_scheduled`, neither of them a use event. "Active" below means it logged something.
- **Days** are the PostHog project's days, counted from an installation's first event.

## The events

Every event the app defines, the properties a metric may read, and when it is sent. `src/about/docs.test.ts` fails if this table lists an event or a property the code does not have, or leaves one out.

| Event | Properties | Sent when |
|---|---|---|
| `onboarding_completed` | none | Onboarding finished with "Start": the first event of an installation |
| `onboarding_skipped` | none | Onboarding left with "Skip" |
| `create_activity` | `type`, `anchor`, `first_activity`, `editor_variant`, `template` | A new activity is created in the editor (an edit sends nothing). `type` is the frequency type, `anchor` the "If you miss a day" choice, `first_activity` whether it came from the guided first activity, `editor_variant` the editor it was created in: `form`, or `conversation`, the sentence editor of an experiment no store build shows yet (TR-98). A template (TR-93) sends one for each activity it creates, with `template` the template's id (`pushPullLegs`, `skincare`, `treatment`, `morning`, `study`), never a name, and no `editor_variant`: its activities are created from the review, in neither editor; an activity created in the form or the sentence carries no `template` |
| `complete` | `type`, `source` | A day marked done on Today, with `type`: with the check, or, for an activity logged in minutes or an amount, with Done in the sheet that asks how much, with a number or without one. Or with "Done" on a reminder, with `source` = `notification`: with the app open, in the background or closed (Android's background task starts PostHog itself, and sends the event before its run ends). Or with "Done" on a step of a routine's run (TR-94), with `type` and `source` = `routine`; "Skip this step" there logs nothing and sends nothing. Or when the timer of an activity logged in minutes reaches its end, or is logged before it (TR-168), with `type` and `source` = `timer`. Or from one of the app icon's shortcuts on Android (TR-172), with `source` = `shortcut`. Or with a check tapped on the home-screen widget (TR-91), with `source` = `widget`: sent when the app logs the mark, which is at once only while the app runs |
| `minimum` | `type`, `source` | The same for the minimum version, which Today logs with no sheet |
| `skip` | `reason` | A day skipped on Today or in Month's day sheet: `noTime`, `sick`, `travel`, `other` or `none` |
| `edit_past` | `state` | A past day changed in Month: each tap on a cell (`done`, `min`, `skip` or `empty`), and Month's day sheet |
| `free_limit_reached` | `active`, `source` | Create, Unarchive or a later end date refused at the active limit (5 on the free plan); `active` is how many were active. Also an import of a backup that brought activities in archived because the limit had no place for them (TR-161), with `source` = `import` and `active` how many are active after it |
| `pro_interest` | none | "Let me know when it's ready" on the Pro card of an Android build that sells nothing (1.0.0 and 1.0.1). The button turns off after the tap. A build that sells Pro has no such button, and an iPhone never had one |
| `export` | `activities`, `logs` | Export CSV, with how many of each |
| `backup` | none | Save backup (JSON) |
| `import` | `mode`, `logs` | Import backup, with "Replace everything" or "Merge" |
| `language` | `lang` | The language changed in Settings |
| `theme` | `theme` | The theme changed in Settings |
| `reminders_scheduled` | `count` | The reminder plan scheduled again (at launch, on return to the app, after any change), when notifications are allowed |
| `open_grid` | none | Month comes into view, once each time it does (its focus): its tab chosen, the app opening on it, or a screen over it closing |
| `share_month` | `format`, `names_hidden` | A month shared as an image from Month (TR-92), once the system share sheet has taken the image: `format` is `square` or `story`, `names_hidden` whether the activities' names were left out. The system does not say whether the image was then sent |
| `pro_screen` | none | The TraceRoutine Pro screen opened (TR-96), in a build that sells Pro: from Settings' Pro card, from "About Pro" at the limit or from a locked Pro entry |
| `purchase_started` | `plan` | The button of the Pro screen pressed, before the store's own sheet: `plan` is `annual` or `lifetime`. It carries no price and no currency |
| `purchase_completed` | `plan`, `trial` | The store confirmed the purchase and Pro is on: `plan` as above, `trial` whether the year started with its free days. A purchase the store confirms later (a pending payment) sends nothing |
| `purchase_restored` | none | "Restore purchases" found Pro on the store account |

## The metrics

### Activation

- **Definition**: the share of new installations that create an activity whose frequency is not daily within 24 hours of their first event.
- **Computed**: a PostHog funnel by week of the first step. Step 1: `onboarding_completed` or `onboarding_skipped`, first time. Step 2: `create_activity` with `type` other than `daily`. Conversion window: 24 hours.
- **Target**: 40 % or more (plan §12). **Alert**: under 30 % ([Alerts](#alerts)).
- `type` is the rule's type, so a rule of another type that is due every day (every 1 day, all seven weekdays, 7 times a week) counts as not daily; the event does not carry the days. The guided first activity preselects "Every other day" (TR-71), so `first_activity` splits the activation it brought from the rest.
- **By editor (TR-98)**: `editor_variant` splits the same funnel between the form and the conversational editor ("I want to meditate every 2 days, counting from the last time", each blank a picker), which is an experiment: its flag is off in every store build (`src/store/experiments.ts`), so until it is turned on for people every `create_activity` says `form`. The property is the editor on screen when Create was tapped: someone who opened the sentence and switched to the form counts as `form`. The experiment was also to compare the time to save; no event carries a duration, so that part waits for one.

### Retention: D1, D7 and D30

- **Active day**: a day on which an installation sends a use event: `create_activity`, `complete`, `minimum`, `skip` or `edit_past`. Opening Month (`open_grid`), Settings, exports, backups and `reminders_scheduled`, which the app sends on its own, do not make a day active.
- **Definition**: of the installations whose first event fell on day 0, the share active on day 1, on day 7 and on day 30 (that day exactly).
- **Computed**: a PostHog retention insight with daily periods. Start event: `onboarding_completed` or `onboarding_skipped`, first time. Return event: any use event. Read at days 1, 7 and 30.
- **Reference**: a D30 above 10 % is already good (plan §12). D1 and D7 have no target yet: watch how they move.

### Average consistency

- **Definition**: for each installation active in a calendar month, the month's consistency as Month shows it: `consistency()` summed with `aggregate()` (`src/engine/consistency.ts`) over its activities, where done and the minimum count as done, off days never count and today, while pending, never counts. The metric is the mean of those numbers, each installation weighing the same.
- **Computed**: not from today's events. None of them says which days were due, and a due day left empty sends nothing, so the denominator is missing.
- **What it would take**: the phone works the number out itself and sends it once a month, rounded to tens (for example an event with `pct: 80` for the month just closed), with no activity, name or date in it. That is a new event and code, a ticket of its own after TR-104.

### Frequency types created

- **Definition**: of the activities created in a period, the share of each frequency type (`daily`, `everyN`, `weekdays`, `perWeek`, `cycle`), and for `everyN` and `cycle`, the two types that offer "If you miss a day", the share that follows the calendar (`calendar`) or counts from the last time (`relative`).
- **Computed**: `create_activity` broken down by `type`; then by `anchor`, filtered to `everyN` and `cycle` (the other types carry the editor's default). Split by `first_activity` to tell the guided first activity from the rest, and by `template` to tell the activities a template created (TR-93, a Pro feature) from the ones made in the form: a template's activities come with the frequency it sets, so they say which templates are used, not which frequency someone chose. The super property `frequency_types` says which types an installation keeps active.
- An edit that changes an activity's type sends nothing.

### Use of the minimum and the skip

- **Minimum share**: `minimum` / (`complete` + `minimum`): of the days marked done or minimum on Today and on reminders, the share that were the minimum.
- **Skip share**: `skip` / (`complete` + `minimum` + `skip`).
- **Installations that use them**: of the installations active in a month, the share that sent at least one `minimum`, and at least one `skip`.
- **Skip reasons**: `skip` broken down by `reason`.
- **Past edits**: `edit_past` by `state`, read apart: a tap on a Month cell sends one event per step of its cycle (done, minimum, skipped, empty), so it counts taps, not days.
- Undoing a day (a second tap on Today's check) sends nothing, so these count marks, not the days that stayed marked.

### The free limit: `free_limit_reached`

- **Definition**: of the installations active in a month, the share refused at least once at the active limit; and the number of refusals.
- **Computed**: unique installations with `free_limit_reached` over installations with a use event in the month. `active` says how many were active when it was refused.
- An import that the limit left partly archived counts as reaching it: it sends the event with `source` = `import`, the only time `free_limit_reached` carries `source`. The refusals alone are the events without it.

### Interest in Pro: `pro_interest`

- **Definition**: the share of Android installations that tap "Let me know when it's ready" (once each: the button turns off), and the same share among those that reached the free limit first.
- **Computed**: unique installations with `pro_interest`; a funnel from `free_limit_reached` to `pro_interest`. Only an Android build that sells nothing sends it, as 1.0.0 and 1.0.1 are. From the build that carries the stores' keys (TR-96; in the repository since 2026-12-24) the Pro card leads to the Pro screen on both platforms, and what there is to read is `pro_screen`, `purchase_started` and `purchase_completed`, where analytics may run.

### Crash-free

- **Definition**: crash-free users: of the people who used a release in the last 7 days, the share who had no crash. Crash-free sessions is the second view.
- **Computed**: Sentry → Releases (release health), Android only: Sentry starts on iOS v1 with no DSN and disabled. It sends no performance data (`tracesSampleRate: 0`); release health comes from Sentry's sessions, which its native SDK tracks by default. Sentry gets its DSN once the store has read the usage-stats switch, a moment into each launch (`startSentry` in `src/analytics/sentry.ts`), so a crash before that, and anything from someone who turned the switch off, is in no number: Android vitals still counts those crashes.
- **Target**: 99 % or more. **Alert**: under 99 %.
- Until Sentry has a key, Android vitals in Play Console is the measure ([What can be measured today](#what-can-be-measured-today-without-analytics)).

### From v1.1: `share_month` and conversion

- **Shared months**: of the installations active in a month, the share that send `share_month` at least once (TR-92); and how many months are shared per active installation, the plan's viral indicator (§12). Broken down by `format` and by `names_hidden`. The image goes through the system share sheet and never reaches PostHog: the event carries the format and whether the names were hidden, never a name. Without Pro an installation shares once each calendar month (`src/store/shareLimit.ts`), so until the purchase exists (TR-96) the count per installation is 0 or 1 a month. The event is sent when the share sheet has taken the image, which the app can tell; whether it was then posted, it cannot. Android only, as every event: iOS v1 sends nothing.
- **Conversion**: the share of installations that buy Pro within 30 days of their first event (TR-96). Reference: 3 to 5 % (plan §12). The numbers that count come from RevenueCat and the stores' sales reports, which see every purchase, renewals and refunds included, whatever the usage-stats switch says. PostHog gives the funnel on Android, among the people who share usage stats: `free_limit_reached` or a locked entry, then `pro_screen`, `purchase_started` and `purchase_completed`, split by `plan` and by `trial`; `purchase_restored` counts a Pro brought back on a new phone, not a sale. A build that sells nothing (no key in `src/purchases/revenuecat.json`) has no Pro screen and sends none of them, and iOS sends no event at all.

## Alerts

| Alert | When | Where |
|---|---|---|
| Activation | Under 30 % for a whole week. With few new installations a week (fewer than about 30) a percentage is noise: read the counts instead. | PostHog: an alert on the activation funnel |
| Crash-free | Crash-free users under 99 % on the latest release | Sentry: a metric alert on release health |

Until analytics is on, Android vitals flags a user-perceived crash rate above Google's bad-behaviour threshold (1.09 % of daily users, about 98.9 % crash-free, looser than this alert): it is part of the weekly look.

## What can be measured today, without analytics

The stores count these themselves; the app sends nothing for them.

**Google Play Console** (Android, on Google Play since 2026-09-17):

- Statistics: installs and uninstalls by day, the installed audience, by country, device and app version.
- Store performance: store listing visitors, acquisitions and how many visitors install.
- Android vitals: the user-perceived crash rate and ANR rate by version and device, against Google's bad-behaviour thresholds (1.09 % and 0.47 % of daily users).
- Ratings and reviews.
- Retention, as far as Play counts it: installers who keep the app installed some days later, which says the app was kept, not used (check which cuts Play Console offers this app; with few installs it hides some numbers).

**App Store Connect** (iOS, once the app is on the App Store):

- App Analytics: impressions, product page views, conversion, first-time downloads and redownloads, by territory and source.
- Sessions, active devices, retention by download day (check which days App Analytics offers) and crashes, only for the people who share analytics with developers in iOS Settings. Apple collects these, not the app, so App Privacy stays "Data Not Collected".
- Crashes also in Xcode → Organizer.
- Ratings and reviews.

None of them can say whether people use the minimum, which frequencies they choose or how consistent they are: those wait for analytics on Android.

## Every week

Fifteen minutes:

1. Play Console: installs and uninstalls, Android vitals, new reviews.
2. App Store Connect, once the app is live: downloads, crashes, reviews.
3. The support inbox (`support@mordobo.com`): what people ask, which [`support.html`](support.html) may need to answer.
4. With analytics on: the PostHog dashboard (activation, retention, frequency types, minimum and skip, the free limit, interest in Pro) and Sentry's crash-free users.

## Before analytics is turned on (TR-104)

1. Data safety in Play Console, `docs/privacy.html` and the Play record (conflict 3), before the build with the keys goes out. iOS stays off.
2. The gaps that would have skewed these numbers are closed in the code (TR-163): Done in Today's value sheet sends the check's `complete` (`src/ui/LogSheet.tsx`); Done and Minimum taken by Android's background task, with the app closed, send the listener's events, since the task starts PostHog itself once the store has applied the switch and waits up to 5 seconds for the send (`src/reminders/backgroundTask.android.ts`); Month sends `open_grid` each time it comes into view (`app/(tabs)/_layout.tsx`); and the switch turned back on registers the super properties as they are then (`src/analytics/watch.ts`), where a PostHog it started mid-run sent every event with `platform` alone. Check them in PostHog's live events on the first build with a key.
3. Turning the switch off stops Sentry at once in the code (TR-163): `Sentry.close()` closes the JavaScript client and the native SDK, which sent its own sessions and crash reports past `beforeSend`, and a launch with the switch off never gives Sentry its DSN. Check it on a device with the first build that carries one: with the switch off, that phone's sessions stop reaching Sentry's release health, then and after the next launch. And the first issue Sentry gets from that build lists no tap among its breadcrumbs ("Touch event within element: …"), which would carry an activity's name.
4. Build the dashboard: one insight per metric above, and the two alerts.
