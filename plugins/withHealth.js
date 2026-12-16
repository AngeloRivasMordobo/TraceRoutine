// Everything the health link (TR-101) adds to the native projects, in this one file. app.config.js applies it only with
// EXPO_PUBLIC_HEALTH=1, so a build made without the flag declares nothing about health: no HealthKit entitlement or
// purpose string on iOS, no health permission on Android. react-native.config.js keeps the libraries out by the same
// flag. Read only: no sharing purpose string, no write permission, and no background delivery.
const { createRunOncePlugin, withGradleProperties, withMainActivity } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

/**
 * The languages' strings with the purpose iOS shows over the data it asks for, in place of app.json's locales/*.json.
 * No quote marks in them: Expo writes them into .strings as they are.
 */
const LOCALES = { en: './locales/en.health.json', es: './locales/es.health.json' };

/** Health Connect shows these to the person who links an activity, one at a time: src/health/healthConnect.ts asks only for the one linked. */
const PERMISSIONS = ['android.permission.health.READ_STEPS', 'android.permission.health.READ_EXERCISE', 'android.permission.health.READ_SLEEP'];

/** Health Connect's client needs Android 8; the rest of the app runs from Android 7. */
const MIN_SDK = '26';

/** The public policy (src/about/links.ts), which Health Connect opens from its own permission screens. */
const POLICY = 'https://angelorivasmordobo.github.io/TraceRoutine/privacy.html';

const POLICY_CODE = `  // Health Connect's permission screens link to the app's privacy policy (TR-101).
  private fun openHealthPolicy(intent: android.content.Intent?) {
    val action = intent?.action
    if (action != "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" && action != "android.intent.action.VIEW_PERMISSION_USAGE") return
    val page = if (java.util.Locale.getDefault().language == "es") "${POLICY}" else "${POLICY}#en"
    try {
      startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(page)))
    } catch (e: android.content.ActivityNotFoundException) {
      // No browser: the app stays open, and Settings has the same link.
    }
  }

  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    openHealthPolicy(intent)
  }
`;
// The library's permission request needs the activity before it starts. Its own Expo module would hand it over, and
// react-native.config.js leaves that module out.
const CREATE_CODE = `    dev.matinzd.healthconnect.permissions.HealthConnectPermissionDelegate.setPermissionDelegate(this)
    if (savedInstanceState == null) openHealthPolicy(intent)`;

/** MainActivity with both pieces in it. Throws when the template no longer has the lines they go by. */
function mainActivity(src) {
  const withPolicy = mergeContents({ src, newSrc: POLICY_CODE, tag: 'health-policy', anchor: /class MainActivity : ReactActivity\(\) \{/, offset: 1, comment: '//' }).contents;
  return mergeContents({ src: withPolicy, newSrc: CREATE_CODE, tag: 'health-create', anchor: /super\.onCreate\(/, offset: 1, comment: '//' }).contents;
}

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withHealth = (config) => {
  // Written into the config itself, not from a mod, so `expo config` and the store tests see what the build declares.
  config.ios = {
    ...config.ios,
    entitlements: { ...config.ios?.entitlements, 'com.apple.developer.healthkit': true },
    infoPlist: { ...config.ios?.infoPlist, NSHealthShareUsageDescription: require(`../${LOCALES.en}`).ios.NSHealthShareUsageDescription },
  };
  config.android = { ...config.android, permissions: [...new Set([...(config.android?.permissions ?? []), ...PERMISSIONS])] };
  config = withGradleProperties(config, (cfg) => {
    cfg.modResults = [...cfg.modResults.filter((p) => p.key !== 'android.minSdkVersion'), { type: 'property', key: 'android.minSdkVersion', value: MIN_SDK }];
    return cfg;
  });
  config = withMainActivity(config, (cfg) => {
    cfg.modResults.contents = mainActivity(cfg.modResults.contents);
    return cfg;
  });
  // The screens Health Connect opens the app from: a rationale intent up to Android 13, an activity alias from 14.
  return require('react-native-health-connect/app.plugin')(config);
};

module.exports = createRunOncePlugin(withHealth, 'traceroutine-health', '1.0.0');
/** The app's plugins with the health ones, for app.config.js. */
module.exports.plugins = (plugins) => [
  ...plugins.map((p) => (Array.isArray(p) && p[0] === './plugins/withIosLocales' ? [p[0], LOCALES] : p)),
  './plugins/withHealth',
];
Object.assign(module.exports, { PERMISSIONS, POLICY, mainActivity });
