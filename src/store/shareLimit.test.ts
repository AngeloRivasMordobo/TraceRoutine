/**
 * Who can share a month and how often (TR-92): with Pro as often as you like, with the discreet mark; without it one
 * share each calendar month, with the more visible one, on both platforms. A second try the same month meets the Pro
 * prompt on Android and, on an iPhone that sells nothing, the limit stated with no upsell. In a build that sells Pro
 * (TR-96) both platforms get the Pro prompt, and its "About Pro" leads to the Pro screen. The repository holds both
 * stores' keys since 2026-12-24, so that is the app as it is built.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatDayMonth, LANGS, t } from '../i18n';
import { setKeysForTests } from '../purchases/config';
import { PURCHASE_WORDS } from '../test/copy';
import { PRO_ONLY_KEYS } from './limits';
import { monthOf, readShareMonth, shareAccess, shareLimitPrompt, shareNote } from './shareLimit';

const proOnly = (key: string) => (PRO_ONLY_KEYS as readonly string[]).includes(key);
/** A build with no store key: it sells nothing on either platform. */
const NO_KEYS = { ios: '', android: '' };

describe('who can share a month (TR-92)', () => {
  it('with Pro: any number of times, with the discreet mark, and no share is counted', () => {
    for (const last of [null, '2026-12', '2026-11']) {
      expect(shareAccess('2026-12-02', last, true)).toEqual({ allowed: true, mark: 'discreet', counts: false, next: null });
    }
  });
  it('without Pro: the first share of a calendar month, with the more visible mark, which is counted', () => {
    expect(shareAccess('2026-12-02', null, false)).toEqual({ allowed: true, mark: 'visible', counts: true, next: null });
    expect(shareAccess('2026-12-02', '2026-11', false)).toMatchObject({ allowed: true, mark: 'visible', counts: true });
    // A share kept under a later month (the clock was set back) stops nothing.
    expect(shareAccess('2026-12-02', '2027-01', false).allowed).toBe(true);
  });
  it('without Pro: no second share the same month, until the first day of the next one', () => {
    expect(shareAccess('2026-12-02', '2026-12', false)).toEqual({ allowed: false, mark: 'visible', counts: true, next: '2027-01-01' });
    expect(shareAccess('2026-12-31', '2026-12', false).next).toBe('2027-01-01');
    expect(shareAccess('2028-02-10', '2028-02', false).next).toBe('2028-03-01'); // a leap February
    expect(shareAccess('2027-01-01', '2026-12', false).allowed).toBe(true);
  });
  it('asks the one place that says who has Pro: nobody in a store build', () => {
    expect(shareAccess('2026-12-02', null)).toMatchObject({ mark: 'visible', counts: true });
    expect(shareAccess('2026-12-02', '2026-12').allowed).toBe(false);
  });
  it('keeps the month as "2026-12", and reads nothing else as one', () => {
    expect(monthOf('2026-12-02')).toBe('2026-12');
    expect(readShareMonth('2026-12')).toBe('2026-12');
    for (const other of [undefined, null, '', '2026-13', '2026-1', '2026-12-02', 'december']) expect(readShareMonth(other), String(other)).toBeNull();
  });
});

