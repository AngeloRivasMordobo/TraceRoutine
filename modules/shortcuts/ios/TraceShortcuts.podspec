# The app's own module for Siri, the Shortcuts app and Android's launcher (TR-172), linked by Expo's autolinking from
# `modules/`. This pod keeps the files; the intents Siri finds are in ../app, built with the app (plugins/withAppIntents.js).
Pod::Spec.new do |s|
  s.name           = 'TraceShortcuts'
  s.version        = '1.0.0'
  s.summary        = 'What Siri and the Shortcuts app read of TraceRoutine, and the days they mark.'
  s.description    = 'TraceRoutine: keeps the sheet the app leaves for Siri and the days marked from it until the app logs them.'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Mordobo'
  s.homepage       = 'https://github.com/AngeloRivasMordobo/TraceRoutine'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/AngeloRivasMordobo/TraceRoutine.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
