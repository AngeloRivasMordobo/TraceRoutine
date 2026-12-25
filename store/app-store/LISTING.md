# TraceRoutine · App Store Connect listing (iOS 1.0)

Everything App Store Connect asks for the first iOS release, ready to paste. Each text box below goes into the App Store Connect field with the same name, exactly as written (App Store Connect does not render Markdown). Angelo entered the en-US listing on 2026-10-21 with build 1.0.0 (1).

- **Seller**: MORDOBO TECHNOLOGIES LLC (Organization, Team ID `CTC5PRH3D3`). Bundle ID `app.traceroutine`. The app record was created by `eas submit` (`appName` in `eas.json`), so its SKU is the one EAS chose, not `traceroutine-ios` (read it in App Information).
- **iOS 1.0 shipped** with no ads. **From 1.0.1** (TR-165, owner decision 2026-12-13): iPhone only, no account, no in-app purchases, no subscriptions, a small non-personalised Google AdMob banner at the end of Today and of Stats (no other ad format, no tracking), and no analytics or crash reporting of its own. **From 1.2.0** (TR-96, owner decision 2026-12-20; the stores' public keys are in the code since 2026-12-24): TraceRoutine Pro is sold on iPhone as in-app purchases, a yearly and a monthly subscription (owner decision 2026-12-25; until then, a yearly subscription and a one-time purchase), still with no account, and RevenueCat receives the purchase history ([`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) §6.1 and §8.5). See [`docs/RELEASE-IOS.md`](../../docs/RELEASE-IOS.md) for the build and submission runbook.
- **Rule for every public text** (name, subtitle, promotional text, description, keywords, What's New, screenshot captions): never mention the other platform or its store, prices, paid plans, ads, or features the iOS build does not show (widget, month sharing, templates, sync), and **no emoji** in anything pasted into App Store Connect: it refuses them with "This field contains one or more invalid characters" (TraceCosts, 2026-10-21); "•" and "·" are accepted. `src/release/storeListing.test.ts` enforces this and Apple's limits: `npm test`. From 1.2.0 the iPhone build sells Pro and shows templates and month sharing, but a public text still names no Pro, price or plan: that rule changes only with listing texts the owner has approved (the record's §8.5).
- **Every claim is checked against the code**: each feature line and each number of the Promotional text, the Description and the review Notes is derived from the build in `src/release/appStoreDeclarations.test.ts` (`STATEMENTS`, with the declarations of `app-store-declarations.json`), and a number in an entered text that no declaration explains fails the test. [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) → "Qué dice la ficha" maps each line to its code and to the fields to change.
- **What is actually entered**: [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) records what was entered in App Store Connect, field by field, with dates, builds and where it differs from the blocks below. Each `## <locale>` heading says "entered AAAA-MM-DD" or "draft, not entered"; a draft never counts as entered (`localizations` in `app-store-declarations.json`).
- **Languages**: **English (U.S.) is the primary language and the only localization entered** (2026-10-21). `eas submit` created the record in English (U.S.), and Angelo keeps the three apps English-only on the App Store. The es-MX and es-ES sections below are **drafts, not entered**, kept ready and still checked by the tests. The app binary is bilingual (English and Spanish, `CFBundleLocalizations`), so the App Store page lists both languages whatever the listing localizations are. The app has one Spanish (`src/i18n/es.json`), so in-app labels quoted in the drafts are the same in both Spanish listings; the es-ES copy only changes the prose around them.
- **Known issues in build 1.0.0 (1)**, deferred to 1.0.1 (the owner did not ask for a fix before submitting). These are in [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) → "Fallos conocidos" and in `KNOWN_ISSUES` of `src/release/appStoreDeclarations.test.ts`; the lines entered for 1.0.0 stay as they are until the next version. Two are still listed, fixed in the code for 1.0.1 but only a device can confirm it: in Month, tapping a day marked the next day, so "Tap a past cell to edit the past" (Description) and "tap a past cell to change it" (Notes, step 3) hold once a phone confirms TR-51 (fallo 1); and Done and Minimum tapped on a notification with the app not running were lost, so "mark it done or minimum without opening the app" (Description) only held with the app open or in the background (fallo 8, TR-151). Fixed by the 1.0.1 texts below, which differ from what is entered for 1.0.0, and moved to the record's history: Today does not put pending activities first, and the 1.0.1 Description no longer says "Pending first." (fallo 5); the 1.0.0 Notes said "patterns appear after 14 scheduled days" (step 3), and the 1.0.1 ones say when Stats names a weekday, as `weekdayPattern` decides it (fallo 6). Fixed in the code for 1.0.1, and moved to the record's history: the Cycle steps in Spanish (fallo 2), the editor's month preview (fallo 3), weekly goals, which lost the sessions of a week that started in the month before, so "Stats shows the month's consistency and each activity's" (Description) did not hold for them (fallo 4, TR-157), and the trend (fallo 7): it waits for two weeks of logs (TR-57), and Stats counts its week of logs in calendar days from the first log (TR-117), so an activity done on Monday, Wednesday and Friday gets its numbers on the first Sunday and the trend after two weeks too.
- **LISTING.md holds the texts of the next version (1.0.1)**: where a block differs from what is entered for 1.0.0 (the en-US Description and the review Notes), the section says so, and [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) quotes what was entered (§8.1 and §9) and lists what to enter with 1.0.1 (§8.3).

---

## en-US · English (U.S.), primary language · entered 2026-10-21

Entered in App Store Connect on 2026-10-21 (build 1.0.0 (1)): Name and Subtitle in App Information, Promotional text, Description and Keywords on the 1.0.0 version page, every block exactly as below except the Description. Its block is the text for 1.0.1, to paste on the 1.0.1 version page: the one entered for 1.0.0 also opens TODAY AT A GLANCE with "Pending first." ("• Pending first. Tap the circle to complete, long-press for the minimum, or swipe left to skip."), which Today does not do (fallo 5, in the record's history). The captions are not an App Store Connect field. What's New does not exist for 1.0.0; its block is for 1.0.1.

### Name (max 30)

```text
TraceRoutine
```

### Subtitle (max 30)

```text
Habits at your real frequency
```

### Promotional text (max 170)

```text
Train every other day, physio M-W-F, read 3 times a week: TraceRoutine follows your real frequency and only checks in on the days that count. No account, no streaks.
```

### Description (max 4000)

```text
Not everything is daily. You train every other day, go to physio Monday, Wednesday and Friday, read 3 times a week, or water the plants every 4 days. TraceRoutine tracks any activity at its real frequency and only checks in on the days that count.

REAL FREQUENCIES
• Every day, every other day, or every N days, from 1 to 30.
• Fixed weekdays, like Monday, Wednesday and Friday.
• A number of times a week, and you pick the days.
• Cycles with rest days, like push · pull · legs · rest.
• Miss a day and you decide what happens: the activity follows the calendar or counts from the last time.
• While you set it up, the month shows which days it's due.

BAD DAYS COUNT TOO
Every activity can have a minimum version: run 5 km on a normal day, walk 10 minutes on a bad one. The minimum counts as done and never breaks your consistency. Can't do it today? Skip it, with an optional reason.

TODAY AT A GLANCE
• Tap the circle to complete, long-press for the minimum, or swipe left to skip.
• Just a check, or log minutes or an amount: pages, km, reps.
• Nothing due today? Free day. We don't invent tasks.

YOUR MONTH IN ONE GRID
All your activities, day by day: done, minimum, skipped, and the days that weren't due. Tap a past cell to edit the past, no drama.

CONSISTENCY, NOT STREAKS
Consistency is measured over the days that were due: the minimum counts, off days never hurt, and today doesn't count while it's pending. Stats shows the month's consistency and each activity's, your best month, your best weekday, the day you miss most, and the trend over the last 12 weeks.

REMINDERS WITHOUT NAGGING
One heads-up per activity, only on the days it's due. The morning summary folds today's list into a single notification. From an activity's notification you can mark it done or minimum without opening the app.

YOUR ROUTINES STAY ON YOUR PHONE
• No account, no sign-up: your routines are stored on your device.
• Export to CSV, which opens in Excel or Sheets, or save a JSON backup to switch phones without losing anything.
• Delete all your data from Settings whenever you like.

ALSO
• English and Spanish.
• Dark, light or automatic theme.
• Start and end dates for things that last a while, with 21-day, 4-week and 3-month shortcuts.
• Up to 5 active activities at a time. Archive the ones you no longer use: their history is kept.

TraceRoutine is not a medical device and does not diagnose, treat, cure or prevent any condition. Medication or treatment reminders are organizational only; always consult a healthcare professional.

Questions or ideas? Write to support@mordobo.com.

Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
```

### Keywords (max 100 bytes)

```text
routine,tracker,reminder,consistency,goals,daily,planner,schedule,workout,gym,checklist,cycle,log
```

### What's New (max 4000)

```text
Thanks for using TraceRoutine. New in this version:
• Hold a day in Month to add a short note to it.
• Reorder a cycle's steps: hold one and drag it to its new place.
• When you log minutes or an amount, the value of the last time is one tap away.
• Stats shows the month's average for the activities you log in minutes or an amount.
• On a day only one activity is due by the morning summary's time, its own reminder comes at that time instead, with Done and Minimum.

It also fixes:
• The month preview in the editor now takes your logs into account, so an activity that counts from the last time shows the same days there as in Month.
• Choosing Cycle in the editor now starts with step names in the app's language.
• The 12-week trend in Stats now waits for your logs, and no longer draws the weeks before your activities started.
• Stats no longer shows a percentage after a single day: your numbers appear once you have a week of logs.
• Activities done a number of times a week no longer lose the sessions of a week that started the month before: each week now counts whole, in the month that holds most of its days.
• Importing a backup no longer brings in more active activities than the limit of 5 allows: the rest come in archived, with their history, and the app says so.
• Done and Minimum on an activity's notification now log the day even when the app is closed.

Something not working as you expect? Write to support@mordobo.com.
```

### Screenshot captions

```text
1. Only what's due today
2. Your real frequency, not just daily
3. Miss a day? You decide what happens
4. Bad days count too
5. Your month in one grid
6. Consistency, not streaks
7. One heads-up, only on due days
8. Your routines live on your device
```

---

## es-MX · Spanish (Mexico) · draft, not entered

Not in App Store Connect: the store listing is English-only (owner decision, 2026-10-21, the same for the three apps). Kept ready and checked by the tests in case it is added later; adding it means pasting these blocks and the `screenshots-6.3/es-MX/` set, changing this heading to "entered AAAA-MM-DD" and recording it in [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md).

### Name (max 30)

```text
TraceRoutine
```

### Subtitle (max 30)

```text
Hábitos con tu frecuencia real
```

### Promotional text (max 170)

```text
Entrenar día por medio, fisio L-X-V, leer 3 veces por semana: TraceRoutine sigue tu frecuencia real y solo te pide cuentas los días que tocan. Sin cuenta y sin rachas.
```

### Description (max 4000)

```text
No todo es diario. Entrenas día por medio, vas a fisio lunes, miércoles y viernes, lees 3 veces por semana o riegas las plantas cada 4 días. TraceRoutine registra cualquier actividad con su frecuencia real y solo te pide cuentas los días que tocan.

FRECUENCIAS DE VERDAD
• Todos los días, día por medio o cada N días, de 1 a 30.
• Días fijos de la semana, como lunes, miércoles y viernes.
• Un número de veces por semana, y tú eliges qué días.
• Ciclos con días de descanso, como empuje · jalón · pierna · descanso.
• Si un día no lo haces, tú decides qué pasa: la actividad sigue el calendario o cuenta desde la última vez.
• Mientras la configuras, ves en el mes qué días te toca.

LOS DÍAS MALOS TAMBIÉN CUENTAN
Cada actividad puede tener una versión mínima: correr 5 km un día normal, caminar 10 minutos un día malo. La mínima cuenta como cumplida y no rompe tu constancia. Si hoy no puedes, omítela con un motivo opcional.

HOY, EN UN VISTAZO
• Toca el círculo para completar, mantén presionado para la mínima o desliza para omitir.
• Solo marca, o anota minutos o una cantidad: páginas, km, repeticiones.
• ¿Hoy no toca nada? Día libre. No te inventamos tareas.

TU MES EN UNA CUADRÍCULA
Todas tus actividades, día por día: hechas, mínimas, omitidas y los días que no tocaban. Toca una celda pasada para corregir el pasado, sin drama.

CONSTANCIA, NO RACHAS
La constancia se mide sobre los días que tocaban: la mínima cuenta, los días que no tocan no restan y lo de hoy no cuenta mientras esté pendiente. En Estadísticas ves la constancia del mes y de cada actividad, tu mejor mes, tu mejor día de la semana, el día que más fallas y la tendencia de las últimas 12 semanas.

RECORDATORIOS SIN INSISTIR
Un aviso por actividad y solo los días que toca. El resumen matinal junta en una sola notificación lo que toca hoy. Desde el aviso de una actividad puedes marcarla como hecha o mínima sin abrir la app.

TUS RUTINAS, EN TU TELÉFONO
• Sin cuenta ni registro: tus rutinas se guardan en tu dispositivo.
• Exporta a CSV, que se abre en Excel o Sheets, o guarda un respaldo JSON para cambiar de teléfono sin perder nada.
• Borra todos tus datos cuando quieras desde Ajustes.

ADEMÁS
• En español e inglés.
• Tema oscuro, claro o automático.
• Fechas de inicio y fin para lo que dura un tiempo, con atajos de 21 días, 4 semanas o 3 meses.
• Hasta 5 actividades activas a la vez. Archiva las que ya no uses: su historial se conserva.

TraceRoutine no es un dispositivo médico y no diagnostica, trata, cura ni previene ninguna condición. Los recordatorios de medicación o tratamiento son solo organizativos; consulta siempre a un profesional de la salud.

¿Dudas o ideas? Escríbenos a support@mordobo.com.

Términos de uso: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
```

### Keywords (max 100 bytes)

```text
rutina,constancia,recordatorio,seguimiento,tracker,metas,objetivos,diario,entreno,gimnasio,ciclo
```

### What's New (max 4000)

```text
Gracias por usar TraceRoutine. Novedades de esta versión:
• Mantén presionado un día en Mes para agregarle una nota breve.
• Reordena los pasos de un ciclo: mantén presionado uno y arrástralo a su nuevo lugar.
• Al anotar minutos o una cantidad, el valor de la última vez está a un toque.
• Estadísticas muestra el promedio del mes de las actividades que registras en minutos o en una cantidad.
• El día que a la hora del resumen matinal solo toca una actividad, llega a esa hora su propio aviso, con Hecha y Mínima.

Además corrige:
• La vista previa del mes en el editor ahora tiene en cuenta tus registros: una actividad que cuenta desde la última vez muestra ahí los mismos días que en Mes.
• Al elegir Ciclo en el editor, los pasos ya salen en el idioma de la app: empuje, jalón, pierna y descanso.
• La tendencia de 12 semanas de Estadísticas ahora espera a tus registros, y ya no dibuja las semanas de antes de que empezaran tus actividades.
• Estadísticas ya no muestra un porcentaje tras un solo día: tus números aparecen con una semana de registros.
• Las actividades de un número de veces por semana ya no pierden las sesiones de una semana que empezó el mes anterior: ahora cada semana cuenta entera, en el mes en el que cae la mayor parte de sus días.
• Al importar un respaldo, ya no entran más actividades activas de las que permite el límite de 5: las demás llegan archivadas, con su historial, y la app lo dice.
• Los botones Hecha y Mínima del aviso de una actividad ahora registran el día también con la app cerrada.

¿Algo no funciona como esperas? Escríbenos a support@mordobo.com.
```

### Screenshot captions

```text
1. Solo lo que te toca hoy
2. Tu frecuencia real, no solo diaria
3. Si fallas un día, tú decides qué pasa
4. Los días malos también cuentan
5. Tu mes en una cuadrícula
6. Constancia, no rachas
7. Un aviso, solo los días que toca
8. Tus rutinas viven en tu dispositivo
```

---

## es-ES · Spanish (Spain) · draft, not entered

Not in App Store Connect, like es-MX. It would use the es-MX screenshots (the app has one Spanish).

### Name (max 30)

```text
TraceRoutine
```

### Subtitle (max 30)

```text
Hábitos con tu frecuencia real
```

### Promotional text (max 170)

```text
Entrenar en días alternos, fisio L-X-V, leer 3 veces por semana: TraceRoutine sigue tu frecuencia real y solo te pide cuentas los días que tocan. Sin cuenta ni rachas.
```

### Description (max 4000)

```text
No todo es diario. Entrenas un día sí y otro no, vas al fisio lunes, miércoles y viernes, lees 3 veces por semana o riegas las plantas cada 4 días. TraceRoutine registra cualquier actividad con su frecuencia real y solo te pide cuentas los días que tocan.

FRECUENCIAS DE VERDAD
• Todos los días, en días alternos o cada N días, de 1 a 30.
• Días fijos de la semana, como lunes, miércoles y viernes.
• Un número de veces por semana, y tú eliges qué días.
• Ciclos con días de descanso, como A/B/descanso para entrenar.
• Si un día no lo haces, tú decides qué pasa: la actividad sigue el calendario o cuenta desde la última vez.
• Mientras la configuras, ves en el mes qué días te toca.

LOS DÍAS MALOS TAMBIÉN CUENTAN
Cada actividad puede tener una versión mínima: correr 5 km un día normal, caminar 10 minutos un día malo. La mínima cuenta como cumplida y no rompe tu constancia. Si hoy no puedes, omítela con un motivo opcional.

HOY, DE UN VISTAZO
• Toca el círculo para completar, mantenlo pulsado para la mínima o desliza para omitir.
• Solo marcar, o apuntar minutos o una cantidad: páginas, km, repeticiones.
• ¿Hoy no toca nada? Día libre. No te inventamos tareas.

TU MES EN UNA CUADRÍCULA
Todas tus actividades, día a día: hechas, mínimas, omitidas y los días que no tocaban. Toca una celda pasada para corregir el pasado, sin dramas.

CONSTANCIA, NO RACHAS
La constancia se mide sobre los días que tocaban: la mínima cuenta, los días que no tocan no restan y lo de hoy no cuenta mientras esté pendiente. En Estadísticas ves la constancia del mes y de cada actividad, tu mejor mes, tu mejor día de la semana, el día que más fallas y la tendencia de las últimas 12 semanas.

RECORDATORIOS SIN AGOBIAR
Un aviso por actividad y solo los días que toca. El resumen matinal reúne en una sola notificación lo que toca hoy. Desde el aviso de una actividad puedes marcarla como hecha o mínima sin abrir la app.

TUS RUTINAS, EN TU MÓVIL
• Sin cuenta ni registro: tus rutinas se guardan en tu dispositivo.
• Exporta a CSV, que se abre en Excel o Sheets, o guarda una copia de seguridad en JSON para cambiar de móvil sin perder nada.
• Borra todos tus datos cuando quieras desde Ajustes.

ADEMÁS
• En español e inglés.
• Tema oscuro, claro o automático.
• Fechas de inicio y fin para lo que dura un tiempo, con atajos de 21 días, 4 semanas o 3 meses.
• Hasta 5 actividades activas a la vez. Archiva las que ya no uses: su historial se conserva.

TraceRoutine no es un dispositivo médico y no diagnostica, trata, cura ni previene ninguna condición. Los recordatorios de medicación o tratamiento son solo organizativos; consulta siempre a un profesional sanitario.

¿Dudas o ideas? Escríbenos a support@mordobo.com.

Términos de uso: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
```

### Keywords (max 100 bytes)

```text
rutina,constancia,recordatorio,seguimiento,tracker,metas,objetivos,diario,entrenar,gimnasio,ciclo
```

### What's New (max 4000)

```text
Gracias por usar TraceRoutine. Novedades de esta versión:
• Mantén pulsado un día en Mes para añadirle una nota breve.
• Reordena los pasos de un ciclo: mantén pulsado uno y arrástralo a su nuevo sitio.
• Al apuntar minutos o una cantidad, el valor de la última vez está a un toque.
• Estadísticas muestra el promedio del mes de las actividades que registras en minutos o en una cantidad.
• El día que a la hora del resumen matinal solo toca una actividad, llega a esa hora su propio aviso, con Hecha y Mínima.

Además corrige:
• La vista previa del mes en el editor ahora tiene en cuenta tus registros: una actividad que cuenta desde la última vez muestra ahí los mismos días que en Mes.
• Al elegir Ciclo en el editor, los pasos ya salen en el idioma de la app: empuje, jalón, pierna y descanso.
• La tendencia de 12 semanas de Estadísticas ahora espera a tus registros, y ya no dibuja las semanas de antes de que empezaran tus actividades.
• Estadísticas ya no muestra un porcentaje tras un solo día: tus números aparecen con una semana de registros.
• Las actividades de un número de veces por semana ya no pierden las sesiones de una semana que empezó el mes anterior: ahora cada semana cuenta entera, en el mes en el que cae la mayor parte de sus días.
• Al importar una copia de seguridad, ya no entran más actividades activas de las que permite el límite de 5: las demás llegan archivadas, con su historial, y la app lo dice.
• Los botones Hecha y Mínima del aviso de una actividad ahora registran el día también con la app cerrada.

¿Algo no funciona como esperas? Escríbenos a support@mordobo.com.
```

### Screenshot captions

```text
1. Solo lo que te toca hoy
2. Tu frecuencia real, no solo diaria
3. Si fallas un día, tú decides qué pasa
4. Los días malos también cuentan
5. Tu mes en una cuadrícula
6. Constancia, no rachas
7. Un aviso, solo los días que toca
8. Tus rutinas se quedan en tu móvil
```

---

## Character counts

Characters are Unicode code points; keywords are UTF-8 bytes, which is how App Store Connect counts them (an accented letter takes 2). `src/release/storeListing.test.ts` recomputes every row and fails if one drifts from the texts above.

| Locale | Field | Used | Limit |
|---|---|---|---|
| en-US | Name | 12 | 30 |
| en-US | Subtitle | 29 | 30 |
| en-US | Promotional text | 165 | 170 |
| en-US | Description | 2672 | 4000 |
| en-US | Keywords | 97 | 100 bytes |
| en-US | What's New | 1445 | 4000 |
| es-MX | Name | 12 | 30 |
| es-MX | Subtitle | 30 | 30 |
| es-MX | Promotional text | 167 | 170 |
| es-MX | Description | 2788 | 4000 |
| es-MX | Keywords | 96 | 100 bytes |
| es-MX | What's New | 1602 | 4000 |
| es-ES | Name | 12 | 30 |
| es-ES | Subtitle | 30 | 30 |
| es-ES | Promotional text | 167 | 170 |
| es-ES | Description | 2796 | 4000 |
| es-ES | Keywords | 97 | 100 bytes |
| es-ES | What's New | 1607 | 4000 |

**What's New** only appears from the first update on: App Store Connect does not show it for 1.0.0. The text above is for 1.0.1, one line each, and every line has its check in `STATEMENTS` (`src/release/appStoreDeclarations.test.ts`), which reads the screen that offers it and runs its code: a line with no check fails the test. First what is new: a day's note from a hold in Month (TR-121), a cycle's steps reordered by a hold and a drag (TR-137), the value of the last time in the value sheets and the month's average in Stats (TR-44), and a morning summary of one activity sent as that activity's own reminder, with its buttons (TR-110). Then the fixes, from "Fallos conocidos" of [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) and this round, each against what build 1.0.0 (1) does, the build people update from, never against code no build carried: fallo 3, TR-35; fallo 2, TR-33; fallo 7, the trend waiting for your logs (TR-57); Stats' week of logs (TR-117), since build 1.0.0 (1) showed a percentage from the first day, although Stats said "A week of logs and your numbers will appear." (the rule of 7 days with a log that the calendar week replaced was in no build, so the line does not mention it); fallo 4, TR-157; the import that keeps the limit of active activities (TR-161); and fallo 8, TR-151, whose line holds only once an iPhone confirms it (`docs/RELEASE-IOS.md` §4, step 4). The Month tap of fallo 1 (TR-51) has no line: only a phone can tell, and no check derives it. Add a line, with its check, for each change that lands before the build, and read it again before submitting.

---

## App information (App Store Connect → App Information)

| Field | Value |
|---|---|
| Name / Subtitle | Per locale, above |
| Primary language | **English (U.S.)**. `eas submit -p ios --profile production --latest` created the record on 2026-10-21 and set it (RELEASE-IOS.md §2). |
| Localizations | **English (U.S.) only** (entered 2026-10-21). Spanish (Mexico) and Spanish (Spain) are drafts above, not entered. |
| Bundle ID / SKU | `app.traceroutine` / the SKU `eas submit` generated (`traceroutine-ios` was the plan for a record created by hand) |
| Primary category | Productivity |
| Secondary category | Lifestyle |
| Content rights | **No**, it does not contain, show, or access third-party content. Everything on screen is what the user types on the device; the bundled Inter font (SIL Open Font License) and Phosphor icons (MIT) are licensed assets, not third-party content. |
| Age rating | **13+** from 1.0.1: the questionnaire still calculates **4+** with Advertising = Yes, and "Age categories and override" raises it to 13+ because the ads may be rated PG (owner decision 2026-12-13, TR-165). 1.0.0 was 4+. Questionnaire below |
| Privacy Policy URL | en-US: `https://angelorivasmordobo.github.io/TraceRoutine/privacy.html#en` (entered in App Privacy) · es-MX and es-ES: `https://angelorivasmordobo.github.io/TraceRoutine/privacy.html` (drafts, not entered) |
| User Privacy Choices URL | Leave empty: the choice about ads is Google's consent form, which the app opens from Settings → "Ad privacy" where the law asks for it (EEA, UK, Switzerland); there is no web page for it |
| License agreement | Apple's standard EULA (no custom agreement) |

Health & Fitness and Medical are avoided on purpose: TraceRoutine tracks any activity and keeps a non-medical position (TR-81).

## Version information (iOS app → the version's page; 1.0.1 is made with "+" beside iOS App, 1.0.0 being live)

| Field | Value |
|---|---|
| Version | 1.0.1, the next one (from `app.json`; EAS sets the build number). 1.0.0 was entered on 2026-10-21 and is live on the App Store since 2026-11-04; 1.0.1 is not in App Store Connect yet ([`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) §8.3) |
| Support URL | en-US: `https://angelorivasmordobo.github.io/TraceRoutine/support.html#en` (entered) · es-MX and es-ES: `https://angelorivasmordobo.github.io/TraceRoutine/support.html` (drafts, not entered) |
| Marketing URL | Empty in 1.0.0 (optional; entered empty on 2026-10-21). For 1.0.1, with the ads (TR-165): `https://mordobo.com/`, so AdMob finds `https://mordobo.com/app-ads.txt`, which lists the publisher (decided on 2026-12-16 with the owner's decision of that day; record P10). The other candidate was `https://angelorivasmordobo.github.io/TraceRoutine/`, the product page (`docs/index.html`, TR-84), whose domain has no `app-ads.txt`; it links Google Play and, since 2026-11-28, the App Store listing, `https://apps.apple.com/us/app/traceroutine/id6825586710` (Apple ID 6825586710, read on the public App Store). `mordobo.com` does not present the app (yet): it is the company site. |
| Copyright | `2026 MORDOBO TECHNOLOGIES LLC` |
| Routing App Coverage File | None |
| Build | 1.0.0 (1) for 1.0.0 (EAS production, `sdk-57` image). For 1.0.1, a production build made from `fix/qa-1.0.1` after pull request 5 (the ads) is merged: EAS numbers it (`appVersionSource: remote`, `autoIncrement`; 1.0.1 (3) expected). Build 1.0.1 (2) of 2026-12-02 has no ads SDK and is superseded (owner decision 2026-12-16) |
| Version release | **Automatically release this version** (owner decision, 2026-10-21, the same for the three apps): it goes live as soon as App Review approves it |

**URL check**: `privacy.html` → **200** (2026-10-20), and the published page names MORDOBO TECHNOLOGIES LLC and `support@mordobo.com`. `support.html` (`docs/support.html`) → **200** since PR #2 was merged into `main` on 2026-10-21 (GitHub Pages serves `/docs` from `main`); checked again on 2026-10-22. Both have to answer 200 before every submission:

```bash
curl -sI https://angelorivasmordobo.github.io/TraceRoutine/support.html | head -1
```

Once the product page is the Marketing URL, it has to answer 200 too:

```bash
curl -sI https://angelorivasmordobo.github.io/TraceRoutine/ | head -1
```

## Pricing and availability

| Field | Value |
|---|---|
| Price | Free to download. 1.0.0 and 1.0.1 have no in-app purchases; from 1.2.0, the two of TraceRoutine Pro, a yearly and a monthly subscription ([`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) §6.1), each added to the version with its review screenshot |
| Availability | All countries or regions **except China mainland** |
| Apple silicon Mac / Apple Vision Pro | **Both unchecked** (owner decision, 2026-10-21, the same for the three apps): the app has not been tested on a Mac or on Vision Pro. (The review on a real iPhone and on an iPad in compatibility mode is a separate pending item, RELEASE-IOS.md §4.) |

Before the app can be distributed in the EU (Spain is a target market), the EU Digital Services Act trader status of MORDOBO TECHNOLOGIES LLC has to be declared in App Store Connect → Business (RELEASE-IOS.md §1).

---

## App Privacy

**Answer from 1.0.1** (TR-165, owner decision 2026-12-13; 1.0.0 was published as "Data Not Collected"): App Privacy → Edit → "Do you or your third-party partners collect data from this app?" → **Yes, we collect data from this app**, with the data types Google publishes for the Google Mobile Ads SDK ([AdMob's App Store data disclosure](https://developers.google.com/admob/ios/privacy/data-disclosure)), then Publish, **after** the new privacy policy is live (pull request 4 merged into `main`, which GitHub Pages publishes) and **before** 1.0.1 is submitted for review. The label then reads **Data Not Linked to You**.

| Data type (App Store Connect name) | Purposes | Linked to the user | Used for tracking |
|---|---|---|---|
| Location › Coarse Location (from the IP address) | Third-Party Advertising, Analytics | No | No |
| Identifiers › Device ID (identifiers of the app or the developer; no IDFA: no ATT prompt) | Third-Party Advertising, Analytics | No | No |
| Usage Data › Product Interaction | Third-Party Advertising, Analytics | No | No |
| Usage Data › Advertising Data (the ads seen) | Third-Party Advertising, Analytics | No | No |
| Diagnostics › Crash Data | Analytics | No | No |
| Diagnostics › Performance Data | Analytics | No | No |
| Diagnostics › Other Diagnostic Data | Analytics | No | No |
| Purchases › Purchase History (**from 1.2.0**, the first version that sells Pro: RevenueCat, TR-96) | App Functionality, Analytics | No | No |

| Question | Answer |
|---|---|
| Data linked to the user | None: the app has no account and the ads are non-personalised |
| Data used to track the user | None. Tracking: **No**. No App Tracking Transparency prompt, no IDFA, no `NSUserTrackingUsageDescription`: every ad request asks for non-personalised ads (`NON_PERSONALIZED_ONLY`, `src/ads/policy.ts`). The SKAdNetwork identifiers Google asks for are in Info.plist; they measure an ad's installs without any identifier of the person, which is not tracking. |

Re-derived from the code on 2026-12-13 (`feat/ads`), not copied from older notes:

- **No network code.** `app/` and `src/` contain no `fetch`, `XMLHttpRequest` or `WebSocket`. The outbound paths are the Google Mobile Ads SDK (`react-native-google-mobile-ads`, which brings Google's UMP consent SDK) and the two SDKs below, both off on iOS.
- **RevenueCat, from 1.2.0** (TR-96): a build that carries the App Store key configures RevenueCat's SDK at launch with the public key alone, no user id and no attributes (`src/purchases/billing.ts`), to ask what the App Store account owns and for the plans. RevenueCat receives the purchase history and keeps an anonymous id of its own for the installation, so the data is not linked to the user and is not used for tracking. Its own guide for App Privacy (revenuecat.com/docs, "Apple App Privacy", read on 2026-12-24) asks every app that uses it for Purchases › Purchase History with both App Functionality and Analytics, and lists Coarse Location for the country it infers from the IP address, which the label already has for the ads SDK. Nothing of the routines goes to RevenueCat.
- **The ads SDK gets nothing of the routines**: every request is `{ requestNonPersonalizedAdsOnly: true }` and nothing else (`adRequestOptions`, `src/ads/policy.ts`): no keywords, no content URL. It is asked for a banner only after onboarding, on Today and Stats (`src/ui/AdSlot.tsx`). The production build asks for TraceRoutine's own banner units (`src/ads/admob.json`, created in AdMob on 2026-12-13); the SDK is in the binary from 1.0.1 on, so the answer above holds for every 1.0.1 build.
- **PostHog is never created on iOS**: `initPostHog()` returns before building the client when `analyticsAllowed(Platform.OS)` is false (`src/analytics/posthog.ts`, `src/analytics/policy.ts`), whatever keys the build carries. Settings hides the usage-stats switch on iOS (`app/(tabs)/settings.tsx`). Guarded by `src/analytics/platform.test.ts`.
- **Sentry starts with no DSN on iOS**: `initSentry()` passes `dsn: undefined` and `enabled: false` when `analyticsAllowed` is false (`src/analytics/sentry.ts`), so nothing is sent. The native Sentry SDK is still linked into the binary, and its own privacy manifest (sentry-cocoa `PrivacyInfo.xcprivacy`) lists Crash Data, Performance Data and Other Diagnostic Data, not linked and not tracking. That describes what the SDK collects when it is configured; this build never configures it. The same three types are declared above for the ads SDK.
- **Storage is on the device**: SQLite through `expo-sqlite` (`src/data/`). No account, no sign-in, no server. An iCloud or computer backup of the phone may include the database; that copy is in the user's own account and the developer cannot reach it (as `docs/privacy.html` says), so it is not collection.
- **Reminders are local notifications** (`src/reminders/service.ts`): no push token is ever requested (`getExpoPushTokenAsync` / `getDevicePushTokenAsync` are not called) and there is no APNs key.
- **No over-the-air updates**: `expo-updates` is not installed, so the app never contacts an update server. Fonts (`@expo-google-fonts/inter`) are bundled files, not downloaded.
- **User-initiated hand-offs only**: "Export CSV", "Save backup (JSON)" use the system share sheet and "Import backup" uses the Files picker (`src/data/files.ts`); "Privacy" opens the policy in Safari; "Send feedback" and "Report this ad" open the user's own mail app with a draft to `support@mordobo.com` (app version and platform in the body; for an ad, its format, ad unit, response id and the time). The app transmits none of this itself; the user chooses where it goes.
- **Bundled SDK privacy manifests**: the Expo modules and React Native declare no collected data types and no tracking; Google Mobile Ads and UMP declare what the table above lists.

If a later iOS version turns on PostHog or Sentry, App Privacy and `docs/privacy.html` change before that build is submitted (RELEASE-IOS.md §5 has the expected answers).

---

## Age rating (App Store Connect → App Information → Age Rating)

Apple's current questionnaire (the 2025 update with the 4+ / 9+ / 13+ / 16+ / 18+ ratings). Entered on 2026-10-21 with every capability No and every content item None or No; for 1.0.1, Advertising changes to **Yes** and the override to **13+** (TR-165, owner decision 2026-12-13), not entered yet ([`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md) §4).

**Step 1 · In-app controls and capabilities**

| Question | Answer | Why |
|---|---|---|
| Parental controls | No | None in the app |
| Age assurance | No | No age check |
| Unrestricted web access | No | No in-app browser; "Privacy" opens one page in Safari |
| User-generated content | No | What users type stays on their own device; no one else can see it |
| Messaging and chat | No | No communication between users |
| Social media | No | No profiles, feed, followers or sharing between users |
| Advertising | **Yes** (from 1.0.1) | A non-personalised Google AdMob banner at the end of Today and of Stats; Apple's 4+ tier allows advertising, so the calculated rating stays 4+ (Brazil may show A12 for it) |

**Step 2 · Content**

| Section | Question | Answer |
|---|---|---|
| Mature themes | Profanity or crude humor · Horror or fear themes · Alcohol, tobacco, or drug use or references | None · None · None |
| Medical or wellness | Medical or treatment information | None |
| Medical or wellness | Health or wellness topics | No (*) |
| Sexuality or nudity | Mature or suggestive themes · Sexual content or nudity · Graphic sexual content and nudity | None · None · None |
| Violence | Cartoon or fantasy violence · Realistic violence · Prolonged graphic or sadistic realistic violence · Guns or other weapons | None · None · None · None |
| Chance-based activities | Simulated gambling · Contests | None · None |
| Chance-based activities | Gambling · Loot boxes | No · No |

**Step 3 · Additional information**

| Field | Answer |
|---|---|
| Calculated rating | **4+** (Advertising = Yes does not raise it) |
| Age categories and override | 13+ from 1.0.1: "Override to Higher Age Rating" → 13+, since Google may serve ads rated up to PG (`MAX_AD_CONTENT_RATING`, `src/ads/policy.ts`). Not Made for Kids. 1.0.0: Not Applicable |
| Age Suitability URL | Leave empty |

**Resulting rating: 13+ from 1.0.1** (4+ calculated, raised by the override; App Store Connect shows each region's equivalent label). 1.0.0 is 4+.

(*) Owner decision: **No**, entered 2026-10-21 (also in RELEASE-IOS.md §6). TraceRoutine tracks any routine; its built-in examples include training, physio and a "Treatment every 2 days" suggestion, but it gives no health or medical content and reads no health data. Answering **Yes** to Health or wellness topics raises the rating to **9+**; nothing else changes. Google Play still declares "Medication and Treatment Management" (conflict 1 in `store/google-play/GOOGLE-PLAY-CONSOLE.md`).

---

## App Review information

| Field | Value |
|---|---|
| Sign-in required | **No**, unchecked, and no demo account (there is no account: `signIn.mode` is `none`, `demoAccountProvided` is false). If sign-in ever becomes required, the box is checked and a demo account goes in App Store Connect only, never here (TraceCosts lesson, 2026-10-21). |
| Contact | Angelo Rivas · Angelo's phone (not written here: the repo is public) · `support@mordobo.com` |
| Notes | The block below, as is: the notes for 1.2.0, the first version that sells TraceRoutine Pro, written on 2026-12-24 as the stores' keys went into `src/purchases/revenuecat.json` and not entered. The notes for 1.0.1 are the ones on the branch `fix/qa-1.0.1`: these without the Pro lines and step 7, saying that the version has no purchases, and with "See my activities" opening Month in step 6. Those entered on 2026-10-21 for 1.0.0 differ in step 3, which ended "Stats shows consistency over scheduled days only; patterns appear after 14 scheduled days and the 12-week trend after two weeks of logs." (fallo 6, in the record's history) |
| Attachment | None |

**Notes** (paste as is):

```text
TraceRoutine is a local-first routine tracker for iPhone. There is no account or sign-in, so no demo account is needed: all data is stored on the device (SQLite). TraceRoutine Pro is sold as in-app purchases: two auto-renewable subscriptions, yearly and monthly, with no account. It shows one small Google AdMob banner at the end of Today and at the end of Stats, never during onboarding, on Month, in the editor or in a sheet, and never for someone who has TraceRoutine Pro; under it, "Report this ad" opens Mail with a report to support@mordobo.com. The ads are non-personalised, so there is no App Tracking Transparency prompt and no IDFA; where the law requires it (EEA, UK, Switzerland), Google's consent message appears before the first ad and Settings shows "Ad privacy". Apart from what Google's ads SDK collects and the purchase history that RevenueCat receives to know who has Pro (App Privacy), no analytics or crash-reporting service is active and the app itself sends none of the user's routines anywhere. The app allows up to 5 active activities at a time; TraceRoutine Pro takes that limit off.

How to review:
1. On first launch, the onboarding can be skipped ("Skip"). Then pick a suggestion such as "Train every other day": the activity editor opens prefilled; tap "Create activity". "Something else" opens an empty editor, and the "+" button in the middle of the tab bar creates more activities.
2. Today: tap the circle to mark an activity done, long-press it to log the minimum version, or swipe the row left to skip it with an optional reason. Tapping the activity name opens a menu with the same actions ("I did the minimum", "Skip", "Edit"), also available to VoiceOver.
3. Month shows the month grid; tap a past cell to change it. Stats shows consistency over scheduled days only, and the 12-week trend after two weeks of logs. Your best weekday needs 14 scheduled days and a weekday due 3 times, and the day you miss most needs a second one, done less often than the best.
4. Settings: language (ES/EN), theme, reminders (local notifications only), "Export CSV" and "Save backup (JSON)" through the share sheet, "Import backup" from Files, "Privacy" (privacy policy in Safari), "Send feedback" (opens Mail to support@mordobo.com) and "Delete all data" (asks to type DELETE, or BORRAR in Spanish).
5. Reminders: the notification permission is requested after a short explanation, either from Settings ("Turn on reminders") or the first time an activity with a reminder is saved (new activities have one at 08:00 by default). Notifications arrive only on the days an activity is due.
6. With 5 active activities, opening the editor for a new one shows a message: "See archived" opens Settings, where an archived activity can be brought back, and "About Pro" opens the TraceRoutine Pro screen. An activity's editor has "Archive".
7. TraceRoutine Pro: Settings → "See TraceRoutine Pro" opens the screen with both plans, "Restore purchases", "Terms of use" and "Privacy policy". Pro takes the limit off active activities, removes the ads and opens templates, advanced stats and sharing the month as an image as often as you like. Every frequency stays free. An entry that needs Pro is marked "Pro" and opens that screen. The purchase needs no account: it stays with the App Store account, and "Restore purchases" brings it back on another iPhone.

Non-medical notice: TraceRoutine is a general-purpose routine tracker. Some example activities mention training, physiotherapy or a treatment, but the app gives no medical advice, does not diagnose or treat anything and reads no health data (no HealthKit). Reminders are organizational only; the privacy policy carries the same notice. The app gives no financial advice, and the only payments are the in-app purchases above, which the App Store handles.

The app is for iPhone; on iPad it runs in iPhone compatibility mode.

Support: support@mordobo.com
```

---

## Export compliance

Already declared in the binary: `app.json` → `ios.config.usesNonExemptEncryption: false` writes `ITSAppUsesNonExemptEncryption = NO` to Info.plist (guarded by `src/release/storeConfig.test.ts`), so App Store Connect and TestFlight do not ask. If a build ever asks anyway, the answer is that the app uses no encryption beyond what iOS itself provides: "None of the algorithms mentioned above". No export compliance documents or French declaration are needed.

---

## Screenshots (6.9-inch iPhone, 1320 × 2868 px, portrait)

**Upload the 6.3-inch copies** in [`screenshots-6.3/`](screenshots-6.3/) (1206 × 2622 px), made from the 6.9-inch originals in [`screenshots/`](screenshots/) with the command in [`screenshots/README.md`](screenshots/README.md): App Store Connect asks for the 6.3-inch class, "iPhone with Dynamic Island (medium display)", which takes 1206 × 2622 (lesson 1 in [`APP-STORE-CONNECT.md`](APP-STORE-CONNECT.md)).

**Entered 2026-10-21**: the 8 files `screenshots-6.3/en-US/` held then, the 1.0.0 set (`01-today` … `08-settings`, in that order; in the repo's history up to commit `c309a61`), in the "iPhone with Dynamic Island (medium display)" slot of the en-US version page. They were byte for byte the files in `~/Desktop/Capturas-AppStore/TraceRoutine/en-US (6.3 - subir estas)` that Angelo dragged in. They were taken on the iOS Simulator (iPhone 18 Pro Max, iOS 27.0) from a Release simulator build of `b623f1f`, not from the EAS binary 1.0.0 (1), in the default dark theme, with the status bar set to 9:41 and the sample data below (details in [`screenshots/README.md`](screenshots/README.md)). The `es-MX/` set is ready for a Spanish localization that is not entered.

**For the next set**: the same method (iOS Simulator, Release build, status bar 9:41, see `screenshots/README.md`), or the TestFlight build on a real iPhone (RELEASE-IOS.md §8), with the app in the screenshot's language and the default dark theme. The es-MX and es-ES sets can use the same Spanish screenshots with their own captions; en-US needs the app in English.

**All 8 changed with 1.0.1** and were retaken on 2026-12-02 from the 1.0.1 code on the iOS Simulator, in both sets (6.9-inch in `screenshots/`, 6.3-inch in `screenshots-6.3/`) and both languages (`en-US/`, `es-MX/`), before the review on a real device (RELEASE-IOS.md §4): if that review changes a screen, that one is retaken. They are not entered yet (APP-STORE-CONNECT.md §8.3). In the dark theme the tertiary words (Today's gesture hint, Month's help, the trend's axes, Settings' footer and carets, placeholders) and the tabs not shown read one step lighter on every screen (TR-147, TR-134); 02 and 03 show the editor's presets and month preview as 1.0.1 draws them (TR-33, TR-35); 05 shows a skipped day's dash and a missed day's firmer outline (TR-123); 06 shows the month's average on the rows logged in pages or minutes (TR-44), a trend with only the weeks that have a number (TR-57), and a best and worst weekday that leave Read, a number of times a week, out (TR-56).

**Sample data** (at most 5 active activities; the 1.0.1 set used the two backups in `sample-data/`, brought in with "Import backup"). To make one by hand, set each activity's "Empieza" / "Starts" date 3 to 4 weeks back and fill the past by tapping cells in Month, so Stats has numbers and a trend. From 1.0.1, give some of the days of Read, Guitar and Meditate a value (a long-press on the cell opens its day sheet, with the value field), so their rows in Stats show the month's average ("· avg 12 pages", TR-44), and leave a few due days of Guitar or Meditate not done, more often on one weekday: from 1.0.1 Stats names the day you miss most only when it was done less often than the best one (TR-56). In build 1.0.0 (1) a tap can land on the next day (fallo 1 of "Fallos conocidos", fixed in the 1.0.1 code by TR-51 and still to be confirmed on a phone): check every cell after tapping it. Avoid medication or treatment activities in the screenshots.

| Spanish | English | Frequency | Log type and minimum |
|---|---|---|---|
| Entrenar | Gym | Cycle Empuje · Jalón · Pierna · Descanso / Push · Pull · Legs · Rest, counts from the last time | Check · "20 min de movilidad" / "20 min mobility" |
| Leer | Read | 3 times a week | Amount in "páginas" / "pages" · "1 página" / "1 page" |
| Guitarra | Guitar | Monday, Wednesday and Friday | Minutes · "5 min" |
| Regar plantas | Water plants | Every 3 days, counts from the last time | Check |
| Meditar | Meditate | Every day | Minutes · "2 min" |

**Screens, in order** (captions per locale are in each locale's "Screenshot captions" box above; if only 5 are uploaded, use 1, 2, 4, 5 and 6):

| # | Screen | What it shows |
|---|---|---|
| 1 | Today | The day's activities, one already done, and the "2 de 4 hechas" / "2 of 4 done" line. Today keeps the order the activities were created in, which is why the 1.0.1 Description no longer says "Pending first." (fallo 5). |
| 2 | Editor · Frequency | "Cada N" / "Every N" (or "Semana" / "Weekly") selected, with the month preview below |
| 3 | Editor · "Si un día no lo haces" / "If you miss a day" | The two cards, "Sigue el calendario" and "Cuenta desde la última vez" / "Follows the calendar" and "Counts from the last time" |
| 4 | Today · minimum | A row logged as the minimum (long-press), or the "¿Cuánto?" / "How much?" sheet for minutes |
| 5 | Month | The grid with done, minimum, skipped and off days, and today marked |
| 6 | Stats | Month consistency, per activity (from 1.0.1, with the month's average after "N times" on the rows logged in pages or minutes, TR-44), best month, best and worst weekday, 12-week trend |
| 7 | Reminders | Settings → "Activar avisos" / "Turn on reminders" with the explanation "Un aviso, solo los días que toca" / "One heads-up, only on due days" on screen (it only shows before the permission is answered, so capture it on a fresh install) |
| 8 | Settings | Language, theme, reminders, export and backup rows and the "Tus datos viven en tu dispositivo" / "Your data lives on your device" footer |

No screenshot may show prices, a paid plan or anything marked as coming later. An optional app preview video (the 20-second grid video of TR-80) can go with the screenshots.

**Drafts, not entered (TR-80)**: [`../media/`](../media/) holds that video as an App Preview (`app-store/preview/`, 886 × 1920, in English and in Spanish) and five of these screens (1, 2, 4, 5 and 6) with a caption drawn above each, in the dark and in the light theme, at 1320 × 2868 and 1206 × 2622. None of it is in App Store Connect. [`../media/README.md`](../media/README.md) says how each file was made and what to look at before any of it goes up.
