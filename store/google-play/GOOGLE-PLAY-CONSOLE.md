# TraceRoutine · Registro de Google Play Console (Android)

Este archivo dice qué hay declarado en Google Play Console para TraceRoutine, sección por sección, con la fecha y el versionCode de cada cosa. Es el equivalente de [`../app-store/APP-STORE-CONNECT.md`](../app-store/APP-STORE-CONNECT.md) para Android. Las columnas "Si cambia: Google Play" de ese registro apuntan aquí.

- **Versión publicada**: 1.0.0 (versionCode 2), en producción desde el **17 de septiembre de 2026** (verificar en Play Console → Producción que no se ha publicado otra después).
- **Próxima versión**: 1.0.1 (`app.json` → `expo.version` desde el 28 de noviembre de 2026), con su AAB (versionCode 3) subido a la prueba interna el 2 de diciembre de 2026 para la QA en dispositivo; nada en producción. Lo que hay que introducir con ella, y dónde, está en [§4](#4-versión-101-por-introducir).
- **Versión 1.1**: en desarrollo en la rama local `feat/v1.1`, sin fecha, sin AAB y sin nada introducido (2 de diciembre de 2026). Lo que cambiará en Play Console cuando se prepare para salir está en [§5](#5-versión-11-en-desarrollo-en-featv11-sin-fecha); hasta entonces no se toca nada.
- **Estado del registro a 21 de octubre de 2026: reconstruido de las notas del envío** (10 de septiembre de 2026) y de la aprobación (17 de septiembre de 2026), **no** leído de Play Console. Por eso cada valor lleva **(verificar)**. Al confirmarlo en Play Console se quita `(verificar)`, se anota la fecha y se añade una línea al [historial](#historial).
- **Al cambiar algo en Play Console**, el mismo día: el valor exacto, la fecha, el versionCode y una línea en el historial.
- **La app de Android no es la de iOS**: `showsPro('android')` y `analyticsAllowed('android')` son `true`. Tiene la tarjeta Pro ("Avísame cuando esté listo", sin compras) y puede enviar datos a PostHog y Sentry si el build lleva sus claves. Las respuestas de Play nunca se copian de las de iOS.
- **El repositorio es público**: aquí no van los IDs de la cuenta de desarrollador ni de la app en Play Console, los correos de acceso a Play Console, la clave de la cuenta de servicio de EAS Submit ni teléfonos.

Estados: `declarado AAAA-MM-DD` · `publicado AAAA-MM-DD` · `pendiente de introducir`: todavía no está en Play Console (lo de la 1.0.1, §4) · **(verificar)**: todavía sin confirmar en Play Console.

---

## 1. Ficha de Play Store y configuración de la tienda

| Campo | Valor | Estado |
|---|---|---|
| Paquete | `app.traceroutine` (`app.json` → `android.package`) | publicado 2026-09-17 |
| Categoría | Aplicación → Productividad | declarado 2026-09-10 (verificar) |
| Correo de contacto (público en la ficha) | `angelo.rivas@mordobo.com` | declarado 2026-09-10 (verificar). **No es el de iOS** ([conflicto 2](#conflictos-con-ios)). |
| URL de la política de privacidad | `https://angelorivasmordobo.github.io/TraceRoutine/privacy.html` | declarado 2026-09-10 (verificar) |
| Nombre, descripción breve y descripción completa | En [`LISTING.md`](LISTING.md), copiados de la página pública de la ficha el 27 de noviembre de 2026 (TR-80). Solo hay ficha en es-419, el idioma predeterminado: el inglés que muestra Play es su traducción automática. La frase "Todo vive en tu teléfono, sin cuenta ni registro" está en `CLAIMS`, y las cifras de la descripción se comparan con el código (`src/release/playListing.test.ts`). Para la 1.0.1, `LISTING.md` tiene un borrador es-419 sin jerga y una ficha en inglés propia ([§4](#4-versión-101-por-introducir)). | publicado 2026-09-17 (verificar en Play Console que son los mismos textos) |
| Icono de la aplicación (512 × 512) | El que se subió con la 1.0.0, que no está en el repo; seguramente con las celdas al revés (la más tenue primero), como el icono de la app de la 1.0.0. El nuevo, `store/google-play/icon-512.png` (PNG de 32 bits, opaco), sale de `brand/trace-icon.svg` con `node scripts/export-icons.mjs` (TR-72) y es el mismo dibujo que el icono de la 1.0.1 | (verificar) el de hoy; el nuevo, pendiente de introducir ([§4](#4-versión-101-por-introducir)) |
| Gráfico de funciones y capturas | No están en el repo. Con la 1.0.1: si el gráfico de funciones (1024 × 500) lleva el icono, se rehace con el nuevo; las capturas en tema oscuro cambian como las del App Store (los textos terciarios y las pestañas que no están abiertas, un paso más claros; la raya de los días omitidos en Mes; el promedio del mes en Estadísticas) | (verificar) qué muestran; rehacerlos, [§4](#4-versión-101-por-introducir) |
| Notas de la versión 1.0.0 | En es-419, sin traducción; el texto está en [`LISTING.md`](LISTING.md). Las de la 1.0.1, en es-419 y en-US, también ([§4](#4-versión-101-por-introducir)) | declarado 2026-09-10 |

## 2. Producción

| Campo | Valor | Estado |
|---|---|---|
| Versión | 1.0.0 (versionCode 2), el mismo AAB que la prueba interna | publicado 2026-09-17 |
| Países o regiones | Todos (176 más el resto del mundo) | declarado 2026-09-10 (verificar) |
| Precio | Gratis, sin productos dentro de la app | (verificar) |
| Publicación gestionada | Desactivada: lo que se aprueba se publica solo | (verificar) |
| Próxima versión | 1.0.1 (versionCode 3): el AAB que compiló EAS con el perfil `production` desde el commit `c5ea0f5`. El `versionCode` lo puso EAS (`appVersionSource: remote`, `autoIncrement` en `eas.json`). Subido a la prueba interna el 2 de diciembre de 2026 (§4); falta pasarlo a producción | pendiente de introducir ([§4](#4-versión-101-por-introducir)) |

**Próximo build (1.0.1, en la prueba interna desde el 2 de diciembre de 2026): el permiso VIBRATE.** TR-40 añade `expo-haptics` (la vibración ligera al marcar una actividad como hecha o la mínima en Hoy), y su manifiesto declara `android.permission.VIBRATE`. Es un permiso normal: Android lo concede al instalar, sin aviso, y Play Console no pide declararlo (solo los sensibles o restringidos tienen formulario en Contenido de la app). La plantilla de Android de Expo ya lo incluye y `app.json` no tiene `android.permissions`, así que el AAB 1.0.0 (versionCode 2) probablemente ya lo declaraba (verificar en Play Console → Explorador de app bundles → la versión → Permisos). La página pública de la ficha lo confirma: el 27 de noviembre de 2026 lista "control vibration" entre los permisos de la 1.0.0, junto a los de almacenamiento y "draw over other apps" que añade la misma plantilla ([`LISTING.md`](LISTING.md)). Seguridad de los datos no cambia: vibrar no recopila ni envía nada. En App Store Connect tampoco cambia nada: iOS no pide permiso para la vibración. En la 1.0.1 esas vibraciones (hecha, guardar en el editor, un toque en Mes) son la respuesta táctil del sistema, que sigue el ajuste "Respuesta táctil" de Android y no usa `VIBRATE` (TR-40), pero el permiso sigue en el manifiesto porque lo declara `expo-haptics`.

**Próximo build (1.0.1): `expo-task-manager`, sin permisos nuevos.** TR-151 lo añade para que "Hecha" y "Mínima" de un recordatorio registren el día con la app cerrada o en segundo plano. Su manifiesto solo añade un receptor no exportado (`TaskBroadcastReceiver`) y un servicio de trabajos (`TaskJobService`, que exige `BIND_JOB_SERVICE` a quien lo llame): ningún `uses-permission`. El receptor escucha también el reinicio del teléfono, con el `RECEIVE_BOOT_COMPLETED` que `expo-notifications` ya declaraba, así que la lista de permisos del AAB no cambia (verificar en el Explorador de app bundles cuando se suba). Seguridad de los datos tampoco: la tarea solo escribe en la base de datos del teléfono y no envía nada. En iOS el módulo no se enlaza (`package.json`, `expo.autolinking.ios.exclude`), y en App Store Connect no cambia nada.

**Próximo build (1.0.1): sin los permisos de almacenamiento ni "draw over other apps" (TR-162).** La 1.0.0 (versionCode 2) declaraba `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` y `SYSTEM_ALERT_WINDOW`, que la página pública lista como "read the contents of your USB storage", "modify or delete the contents of your USB storage" y "draw over other apps" ([`LISTING.md`](LISTING.md)). Los trae la plantilla de Android de Expo, y los dos de almacenamiento también el manifiesto de `expo-file-system`. La app no usa ninguno: un respaldo o un CSV se escribe en la caché de la app y pasa a la hoja de compartir del sistema, una importación lee la copia que el selector de archivos deja en la caché (`src/data/files.ts`), y nada se dibuja sobre otras apps. Desde la 1.0.1, `app.json` → `android.blockedPermissions` los quita del manifiesto final: Expo los escribe con `tools:node="remove"`, que gana a cualquier módulo que los declare. `src/release/storeConfig.test.ts` fija esa lista, comprueba que ninguno lo necesita un módulo que la app usa (los recordatorios, su tarea tras un reinicio, la vibración, la red) y falla si un módulo declara un permiso nuevo o deja de declarar uno. La 1.0.1 declara el resto, como la 1.0.0: `POST_NOTIFICATIONS` y `RECEIVE_BOOT_COMPLETED` ("run at startup": los recordatorios se vuelven a programar al reiniciar el teléfono) de `expo-notifications`, `VIBRATE` ("control vibration") de la plantilla y de `expo-haptics`, e `INTERNET` ("full network access") y `ACCESS_NETWORK_STATE` ("view network connections") de la plantilla, `expo-file-system` y Sentry. Los demás de la lista de la 1.0.0 ("prevent device from sleeping", "receive data from Internet", "Google Play license check") los añaden bibliotecas de Android que no están en `node_modules`, como Firebase Cloud Messaging, que trae `expo-notifications`, así que la prueba no los ve (verificar en Play Console → Explorador de app bundles → la versión → Permisos cuando se suba: no deben salir los tres quitados). Quitar permisos no pide ninguna declaración en Play Console y Seguridad de los datos no cambia; la página pública deja de listar esos tres cuando la 1.0.1 llega a producción. En App Store Connect no cambia nada: es solo Android.

## 3. Contenido de la app (Política y programas → Contenido de la app)

| Declaración | Valor | Lo hace verdad | Estado |
|---|---|---|---|
| Política de privacidad | La URL de §1 | `privacyPolicyUrl('es')` en `src/about/links.ts` | declarado 2026-09-10 (verificar) |
| Acceso a la app | No está en las notas. Tendría que ser "Toda la funcionalidad está disponible sin acceso especial", porque no hay cuenta. | `signIn` = `none` en `app-store-declarations.json` | (verificar) |
| Anuncios | La app no contiene anuncios | No hay SDK de anuncios en `dependencies`, que es la misma lista para Android (`containsAds`) | declarado 2026-09-10 (verificar) |
| ID de publicidad | No se usa | No hay SDK de anuncios ni de atribución | declarado 2026-09-10 (verificar) |
| Clasificación del contenido (IARC) | Todas las respuestas "No" | Las mismas razones que el cuestionario de Apple (§4 del registro de iOS) | declarado 2026-09-10 (verificar qué clasificación salió) |
| Público objetivo | 13 años o más | `docs/privacy.html` → "Menores": no está dirigida a menores de 13 | declarado 2026-09-10 (verificar los tramos exactos) |
| Seguridad de los datos | No se recopilan ni se comparten datos | **Solo es verdad mientras el build de Android no lleve claves de PostHog ni de Sentry**: en Android `analyticsAllowed` es `true` ([conflicto 3](#conflictos-con-ios)) | declarado 2026-09-10 (verificar) |
| Funciones financieras | Ninguna | La app no maneja dinero | declarado 2026-09-10 (verificar) |
| App gubernamental | No | — | declarado 2026-09-10 (verificar) |
| Apps de salud | "Medication and Treatment Management" (gestión de medicación y tratamientos) | La sugerencia "Tratamiento cada 2 días" (`firstActivity.treatment`) y los recordatorios de tratamiento | declarado 2026-09-10 (verificar). **No cuadra con lo introducido en iOS** ([conflicto 1](#conflictos-con-ios)), y se mantiene así: decisión del dueño del 27 de noviembre de 2026. |
| Eliminación de la cuenta | No aplica: no hay cuentas | `signIn` = `none` | (verificar que Play Console no la pide) |

## 4. Versión 1.0.1 (por introducir)

El AAB 1.0.1 (versionCode 3) se subió a la prueba interna el 2 de diciembre de 2026, para la QA en dispositivo (decisión del dueño de ese día: solo la prueba interna, nada a producción): `eas submit --platform android --profile production --id <build>` lo sube ahí (`track: internal` en `eas.json`) y respondió que la entrega terminó bien. De ahí se pasa a producción en Play Console cuando pase la QA ([`docs/RELEASE-IOS.md`](../../docs/RELEASE-IOS.md) §4, que también recorre Android). Al introducir cada cosa, el mismo día: su Estado pasa a `declarado AAAA-MM-DD` o `publicado AAAA-MM-DD`, con el valor exacto y el versionCode, y una línea en el [historial](#historial).

| Qué | Dónde (Play Console) | Valor | Estado |
|---|---|---|---|
| El AAB 1.0.1 | Prueba interna y después Producción → Crear versión | El build de EAS del perfil `production` (commit `c5ea0f5`), versionCode 3. Subido a la prueba interna con `eas submit` el 2 de diciembre de 2026; a producción, cuando pase la QA. Es anterior al arreglo de Mes del mismo día (TR-164: la barra de "Constancia global" y una frecuencia cortada con "…"), así que a producción tiene que ir un AAB posterior, salvo que el dueño decida dejar ese arreglo para la versión siguiente | (verificar) en Pruebas → Prueba interna que la versión 3 (1.0.1) está disponible para los testers; en producción, pendiente de introducir |
| Notas de la versión | La versión 1.0.1 → Notas de la versión | [`LISTING.md`](LISTING.md) → "Para la 1.0.1": la de es-419 y, solo si antes se añade la ficha en inglés, la de en-US (menos de 500 caracteres cada una) | pendiente de introducir |
| Permisos del AAB | Explorador de app bundles → la versión → Permisos | Ya no salen `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` ni `SYSTEM_ALERT_WINDOW` (TR-162, §2); los demás, como en la 1.0.0. Quitar permisos no pide declaración | (verificar) al subir el AAB |
| Icono de la aplicación | Presencia en la tienda → Ficha principal de Play Store → Recursos gráficos → Icono de la aplicación | `store/google-play/icon-512.png` (TR-72, §1). Mejor el día que la 1.0.1 llegue a producción, para que el de la ficha y el del lanzador coincidan: el del lanzador (adaptativo y monocromo) llega solo con el AAB | pendiente de introducir |
| Gráfico de funciones | La misma página → Gráfico de funciones | Si lleva el icono, rehacerlo con el nuevo (no está en el repo) | (verificar) qué muestra |
| Capturas del teléfono | La misma página → Capturas | Si están en tema oscuro, rehacerlas con la 1.0.1, como las del App Store (`store/app-store/screenshots/README.md`). Borradores sin subir (TR-80): cinco pantallas con un rótulo encima, en los dos temas, y el vídeo de 20 segundos para YouTube, en `store/media/google-play/`; están hechos con pantallas de iPhone (`store/media/README.md`) | (verificar) qué muestran |
| Ficha es-419 sin jerga | Ficha principal → Descripción breve y completa | [`LISTING.md`](LISTING.md) → "Borrador es-419": sin "reglas relativas" ni "X veces por semana", y con lo que trae la 1.0.1. Pasa por revisión | pendiente de introducir (opcional, decisión del dueño) |
| Ficha en inglés propia | Ficha principal → Traducciones → Añadir idioma → Inglés (Estados Unidos) | [`LISTING.md`](LISTING.md) → "Borrador en-US": nombre, descripción breve y completa. Sustituye a la traducción automática | pendiente de introducir (opcional, decisión del dueño) |
| La página pública | — | Cuando la 1.0.1 llegue a producción, dejan de salir "read the contents of your USB storage", "modify or delete the contents of your USB storage" y "draw over other apps": anotarlo con la fecha en [`LISTING.md`](LISTING.md) y en el historial | (verificar) ese día |

No cambia nada más: Seguridad de los datos, Contenido de la app (§3), los países y el precio siguen igual. Ningún build lleva claves de PostHog ni de Sentry (TR-104): el día que las lleve, antes se actualiza Seguridad de los datos ([conflicto 3](#conflictos-con-ios)). Los eventos que TR-163 añade (entre ellos `free_limit_reached` con `source: import`) no llevan datos personales ni nombres.

## 5. Versión 1.1 (en desarrollo en `feat/v1.1`, sin fecha)

**No hay nada introducido, y nada cambia en Play Console hasta que la 1.1 se prepare para salir.** La 1.1 es la rama local `feat/v1.1`, hecha sobre la de la 1.0.1 y todavía sin revisión en dispositivo (2 de diciembre de 2026, TR-12); [`LISTING.md`](LISTING.md) sigue con los textos publicados y los de la 1.0.1. Aquí se apunta lo que el dueño tendrá que tocar ese día, agrupado por dónde se toca. Es el equivalente del §8.4 del [registro de iOS](../app-store/APP-STORE-CONNECT.md), y no se copia de él: en Android la app nombra Pro y puede enviar analítica.

Qué trae la rama, visto desde Android (`showsPro('android')` es `true`, y nadie tiene Pro hasta que exista la compra, TR-96, sin hacer):

- **Para todos**: compartir el mes como imagen, una vez cada mes en el plan gratis (TR-92); ánimo y sueño, opcional y apagado al instalar (TR-95); las rutinas (TR-94); y las opciones de Apariencia (TR-98).
- **Con la etiqueta "Pro", que lleva a Ajustes** (donde está la tarjeta de Pro, "Avísame cuando esté listo", sin compras): la pestaña "Plantillas" de la pantalla de nueva actividad (TR-93) y la entrada "Estadísticas avanzadas" de Estadísticas (TR-97). El segundo envío del mes muestra "Ya usaste el envío gratis de este mes" con "Conocer Pro". Las rachas opcionales (TR-97) no se ven sin Pro: ni su interruptor ni ningún texto.
- **Apagado en todo build de tienda**: el editor en una frase (TR-98). **No está hecho**: el widget (TR-91) y la compra de Pro (TR-96).

**Ficha de Play Store y notas de la versión**

| Texto | Con la 1.1 | Qué hacer |
|---|---|---|
| Notas de la versión 1.1 | Sin escribir. Lo que pueden decir: compartir el mes como imagen, ánimo y sueño, rutinas con un temporizador por paso, y Apariencia. Las plantillas y las estadísticas avanzadas existen pero nadie puede usarlas: mejor no anunciarlas hasta TR-96 | Escribirlas en [`LISTING.md`](LISTING.md), en es-419 (y en-US si ya hay ficha en inglés), en menos de 500 caracteres, con las cifras del código (`src/release/playListing.test.ts`), sin jerga y sin precios |
| Descripción completa, es-419, publicada: "• Sin rachas dramáticas, sin culpa". Traducción automática: "• No dramatic streaks, no guilt". Borrador en-US: "CONSISTENCY, NOT STREAKS" | En un build de tienda de la 1.1 sigue siendo verdad: sin Pro no hay interruptor "Rachas" ni pantalla que nombre una racha. Con TR-96 habrá rachas opcionales, apagadas por defecto y sin dramatismo (ningún texto dice que una se pierde), que solo se dicen en las estadísticas avanzadas | Decisión del dueño con TR-96, a la vez que la de iOS: dejarlo o matizarlo. Si cambia, la descripción completa pasa por revisión |
| Descripción completa, es-419, publicada: "Gratis hasta 5 actividades activas." Traducción automática: "Free for up to 5 active activities." Borrador en-US: "Free for up to 5 active activities. Archive the ones you no longer use: their history is kept." | Sigue siendo verdad, y queda incompleta: el plan gratis también comparte el mes solo una vez cada mes | Decidir si la ficha lo dice. Los borradores de la 1.0.1 dicen de Pro solo lo que ya dice la publicada; con la 1.1 la app enseña dos entradas con "Pro" |
| Borradores: "• Toca el círculo para completar, mantén presionado para la mínima o desliza para omitir" (es-419) y "• Tap the circle to complete, long-press for the minimum, or swipe left to skip." (en-US) | Verdad con Hoy en lista, que es como se instala. Con "Bloques" elegido en Ajustes → Apariencia, la mínima y omitir son los botones "Mín" y "Omitir" de cada mosaico y no hay deslizamiento | Decidir si la línea se queda o se matiza |
| "• Exporta CSV o guarda un respaldo JSON para cambiar de teléfono" (publicada) | El respaldo JSON lleva también el ánimo, el sueño y las rutinas; el CSV, ninguno de los tres | Nada obligatorio |
| "• Todo vive en tu teléfono, sin cuenta ni registro" (publicada, en `CLAIMS`) | Sigue siendo verdad, con la condición de siempre sobre las claves de analítica ([conflicto 3](#conflictos-con-ios)) | Nada |
| El aviso no médico de la ficha ("TraceRoutine no es un dispositivo médico…") | Sigue siendo verdad: Estadísticas dice lo que pasó, sin consejos | Valorar una frase: el ánimo y el sueño son notas del usuario |

**Capturas y gráfico de funciones** (no están en el repo; §1 dice que hay que verificar qué muestran)

| Pantalla | Con la 1.1 | Qué hacer |
|---|---|---|
| Mes | Tiene el botón de compartir en la cabecera | Rehacer la captura, si hay una |
| Ajustes | Dos filas más entre las del resumen matinal y "Exportar CSV": "Ánimo y sueño" y "Rutinas"; el grupo "Apariencia" al final | Rehacerla, si hay una |
| Estadísticas | Bajo la tendencia, cuando Estadísticas ya muestra números, la entrada "Estadísticas avanzadas" con la etiqueta "Pro". **En iOS no sale** | Rehacerla, si hay una |
| La pantalla de nueva actividad | Las pestañas "Nueva" y "Plantillas", esta con "Pro". **En iOS no salen** | Rehacerla, si hay una |
| Hoy | No cambia tal como se instala: en lista, sin rutinas y con "Ánimo y sueño" apagado | Nada |

**Permisos**

| Qué | Con la 1.1 | Qué hacer |
|---|---|---|
| Permisos del AAB | Los mismos que la 1.0.1: la rama no añade ninguna dependencia ni módulo nativo. El PNG del mes se escribe en la caché de la app y sale por la hoja de compartir, como el CSV | Nada |
| Lo que falta de las rutinas, si se construye | Mantener la pantalla encendida durante un temporizador pide `expo-keep-awake` como dependencia declarada; su manifiesto de Android no declara ningún permiso. `src/release/storeConfig.test.ts` falla si una dependencia nueva trae uno que su tabla no nombra | Revisar esta fila cuando se construya |

**Seguridad de los datos** (§3)

| Declaración | Con la 1.1 | Qué hacer |
|---|---|---|
| "No se recopilan ni se comparten datos" | Sigue siendo verdad mientras el build no lleve claves de PostHog ni de Sentry (TR-104, [conflicto 3](#conflictos-con-ios)). El ánimo, el sueño, las rutinas y las opciones de Apariencia se guardan solo en el teléfono, y del ánimo y el sueño no se envía nada tampoco con claves | Nada mientras no haya claves |
| El día que un build lleve claves | La 1.1 añade al uso anónimo: el evento `share_month` (el formato y si los nombres iban ocultos; nunca la imagen ni un nombre), `editor_variant` y `template` en `create_activity` (el id de una plantilla, nunca un nombre) y `source: routine` en `complete`. Ninguno es un tipo de dato nuevo: son "Interacciones con la app" | Declararlos con el resto, antes de subir ese build (`docs/metrics.md` los lista) |

**Clasificación del contenido, público objetivo y salud** (§3)

| Declaración | Con la 1.1 | Qué hacer |
|---|---|---|
| Apps de salud | Hoy "Medication and Treatment Management". La 1.1 registra el ánimo y las horas de sueño | **Revisar antes de enviar la 1.1** si corresponde añadir las funciones de sueño y de estado de ánimo o bienestar; los nombres exactos hay que leerlos en Play Console. Con ello se reabre el [conflicto 1](#conflictos-con-ios): decidirlo a la vez que "Health or wellness topics" en iOS |
| Health Connect | No se usa: lo que se registra lo escribe el usuario y no sale de la app | Nada |
| Clasificación del contenido (IARC) y público objetivo | Sin cambios previstos: ningún contenido nuevo, y nada se comparte entre usuarios | Comprobar que el cuestionario no pregunta nada nuevo que el ánimo o el sueño cambien |

**Compras y la tarjeta de Pro**

| Qué | Con la 1.1 | Qué hacer |
|---|---|---|
| Productos dentro de la app | Ninguno: la 1.1 no vende nada. La tarjeta de Pro sigue siendo "Avísame cuando esté listo" | Nada hasta TR-96 |
| El texto de la tarjeta (`settings.proBody`): "Actividades ilimitadas, widget de cuadrícula, estadísticas avanzadas, plantillas y compartir tu mes. Las frecuencias nunca se cobran." | Tres de las cinco cosas ya están en la app y se ven con "Pro" o con su límite; las actividades ilimitadas y el widget no están hechos | Decidir si el texto se queda hasta TR-96 |

La política de privacidad y la página de soporte son las mismas para las dos tiendas: sus líneas están en el §8.4 del registro de iOS.

## 6. Versión 1.2 (en desarrollo en `feat/v1.2`, sin fecha)

**No hay nada introducido.** Es una rama local hecha sobre la de la 1.1 (16 de diciembre de 2026).

| Qué trae | Qué cambia en Play Console |
|---|---|
| Pausas, áreas, un recordatorio por rutina y el recordatorio que aprende la hora (TR-167, TR-169, TR-170, TR-171) | Ninguna declaración: todo queda en el teléfono. Se pueden contar en las notas de la versión y en la descripción |
| Temporizador (TR-168) | Ninguna declaración, y ningún permiso nuevo: no se pide el de alarmas exactas, que Play exige justificar, así que el aviso del final puede llegar tarde con el teléfono inactivo |
| Atajos del icono de la app (TR-172) | Ninguna declaración y ningún permiso nuevo |
| Health Connect (TR-101), **apagado**: ningún perfil de EAS define `EXPO_PUBLIC_HEALTH` | Nada mientras siga apagado: el manifiesto no nombra ningún dato de salud (`storeConfig.test.ts` lo comprueba) |

**El día que un build de tienda encienda Health Connect** (`EXPO_PUBLIC_HEALTH=1`):

1. Contenido de la app → Apps de salud: declarar Health Connect y justificar cada permiso (`READ_STEPS`, `READ_EXERCISE` y `READ_SLEEP`, solo lectura).
2. Revisar Seguridad de los datos (nada sale del teléfono) y la clasificación del contenido.
3. La app pasa a necesitar Android 8: los teléfonos con Android 7 dejan de recibir actualizaciones.
4. §2 de este registro: los tres permisos y la fila de Health Connect. `docs/privacy.html` y `docs/support.html`, como en iOS.

## Conflictos con iOS

Lo declarado en Play que no cuadra con lo introducido en App Store Connect ([`APP-STORE-CONNECT.md`](../app-store/APP-STORE-CONNECT.md), 21 de octubre de 2026). Cada uno es una decisión del dueño, o un aviso que hay que tener presente antes de un build de Android.

1. **Salud.** Play declara la función de salud "Medication and Treatment Management". En iOS se respondió **No** a "Health or wellness topics" y **None** a "Medical or treatment information" (introducido el 21 de octubre de 2026, clasificación 4+), con las categorías Productividad / Estilo de vida y el posicionamiento no médico (TR-81). **Decisión del dueño (27 de noviembre de 2026): las dos se quedan como están.** Play mantiene "Medication and Treatment Management" y App Store Connect, No y None. Las preguntas no son la misma: la de Play es qué funciones tiene la app (la sugerencia "Tratamiento cada 2 días" y sus recordatorios), y la de Apple es qué contenido muestra (ninguno de salud). La decisión está anotada aquí y en el registro de iOS (§4).
2. **Correo de contacto.** Play muestra `angelo.rivas@mordobo.com`. La app ("Enviar comentarios"), la política, la página de soporte y App Store Connect usan `support@mordobo.com` (`SUPPORT_EMAIL`). Lo lógico es pasar Play a `support@mordobo.com` en cuanto ese buzón reciba correo (decisión del dueño).
3. **Seguridad de los datos.** "No se recopilan datos" solo es verdad mientras el entorno `production` de EAS no tenga `EXPO_PUBLIC_POSTHOG_KEY` ni `EXPO_PUBLIC_SENTRY_DSN`. El 19 de octubre de 2026 no tenía ninguna variable (`docs/RELEASE-IOS.md` §5). Antes de subir un build de Android con esas claves, hay que actualizar Seguridad de los datos (Datos de uso → Interacciones con la app, Fallos y diagnóstico, el ID de instalación de PostHog) y `docs/privacy.html`.

## Qué depende de qué (Google Play)

| Si cambia… | Cambiar en Play Console | Y además |
|---|---|---|
| El inicio de sesión (`signIn` deja de ser `none`, u opcional pasa a obligatorio) | Acceso a la app → instrucciones y credenciales de prueba (solo en Play Console, nunca aquí). Seguridad de los datos → los datos de la cuenta. Eliminación de la cuenta → la URL y la forma de borrarla desde la app. | La frase de la ficha "Todo vive en tu teléfono, sin cuenta ni registro" ([`LISTING.md`](LISTING.md), en `CLAIMS`) y la política |
| Los datos que salen del dispositivo (`analyticsAllowed('android')` con claves en EAS, un SDK o código de red nuevos) | Seguridad de los datos | `docs/privacy.html` y la frase de la ficha "Todo vive en tu teléfono" ([`LISTING.md`](LISTING.md)) |
| Los anuncios o un SDK de atribución | Anuncios, ID de publicidad, Seguridad de los datos | `docs/privacy.html` |
| La edad (una edad mínima en el código o un público nuevo) | Público objetivo y, si cambia el contenido, la clasificación IARC | `docs/privacy.html` → "Menores" |
| Contenido de salud o datos de Health Connect | Apps de salud y, con Health Connect, su declaración de permisos | El registro de iOS (§4 y §5) |
| Los permisos del manifiesto de Android (una dependencia nativa nueva, o `android.permissions` o `android.blockedPermissions` en `app.json`; `src/release/storeConfig.test.ts` falla hasta que su tabla dice quién declara cada uno y para qué) | Nada si el permiso es normal (como VIBRATE, [§2](#2-producción)) o si se quita uno (TR-162). Uno sensible o restringido (SMS, registro de llamadas, ubicación en segundo plano, alarmas exactas, servicio en primer plano…) pide su declaración en Contenido de la app, y Seguridad de los datos si lo que da sale del dispositivo. | §2 de este registro; `docs/privacy.html`, si cambia lo que la app lee del teléfono |
| Las compras (TR-96) | Productos dentro de la app, perfil de pagos (todavía no existe) y Seguridad de los datos → compras | La ficha |
| `SUPPORT_EMAIL` | Correo de contacto, si se alinea con iOS (conflicto 2) | — |
| `privacyPolicyUrl` | Política de privacidad | — |
| Las cifras de la ficha (5 activas y 12 semanas, en la descripción completa) o las pantallas | Ficha de Play Store: la descripción completa y las capturas | [`LISTING.md`](LISTING.md), cuyas cifras compara `src/release/playListing.test.ts` con el código (también las de los borradores de la 1.0.1: de 1 a 30 días y los atajos de fecha) |
| El icono (`brand/trace-icon.svg`) | Ficha de Play Store → Recursos gráficos → Icono de la aplicación: subir de nuevo `store/google-play/icon-512.png`, que `node scripts/export-icons.mjs` rehace, y el gráfico de funciones si lo lleva | El icono del lanzador llega con el AAB siguiente; `src/release/appIcons.test.ts` comprueba los dos |

## Pendiente de verificar

1. Todo lo marcado **(verificar)**: abrir Play Console y confirmarlo campo por campo.
2. Si hay alguna versión publicada después de 1.0.0 (versionCode 2).
3. La respuesta de "Acceso a la app".
4. La clasificación IARC resultante y los tramos de edad del público objetivo.
5. Que los textos de [`LISTING.md`](LISTING.md), copiados de la página pública el 27 de noviembre de 2026, son los de Play Console, y que no hay una ficha en inglés introducida (solo la traducción automática); el gráfico de funciones y las capturas, para copiarlos aquí.
6. La decisión sobre el correo de contacto (conflicto 2). La de la declaración de salud (conflicto 1) está tomada: se mantiene (27 de noviembre de 2026).
7. Lo de la 1.0.1 ([§4](#4-versión-101-por-introducir)): el AAB y sus notas, los permisos en el Explorador de app bundles, el icono de 512, el gráfico de funciones y las capturas, y, si el dueño los quiere, la ficha es-419 sin jerga y la ficha en inglés.

## Historial

| Fecha | Qué | versionCode |
|---|---|---|
| 2026-09-10 | Primer envío a revisión de producción, con las declaraciones de §3 | 2 |
| 2026-09-17 | Aprobado y publicado en producción | 2 |
| 2026-10-21 | Se crea este registro a partir de las notas del envío. No se ha leído nada de Play Console, por eso todo está en (verificar). | 2 |
| 2026-10-22 | El conflicto 1 se actualiza: App Store Connect ya tiene introducido "Health or wellness topics" = No (21 de octubre de 2026). Nada cambia en Play Console. | 2 |
| 2026-11-21 | Se anota en §2 el permiso VIBRATE que trae `expo-haptics` (TR-40) para la 1.0.1. Nada cambia en Play Console. | 2 |
| 2026-11-21 | Se anota en §2 que `expo-task-manager` (TR-151) llega en la 1.0.1 sin permisos nuevos. Nada cambia en Play Console. | 2 |
| 2026-11-27 | Decisión del dueño sobre el conflicto 1 (TR-81): la declaración de salud "Medication and Treatment Management" se mantiene tal como está, e iOS sigue con No y None. Nada cambia en Play Console ni en App Store Connect. | 2 |
| 2026-11-27 | Se copian a [`LISTING.md`](LISTING.md) el nombre, la descripción breve, la descripción completa y las notas de la versión tal como las muestra ese día la página pública de la ficha (TR-80): es-419 es el idioma predeterminado y el inglés es la traducción automática de Google Play. Su frase "Todo vive en tu teléfono, sin cuenta ni registro" entra en `CLAIMS`, y sus cifras (5 activas, 12 semanas) se comparan con el código. La página también lista "control vibration" entre los permisos de la 1.0.0 (§2). `LISTING.md` anota dos frases que la 1.0.0 no cumple del todo y dos cambios para la próxima edición de la ficha. Nada cambia en Play Console. | 2 |
| 2026-11-28 | Se anota en §2 que la 1.0.1 deja de declarar `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` y `SYSTEM_ALERT_WINDOW`, que la app no usa (TR-162, `android.blockedPermissions` en `app.json`). Nada cambia en Play Console: quitar permisos no pide declaración. | 2 |
| 2026-11-28 | Se prepara la 1.0.1 (TR-82, TR-80): §4 lista lo que hay que introducir con ella, todo `pendiente de introducir` o (verificar): el AAB y sus notas de la versión en es-419 y en-US ([`LISTING.md`](LISTING.md)), los permisos que dejan de salir (TR-162), el icono de 512 (TR-72), el gráfico de funciones y las capturas, y, si el dueño los quiere, un borrador de la ficha es-419 sin jerga y una ficha en inglés propia, también en `LISTING.md` y comprobados por `src/release/playListing.test.ts`. §1 gana la fila del icono. Nada cambia en Play Console todavía. | 2 |
| 2026-11-28 | Las notas de la versión 1.0.1 ([`LISTING.md`](LISTING.md), es-419 y en-US) dejan de poner entre los arreglos "la vibración sigue el ajuste de Android" / "haptics follow Android's setting": la 1.0.0 (versionCode 2) no vibraba, porque `expo-haptics` llega con la 1.0.1 (TR-40, §2), y vibrar con la respuesta táctil apagada solo pasó en código sin publicar (del 21 al 27 de noviembre de 2026). Las notas quedan en 447 y 453 caracteres. Nada cambia en Play Console: siguen pendientes de introducir (§4). | 2 |
| 2026-12-02 | El AAB 1.0.1 se sube a la prueba interna con `eas submit` (`track: internal`), para la QA en dispositivo, por decisión del dueño de ese día y con la CI del pull request en verde (TR-82). EAS lo compiló con el perfil `production` desde el commit `c5ea0f5`; no lleva claves de PostHog ni de Sentry. `eas submit` respondió que la entrega terminó bien; no se ha visto en Play Console. Nada va a producción ni a su revisión, y ninguna declaración cambia. | 3 |
| 2026-12-02 | Se añade el §5: lo que la versión 1.1 cambiará en Play Console cuando se prepare para salir (TR-12; en la rama local `feat/v1.1`, sin revisión en dispositivo). Apunta las líneas de la ficha que toca ("Sin rachas dramáticas, sin culpa" y "Gratis hasta 5 actividades activas."), las capturas que cambian, que no hay permisos nuevos, los eventos que se sumarían a Seguridad de los datos el día que haya claves, y la declaración de Apps de salud, que hay que revisar por el ánimo y el sueño. Nada cambia en Play Console. | 2 |
