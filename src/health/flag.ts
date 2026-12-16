/**
 * Whether this build carries the health link (TR-101), and how it shows.
 *
 * EXPO_PUBLIC_HEALTH=1 turns on three things at once: the native side (app.config.js and react-native.config.js, which
 * add the entitlement, the permissions and the libraries), the JavaScript that loads them (native.*.ts) and the screens
 * (here). No EAS profile sets it: a store build that did would have to declare health data in App Store Connect and in
 * Google Play's health apps form first. The variable is in Metro's cache key, as every EXPO_PUBLIC_ value is.
 */
import { proAccess, type ProAccess } from '../store/entitlements';

export const HEALTH_BUILD = process.env.EXPO_PUBLIC_HEALTH === '1';

/** How the link shows on `os`: it is a Pro feature (`proAccess`), and hidden in a build without it. */
export const healthAccess = (os: string): ProAccess => (HEALTH_BUILD ? proAccess(os) : 'hidden');
