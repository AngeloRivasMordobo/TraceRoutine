/**
 * Who has Pro and how a Pro feature shows without it (v1.1). Nobody has Pro in a store build until the purchase
 * exists (TR-96); a QA build can turn it on; iOS draws nothing for a Pro feature it cannot sell.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The module as a build of that kind loads it: Expo writes the variable in as the bundle is made. */
async function load(qaBuild: boolean) {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_QA_BUILD', qaBuild ? '1' : '');
  return import('./entitlements');
}

describe('who has Pro before the purchase exists', () => {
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
  it('names the five features Plan §10 puts in Pro, and no frequency', async () => {
    const pro = await load(false);
    expect([...pro.PRO_FEATURES]).toEqual(['shareMonth', 'templates', 'advancedStats', 'health', 'widget']);
  });
});
