package app.traceroutine.widget

import java.util.Calendar
import java.util.Locale

/*
 * What the widget works out for itself (TR-91), with no Android in it, so it is tested on the computer
 * (src/test/.../SheetTest.kt): which of the sheet's days to draw, the marks put on it and which of them the app has
 * taken, a colour read, and the clock. Every other rule is the app's, which leaves its answers in the sheet
 * (src/widget/model.ts, ../README.md).
 */

/** A day marked as done on the widget, waiting for the app to log it. */
internal data class Mark(val activityId: String, val date: String)

/**
 * The marks that wait for the app, oldest first, and those it was last given (`marks()`), which are the only ones a
 * `drop` forgets: a day marked between the two stays, whatever its place.
 */
internal class Marks {
  private val waiting = mutableListOf<Mark>()
  private var given = emptyList<Mark>()

  fun all(): List<Mark> = waiting.toList()

  /** As a file held them. */
  fun reset(marks: List<Mark>) {
    waiting.clear()
    waiting += marks.distinct()
    given = emptyList()
  }

  /** A day marked. One already waiting is not added twice: a second tap can land before the widget is drawn again. */
  fun add(mark: Mark) {
    if (mark !in waiting) waiting += mark
  }

  /** What the app is given to log. */
  fun give(): List<Mark> = all().also { given = it }

  /** The app has logged the first `count` of those it was last given. */
  fun drop(count: Int) {
    val logged = given.take(count.coerceAtLeast(0))
    waiting.removeAll(logged)
    given = given.drop(logged.size)
  }
}

/**
 * An activity's row: its week from Monday and its month from the 1st, a state letter a day. `moves` when its days
 * depend on what is logged (it counts from the last time, or it is a number of times a week).
 */
internal data class Row(val id: String, val name: String, val hue: String, val week: String, val month: String, val mark: String, val moves: Boolean)

/** One day as the widget shows it. */
internal data class Day(
  val date: String,
  val month: String,
  val weekdays: List<String>,
  /** Where `date` is in a row's `week` and in its `month`. */
  val weekToday: Int,
  val monthToday: Int,
  /** The activities due that day with nothing logged: a check takes a tap while its row is one of them. */
  val due: List<String>,
  /** What to say by how many of `due` are left. */
  val left: List<String>,
  val rows: List<Row>,
)

/**
 * How a day in one state is drawn (`WidgetLook` in src/widget/model.ts). A colour is 0 for none: `fill`, `line` (of
 * `width` points, `dashed` or not), `half` (the minimum's lower half), `dash` (across a skipped day), `bars` (a paused
 * day's two); `round` for a circle rather than a rounded square.
 */
internal class Look(val fill: Int, val line: Int, val width: Float, val dashed: Boolean, val half: Int, val dash: Int, val bars: Int, val round: Boolean)

/** A theme's colours: the ground, the words, the fainter words, today's ring, the tick on a done check, each hue's own colour and its looks by state letter. */
internal class Theme(val bg: Int, val text: Int, val muted: Int, val ring: Int, val onHue: Int, val inks: Map<String, Int>, val hues: Map<String, Map<Char, Look>>)

/** The sheet the app leaves (`WidgetSheet` in src/widget/model.ts), read. */
internal class Sheet(
  /** "dark", "light", or "auto": the phone's own. */
  val scheme: String,
  /** "open": the days are drawn. "locked" (Pro is what is missing) or "hidden": the preview is, fainter. */
  val access: String,
  val dark: Theme,
  val light: Theme,
  val empty: String,
  val stale: String,
  val locked: String,
  val days: List<Day>,
  val preview: Day?,
) {
  val open get() = access == "open"
}

/** Where the day to draw is in the sheet's days, and whether the last of them is behind. */
internal data class Picked(val index: Int, val stale: Boolean)

/**
 * The day to draw on `today`, out of `dates` (the sheet's days: in order, one a day, as yyyy-MM-dd, which sort as the
 * days do): today's; before the first one (a clock set back), the first; after the last one, the last, stale. Null
 * with no days.
 */
