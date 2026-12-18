import Foundation
import WidgetKit

/**
 The files between the app and its home-screen widget (TR-91), from the app's side: the sheet the app writes
 (../README.md) and the days marked on the widget, which wait there until the app logs them. The widget is another
 program (targets/widget), so the files are in the folder the two share, the app group, and out of the phone's
 backups: the app writes the sheet again from its database.

 Each mark is a file of its own, named so that they sort in the order they were made. The widget only adds files and
 the app only takes them away, so neither needs a lock on the other.

 A build made without the widget has no app group (app.config.js gives it only with the widget): there is no folder
 then, and every call here does nothing.
 */
enum WidgetFiles {
  /// The group the app and its widget share. targets/widget/Files.swift names the same one.
  static let group = "group.app.traceroutine"
  /// What the widget posts after each mark: a Darwin notification, the kind that crosses from one program to another.
  static let markNote = "app.traceroutine.widget.mark"

  private static let token = NSObject()
  private static var onMark: (() -> Void)?

  private static var folder: URL? {
    guard let shared = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
      return nil
    }
    var folder = shared.appendingPathComponent("Widget", isDirectory: true)
    let marks = folder.appendingPathComponent("marks", isDirectory: true)
    if !FileManager.default.fileExists(atPath: marks.path) {
      try? FileManager.default.createDirectory(at: marks, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? folder.setResourceValues(values)
    }
    return folder
  }

  /// The marks' files, oldest first.
  private static func markFiles(_ folder: URL) -> [URL] {
    let marks = folder.appendingPathComponent("marks", isDirectory: true)
    let names = (try? FileManager.default.contentsOfDirectory(atPath: marks.path)) ?? []
    return names.filter { $0.hasSuffix(".json") }.sorted().map { marks.appendingPathComponent($0) }
  }

  private static func redraw() {
    WidgetCenter.shared.reloadAllTimelines()
  }

  static func write(_ json: String) throws {
    guard let folder else {
      return
    }
    try Data(json.utf8).write(to: folder.appendingPathComponent("sheet.json"), options: .atomic)
    redraw()
  }

  /// The marks waiting, as JSON. A file that is not a mark is thrown away here, so `drop` counts what this returned.
  static func marks() -> String {
    guard let folder else {
      return "[]"
    }
    var marks: [[String: String]] = []
    for url in markFiles(folder) {
      let mark = (try? Data(contentsOf: url)).flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
      if let id = mark?["activityId"] as? String, let date = mark?["date"] as? String {
        marks.append(["activityId": id, "date": date])
      } else {
        try? FileManager.default.removeItem(at: url)
      }
    }
    let data = try? JSONSerialization.data(withJSONObject: marks)
    return data.flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
  }

  static func drop(_ count: Int) {
    guard let folder, count > 0 else {
      return
    }
    for url in markFiles(folder).prefix(count) {
      try? FileManager.default.removeItem(at: url)
    }
    redraw()
  }

  static func clear() {
    guard let folder else {
      return
    }
    try? FileManager.default.removeItem(at: folder.appendingPathComponent("sheet.json"))
    for url in markFiles(folder) {
      try? FileManager.default.removeItem(at: url)
    }
    redraw()
  }

  /// Has `handler` told of each mark made on the widget from now on; nil stops it. iOS keeps a mark made while the app
  /// was suspended until the app runs again.
  static func listen(_ handler: (() -> Void)?) {
    let center = CFNotificationCenterGetDarwinNotifyCenter()
    let observer = Unmanaged.passUnretained(token).toOpaque()
    let name = CFNotificationName(markNote as CFString)
    CFNotificationCenterRemoveObserver(center, observer, name, nil)
    onMark = handler
    guard handler != nil else {
      return
    }
    CFNotificationCenterAddObserver(center, observer, { _, _, _, _, _ in WidgetFiles.onMark?() }, markNote as CFString, nil, .deliverImmediately)
  }
}
