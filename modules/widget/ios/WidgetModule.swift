import ExpoModulesCore

/// The app's side of WidgetFiles.swift, for src/widget/native.ts.
public final class WidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TraceWidget")

    Events("onMark")

    OnStartObserving {
      WidgetFiles.listen { [weak self] in self?.sendEvent("onMark") }
    }

    OnStopObserving {
      WidgetFiles.listen(nil)
    }

    Function("write") { (sheet: String) in
      try WidgetFiles.write(sheet)
    }

    Function("marks") { () -> String in
      WidgetFiles.marks()
    }

    Function("drop") { (count: Int) in
      WidgetFiles.drop(count)
    }

    Function("clear") {
      WidgetFiles.clear()
    }
  }
}
