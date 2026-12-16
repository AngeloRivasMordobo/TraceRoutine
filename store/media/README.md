# Store media drafts · TraceRoutine 1.0.1 (TR-80)

The part of TR-80 the listing texts and the plain screenshots left open: the five main screens with a caption drawn above each, in both themes, and the 20-second video of Month filling up day by day, for the App Store and for Google Play, in English and in Spanish.

**These are drafts for the owner to look at. None of it is entered in App Store Connect or in Play Console**, and nothing here changes what the records say is entered ([`../app-store/APP-STORE-CONNECT.md`](../app-store/APP-STORE-CONNECT.md), [`../google-play/GOOGLE-PLAY-CONSOLE.md`](../google-play/GOOGLE-PLAY-CONSOLE.md)). The plain screenshots of 1.0.1 that go up with the version are the ones in [`../app-store/screenshots-6.3/`](../app-store/screenshots-6.3/); these could go up instead of them, or not at all.

Everything was made on 2026-12-02 from the app's own screens: a QA build of the 1.0.1 code (a Release build of `fix/qa-1.0.1`, `EXPO_PUBLIC_QA_BUILD=1`) on the iOS Simulator (iPhone 17 Pro Max, iOS 26.5), pinned to Tuesday, October 20, 2026 with the sample data of [`../app-store/sample-data/`](../app-store/sample-data/), the status bar at 9:41. No device is drawn round a screen and no other footage is used. The design canvas has no store or marketing frame, so the frames are built from the tokens of `src/ui/tokens.ts` (Nocturne: the ground, the ink, a short accent mark, a soft glow of the accent) and Inter at weight 500, the font and weight of the app's headings.

## What is here

