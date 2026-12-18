import Foundation

// The sheet the app leaves for the widget, as modules/widget/README.md describes it and src/widget/model.ts writes it.

struct Look: Codable {
  let f: String
  let l: String
  let w: Double
  let x: Bool?
  let h: String?
  let k: String?
  let b: String?
  let r: Bool?
}

struct Theme: Codable {
  let bg: String
  let text: String
  let muted: String
  let ring: String
  let onHue: String
  let inks: [String: String]
  let hues: [String: [String: Look]]
}

struct Row: Codable {
  let id: String
  let name: String
  let hue: String
  var week: String
  var month: String
  let mark: String
}

struct Day: Codable {
  let date: String
  let month: String
  let weekdays: [String]
  let weekToday: Int
  let monthToday: Int
  var due: [String]
  let left: [String]
  var rows: [Row]

  /// What to say of the checks still to tap: `left[0]` when none is.
  var leftLine: String {
    left.isEmpty ? "" : left[min(due.count, left.count - 1)]
  }
}

/// The words the widget says that belong to no day.
struct Words: Codable {
  let empty: String
  let stale: String
  let locked: String
}

struct Sheet: Codable {
  let v: Int
  let lang: String
  let scheme: String
  let access: String
  let themes: [String: Theme]
  let texts: Words
  let days: [Day]
  let preview: Day
}

/// A day marked as done on the widget, waiting for the app to log it.
struct Mark: Codable {
  let activityId: String
  let date: String
}

/// What the widget draws at one moment.
struct Shown {
  let sheet: Sheet
  let day: Day
  /// The person's own days, whose checks take a tap. Otherwise the sample, dimmed.
  let open: Bool
  /// The last of the sheet's days is behind: the app has not run for a week.
  let stale: Bool
}

extension Sheet {
  /// What to draw on `today` ("2026-12-18"), with the marks the app has not logged yet on it.
  func shown(on today: String, marks: [Mark]) -> Shown? {
    guard access == "open" else {
      return Shown(sheet: self, day: preview, open: false, stale: false)
    }
    guard let first = days.first, let last = days.last else {
      return nil
    }
    // Today's day; before the first one (a clock set back) the first, after the last one the last.
    let at = days.firstIndex { $0.date == today } ?? (today < first.date ? 0 : days.count - 1)
    return Shown(sheet: self, day: marked(at, marks), open: true, stale: today > last.date)
  }

  /**
   The day at `i` with the marks on it, as `marked()` of src/widget/model.ts, which the tests pin: the days are in
   order, one a day, so a mark made on the day `back` places before is `back` places before today in its row's week
   and month, and on its own day its activity is no longer due.
   */
  func marked(_ i: Int, _ marks: [Mark]) -> Day {
    var day = days[i]
    for mark in marks {
      guard let at = days.firstIndex(where: { $0.date == mark.date }), at <= i else {
        continue
      }
      let back = i - at
      day.rows = day.rows.map { row in
        guard row.id == mark.activityId else {
          return row
        }
        var row = row
        row.week = Self.done(row.week, at: day.weekToday - back)
        row.month = Self.done(row.month, at: day.monthToday - back)
        return row
      }
      if back == 0 {
        day.due.removeAll { $0 == mark.activityId }
      }
    }
    return day
  }

  private static func done(_ cells: String, at place: Int) -> String {
    var letters = Array(cells)
    guard letters.indices.contains(place) else {
      return cells
    }
    letters[place] = "d"
    return String(letters)
  }
}

/// The calendar day of `date` on this phone, as the app writes its days: "2026-12-18".
func dayKey(_ date: Date) -> String {
  let day = gregorian().dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
}

/// The app counts its days on the Gregorian calendar, whatever calendar the phone shows.
func gregorian() -> Calendar {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = .current
  return calendar
}
