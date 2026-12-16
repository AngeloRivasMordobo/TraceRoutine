// Extends app.json. Adds the Sentry plugin only when the org/project are configured,
// so the repo never contains account identifiers and a checkout without secrets still builds.
module.exports = ({ config }) => {
  let plugins = [...(config.plugins ?? [])];
  if (process.env.SENTRY_ORG && process.env.SENTRY_PROJECT) {
    plugins.push(['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: 'https://sentry.io/' }]);
  }
  // The health link (TR-101), off until a build asks for it: the stores want a declaration for what it adds.
  if (process.env.EXPO_PUBLIC_HEALTH === '1') plugins = require('./plugins/withHealth').plugins(plugins);
  return { ...config, plugins };
};
