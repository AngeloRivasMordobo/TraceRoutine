package app.traceroutine.shortcuts

import android.app.Activity
import android.os.Bundle

/**
 * What one of the app icon's shortcuts opens (TR-172): it keeps the activity to mark and opens the app, whose
 * JavaScript logs the day and says so (src/shortcuts/service.ts). The manifest does not export it, so only the shortcuts
 * of this app get here: the app's main activity, which any app can start, is never asked to log anything.
 */
class MarkActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    intent.getStringExtra(ACTIVITY_ID)?.let { Marks.add(it) }
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
    finish()
  }

  companion object {
    const val ACTIVITY_ID = "activityId"
  }
}
