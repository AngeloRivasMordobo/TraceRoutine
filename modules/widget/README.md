# modules/widget — the home-screen widget (TR-91)

The app's own native module for the widget, on both platforms, and what both draw. The rules are not here: the app
works everything out (`src/widget/model.ts`) and leaves a sheet; this code looks things up in it and draws.

## What crosses from the app (`TraceWidget`, `src/widget/native.ts`)

- `write(sheet)`: keeps the sheet (JSON, `WidgetSheet`) where the widget reads it and has every widget drawn again.
- `marks()`: the days marked on the widget that the app has not logged yet, oldest first, as JSON
  `[{ "activityId": "read", "date": "2026-12-18" }]`.
- `drop(count)`: forgets the first `count` marks of those `marks()` last returned, never one made since, whatever its
  place in the order, then has the widgets drawn again.
- `clear()`: forgets the sheet and the marks (Delete all data) and has the widgets drawn again.
- `onMark`: the event sent after each mark while the app's JavaScript listens.
- Android only: `canPin()` and `pin(size)` with `"week"` or `"month"` (`AppWidgetManager.requestPinAppWidget`).

Neither side writes the database. A mark waits here until `src/widget/service.ts` logs it and drops it.

## The sheet

```jsonc
{
  "v": 1,
  "lang": "es",
  "scheme": "dark",            // "dark", "light", or "auto": the phone's own
  "access": "open",            // "open": draw `days`. "locked" or "hidden": draw `preview` at 45 % with `texts.locked`
  "themes": { "dark": Theme, "light": Theme },
  "texts": { "empty": "…", "stale": "…", "locked": "…" },   // `locked` is "" where the app may not talk about Pro
  "days": [Day, …],            // today and the six days after, one a day, in order
  "preview": Day
}
```

`Theme`: `bg` (the ground), `text`, `muted` (fainter words), `ring` (today), `onHue` (the tick on a done check),
`inks` (for each hue key a row names, that hue's own colour: its check is drawn in it) and `hues` (for each hue key,
the look of each state letter). Every colour is `#rrggbbaa`.

`Look`: `f` fill and `l` line (alpha `00` means none), `w` the line's width in points; when present, `x: true` a dashed
line, `h` the colour of the lower half (the minimum), `k` the colour of a dash across the middle (a skipped day), `b`
the colour of two upright bars (a paused day), `r: true` a circle rather than a rounded square.

`Day`: `date`, `month` ("Diciembre"), `weekdays` (seven letters, Monday first), `weekToday` and `monthToday` (where
`date` is in a row's `week` and `month`), `due` (ids due that day with nothing logged), `left` (what to say by how many
of `due` are left: `left[0]` for none) and `rows`.

`Row`: `id`, `name`, `hue`, `week` (seven state letters, Monday to Sunday), `month` (one letter a day, from the 1st),
`mark` (what its check is called for a screen reader) and `moves` (true when its days depend on what is logged: it
counts from the last time, or it is a number of times a week).

State letters: `d` done, `m` minimum, `s` skipped, `p` to do today, `x` missed, `f` due on a day to come, `a` available
(a number of times a week), `b` available on a day to come, `z` paused, `-` not scheduled.

## Which day to draw

Take the day of `days` whose `date` is today's (the phone's own calendar day, as `yyyy-MM-dd`). Before the first one
(a clock set back), take the first. After the last one, take the last and say `texts.stale` where the size has a line
for it. With no sheet at all, or no rows, draw `texts.empty` (with no sheet: nothing but the ground).

Then put the marks on it, as `marked()` in `src/widget/model.ts` does, which the tests pin: for each mark whose `date`
is the `date` of the day at index `at`, with the day drawn at index `i` and `at <= i`, the row with that id shows `d`
at `weekToday - (i - at)` in `week` and at `monthToday - (i - at)` in `month`, where that place exists; and when
`at == i` its id leaves `due`. A mark for a day that is not in `days` changes nothing.

**A row that waits for the app.** The sheet's later days were worked out as if nothing more was logged. For most rows
a day marked on the widget changes nothing after it. For a row with `moves` it does, and only the app can work out
what: every 2 days counting from the last time, marked on Monday, is not due on Tuesday, though Tuesday's sheet says
so. So while a row with `moves` has a mark on a day before the day drawn (`at < i`), on the day drawn:

- every cell after the earliest such mark's place is `-`, in `week` and in `month` (all of them when that place is
  before the week or the month starts), and only then are the marks drawn as above, so a marked day stays `d`;
- its id leaves `due`: its check is the look of `-` and takes no tap, and it is not counted in what is left;
- the day *waits*: the medium size says `texts.stale` where it says how many are left.

The other rows are as they were, and take their taps. Without this rule a day could be marked that was not due.

## What is drawn

Both sizes: the ground `bg`, 14 points of padding, at most five rows. A tap anywhere that is not a check opens Today
(`traceroutine://today`), or Settings (`traceroutine://settings`), where Pro is, while `access` is `locked`.

A day's cell, of side `s`: a rounded square of radius `max(1.5, 0.3 × s)` (a circle with `r`), filled `f`, with a line
`l` drawn inside it, `w` wide but never more than a fifth of `s` (the month's cells are small); the lower half filled `h`; a dash `k` half as wide as the cell across its middle,
1 point thick; two bars `b` half as tall as the cell, a fifth of it apart, 1 point thick. Today's cell carries a ring
`ring` at the cell's own frame, 1.5 points wide (1 point in the month, whose cells are small), and the cell itself is
drawn inside it, smaller by the ring's width and half a point on each side: a ring drawn over the cell's own line would
make a day with only a line (the outlined style's minimum) look like a day with nothing.

- **Week (small).** The seven letters of `weekdays` above their columns, 9 points, `muted`, today's in `text`. Under
  them a row of seven cells for each row of the day, 16 points a side at most, 3 apart, rows 4 apart. No names.
- **Month (medium).** A first line with `month` on the left (12 points, semibold, `text`) and on the right
  `left[due left]`, or `texts.stale` once the sheet has run out or while a row waits (11 points, `muted`). Under it a row for each row of the day: its check
  (16 points), its name (11 points, `text`, one line, cut at about 68 points) and its month, one cell a day, as large as
  fits the width left with 1 point between them.
- **A row's check** is today's state in a circle, in the row's hue (`inks[hue]`, never a look's fill: the outlined
  style fills nothing): `p` or `a` a ring of the hue 1.5 points wide; `d` the hue filled, with a tick in `onHue`; `m`
  the ring with its lower half filled; `s` the look of `s`, as a circle; anything else the look of `-`, as a circle. It takes a tap only while its row's id is in `due`, and never on a sheet that has
  run out (its last day is no longer today): the tap adds a mark for the day drawn, draws the widget again at once,
  and tells the app (`onMark`).
- **Without Pro** (`access` is not `open`): `preview` at 45 %, no check takes a tap, and `texts.locked` in `text` at
  full strength at the bottom when it has words.

## On iOS only

- **One colour** (a tinted or clear Home Screen, the Lock Screen: `widgetRenderingMode` is not `fullColor`): the system
  keeps only how strong each colour is. A `d` cell is filled at full strength whatever its look's fill; a look with a
  dash or bars is not filled, or its grey would be the same solid square, and takes a line at 55 % when it has none;
  the tick of a done check is cut out of its circle. The cells and the checks are the part the person's tint colours.
- **No ground** (StandBy: `showsWidgetContainerBackground` is false): the dark theme, whatever `scheme` says.
- The timeline has an entry now and one at the start of each of the next seven days, each worked out from its own
  date: where a day's midnight does not exist, its entry is at the first moment that does.
