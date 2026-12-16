# App Store screenshots · TraceRoutine iOS 1.0.1

6.9-inch iPhone set: 1320 × 2868 px, portrait, RGB PNG without alpha. Raw app screens with no frames or caption overlays. They were captured on 2026-12-02 on the iOS Simulator (iPhone 17 Pro Max, iOS 26.5) from a Release build of `fix/qa-1.0.1` at `6f910ba`, the 1.0.1 code, in the default dark theme, with the status bar overridden to 9:41, full Wi-Fi and cellular bars and a full battery. It was a QA build (`EXPO_PUBLIC_QA_BUILD=1`, `src/qa.ts`): it draws the same screens as the store build, and its seed link keeps today in the app on Tuesday, October 20, 2026, the day of the 1.0.0 set.

The order and captions come from [`../LISTING.md`](../LISTING.md) ("Screenshot captions" and "Screenshots"). Upload the files in number order. If only 5 are uploaded, use 1, 2, 4, 5 and 6.

**To retake before 1.0.1 goes up (TR-165, 2026-12-13):** `08-settings` in both languages, whose footer now reads "Tus rutinas viven en tu dispositivo" / "Your routines live on your device", and its 6.3-inch copy. A QA build shows Google's test banner at the end of Today and Stats: retake `01`, `04` and `06` only if the banner shows in the frame, and leave it out (it is a test ad) unless Angelo decides otherwise.

**These files show the 1.0.1 screens.** They were taken before the review on a real iPhone (`docs/RELEASE-IOS.md` §4): if that review changes a screen, retake that one in both languages and make its 6.3-inch copy again. They are not in App Store Connect yet: the 6.3-inch `en-US/` set goes up with version 1.0.1 (`../APP-STORE-CONNECT.md` §8.3). The 1.0.0 set, the one entered on 2026-10-21, is in the repo's history up to commit `c309a61`. What changed from it:

- every screen, in the dark theme: the tertiary words (Today's gesture hint, Month's help, the trend's axes, Settings' footer and carets, placeholders) and the tabs not shown read one step lighter (TR-147, TR-134);
- `02-frequency` and `03-miss-a-day`: the editor's presets and its month preview as 1.0.1 draws them (TR-33, TR-35);
- `05-month`: a skipped day carries a dash and a missed day a firmer outline, in the grid and the legend (TR-123);
- `06-stats`: the month's average after "N times" on the rows logged in pages or minutes (TR-44), a trend that draws only the weeks with a number (TR-57), and a best and worst weekday that leave Read, done a number of times a week, out; the day you miss most only shows when it was done less often than the best, which is why the sample data leaves two of Guitar's Fridays not done (TR-56);
- `01-today`: Today keeps the order the activities were created in, and the 1.0.1 Description no longer says "Pending first." (fallo 5).

- `en-US/`: the app in English, for English (U.S.), the only localization entered in App Store Connect. The 6.3-inch copies of the 1.0.0 set were uploaded on 2026-10-21; this set is not uploaded yet.
- `es-MX/`: the app in Spanish, for Spanish (Mexico) and also for Spanish (Spain). Both are drafts in `LISTING.md`, not entered; the app has a single Spanish, so es-ES would use the same files with its own captions.

**The set that is uploaded is the 6.3-inch copy** in [`../screenshots-6.3/`](../screenshots-6.3/): the same files, 1206 × 2622 px, RGB PNG without alpha. App Store Connect asked TracePhysique for the 6.3-inch "iPhone with Dynamic Island (medium display)" class on 2026-10-21, not 6.9-inch (lesson 1 in [`../APP-STORE-CONNECT.md`](../APP-STORE-CONNECT.md)). The copies are made from this set with `sips`; on macOS 26.6 the command below reproduces the committed files byte for byte. The simulator saves its screenshots with an alpha channel, which App Store Connect refuses: `node scripts/png-opaque.mjs store/app-store/screenshots/*/*.png` drops it first, without changing a pixel. Then run the command below from the repo root, and commit both sets together:

```bash
for f in store/app-store/screenshots/*/*.png; do o="store/app-store/screenshots-6.3/${f#store/app-store/screenshots/}"; mkdir -p "$(dirname "$o")"; sips -z 2622 1206 "$f" --out "$o"; done
```

`src/release/appStoreDeclarations.test.ts` checks both sets: their size, that they have no transparency, and that they have the same locales and file names (`screenshotsPerLocale`).

The sample data is made up: [`../sample-data/sample-en.json`](../sample-data/sample-en.json) and [`../sample-data/sample-es.json`](../sample-data/sample-es.json), two backups of the LISTING sample set (five activities that start from September 24 to 29, with their logs up to October 19: values on Read, Guitar and Meditate, one skipped day, a few not done). How the set was taken, per language:

1. A fresh install of the QA build, so the reminders permission was never asked, then the link `traceroutine://qa/seed?today=2026-10-20&lang=en&data=empty` (`lang=es` for the Spanish set).
2. Settings → "Import backup" with that language's file → "Replace everything".
3. `07` with "Turn on reminders" tapped, then "Continue" and "Allow", and `08`.
4. On Today: Water plants done and Meditate done with "Last time: 10 min" (`01`), then a long-press on Gym's circle for the minimum (`04`). Then `05`, `06`, and the editors of Read (`02`) and Water plants (`03`) opened from Month.

| File | Screen | es-MX caption | es-ES caption | en-US caption |
|---|---|---|---|---|
| `01-today.png` | Today, in the order the activities were created: "2 de 4 hechas" / "2 of 4 done" | Solo lo que te toca hoy | Solo lo que te toca hoy | Only what's due today |
| `02-frequency.png` | Editor of Leer / Read: Frequency with "Semana" / "Weekly", 3 times a week, and the month preview | Tu frecuencia real, no solo diaria | Tu frecuencia real, no solo diaria | Your real frequency, not just daily |
| `03-miss-a-day.png` | Editor of Regar plantas / Water plants: every 3 days, "Si un día no lo haces" / "If you miss a day" set to "Cuenta desde la última vez" / "Counts from the last time", with the month preview | Si fallas un día, tú decides qué pasa | Si fallas un día, tú decides qué pasa | Miss a day? You decide what happens |
| `04-minimum.png` | Today: Entrenar / Gym logged as the minimum by long-press, "3 de 4 hechas" / "3 of 4 done" | Los días malos también cuentan | Los días malos también cuentan | Bad days count too |
| `05-month.png` | Month: October grid with done, minimum, skipped, not done and off days, today marked, 90% overall | Tu mes en una cuadrícula | Tu mes en una cuadrícula | Your month in one grid |
| `06-stats.png` | Stats: 90% for October, per activity with the month's average on Read, Guitar and Meditate, best month, best and worst weekday (Tuesday, Friday), 12-week trend | Constancia, no rachas | Constancia, no rachas | Consistency, not streaks |
| `07-reminders.png` | Settings on a fresh install: "Activar avisos" / "Turn on reminders" tapped, with the explanation "Un aviso, solo los días que toca" / "One heads-up, only on due days" | Un aviso, solo los días que toca | Un aviso, solo los días que toca | One heads-up, only on due days |
| `08-settings.png` | Settings: language, theme, reminders on, morning summary, export, backup, privacy and the "Tus rutinas viven en tu dispositivo" / "Your routines live on your device" footer (to retake: the files were captured before TR-165 changed the footer) | Tus rutinas viven en tu dispositivo | Tus rutinas se quedan en tu móvil | Your routines live on your device |
