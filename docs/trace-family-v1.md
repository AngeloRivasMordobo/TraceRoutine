# `trace-family/v1` — how the Trace apps link to each other

Family-wide contract, version 1.0.1 (2026-12-16; 1.0 decided by Angelo: "Arranca la fase 1"; 1.0.1 adds the
store-button rule of §4, decided by Angelo the same day: "Sí, enciéndelas así"). It extends TraceObjective's
ADR-002 (`~/Desktop/TraceObjective/docs/ADR-002-family-data.md`, decisions F1–F8) from one app to the whole family.
Every app keeps an identical copy of this file at `docs/trace-family-v1.md`; a change is a new version of this
file in every repository.

Phase 1 (this version) only **opens apps with data in the link**. Nothing leaves the phone, nothing is read from
a sibling, no server is involved. Reading sibling data on the phone (iOS App Group, Android ContentProvider) is
v1.1, after a spike. Each app keeps working on its own (App Store guideline 4.2.3): a link is help, never a
requirement.

## 1. Catalogue

The single source of every app's identity. Copy it as data into the app (`src/family/catalogue.ts` or the
repository's equivalent); a config plugin that cannot import TypeScript keeps its own copy and a test keeps the
two equal (TraceObjective's `plugins/withFamilyQueries.js` + `src/config/familyQueries.test.ts` is the model).

| Key | Name | Scheme: production / qa / development | Google Play package | App Store id |
|---|---|---|---|---|
| `physique` | TracePhysique | `tracephysique` / `tracephysique-qa` / `tracephysique-dev` | `com.tracephysique.app` | `6825148794` |
| `calorie` | TraceCalorie | `tracecalorie` / `tracecalorie-qa` / `tracecalorie-dev` | `com.tracecalorie.app` | `6832439606` |
| `routine` | TraceRoutine | `traceroutine` (one variant) | `app.traceroutine` | `6825586710` |
| `costs` | TraceCosts | `tracecosts` (shared by its variants) | `com.tracecosts.app` | `6825349103` |
| `emotion` | TraceEmotion | `traceemotion` / `traceemotion-qa` / `traceemotion-dev` | `com.traceemotion.app` | `6832832554` |
| `mastery` | TraceMastery | `tracemastery` / `tracemastery-qa` / `tracemastery-dev` | `com.tracemastery.app` | `6846588127` |
| `objective` | TraceObjective | `traceobjective` / `traceobjective-qa` / `traceobjective-dev` | `com.traceobjective.app` | `6846552944` |
| `agenda` | TraceAgenda | `traceagenda` / `traceagenda-qa` / `traceagenda-dev` | `com.traceagenda.app` | none yet (not on the App Store on 2026-12-16) |

Checked on 2026-12-16 against each repository's `app.config.ts` and the public store listings (iTunes lookup and
Google Play). Names are never translated.

**Variants (F4).** A build links to the siblings' build of the same variant: production → production schemes, QA →
QA schemes, dev → dev schemes. A sibling with one scheme for every variant (TraceRoutine, TraceCosts) gets that
scheme from every variant. The running variant comes from the build's own scheme (`Constants.expoConfig.scheme`);
anything unknown is development.

**Store pages.** Always the production listing: `https://apps.apple.com/app/id<id>` on iOS,
`https://play.google.com/store/apps/details?id=<package>` on Android, nothing on web (F5). A sibling with no store id
on a platform has no store page there: its card and its row are hidden on that platform.

## 2. Links

All values are URI-encoded; unknown parameters are ignored; every contract link carries `v=1` (F8). Within v1 a
link may only gain optional parameters.

| Link | Meaning |
|---|---|
| `<scheme>://` | Open the app on its first screen (every app answers it already). |
| `<scheme>://new?…&ref=<ref>&v=1&from=<caller scheme>` | Create an item there, prefilled. The person always confirms: nothing is saved by the link alone. |
| `<scheme>://item/<id>?v=1` | Open one item the app handed back earlier. |
| `<from>://family/linked?app=<callee production scheme>&ref=<ref>&id=<id>&v=1` | The way back: after the person saved the item, the callee tells the caller the item's id. |
| `<scheme>://family/open?ref=<ref>&v=1` | Open, in the app that made `ref`, what `ref` names (new in this version; lets a habit in TraceRoutine open the TraceMastery skill or TraceObjective goal it came from). |

