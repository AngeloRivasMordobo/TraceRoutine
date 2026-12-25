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
  /// Its days depend on what is logged: a day marked here moves what comes after it.
  let moves: Bool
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
  /// One of its rows waits for the app to work out what comes after a day marked here.
  let waits: Bool
}

extension Sheet {
  /// What to draw on `today` ("2026-12-18"), with the marks the app has not logged yet on it.
  func shown(on today: String, marks: [Mark]) -> Shown? {
    guard access == "open" else {
      return Shown(sheet: self, day: preview, open: false, stale: false, waits: false)
    }
    guard let first = days.first, let last = days.last else {
      return nil
    }
    // Today's day; before the first one (a clock set back) the first, after the last one the last.
    let at = days.firstIndex { $0.date == today } ?? (today < first.date ? 0 : days.count - 1)
    let (day, waits) = marked(at, marks)
    return Shown(sheet: self, day: day, open: true, stale: today > last.date, waits: waits)
  }

  /**
   The day at `i` with the marks on it, as `marked()` of src/widget/model.ts, which the tests pin: the days are in
   order, one a day, so a mark made on the day `back` places before is `back` places before today in its row's week
   and month, and on its own day its activity is no longer due.

   A row that `moves` waits for the app once it has a mark on a day before this one: every cell after the earliest
   such mark is "-", it is not due, and the day `waits`.
   */
  func marked(_ i: Int, _ marks: [Mark]) -> (day: Day, waits: Bool) {
    var day = days[i]
    var made: [(id: String, back: Int)] = []
    for mark in marks {
      if let at = days.firstIndex(where: { $0.date == mark.date }), at <= i {
        made.append((mark.activityId, i - at))
      }
    }
    day.due.removeAll { id in made.contains { $0.id == id && $0.back == 0 } }
    var waits = false
    for at in day.rows.indices {
      let row = day.rows[at]
      let mine = made.filter { $0.id == row.id }.map(\.back)
      guard let earliest = mine.max() else {
        continue
      }
      let waiting = row.moves && earliest > 0
      day.rows[at].week = Self.draw(row.week, today: day.weekToday, marks: mine, blankAfter: waiting ? earliest : nil)
      day.rows[at].month = Self.draw(row.month, today: day.monthToday, marks: mine, blankAfter: waiting ? earliest : nil)
      if waiting {
        waits = true
        day.due.removeAll { $0 == row.id }
      }
    }
    return (day, waits)
  }

  private static func draw(_ cells: String, today: Int, marks: [Int], blankAfter earliest: Int?) -> String {
    var letters = Array(cells)
    if let earliest {
      // Nothing after the first day marked is known: all of it when that day is before this week or month.
      for place in letters.indices where place > today - earliest {
        letters[place] = "-"
      }
    }
    for back in marks where letters.indices.contains(today - back) {
      letters[today - back] = "d"
    }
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
