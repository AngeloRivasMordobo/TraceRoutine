/**
 * iOS and the web have no reminder task (see backgroundTask.android.ts): iOS launches the app for a reminder's
 * button, and src/reminders/service.ts reads that tap at launch. Empty, so expo-task-manager stays out of their bundles.
 */
export {};
