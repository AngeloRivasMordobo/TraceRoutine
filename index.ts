/**
 * The app's entry point (TR-151). The reminders' background task is defined first: on Android, Done or Minimum
 * tapped on a reminder with the app closed starts this JavaScript with no screen, and TaskManager drops a task it
 * cannot find. Expo Router's entry comes last, as its docs ask of a custom entry point.
 */
import './src/reminders/backgroundTask';
import 'expo-router/entry';
