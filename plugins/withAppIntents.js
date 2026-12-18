// iOS only: puts the app's intents, what Siri and the Shortcuts app can do with it (TR-172), in the app's own target,
// the one place iOS looks for them and their phrases. A pod of modules/ cannot hold them.
//
// The Swift names each text in English. The translations come from src/i18n, like every other text of the app, and are
// written where iOS reads them: <lang>.lproj/AppShortcuts.strings for the phrases said to Siri, Localizable.strings
// for the rest. A phrase's {app} and {activity} become the names iOS gives them.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const SWIFT = join(__dirname, '..', 'modules', 'shortcuts', 'app', 'TraceRoutineIntents.swift');
const TEXTS = { en: require('../src/i18n/en.json').shortcuts, es: require('../src/i18n/es.json').shortcuts };
const TABLES = {
  'AppShortcuts.strings': ['markPhrase', 'markPhraseDone', 'markPhraseAsk', 'leftPhrase', 'leftPhraseMore'],
  'Localizable.strings': ['markTitle', 'markAbout', 'markSummary', 'markShort', 'leftTitle', 'leftAbout', 'activity', 'which', 'stale'],
};

const native = (text) => text.replace('{app}', '${applicationName}').replace('{activity}', '${activity}').replace(/["\\]/g, '\\$&');

/** Each table's lines for each language: the English text, as the Swift names it, and the language's own. */
const localesMap = (keys) =>
  Object.fromEntries(Object.entries(TEXTS).map(([lang, texts]) => [lang, Object.fromEntries(keys.map((key) => [`"${native(TEXTS.en[key])}"`, native(texts[key])]))]));

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withAppIntents = (config) =>
  withXcodeProject(
    IOSConfig.XcodeProjectFile.withBuildSourceFile(config, { filePath: 'TraceRoutineIntents.swift', contents: readFileSync(SWIFT, 'utf8'), overwrite: true }),
    async (cfg) => {
      const projectName = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
      const supportingDirectory = join(cfg.modRequest.platformProjectRoot, projectName, 'Supporting');
      for (const [fileName, keys] of Object.entries(TABLES)) {
        cfg.modResults = await IOSConfig.Locales.writeStringsFile({ localesMap: localesMap(keys), supportingDirectory, fileName, projectName, project: cfg.modResults });
      }
      return cfg;
    },
  );

module.exports = withAppIntents;
module.exports.localesMap = localesMap;
module.exports.TABLES = TABLES;
