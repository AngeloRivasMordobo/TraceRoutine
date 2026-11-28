# Brand

- `trace-icon.svg`: the mark, direction "Trace" (design canvas 1i, "Traza"): three cells done and the next one waiting. It fades solid, then 75 %, then 32 %, then the outline with its glow, as the in-app logo does (`src/ui/Logo.tsx`), in the accent ramp (accent-500 cells and glow, an accent-600 outline whose stroke lies inside its cell) on the dark theme's ground (`#161826`). It is the source of every icon PNG, and `docs/favicon.svg`, the product page's favicon (TR-84), is a copy of it: copy it again when the mark changes (`src/about/site.test.ts` compares the two). Every page of the site draws the same shapes inline, once at its top, without the ground, framed on the four cells: the privacy policy, the support page and the licenses page at 14 px a cell (`docs/privacy.html`, `docs/support.html`, and `docs/licenses.html`, whose copy is `MARK` in `scripts/licenses.mjs`), and the product page (`docs/index.html`) at 18. Copy them too, and run `node scripts/licenses.mjs` after changing the script's copy (the same test compares every page with the brand).
- `wordmark.svg`: the wordmark (1k), the "o" of Routine a completed cell, set in Inter Medium. Nothing is exported from it yet.

## Exporting the icons

```bash
node scripts/export-icons.mjs                 # replaces the PNGs below
node scripts/export-icons.mjs --out /tmp/look # writes them under another folder first, to look at them
```

The script draws each file with the Chrome installed in `/Applications` (another one: `CHROME=/path/to/chrome`), headless, from a page that holds the mark at the file's exact pixel size, then writes the PNG itself with Node's zlib, so each file keeps the channels it needs. Rerun it whenever `trace-icon.svg` changes, look at every file, and commit the SVG and the PNGs together. `src/release/appIcons.test.ts` pins each file's size, alpha and placement, and checks the fade against the in-app logo.

| File | Pixels | Alpha | What it is | Where the four cells sit |
|---|---|---|---|---|
| `assets/images/icon.png` | 1024 × 1024 | None: iOS refuses an app icon with alpha | The app icon on iOS, and Android's legacy launcher icon (`expo.icon`) | 802 of the 1024 pixels, centred, on the ground |
| `assets/images/android-icon-background.png` | 1024 × 1024 | None | The adaptive icon's background layer: the ground alone | |
| `assets/images/android-icon-foreground.png` | 1024 × 1024 | Yes | The adaptive icon's foreground: the mark and its glow on transparency | 480 of 1024: the cells within 26 dp of the centre and everything visible within 33 dp, inside the 66 dp circle (of 108) that no launcher mask crops |
| `assets/images/android-icon-monochrome.png` | 1024 × 1024 | Yes | Themed icons (Android 13+) and, through expo-notifications, the reminders' small icon: the same shapes in white, without the glow (Android reads only the alpha and tints it) | As the foreground |
| `assets/images/splash-icon.png` | 512 × 512 | Yes | The splash: the mark on transparency, which expo-splash-screen draws 200 points wide over `#161826` | 310 of the 512 pixels |
| `assets/images/favicon.png` | 48 × 48 | None | The web favicon: the app icon at 48 pixels | As the app icon |
| `store/google-play/icon-512.png` | 512 × 512 | 32-bit, every pixel opaque | Google Play's listing icon, uploaded by hand in Play Console: a full square, Play rounds the corners | As the app icon |

The names, sizes, alpha and placement are those of build 1.0.0's files (exported on 2026-08-27). Only the fade and the colours changed (TR-72): 1.0.0's files ran the fade backwards, faintest first, in `#9184d9` rather than the accent ramp, with a glow that came out grey on transparency. To check a file's size and alpha: `sips -g pixelWidth -g pixelHeight -g hasAlpha assets/images/*.png store/google-play/icon-512.png`.

The app icon, the adaptive layers, the splash and the notification icon go into the binary when it is built, so a new export reaches phones only with new builds. The App Store takes its icon from the build; Google Play's listing icon is uploaded again by hand.

Still open in TR-72: a look at the icon on a real home screen (an iPhone, and an Android with a round mask and themed icons on). The watermark for sharing a month belongs to TR-92.
