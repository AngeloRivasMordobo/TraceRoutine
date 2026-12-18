import ExpoModulesCore

/// The app's side of ShortcutFiles.swift, for src/shortcuts/native.ts.
public final class ShortcutsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TraceShortcuts")

    Events("onMark")

    OnStartObserving {
      ShortcutFiles.onMark = { [weak self] in self?.sendEvent("onMark") }
    }

    OnStopObserving {
      ShortcutFiles.onMark = nil
    }

    Function("marks") { () -> String in
      ShortcutFiles.marks()
    }

    Function("drop") { (count: Int) in
      try ShortcutFiles.drop(count)
    }

    Function("clear") {
      ShortcutFiles.clear()
    }

    Function("write") { (sheet: String, namesChanged: Bool) in
      try ShortcutFiles.write(sheet)
      if namesChanged {
        // Siri learns the names it can be told only when the app says they changed. Only the app itself can say so,
        // not a pod: the class is in ../app/TraceRoutineIntents.swift, found by its name.
        (NSClassFromString("TraceRoutineSiriNames") as? NSObject.Type)?.perform(NSSelectorFromString("refresh"))
      }
    }
  }
}