internal fun pick(dates: List<String>, today: String): Picked? {
  if (dates.isEmpty()) return null
  if (today > dates.last()) return Picked(dates.lastIndex, true)
  return Picked(dates.indexOfFirst { it >= today }, false)
}

/** A day with the marks on it. `waits` when one of its rows waits for the app: the month then says so where it says how many are left. */
internal data class Marked(val day: Day, val waits: Boolean)

/**
 * The day at `i` with the marks the app has not logged yet drawn on it, as `marked()` in src/widget/model.ts does,
 * which its tests pin: a marked day is done in the week and in the month of every day from the mark's on, and is no
 * longer due on its own day. The days are one a day, so a mark made `back` days before the day drawn is `back` places
 * before today in its week and its month; a place outside them (last week, last month) is not drawn.
 *
 * A row that `moves` waits for the app once it has a mark on a day before the day drawn: the sheet's later days were
 * worked out as if that day was not done, and only the app knows what comes after it. Every cell after the earliest
 * such mark is `-` (all of them when it was before the week or the month began), the marked days are still done, and
 * the row is not due, so its check takes no tap. Without it a day could be marked that was not due.
 */
internal fun marked(days: List<Day>, i: Int, marks: List<Mark>): Marked {
  val day = days[i]
  // Each mark as its activity and how many days before the day drawn it was made. Those of a day the sheet does not hold, or of a later day, are left out.
  val made = marks.mapNotNull { mark ->
    val at = days.indexOfFirst { it.date == mark.date }
    if (at < 0 || at > i) null else mark.activityId to i - at
  }
  var due = day.due.filter { id -> made.none { it.first == id && it.second == 0 } }
  var waits = false
  val rows = day.rows.map { row ->
    val mine = made.filter { it.first == row.id }.map { it.second }
    if (mine.isEmpty()) return@map row
    val earliest = mine.maxOf { it }
    val waiting = row.moves && earliest > 0
    fun draw(cells: String, today: Int): String {
      val letters = cells.toCharArray()
      if (waiting) for (at in maxOf(0, today - earliest + 1) until letters.size) letters[at] = '-'
      for (back in mine) if (today - back in letters.indices) letters[today - back] = 'd'
      return String(letters)
    }
    if (waiting) {
      waits = true
      due = due.filter { it != row.id }
    }
    row.copy(week = draw(row.week, day.weekToday), month = draw(row.month, day.monthToday))
  }
  return Marked(day.copy(due = due, rows = rows), waits)
}

/** "#rrggbbaa", as the sheet writes every colour, as the number Android draws with (alpha first). Anything else draws nothing. */
internal fun argb(colour: String): Int {
  if (colour.length != 9 || colour[0] != '#' || !colour.drop(1).all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }) return 0
  val rgba = colour.substring(1).toLong(16)
  return (((rgba and 0xff) shl 24) or (rgba shr 8)).toInt()
}

/** A colour at `strength` of its own: the preview someone without Pro sees is drawn at 45 %. */
internal fun faded(colour: Int, strength: Float): Int {
  val alpha = ((colour ushr 24) * strength + 0.5f).toInt().coerceIn(0, 255)
  return (alpha shl 24) or (colour and 0xffffff)
}

/** The calendar day `at` falls on where the phone is, as the sheet writes its dates. */
internal fun dayKey(at: Calendar): String =
  String.format(Locale.US, "%04d-%02d-%02d", at.get(Calendar.YEAR), at.get(Calendar.MONTH) + 1, at.get(Calendar.DAY_OF_MONTH))

/**
 * A few seconds into the day after `now`'s, in milliseconds: when the widgets are drawn again. Built from the next
 * day's date, never 24 hours on: a day the clocks change is 23 or 25 hours long, and where they change at midnight
 * itself (America/Santiago) the calendar gives the first minute that exists.
 */
internal fun afterMidnight(now: Calendar): Long {
  val next = now.clone() as Calendar
  next.add(Calendar.DAY_OF_MONTH, 1)
  next.set(Calendar.HOUR_OF_DAY, 0)
  next.set(Calendar.MINUTE, 0)
  next.set(Calendar.SECOND, 5)
  next.set(Calendar.MILLISECOND, 0)
  return next.timeInMillis
}
