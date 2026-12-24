/**
 * TR-68 / TR-69 on the first iOS release (owner decision, 2026-10-19): an iPhone that sells nothing shows
 * no Pro card, no line that implies a paid tier and, at the limit of 5 active activities, a neutral message
 * with no upsell. Android keeps the Pro section and the "About Pro" way out that are live on Google Play.
 * That is a build with no store key, as 1.0.0 and 1.0.1 are. A build that carries a store's key sells Pro on that
 * platform, an iPhone included, and the alerts lead to the Pro screen (TR-96, owner decision 2026-12-20). The
 * repository holds both keys since 2026-12-24, so the app as it is built sells on both.
 * src/release/iosScreens.test.ts renders Settings and the editor to check that the screens use these rules.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LANGS, t } from '../i18n';
import { setKeysForTests } from '../purchases/config';
import { PURCHASE_WORDS, stringKeys } from '../test/copy';
import { newDraft } from '../ui/editor/editorModel';
import { FREE_ACTIVE_LIMIT, freeLimitPrompt, frequencyHelp, importWithinLimit, isActive, passesActiveLimit, PRO_ONLY_KEYS, proRoute, showsPro, warnsAtLimitOnOpen } from './limits';

/** A build with no store key: it sells nothing on either platform. */
const NO_KEYS = { ios: '', android: '' };

/** Everyday words that the purchase pattern also catches, and what they mean where the app shows them. */
const NOT_AN_UPSELL: Record<string, string> = {
  'today.freeDay': '"Free day" / "Día libre": a day with nothing due',
  'today.confirm': '"Listo" is the Spanish "Done" button',
  'templates.done': '"Listo" is the Spanish "Done" button, under a template\'s activity in the editor',
  'stats.tooEarly': '"Aún es pronto": too early to tell',
  'stats.tooEarlyPatterns': '"Aún es pronto": too early to tell',
};

const readsAsUpsell = (key: string) => LANGS.some((lang) => PURCHASE_WORDS.test(t(key, { limit: FREE_ACTIVE_LIMIT, left: 2 }, lang)));
const proOnly = (key: string) => (PRO_ONLY_KEYS as readonly string[]).includes(key);

describe('free limit', () => {
  it('stays at 5 active activities on every platform', () => {
    expect(FREE_ACTIVE_LIMIT).toBe(5);
  });
});

