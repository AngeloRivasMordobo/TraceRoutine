// The home-screen widget on iOS (TR-91): a WidgetKit extension of the app, which @bacons/apple-targets adds to the Xcode
// project from this folder at prebuild. app.config.js applies that plugin, and gives the app the group it shares with
// the widget, only with IOS_WIDGET=1: a build made without the flag has no widget at all.
//
// The widget has no rules of its own and no database: it draws the sheet the app leaves (modules/widget/README.md).
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'TraceRoutineWidget',
  displayName: 'TraceRoutine',
  bundleIdentifier: '.widget',
  // A check that marks the day is a button in a widget, which iOS 17 brought. An older iPhone gets the app without it.
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'AppIntents'],
  entitlements: { 'com.apple.security.application-groups': config.ios?.entitlements?.['com.apple.security.application-groups'] ?? [] },
  // The ground before the app has left a sheet: each theme's own (src/ui/tokens.ts; storeConfig.test.ts compares them).
  colors: { $widgetBackground: { light: '#e4e7f5', dark: '#161826' }, $accent: '#9184d9' },
});
