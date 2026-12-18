package app.traceroutine.widget

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The home-screen widget (TR-91), for src/widget/native.ts: the app leaves the sheet here and takes the marks from here. */
class WidgetModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("TraceWidget")

    Events("onMark")

    OnStartObserving {
      WidgetStore.onMark = { sendEvent("onMark", emptyMap()) }
    }

    OnStopObserving {
      WidgetStore.onMark = null
    }

    // Throws when the phone refuses the file: the app keeps the sheet to write it again.
    Function("write") { sheet: String ->
      WidgetStore.write(context, sheet)
      Widgets.redrawSoon(context)
    }

    Function("marks") {
      WidgetStore.marks(context)
    }

    // The app has written its new sheet first: the widgets are drawn again from it, without the marks it has logged.
    Function("drop") { count: Int ->
      WidgetStore.drop(context, count)
      Widgets.redrawSoon(context)
    }

    Function("clear") {
      WidgetStore.clear(context)
      Widgets.redrawSoon(context)
    }

    Function("canPin") {
      Widgets.canPin(context)
    }

    Function("pin") { size: String ->
      Widgets.pin(context, size)
    }
  }
}
