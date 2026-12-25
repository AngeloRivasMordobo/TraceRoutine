/**
 * Who has TraceRoutine Pro, and how a Pro feature shows to someone who has not (v1.1: TR-92, TR-93, TR-97).
 *
 * Pro comes from the purchase (TR-96): what the store account owns, kept by the app store so it holds with no network
 * (src/purchases/owned.ts, `appStore.setBoughtPro`). A build that sells nothing (no key in
 * src/purchases/revenuecat.json) never asks the store, so nobody has Pro in it. A QA build (src/qa.ts) can also turn
 * Pro on with its seed link (`&pro=1`, src/navigation/qaSeed.ts), in memory until the app is relaunched; no other
 * build can.
 *
 * Without Pro, a Pro feature is `locked` where the app may talk about Pro (`showsPro`: Android, and an iPhone build
 * that sells it): its entry is drawn with the "Pro" tag and a tap leads to where Pro is explained (`proRoute`). Where
 * it may not (an iPhone build that sells nothing promises nothing, owner decision 2026-10-19) it is `hidden`: no
 * entry, no tag, no "coming soon". Free of React Native, so callers pass `Platform.OS`.
 */
import { hasPro } from '../purchases/owned';
import { showsPro } from './limits';

export { hasPro, setProForQa } from '../purchases/owned';

/** The features Plan §10 puts in Pro: v1.1's, the health link (TR-101) and the home-screen widget (TR-91). Frequencies are never one of them. */
export const PRO_FEATURES = ['shareMonth', 'templates', 'advancedStats', 'health', 'widget'] as const;
export type ProFeature = (typeof PRO_FEATURES)[number];

/** `open`: use it. `locked`: draw the entry with the "Pro" tag, a tap leads to where Pro is explained (`proRoute`). `hidden`: draw nothing. */
export type ProAccess = 'open' | 'locked' | 'hidden';

/** How a Pro feature shows on `os`, with Pro or without it. */
export function proAccess(os: string, pro: boolean = hasPro()): ProAccess {
  if (pro) return 'open';
  return showsPro(os) ? 'locked' : 'hidden';
}
