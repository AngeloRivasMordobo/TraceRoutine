/**
 * The end-to-end runs on CI (TR-76): .github/workflows/e2e.yml builds a QA app on GitHub's runner, never with EAS
 * (TR-19), and runs the Maestro flows of .maestro/ through scripts/e2e.sh: on every pull request the three critical
 * ones on an Android emulator, every night and on demand all ten on Android and on an iOS simulator, keeping a
 * failure's screenshots, logs and video. CI runs only once the branch is pushed, so its file is checked here as
 * GitHub reads it; ci.yml stays as it was.
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

type Step = { name?: string; uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string>; if?: string; 'working-directory'?: string; id?: string };
type Job = { name?: string; 'runs-on': string; if?: string; 'timeout-minutes'?: number; steps: Step[] };
const workflow = parse(read('.github/workflows/e2e.yml')) as { on: Record<string, unknown>; env: Record<string, string>; permissions?: Record<string, string>; jobs: Record<string, Job> };
const script = read('scripts/e2e.sh');

/** The step that runs `text` (or uses an action whose name starts with it), and its place among the job's steps. */
function find(job: Job, match: (s: Step) => boolean, what: string): { step: Step; at: number } {
  const at = job.steps.findIndex(match);
  expect(at, `${job.name}: ${what}`).toBeGreaterThanOrEqual(0);
  return { step: job.steps[at], at };
}
const runs = (text: string) => (s: Step) => typeof s.run === 'string' && s.run.includes(text);
const uses = (action: string) => (s: Step) => typeof s.uses === 'string' && s.uses.startsWith(`${action}@`);

