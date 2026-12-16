// Sentry's Metro config uploads source maps on EAS builds when SENTRY_AUTH_TOKEN is set;
// without it, it behaves like the default Expo config.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

// A release bundle holds each EXPO_PUBLIC_ value as it was when Metro transformed the file that reads it (Expo's Babel
// preset writes the value in), and Metro's cache key holds no value of the environment. `expo export` reuses that cache
// unless run with --clear, and with CI set Expo drops the --reset-cache that Gradle and Xcode pass: a bundle made
// without the QA flag after a QA one came out a QA build (src/qa.ts), and one made without analytics keys after one with
// them kept the keys. Every EXPO_PUBLIC_ value goes into the key, so a file transformed with other values is
// transformed again (TR-161, TR-76).
config.cacheVersion = [
  config.cacheVersion,
  ...Object.keys(process.env)
    .filter((name) => name.startsWith('EXPO_PUBLIC_'))
    .sort()
    .map((name) => `${name}=${process.env[name]}`),
].join('\n');

module.exports = config;
