// Extends app.json. Adds the Sentry plugin only when the org/project are configured,
// so the repo never contains account identifiers and a checkout without secrets still builds.
//
// AdMob (TR-165): the Google Mobile Ads SDK needs an App ID in the native config, or the app closes as it starts. A
// production build (`eas build --profile production`) takes the real ones from src/ads/admob.json (created in AdMob
// on 2026-12-13), each platform only with its banner unit; a platform without both would take Google's sample App ID,
// as every other build does (development, preview, qa, a local `expo run`). `extra.adsBuild` tells the app which kind
// of build it is: a production build asks for its real unit, or for no ad at all if it has none (src/ads/config.ts);
// any other build asks for Google's test banner. No App Tracking Transparency prompt (no userTrackingUsageDescription):
// every ad is non-personalised (src/ads/policy.ts).
const admob = require('./src/ads/admob.json');

const SAMPLE_APP_IDS = {
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
};
const publisherDigits = admob.publisherId.replace(/^pub-/, '');
const isAppId = (id) => new RegExp(`^ca-app-pub-${publisherDigits}~\\d{10}$`).test(id);
const isUnitId = (id) => new RegExp(`^ca-app-pub-${publisherDigits}/\\d{10}$`).test(id);

// Google's SKAdNetwork identifiers for AdMob (https://developers.google.com/admob/ios/quick-start#update_your_infoplist),
// in Google's order. They let an ad network count an install without any identifier of the person: no tracking.
const SKADNETWORK_IDS = [
  'cstr6suwn9', '4fzdc2evr5', '2fnua5tdw4', 'ydx93a7ass', 'p78axxw29g', 'v72qych5uu', 'ludvb6z3bs', 'cp8zw746q7',
  '3sh42y64q3', 'c6k4g5qg8m', 's39g8k73mm', 'wg4vff78zm', '3qy4746246', 'f38h382jlk', 'hs6bdukanm', 'mlmmfzh3r3',
  'v4nxqhlyqp', 'wzmmz9fp6w', 'su67r6k2v3', 'yclnxrl5pm', 't38b2kh725', '7ug5zh24hu', 'gta9lk7p23', 'vutu7akeur',
  'y5ghdn5j9k', 'v9wttpbfk9', 'n38lu8286q', '47vhws6wlr', 'kbd757ywx3', '9t245vhmpl', 'a2p9lx4jpn', '22mmun2rn5',
  '44jx6755aq', 'k674qkevps', '4468km3ulz', '2u9pt9hc89', '8s468mfl3y', 'klf5c3l5u5', 'ppxm28t8ap', 'kbmxgpxpgc',
  'uw77j35x4d', '578prtvx9j', '4dzt52r2t5', 'tl55sbb4fm', 'c3frkrj4fj', 'e5fvkxwrpn', '8c4e2ghe7u', '3rd42ekr43',
  '97r2b46745', '3qcr597p9d',
].map((id) => `${id}.skadnetwork`);

/** The folder the iOS app and its widget share (TR-91). modules/widget/ios and targets/widget name the same one. */
const IOS_WIDGET_GROUP = 'group.app.traceroutine';

module.exports = ({ config }) => {
  const production = process.env.EAS_BUILD_PROFILE === 'production';
  const ids = admob.production;
  const appId = (platform) =>
    production && isAppId(ids.appIds[platform]) && isUnitId(ids.bannerUnits[platform]) ? ids.appIds[platform] : SAMPLE_APP_IDS[platform];

  let plugins = [
    ...(config.plugins ?? []),
    [
      'react-native-google-mobile-ads',
      {
        androidAppId: appId('android'),
        iosAppId: appId('ios'),
        skAdNetworkItems: SKADNETWORK_IDS,
        // Google's measurement starts with the first ad request, not as the app opens.
        delayAppMeasurementInit: true,
      },
    ],
  ];
  if (process.env.SENTRY_ORG && process.env.SENTRY_PROJECT) {
    plugins.push(['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: 'https://sentry.io/' }]);
  }
  // The health link (TR-101), off until a build asks for it: the stores want a declaration for what it adds.
  if (process.env.EXPO_PUBLIC_HEALTH === '1') plugins = require('./plugins/withHealth').plugins(plugins);
  // The home-screen widget on iOS (TR-91), off until a build asks for it with IOS_WIDGET=1: the plugin adds the widget's
  // own target from targets/widget, and the app and the widget get the group they share files in. A build made
  // without the flag has neither, and the app's side of the widget (modules/widget/ios) then does nothing. The Apple
  // team the plugin signs the target for comes from the environment, never from the repo.
  let ios = config.ios;
  if (process.env.IOS_WIDGET === '1') {
    plugins.push(['@bacons/apple-targets', process.env.APPLE_TEAM_ID ? { appleTeamId: process.env.APPLE_TEAM_ID } : {}]);
    ios = { ...ios, entitlements: { ...ios?.entitlements, 'com.apple.security.application-groups': [IOS_WIDGET_GROUP] } };
  }
  return { ...config, ios, plugins, extra: { ...config.extra, adsBuild: production ? 'production' : 'test' } };
};
