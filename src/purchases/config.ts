/**
 * Whether this build sells TraceRoutine Pro on a platform, and with which key (TR-96).
 *
 * The switch is the key itself, in src/purchases/revenuecat.json: with none for a platform the build sells nothing
 * there. The purchase SDK is then never loaded, no request leaves the phone, and the app shows what it showed before
 * the purchase existed: nothing about Pro on iOS, and on Android the card that only takes a "Let me know when it's
 * ready". With a key, Pro is sold: the card opens the Pro screen (app/pro.tsx), the locked entries lead there, and the
 * store declarations change with it (store/app-store/APP-STORE-CONNECT.md §8.5, store/google-play/GOOGLE-PLAY-CONSOLE.md
 * §6), which src/release/appStoreDeclarations.test.ts holds the file to.
 *
 * A QA build (src/qa.ts) can also be handed a demo store by its seed link (`store=demo`, src/purchases/demo.ts), until
 * the app is relaunched: it sells from a made-up catalogue that charges nothing, so the Pro screen can be walked
 * before the products exist in the stores. Free of React Native, so callers pass `Platform.OS`.
 */
import { QA_BUILD } from '../qa';
import revenuecat from './revenuecat.json';

export interface StoreKeys {
  ios: string;
  android: string;
}

/** RevenueCat's entitlement that means "has Pro". Both products give it. */
export const ENTITLEMENT: string = revenuecat.entitlement;

/** What each store's public SDK key looks like. A secret key (sk_), a web key or a test-store key is none of them. */
export const KEY_SHAPE: Readonly<Record<keyof StoreKeys, RegExp>> = { ios: /^appl_[A-Za-z0-9]+$/, android: /^goog_[A-Za-z0-9]+$/ };

/** The keys the build was made with. */
export const BUILD_KEYS: StoreKeys = revenuecat.keys;

let keysForTests: StoreKeys | null = null;
let demoStore = false;

/** Tests only: the keys to answer with instead of the file's, or `null` to go back to the file's. */
export function setKeysForTests(keys: StoreKeys | null): void {
  keysForTests = keys;
}

/** QA builds only: turns the demo store on or off until the app is relaunched. Any other build ignores it. */
export function setDemoStoreForQa(on: boolean): void {
  demoStore = QA_BUILD && on;
}

/** Whether the demo store is on (a QA build whose seed link asked for it). */
export function demoStoreOn(): boolean {
  return demoStore;
}

/** The key the SDK is configured with on `os`, or `null`: none in the file, or one that is not that store's public key. */
export function revenueCatKey(os: string, keys: StoreKeys = keysForTests ?? BUILD_KEYS): string | null {
  if (os !== 'ios' && os !== 'android') return null;
  const key = keys[os];
  return KEY_SHAPE[os].test(key) ? key : null;
}

/** Whether the app sells Pro on `os`: the build has that store's key, or a QA build's demo store is on. */
export function sellsPro(os: string): boolean {
  return demoStore || revenueCatKey(os) !== null;
}
