package app.traceroutine.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.util.GregorianCalendar
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The widget's two sizes: who draws each, in which layout, and how large to take it when the home screen does not say (points). */
internal enum class Size(val provider: Class<out AppWidgetProvider>, val layout: Int, val width: Float, val height: Float) {
  WEEK(WeekWidget::class.java, R.layout.widget_week, 158f, 158f),
  MONTH(MonthWidget::class.java, R.layout.widget_month, 338f, 158f),
}

/**
 * The theme a widget is drawn in. Where the app follows the phone's own and Android can be handed both (12 on), the
 * two: the home screen then takes the one for the phone's day or night by itself, when it changes, with nothing drawn
 * again. Before Android 12 it is the phone's own at the time of the draw.
 */
private class Themes(val day: Theme, val night: Theme?)

/**
 * What the widgets show now: the day, with its marks on it, and how. `stale` when the sheet has run out, its last day
 * being behind; `waits` when a row of the day waits for the app after a day marked on the widget (Sheet.kt).
 */
private class Shown(val sheet: Sheet, val themes: Themes, val day: Day?, val stale: Boolean = false, val waits: Boolean = false) {
  /** Without Pro the day is the sheet's preview, at 45 %. */
  val strength = if (sheet.open) 1f else 0.45f

  /** No check takes a tap on the preview, nor on a sheet that has run out: the day drawn is then not today. */
  val marks = sheet.open && !stale

  /** How many are left today, in the sheet's words; to open the app, once the sheet has run out or while a row waits for it. */
  fun left(day: Day) = if (stale || waits) sheet.stale else day.left.getOrElse(day.due.size) { "" }
}

/** Draws the widgets (TR-91) as ../README.md says, from the sheet and the marks WidgetStore keeps. */
internal object Widgets {
  /** How many activities a widget draws. */
  private const val ROWS = 5

  /** The padding round a widget, a check, the name beside it and the gap on each side of the name (points). */
  private const val PAD = 14f
  private const val CHECK = 16f
  private const val NAME = 68f
  private const val GAP = 6f

  /** How far the phone's text size scales the words: they stand in boxes of a fixed size, as Month's do in the app. */
  private const val TEXT_SCALE = 1.3f

  const val MARK = "app.traceroutine.widget.MARK"
  private const val NEW_DAY = "app.traceroutine.widget.NEW_DAY"

  /** Android 12 on takes no shorter window for an alarm that is not exact, and asks no permission for one. */
  private const val ALARM_WINDOW = 10 * 60 * 1000L

  private val letters = intArrayOf(R.id.widget_letter_0, R.id.widget_letter_1, R.id.widget_letter_2, R.id.widget_letter_3, R.id.widget_letter_4, R.id.widget_letter_5, R.id.widget_letter_6)
  private val worker = Executors.newSingleThreadExecutor()
  private var previewed = false

  /** Off the caller's thread: the app's JavaScript does not wait for the pictures. */
  fun redrawSoon(context: Context) {
    val app = context.applicationContext
    worker.execute { redraw(app) }
  }

