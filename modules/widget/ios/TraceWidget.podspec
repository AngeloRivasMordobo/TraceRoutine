# The app's side of its home-screen widget on iOS (TR-91), linked by Expo's autolinking from `modules/`. This pod keeps
# the files the widget draws from; the widget itself is the extension in ../../../targets/widget, a target of its own.
Pod::Spec.new do |s|
  s.name           = 'TraceWidget'
  s.version        = '1.0.0'
  s.summary        = 'What the home-screen widget of TraceRoutine draws from, and the days marked on it.'
  s.description    = 'TraceRoutine: keeps the sheet the app leaves for its home-screen widget and the days marked on it until the app logs them.'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Mordobo'
  s.homepage       = 'https://github.com/AngeloRivasMordobo/TraceRoutine'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/AngeloRivasMordobo/TraceRoutine.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WidgetKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
