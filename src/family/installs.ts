/**
 * Which callers are on the phone, kept for the editor's «Abrir en <app>» (docs/trace-family-v1.md §3; ported from
 * TraceObjective's src/integrations/installs.ts): asked when the first screen starts listening, and again each time
 * the app comes back to the foreground (the person may have just installed or removed one). A scheme is unknown
 * (null) until the system answers, and always on the web. The answers stay in memory, on the phone.
 */
export type Installs = Readonly<Record<string, boolean | null>>;

export const UNKNOWN_INSTALLS: Installs = Object.freeze({});

export interface InstallsWatcher {
  /** The latest answers (a new object only when one changed, as useSyncExternalStore needs). */
  get(): Installs;
  /** Listens for changes; the first listener asks the system and starts watching the foreground. */
  subscribe(listener: () => void): () => void;
  /** Asks the system again (one question at a time). */
  refresh(): Promise<void>;
}

/** Whether two sets of answers say the same of every scheme either names. */
const same = (a: Installs, b: Installs) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((s) => (a[s] ?? null) === (b[s] ?? null));

/**
 * @param check asks the system about every declared caller (`installedAll`).
 * @param onForeground calls `run` each time the app comes back to the foreground; returns how to stop.
 */
export function createInstallsWatcher(check: () => Promise<Record<string, boolean | null>>, onForeground: (run: () => void) => () => void): InstallsWatcher {
  let current: Installs = UNKNOWN_INSTALLS;
  let running: Promise<void> | null = null;
  let stopWatching: (() => void) | null = null;
  const listeners = new Set<() => void>();

  function refresh(): Promise<void> {
    if (running) return running;
    running = check()
      .then((answers) => {
        if (same(answers, current)) return;
        current = Object.freeze({ ...answers });
        for (const listener of [...listeners]) listener();
      })
      .catch(() => undefined)
      .finally(() => {
        running = null;
      });
    return running;
  }

  return {
    get: () => current,
    refresh,
    subscribe(listener) {
      listeners.add(listener);
      if (!stopWatching) {
        stopWatching = onForeground(() => void refresh());
        void refresh();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && stopWatching) {
          stopWatching();
          stopWatching = null;
        }
      };
    },
  };
}
