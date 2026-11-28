# TraceRoutine · Ficha de Google Play (Android)

Los textos de la ficha de TraceRoutine en Google Play (`app.traceroutine`) tal como los muestra la página pública de la app el **27 de noviembre de 2026**: la ficha publicada con la versión 1.0.0 (versionCode 2), en producción desde el 17 de septiembre de 2026. Lo declarado en Play Console está en [`GOOGLE-PLAY-CONSOLE.md`](GOOGLE-PLAY-CONSOLE.md); la ficha del App Store, en [`../app-store/LISTING.md`](../app-store/LISTING.md).

- **De dónde salen**: de `https://play.google.com/store/apps/details?id=app.traceroutine&hl=es_419` y `https://play.google.com/store/apps/details?id=app.traceroutine&hl=en_US`, leídas sin sesión iniciada el 27 de noviembre de 2026. Cada bloque está copiado tal cual, con sus saltos de línea, viñetas y flechas.
- **(verificar en Play Console)**: la página pública es lo que ve quien abre la ficha, no lo que hay en Play Console → Presencia en la tienda → Ficha principal de Play Store. Cada campo sigue en "verificar" hasta compararlo allí; entonces se anota la fecha aquí y en el historial del registro.
- **Idiomas**: la ficha está en **español (Latinoamérica), es-419**, su idioma predeterminado. El inglés que muestra la página con `hl=en_US` es la **traducción automática de Google Play**, no una ficha introducida: los datos de la página dicen que se tradujo de "Spanish (Latin America)" a "English (United States)", su descripción breve pasa de los 80 caracteres que admite Play y se le nota la máquina ("RELAXABLE REMINDERS" por "RECORDATORIOS TRANQUILOS"). Que no haya una traducción introducida: (verificar en Play Console) → Traducciones.
- **Lo que no está aquí**: el icono, el gráfico de funciones y las capturas de Play, y los datos de contacto del desarrollador que muestra la página. El correo es el del §1 del registro; el teléfono y la dirección no se escriben en este repositorio, que es público.
- **Al cambiar la ficha** en Play Console: copiar aquí el texto nuevo el mismo día, con la fecha, y una línea en el historial del registro. La frase de "sin cuenta" y "tus datos en tu teléfono" está en `CLAIMS` (`src/release/appStoreDeclarations.test.ts`), y las cifras que cita la descripción (5 activas, 12 semanas) se comparan con el código en `src/release/playListing.test.ts`.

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
• Todo vive en tu teléfono, sin cuenta ni registro
• Exporta CSV o guarda un respaldo JSON para cambiar de teléfono
• Español e inglés · Tema oscuro y claro

Gratis hasta 5 actividades activas.

TraceRoutine no es un dispositivo médico y no diagnostica, trata ni previene ninguna condición. Los recordatorios de medicación o tratamiento son solo organizativos; consulta siempre a un profesional de la salud.
```

(verificar en Play Console)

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
• Everything lives on your phone, no account or registration required
• Export CSV or save a JSON backup to switch phones
• Spanish and English • Dark and light themes

Free for up to 5 active activities.

TraceRoutine is not a medical device and does not diagnose, treat, or prevent any condition. Medication or treatment reminders are for organizational purposes only; always consult a healthcare professional.
```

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

## Para la próxima vez que se edite la ficha

- "Proyección de los próximos días para reglas relativas" usa la palabra que la app evita ("relativas"): en la app es "cuenta desde la última vez" (`docs/glossary.md`). Por ejemplo: "Los próximos días de lo que cuenta desde la última vez, ya en la cuadrícula".
- El inglés es la traducción automática ("RELAXABLE REMINDERS", "actual frequency", una descripción breve de 89 caracteres). Una ficha en inglés propia (Play Console → Traducciones → añadir inglés) se puede escribir desde la del App Store, quitando lo que solo vale para iOS y respetando los 80 caracteres de la descripción breve.