describe('the end-to-end workflow (TR-76)', () => {
  const { android, ios } = workflow.jobs;

  it('runs on every pull request, every night and on demand, and on nothing else', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'schedule', 'workflow_dispatch']);
    expect(workflow.on.schedule).toEqual([{ cron: expect.stringMatching(/^\d+ \d+ \* \* \*$/) }]);
    expect(Object.keys(workflow.jobs).sort()).toEqual(['android', 'ios']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });
  it('runs Android on all of them, with the three critical flows on a pull request and all ten otherwise', () => {
    expect(android.if).toBeUndefined();
    expect(android['runs-on']).toMatch(/^ubuntu-/);
    const emulator = find(android, uses('reactivecircus/android-emulator-runner'), 'an emulator').step;
    expect(emulator.with?.script).toBe("bash scripts/e2e.sh android ${{ github.event_name == 'pull_request' && 'critical' || 'all' }}");
    expect(emulator.with).toMatchObject({ arch: 'x86_64', 'disable-animations': true });
  });
  it('runs iOS every night and on demand only, all ten flows on a simulator', () => {
    expect(ios.if).toBe("github.event_name != 'pull_request'");
    expect(ios['runs-on']).toMatch(/^macos-/);
    const flows = find(ios, runs('scripts/e2e.sh'), 'the flows').step;
    expect(flows.run).toBe('bash scripts/e2e.sh ios all');
    expect(flows.env?.SIMULATOR_UDID).toBe('${{ steps.simulator.outputs.udid }}');
  });
  it('builds the app on the runner, a release QA build: no EAS build, and nothing it builds leaves the runner', () => {
    expect(workflow.env.EXPO_PUBLIC_QA_BUILD).toBe('1');
    const text = read('.github/workflows/e2e.yml');
    expect(text).not.toMatch(/\beas\b|expo-github-action|EXPO_TOKEN|secrets\./);
    for (const job of [android, ios]) {
      find(job, uses('actions/checkout'), 'a checkout');
      const node = find(job, uses('actions/setup-node'), 'Node').step;
      expect(node.with).toEqual({ 'node-version': 22, cache: 'npm' });
      const install = find(job, (s) => s.run === 'npm ci', 'npm ci').at;
      expect(find(job, runs('npx expo prebuild --platform'), 'the native project').at).toBeGreaterThan(install);
      for (const step of job.steps.filter(uses('actions/upload-artifact'))) expect(step.with?.path, `${job.name}: only a failure's output`).toBe('e2e-output/');
    }
    expect(find(android, runs('./gradlew assembleRelease'), 'a release APK').step['working-directory']).toBe('android');
    // The template's release build type is signed with its debug key, which the emulator installs.
    expect(script).toContain('adb install -r android/app/build/outputs/apk/release/app-release.apk');
    expect(find(ios, runs('pod install'), 'the pods').step['working-directory']).toBe('ios');
    const build = find(ios, runs('xcodebuild -workspace'), 'the simulator build').step.run ?? '';
    expect(build).toMatch(/-configuration Release -sdk iphonesimulator/);
    expect(build).toMatch(/xcrun simctl install/);
  });
  it('installs Maestro with its own installer before running the flows, on both platforms', () => {
    for (const job of [android, ios]) {
      const maestro = find(job, runs('https://get.maestro.mobile.dev'), 'Maestro').at;
      const flows = find(job, (s) => runs('scripts/e2e.sh')(s) || String(s.with?.script ?? '').includes('scripts/e2e.sh'), 'the flows').at;
      expect(maestro).toBeLessThan(flows);
    }
  });
  it("keeps a failure's screenshots, logs and video as the job's artifacts", () => {
    for (const job of [android, ios]) {
      const upload = find(job, uses('actions/upload-artifact'), 'the artifacts');
      expect(upload.step.if).toBe('failure()');
      expect(upload.at).toBe(job.steps.length - 1);
    }
    // Maestro's report and its debug output (a screenshot of each failure), and the screen recorded while it ran.
    expect(script).toMatch(/maestro \$device test \$tags --format junit --output "\$out\/report\.xml" --debug-output "\$out\/maestro" \.maestro/);
    expect(script).toContain('adb shell screenrecord');
    expect(script).toContain('xcrun simctl io "$SIMULATOR_UDID" recordVideo');
    expect(script).toContain('tags=--include-tags=critical');
    expect(statSync(join(root, 'scripts/e2e.sh')).mode & 0o111, 'scripts/e2e.sh can run on its own').toBeTruthy();
  });
  it("keeps Android's \"isn't responding\" dialog from covering the app: none shown from the script on, one already up closed, before Maestro runs", () => {
    // A launcher that stops answering as CI's emulator boots leaves that dialog over every app, and Maestro then sees
    // the dialog's window, never the app under it: the three critical flows of 2026-12-02 all stopped at the start.
    const hide = script.indexOf('adb shell settings put global hide_error_dialogs 1');
    const close = script.indexOf('adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    const maestro = script.search(/^maestro \$device test /m);
    expect(hide, 'Android shows no such dialog').toBeGreaterThan(-1);
    expect(close, 'one already up is closed').toBeGreaterThan(hide);
    expect(maestro, 'both before the flows').toBeGreaterThan(close);
    // Only on Android, and never a reason to stop: the flows run even where adb refuses one of them.
    const androidPart = script.slice(script.indexOf('  android)'), script.indexOf('  ios)'));
    expect(androidPart).toContain('hide_error_dialogs 1 || true');
    expect(androidPart).toMatch(/CLOSE_SYSTEM_DIALOGS > \/dev\/null 2>&1 \|\| true/);
    expect(script.slice(script.indexOf('  ios)'))).not.toMatch(/hide_error_dialogs|CLOSE_SYSTEM_DIALOGS/);
  });
  it('pins every action it uses to a release or a commit', () => {
    const actions = Object.values(workflow.jobs).flatMap((job) => job.steps.filter((s) => s.uses).map((s) => s.uses!));
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@(?:v\d+\.\d+\.\d+|[0-9a-f]{40})$/);
  });
  it('leaves ci.yml to lint, typecheck and the unit tests', () => {
    expect(read('.github/workflows/ci.yml')).not.toMatch(/maestro|e2e/i);
  });
});
