# TraceRoutine · Ficha de Google Play (Android)

Los textos de la ficha de TraceRoutine en Google Play (`app.traceroutine`) tal como los muestra la página pública de la app el **27 de noviembre de 2026**: la ficha publicada con la versión 1.0.0 (versionCode 2), en producción desde el 17 de septiembre de 2026. Lo declarado en Play Console está en [`GOOGLE-PLAY-CONSOLE.md`](GOOGLE-PLAY-CONSOLE.md); la ficha del App Store, en [`../app-store/LISTING.md`](../app-store/LISTING.md).

- **De dónde salen**: de `https://play.google.com/store/apps/details?id=app.traceroutine&hl=es_419` y `https://play.google.com/store/apps/details?id=app.traceroutine&hl=en_US`, leídas sin sesión iniciada el 27 de noviembre de 2026. Cada bloque está copiado tal cual, con sus saltos de línea, viñetas y flechas.
- **(verificar en Play Console)**: la página pública es lo que ve quien abre la ficha, no lo que hay en Play Console → Presencia en la tienda → Ficha principal de Play Store. Cada campo sigue en "verificar" hasta compararlo allí; entonces se anota la fecha aquí y en el historial del registro.
- **Idiomas**: la ficha está en **español (Latinoamérica), es-419**, su idioma predeterminado. El inglés que muestra la página con `hl=en_US` es la **traducción automática de Google Play**, no una ficha introducida: los datos de la página dicen que se tradujo de "Spanish (Latin America)" a "English (United States)", su descripción breve pasa de los 80 caracteres que admite Play y se le nota la máquina ("RELAXABLE REMINDERS" por "RECORDATORIOS TRANQUILOS"). Que no haya una traducción introducida: (verificar en Play Console) → Traducciones.
- **Lo que no está aquí**: el gráfico de funciones y las capturas de Play, y los datos de contacto del desarrollador que muestra la página. El correo es el del §1 del registro; el teléfono y la dirección no se escriben en este repositorio, que es público. El icono de la ficha que hay que subir con la 1.0.1 sí está: `store/google-play/icon-512.png` (TR-72, [§4 del registro](GOOGLE-PLAY-CONSOLE.md#4-versión-101-por-introducir)); el que se ve hoy en la página es el de la 1.0.0.
- **Para la 1.0.1** (al final de este archivo, por introducir): las notas de la versión en es-419 y en-US, un borrador de la ficha es-419 sin jerga y una ficha en inglés propia. `src/release/playListing.test.ts` comprueba sus límites y sus cifras como las de la ficha publicada.
- **Al cambiar la ficha** en Play Console: copiar aquí el texto nuevo el mismo día, con la fecha, y una línea en el historial del registro. La frase de "sin cuenta" y "tus rutinas en tu teléfono" está en `CLAIMS` (hasta TR-165 decía que todo vivía en el teléfono; esa línea, en `RETIRED`, no puede volver mientras la app lleve anuncios) (`src/release/appStoreDeclarations.test.ts`), y las cifras que cita la descripción (5 activas, 12 semanas) se comparan con el código en `src/release/playListing.test.ts`.

---

## es-419 · Español (Latinoamérica), idioma predeterminado · publicada 2026-09-17

### Nombre de la app (máx. 30)

```text
TraceRoutine
```

(verificar en Play Console)

### Descripción breve (máx. 80)

```text
Rutinas con tu frecuencia real: día por medio, 3× por semana, ciclos. Sin culpa.
```

La página la muestra bajo la descripción y en sus metadatos. (verificar en Play Console)

### Descripción completa (máx. 4000)

```text
No todo es diario. TraceRoutine sigue tus rutinas con la frecuencia que de verdad tienen: entrenar día por medio, fisioterapia lunes-miércoles-viernes, leer 3 veces por semana o ciclos como empuje · jalón · pierna.

TU FRECUENCIA REAL
• Diaria, cada N días, días fijos de la semana, X veces por semana o ciclos con pasos
• Cada regla puede seguir el calendario o contar desde la última vez que la hiciste
• Las frecuencias nunca se pagan

LOS DÍAS MALOS TAMBIÉN CUENTAN
• ¿Día difícil? Registra la versión mínima (caminar 10 min) y cuenta como cumplida
• Medimos constancia sobre los días que tocaban: los días libres nunca restan
• Sin rachas dramáticas, sin culpa

LA CUADRÍCULA DEL MES
• Todo tu mes de un vistazo, una fila por actividad
• Toca una celda para corregir el pasado: hecha → mínima → omitida
• Proyección de los próximos días para reglas relativas

RECORDATORIOS TRANQUILOS
• Solo los días que toca, a tu hora
• Resumen matinal opcional con lo que toca hoy
• Acciones rápidas desde la notificación: Hecha o Mínima

ESTADÍSTICAS QUE AYUDAN
• Constancia mensual, tu mejor día y el que más se te escapa
• Tendencia de 12 semanas

TUS DATOS SON TUYOS
• Tus rutinas viven en tu teléfono, sin cuenta ni registro
• Exporta CSV o guarda un respaldo JSON para cambiar de teléfono
• Español e inglés · Tema oscuro y claro

Gratis hasta 5 actividades activas.

TraceRoutine no es un dispositivo médico y no diagnostica, trata ni previene ninguna condición. Los recordatorios de medicación o tratamiento son solo organizativos; consulta siempre a un profesional de la salud.
```

(verificar en Play Console) **Una línea por cambiar (TR-165, 2026-12-13)**: la primera viñeta de "TUS DATOS SON TUYOS" ya está aquí con el texto nuevo, "• Tus rutinas viven en tu teléfono, sin cuenta ni registro". La publicada dice que todo vive en el teléfono, y deja de ser verdad con el build que lleva el SDK de anuncios de Google, que recoge datos del dispositivo. Se cambia en Play Console (Ficha principal → Descripción completa, pasa por revisión) antes de que ese build llegue a producción, o se introduce el borrador es-419 de abajo, que ya la lleva.

### Notas de la versión 1.0.0 (máx. 500)

```text
Primera versión de TraceRoutine: crea tus rutinas con frecuencias reales, registra tu día con un toque y revisa tu constancia del mes. Incluye recordatorios, estadísticas y respaldo local.
```

La página en inglés muestra las mismas, en español: no tienen traducción. (verificar en Play Console)

## en-US · English (United States) · traducción automática de Google Play, no introducida

Lo que muestra la página con `hl=en_US`. No se introdujo: Google Play lo traduce del es-419 cada vez que la ficha cambia, y no hay que mantenerlo aquí a mano más que para saber qué ve quien la abre en inglés. Para una ficha en inglés propia se puede partir de la del App Store ([`../app-store/LISTING.md`](../app-store/LISTING.md), en-US), quitando lo que solo vale para iOS y respetando los límites de Play.

### Descripción breve (traducción automática, 89 caracteres)

```text
Routines with your actual frequency: every other day, 3 times a week, cycles. Guilt-free.
```

### Descripción completa (traducción automática)

```text
Not everything is daily. TraceRoutine tracks your routines with their actual frequency: training every other day, physical therapy Monday-Wednesday-Friday, reading 3 times a week, or cycles like push-pull-leg.

YOUR ACTUAL FREQUENCY
• Daily, every N days, fixed days of the week, X times per week, or cycles with steps
• Each rule can follow the calendar or count from the last time you did it
• Frequencies are never paid

BAD DAYS COUNT TOO
• Tough day? Record the minimum version (walk 10 min) and it counts as completed
• We measure consistency on the days you're due: days off never count against you
• No dramatic streaks, no guilt

THE MONTHLY GRID
• Your entire month at a glance, one row per activity
• Tap a cell to correct the past: done → minimum → skipped
• Projection of the coming days for relative rules

RELAXABLE REMINDERS
• Only on the days you're due, at your scheduled time
• Optional morning summary of what's due today
• Quick actions from the notification: Done or Minimum

HELPFUL STATISTICS
• Monthly consistency, your best day and the one you tend to miss
• 12-week trend

YOUR DATA IS YOURS
• Your routines live on your phone, no account or registration required
• Export CSV or save a JSON backup to switch phones
• Spanish and English • Dark and light themes

Free for up to 5 active activities.

TraceRoutine is not a medical device and does not diagnose, treat, or prevent any condition. Medication or treatment reminders are for organizational purposes only; always consult a healthcare professional.
```

La viñeta "• Your routines live on your phone, no account or registration required" es la traducción que se espera de la viñeta es-419 nueva (TR-165); hoy la página muestra la de la publicada, que dice que todo vive en el teléfono. Google la vuelve a traducir cuando cambie la es-419.

## Lo que dice la página pública (27 de noviembre de 2026)

| Dato | es-419 | en-US |
|---|---|---|
| Nombre | TraceRoutine | TraceRoutine |
| Desarrollador | Mordobo | Mordobo |
| Categoría | Productividad | Productivity |
| Clasificación de contenido | Apto para todo público | Everyone |
| Última actualización | 10 sep 2026 | Sep 10, 2026 |
| Versión | 1.0.0 | 1.0.0 |
| Android mínimo | 7.0 | 7.0 |
| Descargas | 5+ | 5+ |
| Seguridad de los datos | "No se comparten datos con terceros" · "No se recopilan datos" | "No data shared with third parties" · "No data collected" |
| Política de privacidad | `https://angelorivasmordobo.github.io/TraceRoutine/privacy.html` | La misma |

Permisos que la página lista para la 1.0.0, en inglés: "read the contents of your USB storage", "modify or delete the contents of your USB storage", "view network connections", "full network access", "run at startup", "draw over other apps", "control vibration", "prevent device from sleeping", "Google Play license check" y "receive data from Internet". "control vibration" es `VIBRATE` ([§2 del registro](GOOGLE-PLAY-CONSOLE.md#2-producción)). Los de almacenamiento y "draw over other apps" (`SYSTEM_ALERT_WINDOW`) los añade la plantilla de Android de Expo, porque el `app.json` de la 1.0.0 no tenía `android.permissions` ni `android.blockedPermissions`; la app no los necesita, y la 1.0.1 los quita (TR-162, [§2 del registro](GOOGLE-PLAY-CONSOLE.md#2-producción); verificar en Play Console → Explorador de app bundles).

## Frases que la 1.0.0 (versionCode 2) no cumple del todo

Lo mismo que el registro de iOS anota en "Fallos conocidos", para la ficha de Play. Las frases se quedan como están: con la 1.0.1 vuelven a ser verdad.

| Frase de la descripción completa | Lo que hace la 1.0.0 | Arreglo |
|---|---|---|
| "• Acciones rápidas desde la notificación: Hecha o Mínima" | Con la app cerrada, "Hecha" y "Mínima" no registraban nada en Android: no había tarea en segundo plano que recibiera el toque | En el código para la 1.0.1 (TR-151, `src/reminders/backgroundTask.android.ts`); verificar en un teléfono Android con la app cerrada |
| "• Toca una celda para corregir el pasado: hecha → mínima → omitida" | Un toque en la mitad derecha de un día cambiaba el día siguiente (fallo 1 del registro de iOS) | En el código para la 1.0.1 (TR-51, TR-155, `src/ui/month/MonthGrid.tsx`); verificar en un teléfono |

## Para la 1.0.1 · por introducir

Nada de esto está en Play Console: se introduce con el AAB 1.0.1, cuando pase la QA en dispositivo ([§4 del registro](GOOGLE-PLAY-CONSOLE.md#4-versión-101-por-introducir), que dice dónde va cada cosa). El día que se introduzca, se copia aquí lo que quedó (si cambió), con la fecha, y se anota en el historial del registro.

- **Notas de la versión** (Producción → la versión 1.0.1 → Notas de la versión): las de abajo. Las en-US solo si antes se añade la ficha en inglés; hasta entonces Play muestra las es-419 también en inglés, como con la 1.0.0.
- **La ficha es-419**, si se edita (pasa por revisión): el borrador de abajo. Quita la jerga de la publicada ("Proyección de los próximos días para reglas relativas" usa la palabra que la app evita: en la app es "cuenta desde la última vez", `docs/glossary.md`; "X veces por semana" y "Cada regla" pasan a lo que dice la app) y añade lo que trae la 1.0.1.
- **Una ficha en inglés propia** (Ficha principal → Traducciones → Inglés (Estados Unidos)), si el dueño la quiere: el borrador en-US de abajo, adaptado de la del App Store para Android. Sustituye a la traducción automática ("RELAXABLE REMINDERS", "actual frequency", una descripción breve de 89 caracteres). De Pro dice solo lo que ya dice la ficha publicada: que es gratis hasta 5 actividades activas y que las frecuencias nunca se pagan.

### Notas de la versión 1.0.1 · es-419 (máx. 500)

```text
Novedades: mantén presionado un día en Mes para agregarle una nota, reordena los pasos de un ciclo arrastrándolos, el valor de la última vez a un toque y el promedio del mes en Estadísticas. Si a la hora del resumen solo toca una actividad, llega su aviso con Hecha y Mínima. Arreglos: Hecha y Mínima registran con la app cerrada, tocar un día en Mes cambia ese día, las metas semanales cuentan bien al empezar el mes y se quitan permisos sin uso.
```

### Notas de la versión 1.0.1 · en-US (máx. 500)

```text
New: hold a day in Month to add a note, reorder a cycle's steps by dragging them, your last value one tap away, and the month's average in Stats. On a day only one activity is due by the summary time, its own reminder comes, with Done and Minimum. Fixes: Done and Minimum log the day with the app closed, tapping a day in Month changes that day, weekly goals count right at the start of a month, and the app no longer declares permissions it never used.
```

## Borrador es-419 · ficha sin jerga · por introducir

El nombre no cambia (`TraceRoutine`).

### Descripción breve (máx. 80)

```text
Rutinas con tu frecuencia real: día por medio, 3× por semana, ciclos. Sin culpa.
```

### Descripción completa (máx. 4000)

```text
No todo es diario. TraceRoutine sigue tus rutinas con la frecuencia que de verdad tienen: entrenar día por medio, fisioterapia lunes, miércoles y viernes, leer 3 veces por semana o ciclos como empuje · jalón · pierna.

TU FRECUENCIA REAL
• Diaria, cada N días (de 1 a 30), días fijos de la semana, un número de veces por semana o ciclos con días de descanso
• Si un día no la haces, tú decides: la actividad sigue el calendario o cuenta desde la última vez
• Mientras la configuras, ves en el mes qué días te toca
• Las frecuencias nunca se pagan

LOS DÍAS MALOS TAMBIÉN CUENTAN
• ¿Día difícil? Registra la versión mínima (caminar 10 min) y cuenta como cumplida
• Medimos la constancia sobre los días que tocaban: los días que no tocan nunca restan
• Sin rachas dramáticas, sin culpa

HOY, EN UN VISTAZO
• Toca el círculo para completar, mantén presionado para la mínima o desliza para omitir
• Solo marca, o anota minutos o una cantidad: el valor de la última vez está a un toque

LA CUADRÍCULA DEL MES
• Todo tu mes de un vistazo, una fila por actividad
• Toca una celda para corregir el pasado: hecha → mínima → omitida → vacía
• Mantén presionado un día para agregarle una nota breve
• Los próximos días de lo que cuenta desde la última vez, ya en la cuadrícula

RECORDATORIOS TRANQUILOS
• Solo los días que toca, a tu hora
• Resumen matinal opcional con lo que toca hoy
• Acciones rápidas desde la notificación, sin abrir la app: Hecha o Mínima

ESTADÍSTICAS QUE AYUDAN
• Constancia mensual, tu mejor mes, tu mejor día y el que más se te escapa
• El promedio del mes de lo que registras en minutos o en una cantidad
• Tendencia de 12 semanas

TUS DATOS SON TUYOS
• Tus rutinas viven en tu teléfono, sin cuenta ni registro
• Exporta CSV o guarda un respaldo JSON para cambiar de teléfono
• Fechas de inicio y fin, con atajos de 21 días, 4 semanas o 3 meses
• Español e inglés · Tema oscuro, claro o automático

Gratis hasta 5 actividades activas.

TraceRoutine no es un dispositivo médico y no diagnostica, trata ni previene ninguna condición. Los recordatorios de medicación o tratamiento son solo organizativos; consulta siempre a un profesional de la salud.
```

## Borrador en-US · ficha en inglés propia · por introducir

Adaptada de la ficha en-US del App Store (`../app-store/LISTING.md`) para Android: con el límite gratuito y las frecuencias que nunca se pagan, como la ficha publicada, y sin el correo de soporte, que Play muestra en su campo de contacto (conflicto 2 del registro). El nombre no cambia (`TraceRoutine`).

### Descripción breve (máx. 80)

```text
Routines at your real frequency: every other day, 3× a week, cycles. No guilt.
```

### Descripción completa (máx. 4000)

```text
Not everything is daily. You train every other day, go to physio Monday, Wednesday and Friday, read 3 times a week, or water the plants every 4 days. TraceRoutine tracks any activity at its real frequency and only checks in on the days that count.

REAL FREQUENCIES
• Every day, every other day, or every N days, from 1 to 30.
• Fixed weekdays, like Monday, Wednesday and Friday.
• A number of times a week, and you pick the days.
• Cycles with rest days, like push · pull · legs · rest.
• Miss a day and you decide what happens: the activity follows the calendar or counts from the last time.
• While you set it up, the month shows which days it's due.
• Frequencies are never paid.

BAD DAYS COUNT TOO
Every activity can have a minimum version: run 5 km on a normal day, walk 10 minutes on a bad one. The minimum counts as done and never breaks your consistency. Can't do it today? Skip it, with an optional reason.

TODAY AT A GLANCE
• Tap the circle to complete, long-press for the minimum, or swipe left to skip.
• Just a check, or log minutes or an amount: pages, km, reps. The value of the last time is one tap away.
• Nothing due today? Free day. We don't invent tasks.

YOUR MONTH IN ONE GRID
All your activities, day by day: done, minimum, skipped, and the days that weren't due. Tap a past cell to edit the past, no drama, and hold a day to add a short note to it.

CONSISTENCY, NOT STREAKS
Consistency is measured over the days that were due: the minimum counts, off days never hurt, and today doesn't count while it's pending. Stats shows the month's consistency and each activity's, the month's average of what you log in minutes or an amount, your best month, your best weekday, the day you miss most, and the trend over the last 12 weeks.

REMINDERS WITHOUT NAGGING
One heads-up per activity, only on the days it's due. The optional morning summary folds today's list into a single notification. From an activity's notification you can mark it done or minimum without opening the app.

YOUR ROUTINES STAY ON YOUR PHONE
• No account, no sign-up: your routines are stored on your phone.
• Export to CSV, which opens in Excel or Sheets, or save a JSON backup to switch phones without losing anything.
• Delete all your data from Settings whenever you like.

ALSO
• English and Spanish.
• Dark, light or automatic theme.
• Start and end dates for things that last a while, with 21-day, 4-week and 3-month shortcuts.

Free for up to 5 active activities. Archive the ones you no longer use: their history is kept.

TraceRoutine is not a medical device and does not diagnose, treat, cure or prevent any condition. Medication or treatment reminders are organizational only; always consult a healthcare professional.
```
