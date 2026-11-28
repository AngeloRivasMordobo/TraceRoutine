# TraceRoutine · Registro de Google Play Console (Android)

Este archivo dice qué hay declarado en Google Play Console para TraceRoutine, sección por sección, con la fecha y el versionCode de cada cosa. Es el equivalente de [`../app-store/APP-STORE-CONNECT.md`](../app-store/APP-STORE-CONNECT.md) para Android. Las columnas "Si cambia: Google Play" de ese registro apuntan aquí.

- **Versión publicada**: 1.0.0 (versionCode 2), en producción desde el **17 de septiembre de 2026** (verificar en Play Console → Producción que no se ha publicado otra después).
- **Estado del registro a 21 de octubre de 2026: reconstruido de las notas del envío** (10 de septiembre de 2026) y de la aprobación (17 de septiembre de 2026), **no** leído de Play Console. Por eso cada valor lleva **(verificar)**. Al confirmarlo en Play Console se quita `(verificar)`, se anota la fecha y se añade una línea al [historial](#historial).
- **Al cambiar algo en Play Console**, el mismo día: el valor exacto, la fecha, el versionCode y una línea en el historial.
- **La app de Android no es la de iOS**: `showsPro('android')` y `analyticsAllowed('android')` son `true`. Tiene la tarjeta Pro ("Avísame cuando esté listo", sin compras) y puede enviar datos a PostHog y Sentry si el build lleva sus claves. Las respuestas de Play nunca se copian de las de iOS.
- **El repositorio es público**: aquí no van los IDs de la cuenta de desarrollador ni de la app en Play Console, los correos de acceso a Play Console, la clave de la cuenta de servicio de EAS Submit ni teléfonos.

Estados: `declarado AAAA-MM-DD` · `publicado AAAA-MM-DD` · **(verificar)**: todavía sin confirmar en Play Console.

---

## 1. Ficha de Play Store y configuración de la tienda

| Campo | Valor | Estado |
|---|---|---|
| Paquete | `app.traceroutine` (`app.json` → `android.package`) | publicado 2026-09-17 |
| Categoría | Aplicación → Productividad | declarado 2026-09-10 (verificar) |
| Correo de contacto (público en la ficha) | `angelo.rivas@mordobo.com` | declarado 2026-09-10 (verificar). **No es el de iOS** ([conflicto 2](#conflictos-con-ios)). |
| URL de la política de privacidad | `https://angelorivasmordobo.github.io/TraceRoutine/privacy.html` | declarado 2026-09-10 (verificar) |
| Nombre, descripción breve y descripción completa | En [`LISTING.md`](LISTING.md), copiados de la página pública de la ficha el 27 de noviembre de 2026 (TR-80). Solo hay ficha en es-419, el idioma predeterminado: el inglés que muestra Play es su traducción automática. La frase "Todo vive en tu teléfono, sin cuenta ni registro" está en `CLAIMS`, y las cifras de la descripción se comparan con el código (`src/release/playListing.test.ts`). | publicado 2026-09-17 (verificar en Play Console que son los mismos textos) |
| Gráfico de funciones y capturas | No están en el repo | (verificar) |
| Notas de la versión | En es-419, sin traducción; el texto está en [`LISTING.md`](LISTING.md) | declarado 2026-09-10 |

## 2. Producción

| Campo | Valor | Estado |
|---|---|---|
| Versión | 1.0.0 (versionCode 2), el mismo AAB que la prueba interna | publicado 2026-09-17 |
| Países o regiones | Todos (176 más el resto del mundo) | declarado 2026-09-10 (verificar) |
| Precio | Gratis, sin productos dentro de la app | (verificar) |
| Publicación gestionada | Desactivada: lo que se aprueba se publica solo | (verificar) |

**Próximo build (1.0.1, todavía sin subir): el permiso VIBRATE.** TR-40 añade `expo-haptics` (la vibración ligera al marcar una actividad como hecha o la mínima en Hoy), y su manifiesto declara `android.permission.VIBRATE`. Es un permiso normal: Android lo concede al instalar, sin aviso, y Play Console no pide declararlo (solo los sensibles o restringidos tienen formulario en Contenido de la app). La plantilla de Android de Expo ya lo incluye y `app.json` no tiene `android.permissions`, así que el AAB 1.0.0 (versionCode 2) probablemente ya lo declaraba (verificar en Play Console → Explorador de app bundles → la versión → Permisos). La página pública de la ficha lo confirma: el 27 de noviembre de 2026 lista "control vibration" entre los permisos de la 1.0.0, junto a los de almacenamiento y "draw over other apps" que añade la misma plantilla ([`LISTING.md`](LISTING.md)). Seguridad de los datos no cambia: vibrar no recopila ni envía nada. En App Store Connect tampoco cambia nada: iOS no pide permiso para la vibración.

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
| Las cifras de la ficha (5 activas y 12 semanas, en la descripción completa) o las pantallas | Ficha de Play Store: la descripción completa y las capturas | [`LISTING.md`](LISTING.md), cuyas cifras compara `src/release/playListing.test.ts` con el código |

## Pendiente de verificar

1. Todo lo marcado **(verificar)**: abrir Play Console y confirmarlo campo por campo.
2. Si hay alguna versión publicada después de 1.0.0 (versionCode 2).
3. La respuesta de "Acceso a la app".
4. La clasificación IARC resultante y los tramos de edad del público objetivo.
5. Que los textos de [`LISTING.md`](LISTING.md), copiados de la página pública el 27 de noviembre de 2026, son los de Play Console, y que no hay una ficha en inglés introducida (solo la traducción automática); el gráfico de funciones y las capturas, para copiarlos aquí.
6. La decisión sobre el correo de contacto (conflicto 2). La de la declaración de salud (conflicto 1) está tomada: se mantiene (27 de noviembre de 2026).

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
