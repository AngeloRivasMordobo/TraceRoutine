import SwiftUI
import WidgetKit

/**
 TraceRoutine's home-screen widget (TR-91): the week in the small size, the month in the medium one, drawn from the
 sheet the app leaves. What each size draws, to the point, is in modules/widget/README.md, which Android follows too.
 */
@main
struct TraceRoutineWidgets: WidgetBundle {
  var body: some Widget {
    GridWidget()
  }
}

struct GridWidget: Widget {
  var body: some WidgetConfiguration {
    let lang = Texts.lang()
    return StaticConfiguration(kind: "TraceRoutineGrid", provider: Provider()) { entry in
      GridView(entry: entry)
    }
    .configurationDisplayName(Texts.name[lang] ?? "")
    .description(Texts.about[lang] ?? "")
    .supportedFamilies([.systemSmall, .systemMedium])
    // The widget keeps its own 14 points, as Android's does.
    .contentMarginsDisabled()
  }
}

struct Entry: TimelineEntry {
  let date: Date
  let shown: Shown?
}

/**
 One drawing now and one at each of the next seven midnights, each with its own day of the sheet: the widget moves to
 the new day by itself, with the app closed. After the last one iOS asks again, and a sheet that has run out says so.
 The app has the widget drawn again after each change (modules/widget/ios), and so does a mark made here.
 */
struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: Date(), shown: Files.sheet()?.shown(on: dayKey(Date()), marks: Files.marks()))
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(placeholder(in: context))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let sheet = Files.sheet()
    let marks = Files.marks()
    let calendar = gregorian()
    var moments = [Date()]
    for days in 1...7 {
      if let midnight = calendar.date(byAdding: .day, value: days, to: calendar.startOfDay(for: moments[0])) {
        moments.append(midnight)
      }
    }
    let entries = moments.map { Entry(date: $0, shown: sheet?.shown(on: dayKey($0), marks: marks)) }
    completion(Timeline(entries: entries, policy: .atEnd))
  }
}

/// A colour of the sheet, "#rrggbbaa".
func color(_ hex: String?) -> Color {
  guard let hex, hex.count == 9, let value = UInt32(hex.dropFirst(), radix: 16) else {
    return .clear
  }
  let part = { (shift: UInt32) in Double((value >> shift) & 0xFF) / 255 }
  return Color(.sRGB, red: part(24), green: part(16), blue: part(8), opacity: part(0))
}

struct GridView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var phone
  let entry: Entry

  var body: some View {
    if let shown = entry.shown, let theme = theme(of: shown.sheet) {
      ZStack(alignment: .bottom) {
        days(shown, theme)
          .padding(14)
          .opacity(shown.open ? 1 : 0.45)
        if !shown.open, !shown.sheet.texts.locked.isEmpty {
          Text(shown.sheet.texts.locked)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(color(theme.text))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color(theme.bg), in: Capsule())
            .padding(.bottom, 10)
        }
      }
      .containerBackground(for: .widget) { color(theme.bg) }
      // Where the app says Pro is what is missing, a tap opens Settings, where Pro is.
      .widgetURL(URL(string: shown.sheet.access == "locked" ? "traceroutine://settings" : "traceroutine://today"))
    } else {
      // Before the app has left a sheet: nothing but the ground.
      Color.clear
        .containerBackground(for: .widget) { Color("$widgetBackground") }
        .widgetURL(URL(string: "traceroutine://today"))
    }
  }

  /// The app's theme; "auto" is the phone's own.
  private func theme(of sheet: Sheet) -> Theme? {
    sheet.themes[sheet.scheme == "auto" ? (phone == .dark ? "dark" : "light") : sheet.scheme]
  }

  @ViewBuilder
  private func days(_ shown: Shown, _ theme: Theme) -> some View {
    if shown.day.rows.isEmpty {
      Text(shown.sheet.texts.empty)
        .font(.system(size: 12))
        .foregroundStyle(color(theme.muted))
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else if family == .systemSmall {
      WeekView(day: shown.day, theme: theme)
    } else {
      MonthView(shown: shown, theme: theme)
    }
  }
}

