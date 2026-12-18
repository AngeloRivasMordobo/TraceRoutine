/**
 * Who has TraceRoutine Pro, and how a Pro feature shows to someone who has not (v1.1: TR-92, TR-93, TR-97).
 *
 * The purchase comes with TR-96. Until then nobody has Pro in a store build, so every Pro feature of v1.1 is built
 * behind this one module and TR-96 only has to change `hasPro`. A QA build (src/qa.ts) can turn Pro on with its seed
 * link (`&pro=1`, src/navigation/qaSeed.ts), in memory until the app is relaunched, so the features can be tested
 * before the purchase exists; no other build can.
 *
 * Without Pro, a Pro feature is `locked` where the app may talk about Pro (Android, `showsPro`): its entry is drawn
 * with the "Pro" tag and a tap leads to Settings' Pro card. Where it may not (iOS v1 sells nothing and promises
 * nothing, owner decision 2026-10-19) it is `hidden`: no entry, no tag, no "coming soon". Free of React Native, so
 * callers pass `Platform.OS`.
 */
import { QA_BUILD } from '../qa';
import { showsPro } from './limits';

/** The features Plan §10 puts in Pro: v1.1's, the health link (TR-101) and the home-screen widget (TR-91). Frequencies are never one of them. */
export const PRO_FEATURES = ['shareMonth', 'templates', 'advancedStats', 'health', 'widget'] as const;
export type ProFeature = (typeof PRO_FEATURES)[number];

let qaPro = false;

/** QA builds only: turns Pro on or off until the app is relaunched. Any other build ignores it. */
export function setProForQa(on: boolean): void {
  qaPro = QA_BUILD && on;
}

/** Whether this install has Pro. TR-96 gives this the purchase's entitlement. */
export function hasPro(): boolean {
  return qaPro;
}

/** `open`: use it. `locked`: draw the entry with the "Pro" tag, a tap leads to Settings' Pro card. `hidden`: draw nothing. */
export type ProAccess = 'open' | 'locked' | 'hidden';

/** How a Pro feature shows on `os`, with Pro or without it. */
export function proAccess(os: string, pro: boolean = hasPro()): ProAccess {
  if (pro) return 'open';
  return showsPro(os) ? 'locked' : 'hidden';
}
