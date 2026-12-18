# Glossary (TR-74)

The same state words everywhere: Today, the grid, the legend, the sheets, notifications and stores.

| Key | Español | English | Meaning |
|---|---|---|---|
| `done` | hecha | done | Completed as planned. Counts as a hit. |
| `min` | mínima | minimum | The minimum version was done on a bad day. Counts as a hit; drawn as a half cell. |
| `skip` | omitida | skipped | Consciously skipped, optional reason. Counts as a miss. For "since last time" rules it does not restart the interval; for wait-mode cycles it advances the step. Drawn grey, with a dash across it (TR-123). |
| `pending` | pendiente | pending | Due today, no log yet. Never counts against you. |
| `missed` | no hecha | not done | Was due in the past, no log. Counts as a miss. Drawn as a neutral outline, firmer than an off day's, no red. |
| `future` | toca | due | Will be due on a future day (projected for relative rules). |
| `flex` | disponible | available | Flexible rule ("3 times a week"): the day is available, not required. |
| `paused` | en pausa | paused | Inside a pause: a trip, an illness, a break (TR-167). Not due, not reminded of, and counted neither for nor against. Drawn as two upright bars on an off day's hairline. |
| `none` | no toca | off day | Not due. A faint hairline, well under a missed day's outline. Off days never hurt you. |

The drawings above are the default cell style's, "Filled". Settings → Appearance offers two more (TR-98), and the words stay the same in all three: "Dots" draws each state as a circle, and "Outlined" draws a done day as a firm outline over a wash of its colour, the minimum as a dashed outline, and a skipped day as a neutral outline with its dash. `cellLook` in `src/ui/tokens.ts` draws the three.

Rules for copy: verbs match from start to finish ("Create activity" → "Activity created"); never "anchored" or "relative" on screen (say "follows the calendar" / "counts from the last time"); when the user misses, say when the next one is due, never "streak lost".