  /**
   * Draws every widget on the home screen again, from what WidgetStore holds now, and sets the one alarm that draws
   * them again just after midnight: not exact, and not one that wakes the phone, so it needs no permission. With no
   * widget left there is no alarm.
   */
  @Synchronized
  fun redraw(context: Context) {
    val app = context.applicationContext
    val manager = AppWidgetManager.getInstance(app)
    val shown = shown(app)
    var any = false
    for (size in Size.values()) {
      for (id in manager.getAppWidgetIds(ComponentName(app, size.provider))) {
        any = true
        val options = manager.getAppWidgetOptions(id)
        // The home screen keeps both and shows the one for the way it is turned.
        manager.updateAppWidget(id, RemoteViews(views(app, size, shown, options, landscape = true), views(app, size, shown, options, landscape = false)))
      }
    }
    val alarms = app.getSystemService(AlarmManager::class.java) ?: return
    val newDay = PendingIntent.getBroadcast(app, 0, Intent(app, ClockReceiver::class.java).setAction(NEW_DAY), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    if (any) alarms.setWindow(AlarmManager.RTC, afterMidnight(GregorianCalendar()), ALARM_WINDOW, newDay) else alarms.cancel(newDay)
    if (!previewed) preview(app)
  }

  fun canPin(context: Context): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported

  /** Asks the home screen for the widget of that size ("week" or "month"); the home screen puts its own question. False when it cannot be asked. */
  fun pin(context: Context, size: String): Boolean {
    val wanted = when (size) {
      "week" -> Size.WEEK
      "month" -> Size.MONTH
      else -> return false
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !canPin(context)) return false
    preview(context.applicationContext)
    return AppWidgetManager.getInstance(context).requestPinAppWidget(ComponentName(context, wanted.provider), null, null)
  }

  /**
   * Android 15 on: what the home screen shows of each size where it lists the widgets and where it asks before adding
   * one, which is the widget as it would be drawn now. Android takes only a few an hour, so it is given once in each
   * run of the app and before each question. Earlier versions show the app's icon there.
   */
  @Synchronized
  private fun preview(app: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
    previewed = true
    val shown = shown(app)
    for (size in Size.values()) {
      try {
        AppWidgetManager.getInstance(app).setWidgetPreview(ComponentName(app, size.provider), AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, views(app, size, shown, Bundle(), landscape = false))
      } catch (e: RuntimeException) {
        // A home screen that takes none: the icon stays.
      }
    }
  }

  /** The day to draw now: today's, out of the sheet, with the marks on it; the preview without Pro. Null with no sheet. */
  private fun shown(context: Context): Shown? {
    val (sheet, marks) = WidgetStore.now(context)
    if (sheet == null) return null
    val night = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val themes = when {
      sheet.scheme == "light" -> Themes(sheet.light, null)
      sheet.scheme != "auto" -> Themes(sheet.dark, null)
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> Themes(sheet.light, sheet.dark)
      else -> Themes(if (night) sheet.dark else sheet.light, null)
    }
    if (!sheet.open) return Shown(sheet, themes, sheet.preview)
    val picked = pick(sheet.days.map { it.date }, dayKey(GregorianCalendar())) ?: return Shown(sheet, themes, null)
    val (day, waits) = marked(sheet.days, picked.index, marks)
    return Shown(sheet, themes, day, picked.stale, waits)
  }

  /** One widget, for the size the home screen gives it upright or on its side. */
  private fun views(context: Context, size: Size, shown: Shown?, options: Bundle, landscape: Boolean): RemoteViews {
    // Upright a home screen is at its narrowest and tallest; on its side, the other way round.
    val w = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).toFloat()
    val h = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).toFloat()
    val views = RemoteViews(context.packageName, size.layout)
    val draw = Draw(context, views, shown, if (w > 0) w else size.width, if (h > 0) h else size.height)
    draw.ground()
    // A tap anywhere that is not a check opens the app on Today; on Settings, where Pro is, while Pro is what is missing.
    val link = if (shown?.sheet?.access == "locked") "traceroutine://settings" else "traceroutine://today"
    val open = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    views.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    val day = shown?.day
    val rows = day?.rows.orEmpty().take(ROWS)
    draw.words(rows.isEmpty())
    views.setViewVisibility(R.id.widget_days, if (rows.isEmpty()) View.GONE else View.VISIBLE)
    if (size == Size.MONTH) views.removeAllViews(R.id.widget_rows)
    if (shown != null && day != null && rows.isNotEmpty()) {
      if (size == Size.WEEK) draw.week(shown, day, rows) else draw.month(shown, day, rows)
    }
    return views
  }

  /** One drawing of one widget, `w` by `h` points. */
  private class Draw(private val context: Context, private val views: RemoteViews, private val shown: Shown?, private val w: Float, private val h: Float) {
    private val screen = context.resources.displayMetrics
    private val d = screen.density
    private val pictures = Pictures(screen)
    private val text = min(context.resources.configuration.fontScale, TEXT_SCALE)
    private val themes = shown?.themes
    private val strength = shown?.strength ?: 1f

    /** Under the preview, where the app may talk about Pro. */
    private val locked = if (shown != null && !shown.sheet.open) shown.sheet.locked else ""

    private fun px(points: Float) = points * d

    /** As many whole pixels as come nearest to those points, and one at least: a line that wide has sharp edges. */
    private fun whole(points: Float) = max(1f, px(points).roundToInt().toFloat())

    /** How tall a line of words of that size is, in points. */
    private fun line(size: Float) = ceil(size * text * 1.25f)

    /** A colour of the theme, or of the two, given to `method` of a view. */
    private fun colour(views: RemoteViews, id: Int, method: String, pick: (Theme) -> Int) {
      val themes = themes ?: return
      if (themes.night != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        views.setColorInt(id, method, pick(themes.day), pick(themes.night))
      } else {
        views.setInt(id, method, pick(themes.day))
      }
    }

    /** A picture in the theme's colours, or one for each of the two. */
    private fun picture(views: RemoteViews, id: Int, draw: (Theme) -> Bitmap) {
      val themes = themes ?: return
      if (themes.night != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        views.setIcon(id, "setImageIcon", Icon.createWithBitmap(draw(themes.day)), Icon.createWithBitmap(draw(themes.night)))
      } else {
        views.setImageViewBitmap(id, draw(themes.day))
      }
    }

    /** Words: what they say, how large, and in which of the theme's colours, at `strength` of it. */
    private fun words(views: RemoteViews, id: Int, words: String, size: Float, strength: Float, pick: (Theme) -> Int) {
      views.setTextViewText(id, words)
      views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, size * text)
      colour(views, id, "setTextColor") { faded(pick(it), strength) }
    }

    /** The ground: the theme's, or the app's dark one before there is a sheet. */
    fun ground() {
      if (themes == null) {
        views.setInt(R.id.widget_ground, "setColorFilter", context.getColor(R.color.widget_ground))
      } else {
        colour(views, R.id.widget_ground, "setColorFilter") { it.bg }
      }
    }

    /** The invitation, with nothing to draw, and the line about Pro under the preview. */
    fun words(empty: Boolean) {
      val invitation = if (empty) shown?.sheet?.empty.orEmpty() else ""
      views.setViewVisibility(R.id.widget_empty, if (invitation.isEmpty()) View.GONE else View.VISIBLE)
      words(views, R.id.widget_empty, invitation, 12f, 1f) { it.muted }
      val pro = if (empty) "" else locked
      views.setViewVisibility(R.id.widget_locked, if (pro.isEmpty()) View.GONE else View.VISIBLE)
      words(views, R.id.widget_locked, pro, 11f, 1f) { it.text }
    }

    /** The height there is for the days, in points: inside the padding, over the line about Pro. */
    private fun room() = h - 2 * PAD - (if (locked.isEmpty()) 0f else line(11f) + 4f)

    /**
     * The week: the seven letters, today's in the stronger ink, over a row of seven cells for each activity, 16
     * points a side at most, 3 apart, the rows 4 apart. The cells are smaller where the widget is, and the last rows
     * are left out before a cell is under 8 points.
     */
    fun week(shown: Shown, day: Day, rows: List<Row>) {
      letters.forEachIndexed { i, id ->
        words(views, id, day.weekdays.getOrElse(i) { "" }, 9f, strength) { if (i == day.weekToday) it.text else it.muted }
      }
      // The week has no words of its own: a screen reader is told what the month says in its first line. Not of the
      // preview, whose days are nobody's: there the line about Pro is what it reads.
      if (shown.sheet.open) views.setContentDescription(R.id.widget_days, shown.left(day))
      // Half a gap round the picture: the letters then split its width into the cells' own columns.
      val margin = px(1.5f).roundToInt()
      val gap = 2 * margin
      val rowGap = px(4f).roundToInt()
      val high = px(room() - line(9f) - 3f) - 2 * margin
      fun side(count: Int) = floor(min(px(16f), min((px(w - 2 * PAD) - 7 * gap) / 7, (high - (count - 1) * rowGap) / count))).toInt()
      var count = rows.size
      while (count > 1 && side(count) < px(8f)) count--
      val side = max(1, side(count))
      picture(views, R.id.widget_cells) { pictures.days(it, rows.take(count), Row::week, day.weekToday, side, gap, rowGap, margin, whole(1.5f), strength) }
    }

    /**
     * The month: its name and what is left today (or to open the app), then for each activity its check,
     * its name and its month, a cell a day, as large as fits the width with a point between them. The rows share the
     * height there is, from a check and 4 points each up to 8 points more; the last rows are left out where not even
     * that fits.
     */
    fun month(shown: Shown, day: Day, rows: List<Row>) {
      words(views, R.id.widget_month, day.month, 12f, strength) { it.text }
      words(views, R.id.widget_left, shown.left(day), 11f, strength) { it.muted }
      val least = max(CHECK, line(11f)) + 4f
      val high = room() - line(12f)
      val count = min(rows.size, max(1, floor(high / least).toInt()))
      val pitch = min(high / count, least + 8f).coerceAtLeast(least)
      val gap = whole(1f).toInt()
      val days = rows.maxOf { it.month.length }
      // The names stand in a column that grows with the phone's text size, as far as the words do.
      val wide = px(w - 2 * PAD - CHECK - GAP - NAME * text - GAP)
      val side = floor(min(px(CHECK), (wide - (days - 1) * gap) / days)).toInt().coerceAtLeast(1)
      val check = px(CHECK).roundToInt()
      val above = ((px(pitch) - check) / 2).roundToInt()
      for (row in rows.take(count)) {
        val line = RemoteViews(context.packageName, R.layout.widget_month_row)
        val state = row.week.getOrElse(day.weekToday) { '-' }
        picture(line, R.id.widget_check) { pictures.check(it, row, state, check, strength) }
        // The check's padding takes its tap too: from the widget's edge to the name, and the row's whole height.
        line.setViewPadding(R.id.widget_check, px(PAD).roundToInt(), above, px(GAP).roundToInt(), above)
        // A check takes a tap only while its activity is due that day with nothing logged: the tap marks the day drawn.
        // A row that waits for the app is not due (Sheet.kt), so it takes none.
        if (shown.marks && row.id in day.due) {
          val mark = Intent(context, MonthWidget::class.java).setAction(MARK).setData(markUri(day.date, row.id))
          line.setOnClickPendingIntent(R.id.widget_check, PendingIntent.getBroadcast(context, 0, mark, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
          line.setContentDescription(R.id.widget_check, row.mark)
        }
        words(line, R.id.widget_name, row.name, 11f, strength) { it.text }
        picture(line, R.id.widget_cells) { pictures.days(it, listOf(row), Row::month, day.monthToday, side, gap, 0, 0, whole(1f), strength) }
        views.addView(R.id.widget_rows, line)
      }
    }
  }

  /** What a check's tap carries: the day drawn and the activity. Each is a tap of its own to Android, so one never stands in for another. */
  private fun markUri(date: String, activityId: String): Uri = Uri.Builder().scheme("traceroutine-widget").authority("mark").appendPath(date).appendPath(activityId).build()

  /** The mark a check's tap carries, or null for anything else. */
  fun markOf(intent: Intent): Mark? {
    val path = intent.data?.pathSegments ?: return null
    return if (intent.action == MARK && path.size == 2) Mark(activityId = path[1], date = path[0]) else null
  }
}
