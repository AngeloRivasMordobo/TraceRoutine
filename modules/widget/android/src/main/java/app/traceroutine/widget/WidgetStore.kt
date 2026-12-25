package app.traceroutine.widget

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * What waits between the app and its home-screen widget (TR-91): the sheet the app writes (../README.md) and the days
 * marked on the widget, oldest first, until the app's JavaScript logs them (src/widget/service.ts). Both are files in
 * the app's own storage, since a widget is drawn, and a check tapped, in a process that may hold nothing else and may
 * end before the app is next opened; and out of the phone's backups, since the app writes the sheet again from its
 * database. The widget and the app run in one process, so one lock keeps them apart. Nothing here opens the database.
 */
internal object WidgetStore {
  private var read = false
  private var sheet: Sheet? = null
  private val marks = Marks()

  /** Told after each mark, while the app's JavaScript listens. */
  @Volatile
  var onMark: (() -> Unit)? = null

  private fun file(context: Context, name: String) = AtomicFile(File(File(context.noBackupFilesDir, "widget").apply { mkdirs() }, name))

  /** What the files hold, read once in each run of the app. */
  private fun load(context: Context) {
    if (read) return
    read = true
    sheet = text(file(context, SHEET))?.let(::readSheet)
    marks.reset(readMarks(text(file(context, MARKS)) ?: "[]"))
  }

  private fun text(file: AtomicFile): String? = try {
    file.readFully().toString(Charsets.UTF_8)
  } catch (e: IOException) {
    null
  }

  /** Written whole or not at all: a file cut short would be a widget with nothing on it. */
  @Throws(IOException::class)
  private fun save(file: AtomicFile, text: String) {
    var out: java.io.FileOutputStream? = null
    try {
      out = file.startWrite()
      out.write(text.toByteArray(Charsets.UTF_8))
      file.finishWrite(out)
    } catch (e: IOException) {
      out?.let(file::failWrite)
      throw e
    }
  }

  /** The marks as they wait now. A phone that refuses the file keeps them for this run of the app, where the widget still draws them. */
  private fun saveMarks(context: Context) {
    try {
      save(file(context, MARKS), json(marks.all()))
    } catch (e: IOException) {
      // Nothing to tell: the day shows done, and the app is told of it as it is.
    }
  }

  private fun json(marks: List<Mark>): String = JSONArray(marks.map { JSONObject().put("activityId", it.activityId).put("date", it.date) }).toString()

  /** The sheet and the marks as they are now. */
  @Synchronized
  fun now(context: Context): Pair<Sheet?, List<Mark>> {
    load(context)
    return sheet to marks.all()
  }

  /** Keeps the sheet. Throws when the phone refuses the file (no room left): the app then writes it again later (src/widget/service.ts). */
  @Throws(IOException::class)
  @Synchronized
  fun write(context: Context, json: String) {
    load(context)
    save(file(context, SHEET), json)
    sheet = readSheet(json)
  }

  /** A day marked on the widget. */
  @Synchronized
  fun mark(context: Context, mark: Mark) {
    load(context)
    marks.add(mark)
    saveMarks(context)
  }

  /** The marks, for the app to log, oldest first. */
  @Synchronized
  fun marks(context: Context): String {
    load(context)
    return json(marks.give())
  }

  /** Forgets the first `count` marks of those `marks` last gave, which the app has logged, and never one made since. */
  @Synchronized
  fun drop(context: Context, count: Int) {
    load(context)
    marks.drop(count)
    saveMarks(context)
  }

  /** Delete all data: neither the sheet nor a mark is left. */
  @Synchronized
  fun clear(context: Context) {
    read = true
    sheet = null
    marks.reset(emptyList())
    file(context, SHEET).delete()
    file(context, MARKS).delete()
  }

  private const val SHEET = "sheet.json"
  private const val MARKS = "marks.json"
}

private fun readMarks(json: String): List<Mark> = try {
  val list = JSONArray(json)
  (0 until list.length()).mapNotNull { i ->
    val mark = list.optJSONObject(i) ?: return@mapNotNull null
    Mark(mark.optString("activityId"), mark.optString("date")).takeIf { it.activityId.isNotEmpty() && it.date.isNotEmpty() }
  }
} catch (e: JSONException) {
  emptyList()
}

/** The sheet as the app wrote it, or null for one this code cannot read: the widget then draws nothing but its ground. */
private fun readSheet(json: String): Sheet? = try {
  val sheet = JSONObject(json)
  val themes = sheet.getJSONObject("themes")
  val texts = sheet.getJSONObject("texts")
  if (sheet.optInt("v") != 1) {
    null
  } else {
    Sheet(
      scheme = sheet.optString("scheme"),
      access = sheet.optString("access"),
      dark = theme(themes.getJSONObject("dark")),
      light = theme(themes.getJSONObject("light")),
      empty = texts.optString("empty"),
      stale = texts.optString("stale"),
      locked = texts.optString("locked"),
      days = sheet.getJSONArray("days").objects().map(::day),
      preview = sheet.optJSONObject("preview")?.let(::day),
    )
  }
} catch (e: JSONException) {
  null
}

private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map(::getJSONObject)

private fun JSONArray.strings(): List<String> = (0 until length()).map(::getString)

private fun JSONObject.colour(name: String): Int = argb(optString(name))

private fun theme(theme: JSONObject): Theme {
  val inks = theme.optJSONObject("inks") ?: JSONObject()
  val hues = theme.getJSONObject("hues")
  return Theme(
    bg = theme.colour("bg"),
    text = theme.colour("text"),
    muted = theme.colour("muted"),
    ring = theme.colour("ring"),
    onHue = theme.colour("onHue"),
    inks = inks.keys().asSequence().associateWith { inks.colour(it) },
    hues = hues.keys().asSequence().associateWith { hue ->
      val looks = hues.getJSONObject(hue)
      looks.keys().asSequence().filter { it.length == 1 }.associate { it[0] to look(looks.getJSONObject(it)) }
    },
  )
}

private fun look(look: JSONObject) = Look(
  fill = look.colour("f"),
  line = look.colour("l"),
  width = look.optDouble("w", 1.0).toFloat(),
  dashed = look.optBoolean("x"),
  half = look.colour("h"),
  dash = look.colour("k"),
  bars = look.colour("b"),
  round = look.optBoolean("r"),
)

private fun day(day: JSONObject) = Day(
  date = day.getString("date"),
  month = day.optString("month"),
  weekdays = day.getJSONArray("weekdays").strings(),
  weekToday = day.getInt("weekToday"),
  monthToday = day.getInt("monthToday"),
  due = day.getJSONArray("due").strings(),
  left = day.getJSONArray("left").strings(),
  rows = day.getJSONArray("rows").objects().map { row ->
    Row(row.getString("id"), row.optString("name"), row.optString("hue"), row.optString("week"), row.optString("month"), row.optString("mark"), row.optBoolean("moves"))
  },
)
