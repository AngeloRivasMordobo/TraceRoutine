// Links the health libraries (TR-101) only in a build made with EXPO_PUBLIC_HEALTH=1. package.json
// (expo.autolinking, "exclude") keeps them out of every build by their own names, so a build that does not ask for
// them carries none of their native code. With the flag each one comes back here under a name the list does not hold,
// for the one platform that uses it. The health link's app config is plugins/withHealth.js, behind the same flag.
const { dirname } = require('node:path');

const folder = (name) => dirname(require.resolve(`${name}/package.json`));
const iosOnly = (name) => ({ root: folder(name), platforms: { android: null } });

const health = () => ({
  // HealthKit, with the two pods it is built on.
  'health-kit': iosOnly('@kingstinct/react-native-healthkit'),
  'health-kit-core': iosOnly('@react-native-healthkit/core'),
  'health-kit-nitro': iosOnly('react-native-nitro-modules'),
  // Its own Expo module stays out: it only hands the activity to the library, which withHealth.js does in MainActivity.
  'health-connect': { root: folder('react-native-health-connect'), platforms: { ios: null } },
});

module.exports = { dependencies: process.env.EXPO_PUBLIC_HEALTH === '1' ? health() : {} };
