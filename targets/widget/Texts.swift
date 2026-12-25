import Foundation

/**
 The widget's name and line in the gallery where one adds it. They are the app's own texts (src/i18n, `widget.name` and
 `widget.about`), copied here because iOS asks for them before the app has left a sheet; src/release/storeConfig.test.ts
 compares them. Every other word on the widget comes from the sheet.
 */
enum Texts {
  static let name = ["en": "Your grid", "es": "Tu cuadrícula"]
  static let about = ["en": "Your week in the small size, your month in the medium one.", "es": "Tu semana en pequeño, tu mes en mediano."]

  /// The app's language once it has left a sheet; before that, the phone's.
  static func lang() -> String {
    let lang = Files.sheet()?.lang ?? Locale.preferredLanguages.first.map { String($0.prefix(2)) } ?? "en"
    return name[lang] == nil ? "en" : lang
  }
}