/// The small size: the week's letters, and under them a row of seven days for each activity. No names.
struct WeekView: View {
  let day: Day
  let theme: Theme

  var body: some View {
    GeometryReader { space in
      // Seven days and the six gaps between them; half points keep the edges sharp.
      let side = min(16, ((space.size.width - 18) / 7 * 2).rounded(.down) / 2)
      VStack(alignment: .leading, spacing: 4) {
        HStack(spacing: 3) {
          ForEach(0..<7, id: \.self) { i in
            Text(i < day.weekdays.count ? day.weekdays[i] : "")
              .font(.system(size: 9, weight: .medium))
              .foregroundStyle(color(i == day.weekToday ? theme.text : theme.muted))
              .frame(width: side)
          }
        }
        ForEach(day.rows.prefix(5), id: \.id) { row in
          Strip(letters: row.week, looks: theme.hues[row.hue] ?? [:], today: day.weekToday, ring: color(theme.ring), ringWidth: 1.5, gap: 3, side: side)
            .frame(width: side * 7 + 18, height: side)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(day.leftLine)
  }
}

/// The medium size: the month and what is left today, then each activity's check, name and month.
struct MonthView: View {
  let shown: Shown
  let theme: Theme

  var body: some View {
    let day = shown.day
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(day.month)
          .font(.system(size: 12, weight: .semibold))
          .foregroundStyle(color(theme.text))
        Spacer(minLength: 0)
        Text(shown.stale ? shown.sheet.texts.stale : day.leftLine)
          .font(.system(size: 11))
          .foregroundStyle(color(theme.muted))
          .lineLimit(1)
      }
      VStack(spacing: 0) {
        ForEach(day.rows.prefix(5), id: \.id) { row in
          HStack(spacing: 0) {
            check(row, day)
            Text(row.name)
              .font(.system(size: 11))
              .foregroundStyle(color(theme.text))
              .lineLimit(1)
              .frame(width: 68, alignment: .leading)
            Strip(letters: row.month, looks: theme.hues[row.hue] ?? [:], today: day.monthToday, ring: color(theme.ring), ringWidth: 1, gap: 1, side: nil)
              .padding(.leading, 5)
              .accessibilityHidden(true)
          }
          .frame(height: 18)
        }
      }
      Spacer(minLength: 0)
    }
  }

  /**
   A row's check, with the gap after it: the whole of it takes the tap. Only while its activity is due and not logged,
   on the person's own days, and never on a sheet that has run out, whose last day is no longer today.
   */
  @ViewBuilder
  private func check(_ row: Row, _ day: Day) -> some View {
    let letters = Array(row.month)
    let state = letters.indices.contains(day.monthToday) ? letters[day.monthToday] : "-"
    let circle = Check(state: state, ink: color(theme.inks[row.hue]), tick: color(theme.onHue), looks: theme.hues[row.hue] ?? [:])
      .frame(width: 16, height: 16)
      .frame(width: 21, height: 18, alignment: .leading)
      .contentShape(Rectangle())
    if shown.open, !shown.stale, day.due.contains(row.id) {
      Button(intent: MarkOnWidgetIntent(activityId: row.id, date: day.date)) { circle }
        .buttonStyle(.plain)
        .accessibilityLabel(row.mark)
    } else {
      circle.accessibilityHidden(true)
    }
  }
}

/// A row of days, a letter each. With no `side`, the days are as large as fit the width.
struct Strip: View {
  let letters: String
  let looks: [String: Look]
  let today: Int
  let ring: Color
  let ringWidth: CGFloat
  let gap: CGFloat
  let side: CGFloat?

