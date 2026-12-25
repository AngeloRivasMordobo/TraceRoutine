package app.traceroutine.widget

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What the widget works out for itself (TR-91, Sheet.kt), on the days of src/widget/model.test.ts, which pins the
 * same answers for `marked()` in TypeScript: activities nobody logs, from Friday 18 December 2026, whose week runs
 * from Monday 14. Run with `./gradlew :widget:testDebugUnitTest` in a prebuilt `android/`.
 */
class SheetTest {
  private val dates = listOf("2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24")

  /**
   * A day of the sheet, `at` days after the Friday: each activity missed up to the day before, to do that day, to come
   * after it. Those of `moving` are rows whose days move with what is logged.
   */
  private fun day(at: Int, ids: List<String> = listOf("read", "gym"), moving: Set<String> = emptySet()): Day {
    val weekToday = (4 + at) % 7
    val week = "x".repeat(weekToday) + "p" + "f".repeat(6 - weekToday)
    val month = "x".repeat(17 + at) + "p" + "f".repeat(13 - at)
    val rows = ids.map { Row(it, "$it!", "sky", week, month, "$it!: mark as done", it in moving) }
    return Day(dates[at], "December", listOf("M", "T", "W", "T", "F", "S", "S"), weekToday, 17 + at, ids, listOf("Done for today", "1 due today", "2 due today", "3 due today"), rows)
  }

  private val days = dates.indices.map { day(it) }
  private val friday = Mark("read", "2026-12-18")

  /** As in "a row whose days move with what is logged" of model.test.ts: `walk` counts from the last time, `gym` is a number of times a week. */
  private val moving = dates.indices.map { day(it, listOf("read", "walk", "gym"), setOf("walk", "gym")) }
  private val walked = Mark("walk", "2026-12-18")

  private fun Day.row(id: String) = rows.first { it.id == id }

  @Test
  fun picksTodaysDay() {
    assertEquals(Picked(0, false), pick(dates, "2026-12-18"))
    assertEquals(Picked(3, false), pick(dates, "2026-12-21"))
    assertEquals(Picked(6, false), pick(dates, "2026-12-24"))
  }

  @Test
  fun picksTheFirstDayBeforeIt_aClockSetBack() {
    assertEquals(Picked(0, false), pick(dates, "2026-12-17"))
    assertEquals(Picked(0, false), pick(dates, "2025-12-31"))
  }

  @Test
  fun picksTheLastDayAfterIt_andSaysTheSheetHasRunOut() {
    assertEquals(Picked(6, true), pick(dates, "2026-12-25"))
    assertEquals(Picked(6, true), pick(dates, "2027-01-01"))
    assertNull(pick(emptyList(), "2026-12-18"))
  }

  @Test
  fun aMarkedDayIsDoneThatDay_andNoLongerDue() {
    assertEquals("xxxxpff", days[0].rows[0].week)
    val (day, waits) = marked(days, 0, listOf(friday))
    assertFalse(waits)
    assertEquals("xxxxdff", day.rows[0].week)
    assertEquals('d', day.rows[0].month[17])
    assertEquals(days[0].rows[1], day.rows[1])
    assertEquals(listOf("gym"), day.due)
    assertEquals("1 due today", day.left[day.due.size])
  }

  @Test
  fun itStaysDoneOnTheDaysAfter_whereTheSheetAloneCallsItMissed() {
    assertEquals("xxxxxpf", days[1].rows[0].week)
    val next = marked(days, 1, listOf(friday)).day
    assertEquals("xxxxdpf", next.rows[0].week)
    assertEquals("dp", next.rows[0].month.substring(17, 19))
    assertEquals(listOf("read", "gym"), next.due) // the next day is its own
    val monday = marked(days, 3, listOf(friday)).day
    assertEquals("pffffff", monday.rows[0].week) // last week's Friday is not in this week
    assertEquals("dxxp", monday.rows[0].month.substring(17, 21))
  }

