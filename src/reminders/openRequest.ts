/**
 * A reminder tapped on its body asks for Today (TR-152), with the activity to point out. The tap can come before
 * any screen is up (it launched the app), so the request waits here: the root layout (app/_layout.tsx) takes it once
 * the navigator is ready, and opens Today if the tabs are on top. The tabs do not reopen on their last tab over it
 * (`tabToRestore` in src/navigation/links.ts). Pure TypeScript, so the navigation code and Vitest read it without
 * the notifications module.
 */

export interface OpenRequest {
  /** The activity whose row Today points out, or null for none. */
  focus: string | null;
  /** The routine whose run opens in place of Today (TR-170), for a tap on a routine's reminder. */
  routine?: string;
}

let pending: OpenRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Ask for Today, pointing out `focus`. A newer tap replaces one still waiting. */
export function requestToday(focus: string | null, routine?: string): void {
  pending = routine ? { focus, routine } : { focus };
  emit();
}

/** The request waiting, if any, left where it is. */
export const peekOpenRequest = (): OpenRequest | null => pending;

/** The request waiting, if any, which is then gone. */
export function takeOpenRequest(): OpenRequest | null {
  const request = pending;
  if (!request) return null;
  pending = null;
  emit();
  return request;
}

export function subscribeOpenRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
