# The app's own iOS module (TR-151), linked by Expo's autolinking from `modules/`. It has no JavaScript side:
# see LaunchHoldAppDelegateSubscriber.swift.
Pod::Spec.new do |s|
  s.name           = 'LaunchHold'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the app awake for a moment when iOS starts it in the background.'
  s.description    = 'TraceRoutine: Done or Minimum tapped on a reminder with the app closed starts the app in the background. This keeps it awake long enough to log the day.'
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