  var body: some View {
    Canvas { context, size in
      let cells = Array(letters)
      guard !cells.isEmpty else {
        return
      }
      let count = CGFloat(cells.count)
      let side = self.side ?? min(size.height, ((size.width - gap * (count - 1)) / count * 2).rounded(.down) / 2)
      let top = (size.height - side) / 2
      for (i, letter) in cells.enumerated() {
        guard let look = looks[String(letter)] else {
          continue
        }
        let frame = CGRect(x: CGFloat(i) * (side + gap), y: top, width: side, height: side)
        draw(look, in: frame, context, ring: i == today ? ring : nil, ringWidth: ringWidth)
      }
    }
  }
}

/// A row's check: today's state in a circle, in the row's own colour.
struct Check: View {
  let state: Character
  let ink: Color
  let tick: Color
  let looks: [String: Look]

  var body: some View {
    Canvas { context, size in
      let frame = CGRect(origin: .zero, size: size)
      let ring = Path(ellipseIn: frame.insetBy(dx: 0.75, dy: 0.75))
      switch state {
      case "p", "a":
        context.stroke(ring, with: .color(ink), lineWidth: 1.5)
      case "d":
        context.fill(Path(ellipseIn: frame), with: .color(ink))
        var mark = Path()
        mark.move(to: CGPoint(x: size.width * 0.28, y: size.height * 0.52))
        mark.addLine(to: CGPoint(x: size.width * 0.44, y: size.height * 0.68))
        mark.addLine(to: CGPoint(x: size.width * 0.73, y: size.height * 0.36))
        context.stroke(mark, with: .color(tick), style: StrokeStyle(lineWidth: 1.75, lineCap: .round, lineJoin: .round))
      case "m":
        var lower = context
        lower.clip(to: Path(ellipseIn: frame))
        lower.fill(Path(CGRect(x: 0, y: size.height / 2, width: size.width, height: size.height / 2)), with: .color(ink))
        context.stroke(ring, with: .color(ink), lineWidth: 1.5)
      default:
        if let look = looks[state == "s" ? "s" : "-"] {
          draw(look, in: frame, context, ring: nil, ringWidth: 0, round: true)
        }
      }
    }
  }
}

/// A day's cell, as src/ui/Cell.tsx draws it from the same look.
func draw(_ look: Look, in frame: CGRect, _ context: GraphicsContext, ring: Color?, ringWidth: CGFloat, round: Bool = false) {
  let side = frame.width
  let radius = max(1.5, side * 0.3)
  let shape = { (inset: CGFloat) -> Path in
    let inner = frame.insetBy(dx: inset, dy: inset)
    return round || look.r == true ? Path(ellipseIn: inner) : Path(roundedRect: inner, cornerRadius: max(0, radius - inset), style: .continuous)
  }
  context.fill(shape(0), with: .color(color(look.f)))
  if let half = look.h {
    var lower = context
    lower.clip(to: shape(0))
    lower.fill(Path(CGRect(x: frame.minX, y: frame.midY, width: side, height: side / 2)), with: .color(color(half)))
  }
  // Inside the cell, and never so wide that it closes a small one.
  let line = min(look.w, side / 5)
  if line > 0 {
    context.stroke(shape(line / 2), with: .color(color(look.l)), style: StrokeStyle(lineWidth: line, dash: look.x == true ? [2, 2] : []))
  }
  if let dash = look.k {
    context.fill(Path(CGRect(x: frame.midX - side / 4, y: frame.midY - 0.5, width: side / 2, height: 1)), with: .color(color(dash)))
  }
  if let bars = look.b {
    for x in [frame.midX - side / 10 - 1, frame.midX + side / 10] {
      context.fill(Path(CGRect(x: x, y: frame.midY - side / 4, width: 1, height: side / 2)), with: .color(color(bars)))
    }
  }
  if let ring {
    context.stroke(shape(ringWidth / 2), with: .color(ring), lineWidth: ringWidth)
  }
}