  @Test
  fun nothingChangesForADayTheSheetDoesNotHold_aLaterDay_orAnActivityItDoesNotDraw() {
    val asItIs = Marked(days[0], false)
    assertEquals(asItIs, marked(days, 0, listOf(Mark("read", "2026-12-01"))))
    assertEquals(asItIs, marked(days, 0, listOf(Mark("read", "2026-12-19"))))
    assertEquals(asItIs, marked(days, 0, listOf(Mark("other", "2026-12-18"))))
  }

  @Test
  fun theMonthIsLeftAloneWhenTheMarkedDayWasInTheMonthBefore() {
    val newYear = marked(newYear(moves = false), 1, listOf(Mark("read", "2026-12-31"))).day
    assertEquals("xxxdpff", newYear.rows[0].week)
    assertEquals("p" + "f".repeat(30), newYear.rows[0].month)
  }

  /** Thursday 31 December and Friday 1 January, with one activity. */
  private fun newYear(moves: Boolean): List<Day> {
    val row = Row("read", "read!", "sky", "xxxxpff", "p" + "f".repeat(30), "", moves)
    return listOf(
      Day("2026-12-31", "December", emptyList(), 3, 30, listOf("read"), emptyList(), listOf(row.copy(week = "xxxpfff", month = "x".repeat(30) + "p"))),
      Day("2027-01-01", "January", emptyList(), 4, 0, listOf("read"), emptyList(), listOf(row)),
    )
  }

  @Test
  fun aRowWhoseDaysMoveIsDoneOnTheDayItIsMarked_likeAnyOther_withNothingWaiting() {
    val (day, waits) = marked(moving, 0, listOf(walked))
    assertEquals("xxxxdff", day.row("walk").week)
    assertEquals(listOf("read", "gym"), day.due)
    assertFalse(waits)
  }

  @Test
  fun itWaitsForTheAppFromTheNextDayOn_nothingAfterTheMarkedDay_notDue_andTheDaySaysSo() {
    val (next, waits) = marked(moving, 1, listOf(walked))
    assertEquals("xxxxd--", next.row("walk").week)
    assertEquals("x".repeat(17) + "d" + "-".repeat(13), next.row("walk").month)
    assertEquals(listOf("read", "gym"), next.due)
    assertEquals("2 due today", next.left[next.due.size])
    assertTrue(waits)
    // The rows it was not marked on are as the sheet says, and keep their taps.
    assertEquals(moving[1].row("read"), next.row("read"))
    assertEquals(moving[1].row("gym"), next.row("gym"))
  }

  @Test
  fun itHasNothingToShowOfAWeekOrAMonthThatStartsAfterTheMarkedDay() {
    val monday = marked(moving, 3, listOf(walked)).day
    assertEquals("-------", monday.row("walk").week)
    assertEquals("d" + "-".repeat(13), monday.row("walk").month.substring(17))
    // Thursday the 31st is in Friday's week, and in no day of January.
    val newYear = marked(newYear(moves = true), 1, listOf(Mark("read", "2026-12-31"))).day
    assertEquals("xxxd---", newYear.rows[0].week)
    assertEquals("-".repeat(31), newYear.rows[0].month)
  }

  @Test
  fun itIsTheSameWhateverOrderItsMarksComeIn_andKeepsEveryMarkedDayDone() {
    val two = listOf(walked, Mark("walk", "2026-12-19"))
    val sunday = marked(moving, 2, two)
    assertEquals(sunday, marked(moving, 2, two.reversed()))
    assertEquals("xxxxdd-", sunday.day.row("walk").week)
    assertEquals(listOf("read", "gym"), sunday.day.due)
    assertTrue(sunday.waits)
  }

  @Test
  fun aNumberOfTimesAWeekWaitsToo() {
    val (next, waits) = marked(moving, 1, listOf(Mark("gym", "2026-12-18")))
    assertEquals("xxxxd--", next.row("gym").week)
    assertEquals(listOf("read", "walk"), next.due)
    assertTrue(waits)
  }

  @Test
  fun aRowThatFollowsTheCalendarNeverWaits_howeverManyDaysItWasMarkedOn() {
    val (day, waits) = marked(moving, 3, (0..2).map { Mark("read", dates[it]) })
    assertEquals("dddp", day.row("read").month.substring(17, 21))
    assertTrue("read" in day.due)
    assertFalse(waits)
  }

