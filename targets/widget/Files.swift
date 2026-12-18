import Foundation

/**
 The files between the app and its widget, from the widget's side (TR-91): the sheet the app writes, which the widget
 only reads, and the days marked on the widget, which it only adds. modules/widget/ios/WidgetFiles.swift is the app's
 side and names the same group, folder and note; src/release/storeConfig.test.ts compares them.
 */
enum Files {
  static let group = "group.app.traceroutine"
  static let markNote = "app.traceroutine.widget.mark"

  private static var folder: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("Widget", isDirectory: true)
  }

  /// The sheet, or nil before the app has left one (or one this widget cannot read).
  static func sheet() -> Sheet? {
    guard let url = folder?.appendingPathComponent("sheet.json"), let data = try? Data(contentsOf: url) else {
      return nil
    }
    return try? JSONDecoder().decode(Sheet.self, from: data)
  }

  /// The days marked here that the app has not logged yet.
  static func marks() -> [Mark] {
    guard let marks = folder?.appendingPathComponent("marks", isDirectory: true) else {
      return []
    }
    let names = (try? FileManager.default.contentsOfDirectory(atPath: marks.path)) ?? []
    return names.filter { $0.hasSuffix(".json") }.sorted().compactMap { name in
      (try? Data(contentsOf: marks.appendingPathComponent(name))).flatMap { try? JSONDecoder().decode(Mark.self, from: $0) }
    }
  }

  /// Keeps a mark for the app, in a file of its own named so that marks sort in the order they were made.
  static func add(_ mark: Mark) throws {
    guard let marks = folder?.appendingPathComponent("marks", isDirectory: true) else {
      return
    }
    try FileManager.default.createDirectory(at: marks, withIntermediateDirectories: true)
    let name = String(format: "%013lld-%@.json", Int64(Date().timeIntervalSince1970 * 1000), UUID().uuidString)
    try JSONEncoder().encode(mark).write(to: marks.appendingPathComponent(name), options: .atomic)
  }

  /// Tells the app, if it is running, that there is a mark to log.
  static func tellApp() {
    CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(markNote as CFString), nil, nil, true)
  }
}
