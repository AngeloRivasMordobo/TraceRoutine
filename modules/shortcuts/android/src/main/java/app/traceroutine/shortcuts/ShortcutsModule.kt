package app.traceroutine.shortcuts

import android.content.Context
import android.content.Intent
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class ShortcutActivity : Record {
  @Field
  val id: String = ""

  @Field
  val name: String = ""
}

/** The app icon's shortcuts (TR-172), for src/shortcuts/native.ts. */
class ShortcutsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("TraceShortcuts")

    Events("onMark")

    OnStartObserving {
      Marks.onAdded = { sendEvent("onMark", emptyMap()) }
    }

    OnStopObserving {
      Marks.onAdded = null
    }

    Function("marks") {
      Marks.json()
    }

    Function("drop") { count: Int ->
      Marks.drop(count)
    }

    Function("clear") {
      Marks.clear()
    }

    Function("publish") { all: List<ShortcutActivity>, due: List<String>, gone: String ->
      publish(all.filter { it.name.isNotBlank() }, due, gone)
    }
  }

  /**
   * Offers `due`, in order. A shortcut the user put on the home screen stays there whatever the app offers: it follows
   * its activity's name, and once the activity is gone it is greyed out, with `gone` for launchers that say why.
   */
  private fun publish(all: List<ShortcutActivity>, due: List<String>, gone: String) {
    val shortcuts = all.associate { it.id to shortcut(it) }
    val pinned = ShortcutManagerCompat.getShortcuts(context, ShortcutManagerCompat.FLAG_MATCH_PINNED).map { it.id }
    val (kept, lost) = pinned.partition { it in shortcuts }
    if (lost.isNotEmpty()) {
      ShortcutManagerCompat.disableShortcuts(context, lost, gone)
    }
    if (kept.isNotEmpty()) {
      val again = kept.mapNotNull { shortcuts[it] }
      ShortcutManagerCompat.enableShortcuts(context, again)
      ShortcutManagerCompat.updateShortcuts(context, again)
    }
    ShortcutManagerCompat.setDynamicShortcuts(context, due.mapNotNull { shortcuts[it] })
  }

  private fun shortcut(activity: ShortcutActivity): ShortcutInfoCompat =
    ShortcutInfoCompat.Builder(context, activity.id)
      .setShortLabel(activity.name)
      .setLongLabel(activity.name)
      .setIcon(IconCompat.createWithResource(context, R.drawable.shortcut_icon))
      .setIntent(Intent(context, MarkActivity::class.java).setAction(Intent.ACTION_VIEW).putExtra(MarkActivity.ACTIVITY_ID, activity.id))
      .build()
}
