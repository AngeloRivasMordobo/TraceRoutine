package app.traceroutine.shortcuts

import org.json.JSONArray
import org.json.JSONObject

/**
 * The activities marked from the app icon's shortcuts, oldest first, until the app's JavaScript logs them. In memory:
 * the tap opens the app in this same process. They carry no day, since the launcher can still offer yesterday's
 * shortcuts; the app takes the day it opens on (`Mark` in src/shortcuts/model.ts).
 */
internal object Marks {
  private val waiting = mutableListOf<String>()

  /** Told after each mark, while the app's JavaScript listens. */
  @Volatile
  var onAdded: (() -> Unit)? = null

  fun add(activityId: String) {
    synchronized(waiting) { waiting.add(activityId) }
    onAdded?.invoke()
  }

  fun json(): String = synchronized(waiting) {
    JSONArray(waiting.map { JSONObject().put("activityId", it) }).toString()
  }

  fun drop(count: Int) = synchronized(waiting) {
    waiting.subList(0, count.coerceIn(0, waiting.size)).clear()
  }

  fun clear() = synchronized(waiting) { waiting.clear() }
}