describe('what counts against the limit', () => {
  const today = '2026-10-19';
  const mk = (id: string, extra: Partial<ReturnType<typeof newDraft>> = {}) => ({ ...newDraft(id, '2026-10-01'), name: id, ...extra });
  const five = ['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => mk(id));

  it('counts activities that are neither archived nor past their end date', () => {
    expect(isActive(mk('x'), today)).toBe(true);
    expect(isActive(mk('x', { end: today }), today)).toBe(true); // its last day is still today
    expect(isActive(mk('x', { archived: true }), today)).toBe(false);
    expect(isActive(mk('x', { end: '2026-10-18' }), today)).toBe(false);
  });
  it('stops a sixth new activity, not a fifth', () => {
    expect(passesActiveLimit(five, mk('new'), today)).toBe(true);
    expect(passesActiveLimit(five.slice(1), mk('new'), today)).toBe(false);
  });
  it('stops an archived activity coming back while 5 are active (Unarchive used to skip the check)', () => {
    const archived = mk('old', { archived: true });
    expect(passesActiveLimit([...five, archived], { ...archived, archived: false }, today)).toBe(true);
    expect(passesActiveLimit([...five.slice(1), archived], { ...archived, archived: false }, today)).toBe(false);
  });
  it('stops an ended activity coming back with a later end date while 5 are active', () => {
    const ended = mk('old', { end: '2026-10-10' });
    expect(passesActiveLimit([...five, ended], { ...ended, end: null }, today)).toBe(true);
  });
  it('never stops editing or archiving one that is already active, even over the limit', () => {
    const six = [...five, mk('a6')];
    expect(passesActiveLimit(six, { ...six[0], name: 'Renamed' }, today)).toBe(false);
    expect(passesActiveLimit(six, { ...six[0], archived: true }, today)).toBe(false);
  });
  it('on iOS says so as the editor opens for a new activity; Android keeps the alert on Create only', () => {
    expect(warnsAtLimitOnOpen('ios')).toBe(true);
    expect(warnsAtLimitOnOpen('android')).toBe(false);
  });
  it('lets an archived or ended activity be saved as it is', () => {
    const archived = mk('old', { archived: true });
    expect(passesActiveLimit([...five, archived], { ...archived, name: 'Renamed' }, today)).toBe(false);
  });
});

describe('what a backup import brings in active (TR-161)', () => {
  const today = '2026-10-19';
  const mk = (id: string, extra: Partial<ReturnType<typeof newDraft>> = {}) => ({ ...newDraft(id, '2026-10-01'), name: id, ...extra });
  const six = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((id) => mk(id));
  const archivedIds = (activities: { id: string; archived?: boolean }[]) => activities.filter((a) => a.archived).map((a) => a.id);

  it('takes the first 5 active ones of the file on a Replace and brings the rest in archived on the day of the import', () => {
    const { activities, archived } = importWithinLimit([], six, today);
    expect(archived).toBe(1);
    expect(activities.map((a) => a.id)).toEqual(six.map((a) => a.id));
    expect(activities[5]).toEqual({ ...six[5], archived: true, archivedOn: today });
    expect(activities.slice(0, 5)).toEqual(six.slice(0, 5));
    expect(six[5].archived).toBe(false); // the file's own activity is left as it was
  });
  it('can archive more on a Replace than on a Merge, on a phone already over the limit, so the preview names both', () => {
    // 6 active on the phone (a backup imported by build 1.0.0), and a backup of the same 6: a Merge keeps them all.
    expect(importWithinLimit(six, six, today).archived).toBe(0);
    expect(importWithinLimit([], six, today).archived).toBe(1);
  });
  it('keeps the last copy of an id the file lists twice, where the first one was, as the import writes it', () => {
    const renamed = mk('a1', { name: 'Walk' });
    const { activities, archived } = importWithinLimit([], [...six, renamed], today);
    expect(activities.map((a) => a.id)).toEqual(six.map((a) => a.id));
    expect(activities[0].name).toBe('Walk');
    expect(archived).toBe(1);
    expect(archivedIds(activities)).toEqual(['a6']);
  });
  it('counts an activity ended before today, here or in the file, as not active', () => {
    const ended = mk('ended', { end: '2026-10-18' });
    const { archived, activities } = importWithinLimit(['h1', 'h2', 'h3', 'h4'].map((id) => mk(id)).concat(mk('h5', { end: '2026-10-01' })), [ended, mk('b1'), mk('b2')], today);
    expect(archived).toBe(1);
    expect(archivedIds(activities)).toEqual(['b2']);
    expect(activities[0]).toBe(ended);
  });
});

describe('Pro in a build that sells it (TR-96)', () => {
  // A build sells Pro on a platform when src/purchases/revenuecat.json holds that store's key. The repository holds
  // both since 2026-12-24, so this block is the app as it is built today.
  afterEach(() => setKeysForTests(null));
  const KEYS = { ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' };
  it("the repository's own build sells on both platforms: both may talk about Pro, and both lead to the Pro screen", () => {
    setKeysForTests(null);
    for (const os of ['ios', 'android']) {
      expect(showsPro(os), os).toBe(true);
      expect(proRoute(os), os).toBe('/pro');
      expect(freeLimitPrompt(os).body, os).toBe('settings.freeLimitBodySold');
      expect(frequencyHelp(os), os).toBe('freq.neverPaid');
    }
  });
  it('an iPhone may talk about Pro only where its build sells it', () => {
    setKeysForTests(NO_KEYS);
    expect(showsPro('ios')).toBe(false);
    setKeysForTests({ ios: '', android: KEYS.android });
    expect(showsPro('ios')).toBe(false); // Google Play's key sells nothing on an iPhone
    expect(proRoute('ios')).toBe('/(tabs)/settings');
    expect(proRoute('android')).toBe('/pro');
    setKeysForTests(KEYS);
    expect(showsPro('ios')).toBe(true);
    expect(proRoute('ios')).toBe('/pro');
  });
  it('the limit alert is the same on both platforms: what Pro does now, and "About Pro" to the Pro screen', () => {
    setKeysForTests(KEYS);
    for (const os of ['ios', 'android']) {
      expect(freeLimitPrompt(os), os).toEqual({
        title: 'settings.freeLimitTitle',
        body: 'settings.freeLimitBodySold',
        buttons: [
          { label: 'editor.cancel', goTo: null },
          { label: 'settings.freeLimitArchive', goTo: '/(tabs)/settings' },
          { label: 'settings.freeLimitPro', goTo: '/pro' },
        ],
      });
    }
    expect(t('settings.freeLimitBodySold', undefined, 'en')).toBe('Archive one you no longer use (its history is kept), or get TraceRoutine Pro, which has no limit.');
    expect(t('settings.freeLimitBodySold', undefined, 'es')).toBe('Puedes archivar una que ya no uses (su historial se conserva) o pasar a TraceRoutine Pro, que no tiene límite.');
  });
  it('promises nothing for later in the words of a build that sells: no "when it\'s ready", no "soon"', () => {
    for (const key of ['settings.proBodySold', 'settings.proSee', 'settings.proOwned', 'settings.freeLimitBodySold', 'share.limitProBodySold', 'templates.proHintSold']) {
      expect(PRO_ONLY_KEYS as readonly string[], key).toContain(key);
      for (const lang of LANGS) expect(t(key, { date: 'x' }, lang), `${key} (${lang})`).not.toMatch(/ready|listo|soon|pronto/i);
    }
  });
  it('frequencies stay free, and the card says so', () => {
    setKeysForTests(KEYS);
    for (const os of ['ios', 'android']) expect(frequencyHelp(os), os).toBe('freq.neverPaid');
    expect(t('settings.proBodySold', undefined, 'en')).toContain('Every frequency stays free.');
    expect(t('settings.proBodySold', undefined, 'es')).toContain('Todas las frecuencias siguen gratis.');
  });
  it('with Pro there is no limit: any number active, and a backup comes in whole', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ ...newDraft(`a${i}`, '2026-12-01'), name: `a${i}` }));
    const sixth = { ...newDraft('sixth', '2026-12-01'), name: 'sixth' };
    expect(passesActiveLimit(five, sixth, '2026-12-20', false)).toBe(true);
    expect(passesActiveLimit(five, sixth, '2026-12-20', true)).toBe(false);
    const backup = Array.from({ length: 8 }, (_, i) => ({ ...newDraft(`b${i}`, '2026-12-01'), name: `b${i}` }));
    expect(importWithinLimit([], backup, '2026-12-20', false).archived).toBe(3);
    expect(importWithinLimit([], backup, '2026-12-20', true)).toEqual({ activities: backup, archived: 0 });
    expect(importWithinLimit(five, backup, '2026-12-20', true).archived).toBe(0);
  });
});

