import Foundation

/**
 The sheet the app leaves for Siri and the Shortcuts app (TR-172), as `todaySheet` in src/shortcuts/model.ts writes it.
 It only looks things up: what is due on each day was worked out by the app's engine, and the words are the app's, in
 its language. Foundation only, so src/shortcuts/model.test.ts can run it on a Mac.
 */
struct TodaySheet: Decodable {
  struct Activity: Decodable {
    let id: String
    let name: String
  }
  struct Day: Decodable {
    let due: [String]
    let logged: [String: String]
  }
  struct Texts: Decodable {
    let done, already, notDue, gone, left, leftOne, leftNone, free, stale: String
  }

  let lang: String
  let activities: [Activity]
  let days: [String: Day]
  let texts: Texts
  let states: [String: String]

  /// What to answer when `id` is marked on `today`, and whether there is a day to log. `marks` are the ones the app has not logged yet.
  func marking(_ id: String, on today: String, marks: [Mark]) -> (answer: String, log: Bool) {
    guard let name = activities.first(where: { $0.id == id })?.name else {
      return (texts.gone, false)
    }
    guard let day = day(today, marks) else {
      return (texts.stale, false)
    }
    func say(_ text: String, _ state: String = "") -> String {
      text.replacingOccurrences(of: "{state}", with: states[state] ?? state).replacingOccurrences(of: "{name}", with: name)
    }
    if let state = day.logged[id] {
      return (say(texts.already, state), false)
    }
    return day.due.contains(id) ? (say(texts.done), true) : (say(texts.notDue), false)
  }

  /// What to answer when asked what is left on `today`.
  func left(on today: String, marks: [Mark]) -> String {
    guard let day = day(today, marks) else {
      return texts.stale
    }
    guard !day.due.isEmpty else {
      return texts.free
    }
    let names = activities.filter { day.due.contains($0.id) && day.logged[$0.id] == nil }.map(\.name)
    guard !names.isEmpty else {
      return texts.leftNone
    }
    let formatter = ListFormatter()
    formatter.locale = Locale(identifier: lang)
    return (names.count == 1 ? texts.leftOne : texts.left)
      .replacingOccurrences(of: "{n}", with: String(names.count))
      .replacingOccurrences(of: "{names}", with: formatter.string(from: names) ?? names.joined(separator: ", "))
  }

  /// `today` with the days marked since the sheet was written. Nil when the sheet cannot say: it does not reach that
  /// day, or a day marked before it has not reached the app, which may have moved what comes next.
  private func day(_ today: String, _ marks: [Mark]) -> Day? {
    guard let day = days[today], !marks.contains(where: { $0.date < today }) else {
      return nil
    }
    let marked = marks.filter { $0.date == today }.map { ($0.activityId, "done") }
    return Day(due: day.due, logged: day.logged.merging(marked) { logged, _ in logged })
  }
}

/// A day marked as done that the app has not logged yet.
struct Mark: Codable {
  let activityId: String
  /// "YYYY-MM-DD", on the phone's clock.
  let date: String
}

/// The day of `date` on the phone's clock, as the app writes days (`todayKey` in src/engine/dates.ts).
func dayKey(_ date: Date = Date()) -> String {
  let day = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
}