  @Test
  fun dropForgetsTheMarksTheAppWasLastGiven_andNeverOneMadeSince() {
    val a = Mark("read", "2026-12-18")
    val b = Mark("gym", "2026-12-18")
    val c = Mark("read", "2026-12-19")
    val marks = Marks()
    marks.add(a)
    marks.add(a) // a second tap before the widget is drawn again
    assertEquals(listOf(a), marks.give())
    marks.add(b) // marked while the app logs the first
    marks.drop(1)
    assertEquals(listOf(b), marks.all())
    // A count larger than what was given takes nothing more, and one below zero nothing at all.
    marks.add(c)
    marks.drop(5)
    marks.drop(-1)
    assertEquals(listOf(b, c), marks.all())
    // The first of those given, in two goes.
    assertEquals(listOf(b, c), marks.give())
    marks.drop(1)
    assertEquals(listOf(c), marks.all())
    marks.drop(1)
    assertEquals(emptyList<Mark>(), marks.all())
    // Everything deleted between the two: a mark made after it is not one the app was given.
    marks.add(a)
    marks.give()
    marks.reset(emptyList())
    marks.add(b)
    marks.drop(1)
    assertEquals(listOf(b), marks.all())
    // As a file held them, with nothing given yet.
    marks.reset(listOf(a, a, c))
    assertEquals(listOf(a, c), marks.all())
    marks.drop(2)
    assertEquals(listOf(a, c), marks.all())
  }

  @Test
  fun readsTheSheetsColours() {
    assertEquals(0xff9184d9.toInt(), argb("#9184d9ff"))
    assertEquals(0x2482a7e6, argb("#82a7e624"))
    assertEquals(0x00161826, argb("#16182600"))
    assertEquals(0xff9184d9.toInt(), argb("#9184D9FF"))
    for (other in listOf("", "#9184d9", "9184d9ff0", "#9184d9fg", "#-184d9ff", "transparent")) assertEquals(other, 0, argb(other))
    // The preview's 45 %.
    assertEquals(0x739184d9, faded(0xff9184d9.toInt(), 0.45f))
    assertEquals(0xff9184d9.toInt(), faded(0xff9184d9.toInt(), 1f))
  }

  @Test
  fun namesTheDayWhereThePhoneIs_andTheNextMidnight() {
    val at = { zone: String, y: Int, m: Int, d: Int, h: Int, min: Int -> GregorianCalendar(TimeZone.getTimeZone(zone)).apply { clear(); set(y, m - 1, d, h, min) } }
    val madrid = "Europe/Madrid"
    assertEquals("2026-12-18", dayKey(at(madrid, 2026, 12, 18, 23, 59)))
    assertEquals("2027-01-01", dayKey(at(madrid, 2027, 1, 1, 0, 0)))
    assertEquals(at(madrid, 2026, 12, 19, 0, 0).timeInMillis + 5000, afterMidnight(at(madrid, 2026, 12, 18, 9, 30)))
    assertEquals(at(madrid, 2027, 1, 1, 0, 0).timeInMillis + 5000, afterMidnight(at(madrid, 2026, 12, 31, 23, 59)))
    // The day the clocks go back is 25 hours long, and the day they go forward 23: the next midnight is the next day's.
    assertEquals(at(madrid, 2026, 10, 26, 0, 0).timeInMillis + 5000, afterMidnight(at(madrid, 2026, 10, 25, 0, 30)))
    assertEquals(at(madrid, 2026, 3, 30, 0, 0).timeInMillis + 5000, afterMidnight(at(madrid, 2026, 3, 29, 0, 30)))
    // Santiago's clocks go forward at midnight itself: that day starts at 01:00, and so does the alarm.
    val santiago = "America/Santiago"
    val first = GregorianCalendar(TimeZone.getTimeZone(santiago)).apply { timeInMillis = afterMidnight(at(santiago, 2026, 9, 5, 12, 0)) }
    assertEquals("2026-09-06", dayKey(first))
    assertEquals(1, first.get(Calendar.HOUR_OF_DAY))
  }
}
