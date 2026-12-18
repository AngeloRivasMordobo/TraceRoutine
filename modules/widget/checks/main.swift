import Foundation

// Run by src/widget/swift.test.ts on a Mac, with targets/widget/Sheet.swift: answers, for each case of the file it is
// given, what the iOS widget would draw of that sheet on that day with those marks. The test compares the answers with
// the app's own (src/widget/model.ts). Not part of any target of the app.

struct Case: Decodable {
  let today: String
  let marks: [Mark]
}

struct Check: Decodable {
  let sheet: Sheet
  let cases: [Case]
  let moments: [Double]
}

struct Answer: Encodable {
  let day: Day?
  let open: Bool
  let stale: Bool
  let waits: Bool
}

struct Answers: Encodable {
  let cases: [Answer]
  /// The calendar day of each moment, in the time zone the test set.
  let days: [String]
}

let check = try JSONDecoder().decode(Check.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
let cases = check.cases.map { one -> Answer in
  let shown = check.sheet.shown(on: one.today, marks: one.marks)
  return Answer(day: shown?.day, open: shown?.open ?? false, stale: shown?.stale ?? false, waits: shown?.waits ?? false)
}
let days = check.moments.map { dayKey(Date(timeIntervalSince1970: $0)) }
print(String(data: try JSONEncoder().encode(Answers(cases: cases, days: days)), encoding: .utf8)!)
