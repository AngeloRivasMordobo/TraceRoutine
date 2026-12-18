import Foundation
import UIKit

/**
 The two files between the app and Siri (TR-172): the sheet the app writes (TodaySheet.swift) and the days marked from
 Siri or the Shortcuts app, which wait there until the app logs them. They are in Application Support, which the Files
 app never shows, and out of the phone's backups: the app writes them again from its database.

 An intent runs inside the app's own process, which iOS starts in the background when the app is closed, so a lock is
 all both sides need.
 */
public enum ShortcutFiles {
  /// Told after each mark, while the app's JavaScript listens.
  static var onMark: (() -> Void)?

  private static let lock = NSLock()

  private static func file(_ name: String) throws -> URL {
    var folder = try FileManager.default
      .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Shortcuts", isDirectory: true)
    if !FileManager.default.fileExists(atPath: folder.path) {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try folder.setResourceValues(values)
    }
    return folder.appendingPathComponent(name)
  }

  private static func read<T: Decodable>(_ name: String) -> T? {
    guard let url = try? file(name), let data = try? Data(contentsOf: url) else {
      return nil
    }
    return try? JSONDecoder().decode(T.self, from: data)
  }

  private static var sheet: TodaySheet? { read("today.json") }
  private static var pending: [Mark] { read("marks.json") ?? [] }
  private static func keep(_ marks: [Mark]) throws {
    try JSONEncoder().encode(marks).write(to: file("marks.json"), options: .atomic)
  }

  // MARK: The intents' side

  /// The activities one can ask for, in the app's order. None before the app has run once.
  public static func activities() -> [(id: String, name: String)] {
    lock.withLock { sheet?.activities.map { ($0.id, $0.name) } ?? [] }
  }

  /// Marks `id` as done today and answers with what it did; nil when the app has left no sheet yet.
  @MainActor
  public static func mark(_ id: String) throws -> String? {
    let result: (answer: String, log: Bool)? = try lock.withLock {
      let marks = pending
      guard let result = sheet?.marking(id, on: dayKey(), marks: marks) else {
        return nil
      }
      if result.log {
        try keep(marks + [Mark(activityId: id, date: dayKey())])
      }
      return result
    }
    if result?.log == true {
      stayAwake()
      onMark?()
    }
    return result?.answer
  }

  /// What is left today, or nil when the app has left no sheet yet.
  public static func left() -> String? {
    lock.withLock { sheet?.left(on: dayKey(), marks: pending) }
  }

  // MARK: The app's side

  static func write(_ json: String) throws {
    try lock.withLock { try Data(json.utf8).write(to: file("today.json"), options: .atomic) }
  }

  static func marks() -> String {
    lock.withLock { (try? JSONEncoder().encode(pending)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]" }
  }

  static func drop(_ count: Int) throws {
    try lock.withLock { try keep(Array(pending.dropFirst(count))) }
  }

  static func clear() {
    lock.withLock {
      for name in ["today.json", "marks.json"] {
        if let url = try? file(name) {
          try? FileManager.default.removeItem(at: url)
        }
      }
    }
  }

  /**
   Holds the app awake for a moment after a mark. iOS suspends it as soon as the intent has answered, and the app still
   has to log the day and take its reminder off the plan: without this, an activity marked in the morning with the app
   in the background was still reminded of at night. The task always ends, by the timer or when iOS asks for it back.
   */
  @MainActor
  private static func stayAwake() {
    let app = UIApplication.shared
    var task = UIBackgroundTaskIdentifier.invalid
    let end = {
      guard task != .invalid else {
        return
      }
      app.endBackgroundTask(task)
      task = .invalid
    }
    task = app.beginBackgroundTask(withName: "TraceRoutine shortcut", expirationHandler: end)
    DispatchQueue.main.asyncAfter(deadline: .now() + 10, execute: end)
  }
}
