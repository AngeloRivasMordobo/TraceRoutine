/** The health link in words (TR-101): the phone's health store under its own name, and where an automatic log came from. */
import type { Log } from '../../engine';
import { t } from '../../i18n';

/** "Salud" / "Health" on iOS, Health Connect on Android. */
export const healthStoreName = (os: string): string => t(os === 'android' ? 'health.storeAndroid' : 'health.storeIos');

/** "por Salud" / "from Health" for a day the app logged from the health store, or null for one the user logged. */
export const healthOrigin = (log: Pick<Log, 'origin'> | null | undefined, os: string): string | null =>
  log?.origin === 'health' ? t('health.from', { store: healthStoreName(os) }) : null;
