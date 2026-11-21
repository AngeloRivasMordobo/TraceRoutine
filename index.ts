/**
 * The app's entry point (TR-151). The reminders' background task is defined first: on Android, Done or Minimum
 * tapped on a reminder with the app closed starts this JavaScript with no screen, and TaskManager drops a task it
 * cannot find. The reminders' service comes next (on Android the task file already loads it): on iOS it starts
 * listening for taps, and reads the one that launched the app, the moment it loads, and left to Expo Router it would
 * load only once the routes are built. Expo Router's entry comes last, as its docs ask of a custom entry point.
 */
import './src/reminders/backgroundTask';
import './src/reminders/service';
import 'expo-router/entry';