| Folder | What | Pixel size | Files |
|---|---|---|---|
| `app-store/screenshots-6.9/` | Captioned screenshots, 6.9-inch iPhone | 1320 × 2868 | 5 a theme and a locale: 20 |
| `app-store/screenshots-6.3/` | The same pictures drawn at the 6.3-inch size, the class App Store Connect asks for | 1206 × 2622 | 20 |
| `google-play/screenshots/` | The same screens for Google Play's phone slot, 9:16, without the iPhone's status bar | 1080 × 1920 | 20 |
| `app-store/preview/` | The video as an App Preview: `month-grid.mp4` in `en-US/` and `es-MX/` | 886 × 1920 | 2 |
| `google-play/video/` | The video as an MP4 for YouTube, whose link Google Play takes: `month-grid.mp4` in `en-US/` and `es-419/` | 1080 × 1920 | 2 |
| `raw/screens-light/` | The five screens in the light theme as the simulator took them, `en/` and `es/` (the dark ones are the App Store set's own files) | 1320 × 2868 | 10 |
| `raw/month-fill/` | The video's stills: Month before any tap (`day-00.png`) and after each day's taps (`day-01.png` … `day-20.png`), `en/` and `es/` | 1320 × 2868 | 42 |
| `flows/` | The Maestro flows that take the raw ones. They are kept out of `.maestro/`, whose flows the end-to-end test reads and CI runs | | 3 |
| `copy.json` | Every caption and subtitle, in both languages, and the video's timing | | 1 |

Screenshots are at `<folder>/<locale>/<theme>/<file>`: `en-US` and `es-MX` on the App Store, `en-US` and `es-419` on Google Play (the app has one Spanish); `dark` and `light`. Every image is an RGB PNG with no alpha, between 0.2 and 0.4 MB. Each video is about 3 MB.

## The captions

Three lines are the ticket's own. The other two screens keep the caption the listing already gives them ([`../app-store/LISTING.md`](../app-store/LISTING.md), "Screenshot captions"). No caption quotes a number or says anything the screen under it does not show.

| File | Screen (the App Store set's file it is drawn from) | English | Spanish | From |
|---|---|---|---|---|
| `01-today.png` | Today, two of four done (`01-today`) | Only what's due today | Solo lo que te toca hoy | the listing |
| `02-frequency.png` | The editor of Read at its Frequency, 3 times a week, with the month's preview (`02-frequency`) | Not everything is daily | No todo es diario | the ticket; the Spanish is the onboarding's own title |
| `03-minimum.png` | Today with the gym logged as the minimum by a long press (`04-minimum`) | Bad days count too | Los días malos también cuentan | the ticket, and the listing's caption too; the Spanish is the onboarding's own title |
| `04-month.png` | Month, October with done, minimum, skipped and not done days (`05-month`) | Your month at a glance | Tu mes de un vistazo | the ticket; the Spanish is a draft (Google Play's listing says "Todo tu mes de un vistazo") |
| `05-stats.png` | Stats for October (`06-stats`) | Consistency, not streaks | Constancia, no rachas | the listing |

The fifth screen is the minimum, which the ticket's "Bad days count too" is about; reminders would be the other choice (`07-reminders` of the App Store set, "One heads-up, only on due days"). The order is the App Store set's. To change a line, a screen or the order, edit `copy.json` and run `node scripts/store-media.mjs screenshots`.

Each caption sits above its screenshot, flush with its left edge, under a short accent mark, and starts at the same row whether it takes one line or two. On Google Play the caption takes the top 18 % of the image (Play asks for 20 % at most).

## The video

`month-grid.mp4`, 20 seconds, no voice, the subtitles drawn into the picture. It is a time-lapse of real screens: Month in the dark theme, pinned to October 20, starts with October's days not logged and fills up a day at a time, each day's cells as a tap in Month leaves them (one tap done, two the minimum, three skipped), until it reads as the month of the App Store's `05-month`. Month before any tap stays for 2 seconds, then a day comes in every 0.7 seconds over a 0.3-second dissolve, and the finished month stays for the last 4.4 seconds. There is no cut and no zoom.

| Seconds | English | Spanish |
|---|---|---|
| 0.5 to 6.4 | Not everything is daily | No todo es diario |
| 6.9 to 13.3 | Bad days count too | Los días malos también cuentan |
| 13.8 to 20 | Your month at a glance | Tu mes de un vistazo |

The subtitles are the ticket's three lines, the captions of the set. They sit in Month's empty lower half, at the screen's own left margin, under the help line and clear of every cell, and fade in and out over 0.4 seconds.

- **App Store** (`app-store/preview/`): 886 × 1920, the whole screen as the app draws it (about 4 rows of 2868 are cut at each end, none with anything on it).
- **Google Play** (`google-play/video/`): 1080 × 1920, the same film from under the iPhone's status bar down to the tab bar, neither of them in the frame, so that it fills 9:16 with no bars.

Both are MP4: H.264 High Profile Level 4.0, progressive, a constant 30 frames a second, BT.709, with a silent stereo AAC track at 44.1 kHz. The encoder is allowed 10 Mbps, the target the App Preview specification names, and spends about 1.2: the picture barely changes from one frame to the next.

The month the video fills is the sample's, with one change: Water plants is due every 5 days counting from the last time, not every 3 (the second defect below). `videoMonth` in `scripts/store-media.mjs` builds it, and `flows/month-fill.yaml` is written from it.

## What each store asks (read on 2026-12-02)

- **App Store Connect Help, "Screenshot specifications"**: 1320 × 2868 for the 6.9-inch iPhone and 1206 × 2622 for the 6.3-inch one, in portrait; JPEG or PNG; no alpha channel or transparency; 1 to 10 a size.
- **App Store Connect Help, "App preview specifications"**: up to 3 previews a size and a language; 15 to 30 seconds; up to 500 MB; `.mov`, `.m4v` or `.mp4`; H.264 at a target of 10 to 12 Mbps, progressive, up to High Profile Level 4.0, at most 30 frames a second; stereo AAC at 256 kbps, 44.1 or 48 kHz; 886 × 1920 in portrait for the 6.9-inch and the 6.3-inch iPhones. The poster frame is the one at 5 seconds unless another is picked. The page does not say a preview may go without an audio track, so these carry a silent one.
- **Apple Developer, "App previews"**: a preview shows only what happens in the app, with no hands or people; text over it is allowed if it is legible and stays long enough to read; no prices, and nothing that dates it; plain transitions such as dissolves and fades. Previews play muted.
- **Play Console Help, "Add preview assets to showcase your app"**: 2 to 8 phone screenshots, JPEG or 24-bit PNG with no alpha, each side from 320 to 3,840 pixels, the long side at most 2.3 times the short one, up to 8 MB each; to be featured, four or more at 1080 pixels or more, 9:16 in portrait; a tagline in at most 20 % of the image, no call to action, no ranking or award words, no device or store badge. The video is a YouTube URL (a single video, not a playlist or a channel), public or unlisted, with ads and monetisation off, not age-restricted and embeddable; only its first 30 seconds play; portrait or landscape, with no black bars beside a portrait one; the app itself within the first 10 seconds; no people handling a device; captions recommended.

## How they were made

With Google Chrome in /Applications, and Xcode for `swiftc`:

```bash
node scripts/store-media.mjs screenshots   # the 60 captioned screenshots, from the raw ones
node scripts/store-media.mjs video         # the 4 videos, from the stills in raw/month-fill/
```

`screenshots` has headless Chrome draw each image from a page at its exact pixel size, as `scripts/export-icons.mjs` draws the icons, and writes the PNG itself, with no alpha. `video` compiles `scripts/store-video.swift` (AVFoundation) and has it lay the stills end to end under the subtitles.

To take the raw ones again, with a QA build on a booted simulator of the 6.9-inch iPhone (`EXPO_PUBLIC_QA_BUILD=1 npx expo run:ios --configuration Release`, [`../../.maestro/README.md`](../../.maestro/README.md)) and Maestro installed. `<udid>` is the simulator's, from `xcrun simctl list devices booted`; the flows clear the app's data, so never run them where it matters:

```bash
node scripts/store-media.mjs files --device <udid>     # the backups into the simulator's Files ("On My iPhone"), and the 9:41 status bar
node scripts/store-media.mjs flow                      # writes flows/month-fill.yaml again, if the month changed
node scripts/store-media.mjs stills --device <udid>    # raw/month-fill/: Month after each day's taps, in both languages
node scripts/store-media.mjs screens --device <udid>   # raw/screens-light/: the five screens in the light theme
```

`--only en` or `--only es` runs one language. `files` needs the simulator's Files app to have been opened once. Each flow starts as the end-to-end flows do (`.maestro/common/start.yaml` with the link `traceroutine://qa/seed?today=2026-10-20&lang=en&data=empty`), imports a backup through Settings ("Import backup", "Replace everything") and takes its screenshots with Maestro's `takeScreenshot`. `flows/screens.yaml` then follows the steps of [`../app-store/screenshots/README.md`](../app-store/screenshots/README.md): Water plants and Meditate done on Today, the minimum on the gym by a long press, Month, Stats, and the editor of Read scrolled to its Frequency.

## Defects of the build

Two things the build did on this simulator when the stills were taken (the 1.0.1 code up to build 1.0.1 (2)) shaped how the video was made. Both were fixed the same day, after the stills (TR-164), so a build made since does neither; the video and its flow still carry the two ways round them, described below, until the stills are taken again.

1. **Month's bar does not follow its number.** The bar of "Overall consistency" keeps the length it had when Month was first drawn in that launch: tap days, change month or change theme and the percentage beside it changes while the fill stays where it was, with a square end. A fresh launch draws it right. In the video the bar follows the number because `flows/month-fill.yaml` opens Month once on the finished month before it brings in the month to fill: the fill is then as long as it will ever need to be, and the track around it cuts it to each day's percentage. So the video shows what a fresh open of Month shows on each of those days, not what tapping twenty days in one sitting shows on this build. The bar is fixed since (TR-164): when the stills are taken again on a later build, the first import and the first visit to Month can go.
2. **Month cuts a row's frequency short.** "Every 3 days since last time" is drawn "Every 3 days since last ti…" while that row's percentage has two digits, and whole at 0 % and at 100 %. It depends on the words: of every 2 to 9 days counting from the last time, English is cut at 2, 3, 6, 8 and 9 and whole at 4, 5 and 7; Spanish ("Cada N días desde la última vez") is cut at 3, 4, 6, 8 and 9 and whole at 2, 5 and 7. That is why Water plants is every 5 days in the video. Since TR-164 the frequency is whole at any percentage, so the stills can go back to the sample's every 3 days when they are taken again. The App Store's `05-month` is not affected: its row stands at 100 %.

## Before any of it goes up

- Look at every file. The pictures were checked by eye in both themes and both languages; the test below checks sizes and formats, not looks.
- The review on a real iPhone and Android phone (`docs/RELEASE-IOS.md` §4) comes first. If it changes a screen, take that screen again.
- **Google Play's files are drawn from iPhone screens**, the only ones this round could take. The status bar is left out, but the rest is iOS: the numbers are in iOS's monospaced font, the editor is a sheet, and on Android the editor shows a line of help under Frequency that iOS leaves out. Better to retake them on an Android phone or emulator before uploading. The flows' steps inside the app are the same there; bringing the backup in is not: `flows/common/import.yaml` walks the iPhone's file picker, and `files` writes into the simulator's Files.
- Month's heading reads "October 2026" in the video, as it does in the screenshots. Apple's page on previews advises against anything that dates one.
- The App Preview's poster frame is the frame at 5 seconds unless another is chosen in App Store Connect; a frame from the last seconds shows the finished month.
- Google Play takes the video as a YouTube link: the MP4 has to be uploaded to YouTube first, with the settings above. That has not been done.
- A Spanish preview or screenshot set needs a Spanish localization in App Store Connect, which is a draft today.
- When something does go up, the records and their `(verificar)` lines change the same day, as for any other field.

## What checks them

`src/release/storeMedia.test.ts` (`npm test`) reads the files back: every image at its set's pixel size, RGB with no alpha, within Google Play's limits; the captions and subtitles in both languages, the ticket's lines word for word, no number, emoji or selling word in them; the frames' colours against the tokens; every video as H.264 High Profile up to Level 4.0 at 30 frames a second with a stereo AAC track, 20 seconds, under 10 MB; the committed `flows/month-fill.yaml` against the month it fills, each of its taps run on Month's own grid model; the rows the subtitle is drawn over holding nothing but the ground in the stills; and that this file names every folder and gives every command.