### Write intents (`new`)

| Callee | Intent | Parameters (in this order) |
|---|---|---|
| TraceRoutine | habit | `name`, `ref`, `v=1`, `days` (CSV of weekdays, 0 = Sunday … 6 = Saturday, as TraceRoutine's `freq.days`), `time` (`HH:MM`, 24 h), `from` |
| TraceCosts | expense | `title`, `amount` (integer, minor units), `ref`, `v=1`, `currency` (ISO 4217, `DOP` for RD$), `from` |
| TraceAgenda | block of time | `title`, `ref`, `v=1`, `days`, `time`, `from` |

`days`, `time`, `amount`, `currency` are optional: missing → the callee asks as it does for a new item.
TraceRoutine already accepts `traceroutine://new?name=` (also `icon`, `color`, `preset`, `end`); this version adds
the rest. Today only TraceObjective and TraceMastery send intents.

### Validation on the receiving side (security)

- `v` must be `1`; otherwise ignore the contract parameters and just open the app.
- `from` must be one of the catalogue's schemes (any variant). The callback is sent **only** to a catalogue scheme,
  never to whatever `from` says.
- `ref`: opaque to the callee, kept with the item and handed back unchanged. Accept only `^[A-Za-z0-9_:-]{1,256}$`.
  Formats in use: TraceObjective `to:<goalId>:<actionId>`, TraceMastery `tm:<skillId>`.
- `id`: `^[A-Za-z0-9_-]{1,128}$`.
- Text (`name`, `title`): plain text, trimmed, cut to the field's own maximum length; never rendered as markup.
- Numbers outside their range are dropped (the field stays empty), never clamped into something the person did not
  ask for.
- A link never deletes or edits an existing item, and never changes a setting.

### The way back

The callee sends `family/linked` once, right after the person saves the item created from a `new` link, and only
when the link had a valid `from` and `ref`. Cancelling sends nothing. The callee keeps `{ app: <caller key>, ref }` on
the item, so that the item can later show «Abrir en <caller>» / "Open in <caller>" (it opens
`<caller scheme>://family/open?ref=<ref>&v=1`). If the caller is not installed any more, that button is hidden.

## 3. Knowing which siblings are installed (F6)

- Each app declares only the sibling schemes it actually links to, for its own variant: Android `<queries>` with one
  `VIEW` intent per scheme; iOS `LSApplicationQueriesSchemes`. Never `QUERY_ALL_PACKAGES`, never any non-Trace app.
  A config plugin does it and marks `extra.familyQueries: true`.
- `Linking.canOpenURL('<scheme>://')` answers installed / not installed. Trust a "no" only when the build declared the
  schemes and is not Expo Go; otherwise the answer is "unknown" and the button says «Abrir» and falls back to the
  store page if opening fails.
- Ask again each time the app comes back to the foreground (the person may have just installed it).
- **Which siblings are installed never leaves the phone**: never logged, never sent to analytics, crash reports, a
  server or an ad SDK. (Google Play's policy treats the installed-apps inventory as personal and sensitive data.)
- A native change: it reaches phones with the next build, not with an over-the-air update.

## 4. Recommendation cards ("support" cards)

Where an app suggests a sibling because it helps with what the person is doing right now.

- **Context only.** Shown at the moment the sibling helps, on a regular screen. Never at launch, never as a modal or
  interstitial, never during onboarding, a form, a timer, a workout or a session, never in a notification or a push
  (App Store 4.5.4, Google Play notifications policy), never on web.
- **One sentence of benefit**, then one primary button and «Ahora no» / "Not now".
  - Installed: «Abrir en <App>» / "Open in <App>" → opens it (with data when the pair defines a link).
  - Not installed: «Descargar <App>» / "Get <App>" → its store page.
  - Unknown: «Abrir en <App>», falling back to the store page if opening fails.
- «Ahora no» hides that card for good (persisted, per card). The card also hides itself once the sibling is installed
  and opened from it, unless the pair says it stays as a shortcut.
- **It must not look like an ad**: the app's own card component and colours, no "Anuncio"/"Ad"/"Sponsored" label,
  never inside, next to or replacing an ad slot, never counted as an ad.
- **The store button follows the app's own ads declaration** (version 1.0.1). Google Play counts an in-app card or widget
  that promotes the developer's own apps as ads (Play Console Help, App content › Ads, answer 9859455: a "widget to
  promote your other apps" is a Yes example); its only exception is a «More Apps»-style entry in the main menu. So:
  - On a platform where this app **declares ads** (Google Play: «Yes, my app contains ads»; App Store: its listing and
    policy no longer promise "no ads"), a card may show «Descargar <App>» as above.
  - On a platform where it **declares none**, a card shows only when the sibling is installed or unknown; its button only
    opens the sibling, a failed open does nothing (the card hides until the next foreground check), and it never opens a
    store page.
  - Each app keeps one flag per platform saying whether its store declares ads, and flips it **in the same release** that
    starts declaring ads on that platform (the release that answers «Yes» in Play Console and drops any "no ads"
    promise), never before.
  - The «Familia Trace» rows in Ajustes keep «Descargar» on every platform (the menu exception).
- One family card on a screen at a time.
- Each app's Ajustes/Settings has a «Familia Trace» section: one row per sibling this app links to (name, one line of
  what it adds, «Abrir»/«Descargar»), and a switch «Sugerencias de otras apps Trace» / "Suggestions from other Trace
  apps" (on by default) that hides every recommendation card. Rows stay even when the switch is off.
- Copy is written in each language the app ships (ES/EN at least), in the app's own voice and terminology.

## 5. Phase-1 map (who links to whom)

| From | To | Where and when | What opens |
|---|---|---|---|
| TracePhysique | TraceCalorie | The person's goal is fat loss (`fat_loss`) or muscle gain (`hypertrophy`): a card where progress/body weight is shown, and the «Familia Trace» row | `tracecalorie://` |
| TraceCalorie | TracePhysique | The person has a weight goal (lose or gain): a card where weight progress is shown, and the «Familia Trace» row | `tracephysique://` |
| TraceMastery | TraceRoutine | When the person sets how often to practise a skill: «Convertirlo en hábito en TraceRoutine» | `traceroutine://new?name=…&ref=tm:<skillId>&v=1&days=…&time=…&from=tracemastery…`; on `family/linked` TraceMastery stops its own reminder for that skill (one notification, not two) |
| TraceRoutine | caller | A habit created from a link shows «Abrir en <caller>» | `<caller>://family/open?ref=…&v=1` |
| TraceObjective | TraceRoutine / TraceCosts / TraceAgenda | Already built (TO-70…TO-79); turns on per sibling once that sibling ships its `new` route | intents above |

Out of this version: TraceObjective health goals → TraceCalorie + TracePhysique (needs Angelo's decision on a health
category and on whether weight may count as progress); TraceObjective → TraceMastery skill intent; TraceAgenda →
TraceMastery «Enfocarme» (needs the focus timer); TraceEmotion links; any data read across apps (v1.1); Cuenta Trace.

## 6. Stores

- App Privacy / Data safety: no change (nothing is collected or shared; the installed check stays on the phone).
- No new permission. `<queries>` with specific schemes needs no declaration in Play Console.
- Switching a card's store button on (§4, version 1.0.1) is a store change: it ships in the release that declares ads on
  that platform, together with that release's listing, policy and Play Console changes.
- The cards are new UI: if an app's store screenshots show a screen that now has a card, note it in the app's store
  record as "screenshots out of date" (do not retake them in this change).
