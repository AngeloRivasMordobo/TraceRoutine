import AppIntents
import WidgetKit

/**
 A check tapped on the widget (TR-91): keeps the mark for the app and has the widget drawn again, which shows the day as
 done at once. It runs here, in the widget, without opening the app and without touching its database: the app logs
 the mark when it next runs (src/widget/service.ts), or at once if it is running.
 */
struct MarkOnWidgetIntent: AppIntent {
  static let title: LocalizedStringResource = "Mark as done"
  /// Only the widget's own check runs it: the Shortcuts app has the app's "Mark an activity as done".
  static let isDiscoverable = false

  @Parameter(title: "Activity")
  var activityId: String

  @Parameter(title: "Day")
  var date: String

  init() {}

  init(activityId: String, date: String) {
    self.activityId = activityId
    self.date = date
  }

  func perform() async throws -> some IntentResult {
    try Files.add(Mark(activityId: activityId, date: date))
    // The other size, if it is on the home screen too.
    WidgetCenter.shared.reloadAllTimelines()
    Files.tellApp()
    return .result()
  }
}
