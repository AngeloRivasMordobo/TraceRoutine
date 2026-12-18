/**
 * "Share year" (TR-97): the year of the advanced stats, 12 months of miniature grids, shared as an image through the
 * month's own export (TR-92). The image carries no activity's name, so the sheet has no switch to hide them. Only
 * someone with Pro reaches the advanced stats, so the brand mark is the discreet one and nothing is counted.
 */
import { useCallback } from 'react';
import type { DateKey } from '../../engine';
import { monthShort, t } from '../../i18n';
import type { YearMonth } from '../../stats/advancedModel';
import { useAppStore } from '../../store/appStore';
import { useTheme } from '../theme';
import type { ShareFormat } from './frame';
import { ShareSheet } from './ShareSheet';
import { shareYearImage } from './yearImage';

/** A month over its miniature: "Aug", and "Jan 2027" for a January and for the first month of the 12. */
export function yearMonthLabel(y: number, m: number, first: boolean, lang?: 'es' | 'en'): string {
  const name = monthShort(lang)[m - 1];
  return first || m === 1 ? t('dates.monthYear', { month: name, year: y }, lang) : name;
}

/** The 12 months as a title: "Sep 2025 – Aug 2026". */
export function yearTitle(months: readonly { y: number; m: number }[], lang?: 'es' | 'en'): string {
  const [from, to] = [months[0], months[months.length - 1]];
  const name = (month: { y: number; m: number }) => t('dates.monthYear', { month: monthShort(lang)[month.m - 1], year: month.y }, lang);
  return `${name(from)} – ${name(to)}`;
}

export function ShareYearSheet({ months, today, start, onClose }: { months: readonly YearMonth[]; today: DateKey; start?: { format?: ShareFormat }; onClose: () => void }) {
  const th = useTheme();
  const lang = useAppStore((s) => s.lang);
  const title = yearTitle(months, lang);
  const build = useCallback(
    (format: ShareFormat) =>
      shareYearImage({
        months,
        format,
        mark: 'discreet',
        theme: th,
        words: {
          title,
          overall: `${t('month.overall', undefined, lang)} · ${t('month.overallHelp', undefined, lang)}`,
          label: (y, m, first) => yearMonthLabel(y, m, first, lang),
          more: (n) => t('share.more', { n }, lang),
          brand: t('app.name', undefined, lang),
          tagline: t('app.tagline', undefined, lang),
        },
      }),
    [months, th, title, lang],
  );
  return <ShareSheet title={t('advanced.shareYear')} previewLabel={t('share.preview', { what: title })} build={build} fileName={(format) => `traceroutine-year-${today.slice(0, 7)}-${format}`} start={start} onClose={onClose} />;
}
