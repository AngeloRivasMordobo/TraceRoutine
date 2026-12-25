/**
 * Who has Pro and how a Pro feature shows without it (v1.1). Most of it is a build that sells nothing, one with no
 * store key: nobody has Pro in a store build; a QA build can turn it on; iOS draws nothing for a Pro feature it
 * cannot sell. The repository holds both stores' keys since 2026-12-24, so its own build locks a Pro feature on an
 * iPhone too (last test). Pro from a purchase is in src/purchases/purchases.test.ts (TR-96).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** A build with no store key: it sells nothing on either platform. */
const NO_KEYS = { ios: '', android: '' };

/**
 * The module as a build of that kind loads it: Expo writes the variable in as the bundle is made. `keys` are the
 * store keys the build carries: none unless a test says so, and `null` for the repository's own.
 */
async function load(qaBuild: boolean, keys: { ios: string; android: string } | null = NO_KEYS) {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_QA_BUILD', qaBuild ? '1' : '');
  (await import('../purchases/config')).setKeysForTests(keys);
  return import('./entitlements');
}

describe('who has Pro in a build that sells nothing', () => {
  it('nobody in a store build, whatever asks for it', async () => {
    const pro = await load(false);
    expect(pro.hasPro()).toBe(false);
    pro.setProForQa(true);
    expect(pro.hasPro()).toBe(false);
  });
  it('a QA build once it is turned on, and off again', async () => {
    const pro = await load(true);
    expect(pro.hasPro()).toBe(false);
    pro.setProForQa(true);
    expect(pro.hasPro()).toBe(true);
    pro.setProForQa(false);
    expect(pro.hasPro()).toBe(false);
  });
});

describe('how a Pro feature shows', () => {
  it('open with Pro on both platforms', async () => {
    const pro = await load(false);
    expect(pro.proAccess('ios', true)).toBe('open');
    expect(pro.proAccess('android', true)).toBe('open');
  });
  it('locked on Android, where the app may talk about Pro, and hidden on iOS, where it may not', async () => {
    const pro = await load(false);
    expect(pro.proAccess('android')).toBe('locked');
    expect(pro.proAccess('ios')).toBe('hidden');
    expect(pro.proAccess('android', false)).toBe('locked');
    expect(pro.proAccess('ios', false)).toBe('hidden');
  });
  it("in the repository's own build, which sells on both, a Pro feature is locked on an iPhone too", async () => {
    const pro = await load(false, null);
    expect(pro.proAccess('android')).toBe('locked');
    expect(pro.proAccess('ios')).toBe('locked');
    expect(pro.proAccess('ios', true)).toBe('open');
  });
  it('names the five features Plan §10 puts in Pro, and no frequency', async () => {
    const pro = await load(false);
    expect([...pro.PRO_FEATURES]).toEqual(['shareMonth', 'templates', 'advancedStats', 'health', 'widget']);
  });
});
