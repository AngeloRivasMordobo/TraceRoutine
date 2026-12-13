/**
 * "Report this ad" (TR-165; App Store guideline 2.5.18, the same on Android): a mail to support, written here and
 * opened in the person's mail app, which sends nothing on its own: they read it, change it and decide whether to send
 * it. It carries the ad and the app, never anything of the person's routines. Pure, so the mail is covered by tests.
 */
import { SUPPORT_EMAIL } from '../about/links';
import { t, type Lang } from '../i18n';

/** The ad on screen when the link was tapped. */
export interface ReportedAd {
  format: 'banner';
  unitId: string;
  /** Google's id of this ad's response, from the load callback, when the SDK gave one. */
  responseId: string | null;
  /** When it was reported (ms since the epoch); written in UTC. */
  seenAt: number;
}

export interface ReportContext {
  lang: Lang;
  appVersion: string;
  /** "ios" or "android", with the system version when known ("ios 26.5"). */
  platform: string;
}

/** The mailto: link: subject and body in the app's language, every value written out. */
export function adReportMailto(ad: ReportedAd, ctx: ReportContext): string {
  const tr = (key: string) => t(`ads.${key}`, undefined, ctx.lang);
  const lines = [
    tr('reportPrompt'),
    '',
    '',
    tr('reportDetails'),
    `${tr('reportApp')}: TraceRoutine ${ctx.appVersion} · ${ctx.platform}`,
    `${tr('reportFormat')}: ${tr('reportBanner')}`,
    `${tr('reportUnit')}: ${ad.unitId}`,
    ...(ad.responseId ? [`${tr('reportResponse')}: ${ad.responseId}`] : []),
    `${tr('reportSeen')}: ${new Date(ad.seenAt).toISOString().replace('T', ' ').slice(0, 16)} UTC`,
  ];
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(tr('reportSubject'))}&body=${encodeURIComponent(lines.join('\n'))}`;
}
