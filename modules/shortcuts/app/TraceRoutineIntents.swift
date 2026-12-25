import AppIntents
internal import TraceShortcuts

/**
 What Siri and the Shortcuts app can do with TraceRoutine without opening it (TR-172): mark an activity as done, and say
 what is left today. iOS finds intents and their phrases only in the app's own target, so plugins/withAppIntents.js adds
 this file to it. The texts are the English ones of src/i18n, `shortcuts`; the plugin writes their translations, and
 src/release/storeConfig.test.ts checks that each one here is there.

 Each answers from the files the app leaves (modules/shortcuts/ios), at once. iOS starts the app in the background to
 run them, so its JavaScript then logs the day (src/shortcuts/service.ts).
 */
struct MarkActivityIntent: AppIntent {
  static let title: LocalizedStringResource = "Mark an activity as done"
  static let description = IntentDescription("Marks an activity that is due today as done, without opening the app.")

  static var parameterSummary: some ParameterSummary {
    Summary("Mark \(\.$activity) as done")
  }

  @Parameter(title: "Activity", requestValueDialog: "Which activity?")
  var activity: ActivityEntity

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    .result(dialog: answer(try ShortcutFiles.mark(activity.id)))
  }
}

struct LeftTodayIntent: AppIntent {
  static let title: LocalizedStringResource = "What's left today"
  static let description = IntentDescription("Tells you which of today's activities are still pending.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    .result(dialog: answer(ShortcutFiles.left()))
  }
}

/// The app's own words, or, before it has run for the first time, the ones shipped with it.
private func answer(_ text: String?) -> IntentDialog {
  text.map { IntentDialog(stringLiteral: $0) } ?? "Open TraceRoutine once so it can catch up, then try again."
}

struct ActivityEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Activity"
  static let defaultQuery = ActivityQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)")
  }
}

struct ActivityQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [ActivityEntity] {
    all().filter { identifiers.contains($0.id) }
  }

  /// A spoken or typed name, whatever its case and accents: the activity called that, or else those that hold it.
  func entities(matching string: String) async throws -> [ActivityEntity] {
    let options: String.CompareOptions = [.caseInsensitive, .diacriticInsensitive]
    let exact = all().filter { $0.name.compare(string, options: options) == .orderedSame }
    return exact.isEmpty ? all().filter { $0.name.range(of: string, options: options) != nil } : exact
  }

  func suggestedEntities() async throws -> [ActivityEntity] {
    all()
  }

  private func all() -> [ActivityEntity] {
    ShortcutFiles.activities().map { ActivityEntity(id: $0.id, name: $0.name) }
  }
}

/// The phrases that work from the first install, with nothing to set up.
struct TraceRoutineShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: MarkActivityIntent(),
      phrases: [
        "Mark \(\.$activity) in \(.applicationName)",
        "Mark \(\.$activity) as done in \(.applicationName)",
        "Mark an activity in \(.applicationName)"
      ],
      shortTitle: "Mark an activity",
      systemImageName: "checkmark.circle"
    )
    AppShortcut(
      intent: LeftTodayIntent(),
      phrases: [
        "What's left today in \(.applicationName)",
        "What do I have left today in \(.applicationName)"
      ],
      shortTitle: "What's left today",
      systemImageName: "list.bullet"
    )
  }
}

/// Tells Siri the activities' names changed, for modules/shortcuts/ios/ShortcutsModule.swift, which finds it by name.
@objc(TraceRoutineSiriNames)
final class TraceRoutineSiriNames: NSObject {
  @objc static func refresh() {
    TraceRoutineShortcuts.updateAppShortcutParameters()
  }
}