describe('a second share in the same month, in a build with no store key (TR-92)', () => {
  beforeEach(() => setKeysForTests(NO_KEYS));
  afterEach(() => setKeysForTests(null));
  const next = (lang: (typeof LANGS)[number]) => formatDayMonth('2027-01-01', lang);
  it('on iOS states the limit and the day the next one is, with one button and no upsell, in both languages', () => {
    const { title, body, buttons } = shareLimitPrompt('ios');
    expect(buttons).toEqual([{ label: 'app.close', goTo: null }]);
    for (const key of [title, body, shareNote('ios'), ...buttons.map((b) => b.label)]) expect(proOnly(key), key).toBe(false);
    for (const lang of LANGS) {
      const text = [t(title, undefined, lang), t(body, { date: next(lang) }, lang), t(shareNote('ios'), undefined, lang), t(buttons[0].label, undefined, lang)].join(' ');
      expect(text).not.toMatch(/\b[a-z]+\.[a-zA-Z]+\b/); // every key resolved to a text
      expect(text).not.toMatch(PURCHASE_WORDS);
      expect(text).toContain(next(lang));
    }
    expect(t(body, { date: next('en') }, 'en')).toBe('You can share once each calendar month. The next one is from January 1.');
    expect(t(body, { date: next('es') }, 'es')).toBe('Puedes compartir una vez cada mes. La próxima, desde el 1 de enero.');
  });
  it('on Android is the Pro prompt: the free plan\'s limit, the day the next one is, and "About Pro" to Settings', () => {
    const { title, body, buttons } = shareLimitPrompt('android');
    expect(buttons).toEqual([{ label: 'app.close', goTo: null }, { label: 'settings.freeLimitPro', goTo: '/(tabs)/settings' }]);
    for (const key of [title, body, shareNote('android'), 'settings.freeLimitPro']) expect(proOnly(key), key).toBe(true);
    for (const lang of LANGS) {
      expect(t(body, { date: next(lang) }, lang)).toContain(next(lang));
      expect(t(body, { date: next(lang) }, lang)).toMatch(PURCHASE_WORDS);
      expect(t(title, undefined, lang)).toMatch(PURCHASE_WORDS);
    }
  });
});

describe('a second share in the same month, in a build that sells Pro (TR-96)', () => {
  afterEach(() => setKeysForTests(null));
  it('is the Pro prompt on both platforms, saying what Pro does now, with "About Pro" to the Pro screen', () => {
    setKeysForTests({ ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' });
    for (const os of ['ios', 'android']) {
      const { title, body, buttons } = shareLimitPrompt(os);
      expect({ title, body }, os).toEqual({ title: 'share.limitProTitle', body: 'share.limitProBodySold' });
      expect(buttons, os).toEqual([{ label: 'app.close', goTo: null }, { label: 'settings.freeLimitPro', goTo: '/pro' }]);
      expect(proOnly(body)).toBe(true);
    }
    expect(t('share.limitProBodySold', { date: 'January 1' }, 'en')).toBe('The free plan shares once each calendar month: the next one is from January 1. With TraceRoutine Pro you share as often as you like.');
    expect(t('share.limitProBodySold', { date: '1 de enero' }, 'es')).toBe('El plan gratis comparte una vez cada mes: la próxima, desde el 1 de enero. Con TraceRoutine Pro compartes cuantas veces quieras.');
    // Nothing is promised for later where it can be had now.
    for (const lang of LANGS) expect(t('share.limitProBodySold', { date: 'x' }, lang)).not.toMatch(/ready|listo|soon|pronto|will\b|permitirá/i);
  });
  it("is that prompt in the repository's own build, on both platforms", () => {
    setKeysForTests(null);
    for (const os of ['ios', 'android']) {
      expect(shareLimitPrompt(os), os).toMatchObject({ title: 'share.limitProTitle', body: 'share.limitProBodySold', buttons: [{ goTo: null }, { label: 'settings.freeLimitPro', goTo: '/pro' }] });
      expect(shareNote(os), os).toBe('share.freeNote');
    }
  });
  it('a key for one store changes nothing on the other', () => {
    setKeysForTests({ ios: '', android: 'goog_TestKeyForGooglePlay' });
    expect(shareLimitPrompt('ios')).toEqual({ title: 'share.limitTitle', body: 'share.limitBody', buttons: [{ label: 'app.close', goTo: null }] });
    expect(shareLimitPrompt('android').buttons.at(-1)).toEqual({ label: 'settings.freeLimitPro', goTo: '/pro' });
    setKeysForTests({ ios: 'appl_TestKeyForTheAppStore', android: '' });
    expect(shareLimitPrompt('android')).toMatchObject({ body: 'share.limitProBody', buttons: [{ goTo: null }, { goTo: '/(tabs)/settings' }] });
    expect(shareLimitPrompt('ios').buttons.at(-1)).toEqual({ label: 'settings.freeLimitPro', goTo: '/pro' });
  });
});
