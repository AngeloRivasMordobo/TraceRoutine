# End-to-end flows (TR-76)

Ten [Maestro](https://maestro.mobile.dev) flows, one per critical flow of the app, for iOS and Android:

| Flow | What it does | Tag |
|---|---|---|
| `01-onboarding.yaml` | First launch → the onboarding's three pages → a suggested first activity → Month | |
| `02-create-presets.yaml` | An activity with each of the editor's 7 presets, each from an empty start → its row in Month | `critical` |
| `03-mark-done.yaml` | Today: done with a tap, an amount through "¿Cuánto?", a second tap undoes | `critical` |
| `04-minimum.yaml` | Today: the minimum by a long press and by the row's menu; Month draws it | |
| `05-skip-other.yaml` | Today: skip with "Otro" and its words; Month's day sheet keeps them as the note | |
| `06-edit-past.yaml` | Month: a past day through done → minimum → skipped → empty; a missed day made done | `critical` |
| `07-change-month.yaml` | Month: July, August, September | |
| `08-language-theme.yaml` | Settings: English and back, each theme | |
| `09-export-csv.yaml` | Settings: Export CSV up to the system's share sheet, both files | |
| `10-delete-all.yaml` | Settings: Delete all data with BORRAR, then with DELETE in English | |

The three critical ones (create, mark done, edit the past) carry the tag `critical`. `common/` holds the steps the
flows share; Maestro runs them only from the flows (`config.yaml`).

## The QA link

Every flow starts the app as just installed (`launchApp` with `clearState`, notifications allowed), waits for the
onboarding it opens on (a link that comes while the app is still starting reaches nobody on Android; a launch that
never draws the onboarding is made again, twice at most, since CI's emulator sometimes kills the process it has just
started) and opens

```
traceroutine://qa/seed?today=2026-08-26&lang=es
```

which replaces all the app's data with a fixed start and keeps "today" on that date until the app is relaunched, so
the flows never depend on the calendar or on what the phone held (`src/navigation/qaSeed.ts`, `seedForQa` in
`src/store/appStore.ts`). `data=empty` starts with no activity, and `data=first-launch` with none and the onboarding;
without it the app holds the sample activities of `src/store/sample.ts` and their logs. Only a **QA build**
(`EXPO_PUBLIC_QA_BUILD=1`, `src/qa.ts`) takes the link; a store build treats it as a link it has no screen for and
changes nothing. The flows wipe the app's data: run them on an emulator or a simulator, never on a phone whose data
matters.

## Running them

1. Install Maestro (it needs Java 17 or later) with its installer:
   `curl -fsSL "https://get.maestro.mobile.dev" | bash`
2. Install a QA build on an emulator or a simulator, one of:
   - Android: `npx eas build --profile qa --platform android` and install the APK it links to, or build one locally:
     `EXPO_PUBLIC_QA_BUILD=1 npx expo run:android --variant release`.
   - iOS simulator: `EXPO_PUBLIC_QA_BUILD=1 npx expo run:ios --configuration Release`. (The `--profile qa` build of
     EAS is an ad hoc build for registered iPhones, which a simulator cannot install.)
3. Run them from the repo's root:
   - all ten: `maestro test .maestro`
   - the three critical ones: `maestro test --include-tags=critical .maestro`
   - one: `maestro test .maestro/03-mark-done.yaml`

With an emulator and a simulator both running, pick one with `maestro --device <id> test …`. On a failure Maestro
keeps a screenshot and its logs in `~/.maestro/tests/` (or in the folder `--debug-output` names).

## On CI

`.github/workflows/e2e.yml` builds the QA app on GitHub's runner (no EAS build) and runs the flows through
`scripts/e2e.sh`: on every pull request the three critical ones on an Android emulator, and every night (or from
Actions › E2E › Run workflow) all ten on Android and on an iOS simulator. A failure leaves Maestro's report, its
screenshots and logs, the device's log and a video of the screen as the job's artifacts. The workflow installs
Maestro's latest release; set `MAESTRO_VERSION` in its `env` to pin one.

On Android the script first tells the emulator to show no "isn't responding" dialog and closes one already up: a
launcher that stops answering while the emulator boots leaves that dialog over the screen, and Maestro then sees
the dialog, never the app under it. When every flow fails at its start with the app drawn in the video, look there.

## Changing a flow

The flows find the app's controls by their test ids (`testID`, which changes nothing on screen) and check what it
says with its words in the flow's language, a regex character escaped (`'¿Borrar todos los datos\?'`): Maestro reads
a text as a regular expression. `src/release/e2eFlows.test.ts` reads every flow as Maestro does and fails when a text
or an id is not one the app shows in that flow, in the language the flow speaks at that step, drawing the screens in
the states each flow reaches. A sheet or an alert it cannot draw counts only in the flow whose walk names it
(`offscreen()`). It does not check the order of the steps: a check or a tap at the wrong step, or a step left out,
passes there and fails only when Maestro runs the flow, so keep each walk in its flow's order. When a flow reaches a
new state, add it to that flow's walk there. Type one ASCII word at a time: Android's text input takes
nothing else, and a space or Return after a word lets the device keyboard's autocorrect change it, so a name that
is followed by Return is an English word (Yoga, Piano…).
