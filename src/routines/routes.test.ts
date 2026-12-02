/**
 * The screens of routines (TR-94) are routes of the app: the list (opened from Settings), a routine's form and a run
 * (opened from Today). Each is declared in the root Stack behind the onboarding, as every screen but the onboarding
 * is, so none of them opens over it; and each is opened by the path its file gives it, with `router.navigate`, which
 * opens no second copy of a screen that is already on top: the second tap of a double tap would open one, and a second
 * form under the first would write the routine back as it was.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StackRouter } from 'expo-router/build/react-navigation/routers/StackRouter';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (file: string) => readFileSync(`${root}${file}`, 'utf8');

describe('the routes of routines (TR-94)', () => {
  const ROUTES = ['routines', 'routine', 'run'];
  const layout = read('app/_layout.tsx');

  it('are files of app/, each declared once in the root Stack, inside the guard that waits for the onboarding', () => {
    const guarded = /<Stack\.Protected guard=\{onboarded\}>([\s\S]*?)<\/Stack\.Protected>/.exec(layout)?.[1] ?? '';
    expect(guarded).toContain('<Stack.Screen name="(tabs)" />'); // the block was found
    for (const name of ROUTES) {
      expect(existsSync(`${root}app/${name}.tsx`), name).toBe(true);
      expect(guarded, name).toContain(`<Stack.Screen name="${name}" />`);
      expect(layout.split(`<Stack.Screen name="${name}"`), name).toHaveLength(2);
    }
  });
  it('are opened by those paths, with navigate: the list from Settings, the form from the list, the run from Today', () => {
    expect(read('app/(tabs)/settings.tsx')).toContain("router.navigate('/routines')");
    expect(read('app/routines.tsx')).toContain("router.navigate(id ? { pathname: '/routine', params: { id } } : '/routine')");
    expect(read('app/(tabs)/index.tsx')).toContain("router.navigate({ pathname: '/run', params: { id: entry.routine.id } })");
    // And none of them with push, from any screen.
    for (const file of ['app/(tabs)/settings.tsx', 'app/(tabs)/index.tsx', 'app/routines.tsx', 'app/routine.tsx', 'app/run.tsx']) {
      expect(read(file), file).not.toMatch(/router\.push\([^)]*['"]\/(routines|routine|run)['"]/);
    }
  });
  it('open once on a double tap: the router the app ships takes a second navigate to the screen on top as the same screen', () => {
    // expo-router's own stack router, as the root Stack runs it. None of the three routes has an id of its own
    // (`dangerouslySingular` in app/_layout.tsx is the editor's alone), so the rule that counts is the one by name.
    const router = StackRouter({});
    const options = { routeNames: ['(tabs)', ...ROUTES], routeParamList: {}, routeGetIdList: {} };
    const open = (type: 'NAVIGATE' | 'PUSH', taps: { name: string; params?: object }[]) => {
      let state = router.getInitialState(options);
      for (const payload of taps) state = router.getStateForAction(state, { type, payload }, options) as typeof state;
      return state.routes.map((r) => r.name);
    };
    const run = { name: 'run', params: { id: 'morning' } };
    expect(open('NAVIGATE', [run, run])).toEqual(['(tabs)', 'run']);
    expect(open('NAVIGATE', [{ name: 'routines' }, { name: 'routines' }, { name: 'routine' }, { name: 'routine' }])).toEqual(['(tabs)', 'routines', 'routine']);
    // What a push did, and why none of them is pushed.
    expect(open('PUSH', [run, run])).toEqual(['(tabs)', 'run', 'run']);
  });
  it('are no modal: a run is full screen, as the list and the form are', () => {
    for (const name of ROUTES) expect(layout, name).not.toMatch(new RegExp(`name="${name}"[^>]*presentation`));
  });
});
