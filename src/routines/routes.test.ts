/**
 * The screens of routines (TR-94) are routes of the app: the list (opened from Settings), a routine's form and a run
 * (opened from Today). Each is declared in the root Stack behind the onboarding, as every screen but the onboarding
 * is, so none of them opens over it; and each is opened by the path its file gives it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  it('are opened by those paths: the list from Settings and its own rows, the form from the list, the run from Today', () => {
    expect(read('app/(tabs)/settings.tsx')).toContain("router.push('/routines')");
    const list = read('app/routines.tsx');
    expect(list).toContain("router.push('/routine')");
    expect(list).toContain("router.push({ pathname: '/routine', params: { id: routines[i].id } })");
    expect(read('app/(tabs)/index.tsx')).toContain("router.push({ pathname: '/run', params: { id: entry.routine.id } })");
  });
  it('are no modal: a run is full screen, as the list and the form are', () => {
    for (const name of ROUTES) expect(layout, name).not.toMatch(new RegExp(`name="${name}"[^>]*presentation`));
  });
});