describe('Pro on an iPhone that sells nothing (iOS v1): a build with no store key', () => {
  // What builds 1.0.0 and 1.0.1 are, and what the app goes back to if a key is ever taken out of the file.
  beforeEach(() => setKeysForTests(NO_KEYS));
  afterEach(() => setKeysForTests(null));
  it('hides the Pro card on iOS', () => {
    expect(showsPro('ios')).toBe(false);
  });
  it('keeps the Pro card on Android, as live on Google Play', () => {
    expect(showsPro('android')).toBe(true);
    expect(showsPro('web')).toBe(true);
  });
  it('states the limit on iOS with no Pro button, and leads to the activities', () => {
    expect(freeLimitPrompt('ios')).toEqual({
      title: 'settings.activeLimitTitle',
      body: 'settings.activeLimitBody',
      buttons: [
        { label: 'editor.cancel', goTo: null },
        { label: 'settings.activeLimitSee', goTo: '/(tabs)/month' },
      ],
    });
  });
  it('keeps the Android alert as it was: free-plan copy, See archived and About Pro', () => {
    expect(freeLimitPrompt('android')).toEqual({
      title: 'settings.freeLimitTitle',
      body: 'settings.freeLimitBody',
      buttons: [
        { label: 'editor.cancel', goTo: null },
        { label: 'settings.freeLimitArchive', goTo: '/(tabs)/settings' },
        { label: 'settings.freeLimitPro', goTo: '/(tabs)/settings' },
      ],
    });
  });
  it('words the whole iOS alert, buttons included, without upsell or "when it is ready", in both languages', () => {
    const { title, body, buttons } = freeLimitPrompt('ios');
    for (const lang of LANGS) {
      const text = [t(title, { limit: FREE_ACTIVE_LIMIT }, lang), t(body, undefined, lang), ...buttons.map((b) => t(b.label, undefined, lang))].join(' ');
      expect(text).not.toMatch(/\b[a-z]+\.[a-zA-Z]+\b/); // every key resolved to a text
      expect(text).toContain(String(FREE_ACTIVE_LIMIT));
      expect(text).not.toMatch(PURCHASE_WORDS);
    }
    expect(t(title, { limit: 5 }, 'en')).toBe('You have 5 active activities');
    expect(t(title, { limit: 5 }, 'es')).toBe('Tienes 5 actividades activas');
  });
  it('tells iOS users where archiving is, since the alert can no longer send them to the archived list', () => {
    expect(t('settings.activeLimitBody', undefined, 'en')).toContain(t('editor.archive', undefined, 'en'));
    expect(t('settings.activeLimitBody', undefined, 'es')).toContain(t('editor.archive', undefined, 'es'));
  });
  it('the Android copy it replaces does carry the upsell, so the check above means something', () => {
    const { body } = freeLimitPrompt('android');
    for (const lang of LANGS) expect(t(body, undefined, lang)).toMatch(PURCHASE_WORDS);
  });
  it('drops "never a paid feature" from the editor on iOS only', () => {
    expect(frequencyHelp('ios')).toBeNull();
    expect(frequencyHelp('android')).toBe('freq.neverPaid');
  });
});

describe('purchase copy across the whole app', () => {
  it('no text outside the Pro-only list reads like an upsell, in either language', () => {
    const offenders = stringKeys().filter((key) => !proOnly(key) && !(key in NOT_AN_UPSELL) && readsAsUpsell(key));
    expect(offenders).toEqual([]);
  });
  it('the Pro-only list holds real keys that are purchase copy', () => {
    const keys = stringKeys();
    for (const key of PRO_ONLY_KEYS) {
      expect(keys).toContain(key);
      expect(readsAsUpsell(key)).toBe(true);
    }
  });
  it('the everyday-word exceptions are still needed', () => {
    for (const key of Object.keys(NOT_AN_UPSELL)) expect(readsAsUpsell(key)).toBe(true);
  });
  it('nothing the iOS models pick is on the Pro-only list, on an iPhone that sells nothing', () => {
    setKeysForTests(NO_KEYS);
    try {
      const { title, body, buttons } = freeLimitPrompt('ios');
      for (const key of [title, body, ...buttons.map((b) => b.label)]) expect(proOnly(key)).toBe(false);
      expect(frequencyHelp('ios')).toBeNull();
    } finally {
      setKeysForTests(null);
    }
  });
});
