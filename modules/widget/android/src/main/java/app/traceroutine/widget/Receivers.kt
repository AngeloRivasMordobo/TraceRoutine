package app.traceroutine.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle

/**
 * What Android calls for a widget on the home screen (TR-91): one was added, resized or removed, or a check was
 * tapped. Each time every widget is drawn again (Widgets.kt), never on a timer. The manifest does not export these, so
 * only Android itself and the home screen, with the taps this app handed it, get here: no other app and no link can
 * mark a day.
 */
abstract class TraceWidget : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    val mark = Widgets.markOf(intent) ?: return super.onReceive(context, intent)
    // A check was tapped. The day is not logged here: the mark waits for the app's JavaScript, which is told at once
    // if it runs (src/widget/service.ts), and the widgets draw the day as done from now on.
    WidgetStore.mark(context, mark)
    Widgets.redraw(context)
    WidgetStore.onMark?.invoke()
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Widgets.redraw(context)

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = Widgets.redraw(context)

  /** The last widget of this size is gone: with none left of the other either, the midnight alarm goes too. */
  override fun onDisabled(context: Context) = Widgets.redraw(context)
}

/** The small size: the week. */
class WeekWidget : TraceWidget()

/** The medium size: the month, with a check for each activity. */
class MonthWidget : TraceWidget()

/**
 * The day changing under the widgets: their own alarm just after midnight, and the phone's clock or time zone being
 * set. The widgets are drawn again, on today's day of the sheet, and the alarm is set for the next midnight.
 */
class ClockReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Widgets.redraw(context)
}
