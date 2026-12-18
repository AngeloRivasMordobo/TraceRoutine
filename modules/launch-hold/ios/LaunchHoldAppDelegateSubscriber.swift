import ExpoModulesCore
import UIKit

/**
 Keeps the app awake for a moment when iOS starts it in the background (TR-151).

 Done or Minimum on a reminder log the day without opening the app. With the app closed, iOS starts it in the
 background for the button and lets it run only until the tap is answered. expo-notifications answers at once, before
 any JavaScript has loaded, so iOS suspended the app about a second later: the day was logged only the next time the
 app was opened, and never if iOS had dropped the suspended app by then (seen on the iOS 26.5 simulator on
 2026-12-02, in the system's log: "background notification action" released 0.06 s after the tap, the app suspended
 1.1 s later, nothing written).

 A background task holds the app awake while the JavaScript loads, reads that tap (`launchResponse()` in
 src/reminders/service.ts), logs the day and plans the reminders again. Nothing tells this file when that is done, so
 the task ends after `seconds`, or earlier if iOS asks for it back. It starts only when the app is launched in the
 background, which for this app is a reminder's button, or Siri and the Shortcuts app (TR-172): it has no background
 modes. It needs none, and no permission.
 */
public class LaunchHoldAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  /// How long the app is kept awake at most. iOS gives a background task about 30 seconds.
  static let seconds: TimeInterval = 20

  private var task: UIBackgroundTaskIdentifier = .invalid

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    guard application.applicationState == .background else {
      return true
    }
    task = application.beginBackgroundTask(withName: "TraceRoutine reminder button") { [weak self] in
      self?.end(application)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.seconds) { [weak self] in
      self?.end(application)
    }
    return true
  }

  /// Ends the task once, from the timer or when iOS takes the time back. A task never ended gets the app killed.
  private func end(_ application: UIApplication) {
    guard task != .invalid else {
      return
    }
    application.endBackgroundTask(task)
    task = .invalid
  }
}
