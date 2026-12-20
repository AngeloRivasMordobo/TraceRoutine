/**
 * Whether this install has TraceRoutine Pro, as two flags and nothing else, so that src/store/limits.ts and
 * src/store/entitlements.ts can both ask without importing each other.
 *
 * `bought`: the purchase (TR-96). The store reads it back as it loads, so Pro holds from the first screen and with no
 * network (`pro` in the settings table, never in a backup), and src/purchases/service.ts sets it from what the store
 * account owns, at launch, at each return to the app and when a purchase or a restore ends.
 * `qaPro`: a QA build's seed link (`pro=1`), in memory until the app is relaunched; no other build can set it.
 */
import { QA_BUILD } from '../qa';

let qaPro = false;
let bought = false;

/** QA builds only: turns Pro on or off until the app is relaunched. Any other build ignores it. */
export function setProForQa(on: boolean): void {
  qaPro = QA_BUILD && on;
}

/** What the store account owns, as the app last knew it. Only the app store (`appStore.setBoughtPro`) calls it. */
export function setBought(on: boolean): void {
  bought = on;
}

/** Whether Pro comes from the purchase, as the app last knew it: what the app store keeps between launches. */
export function isBought(): boolean {
  return bought;
}

/** Whether this install has Pro. */
export function hasPro(): boolean {
  return qaPro || bought;
}
