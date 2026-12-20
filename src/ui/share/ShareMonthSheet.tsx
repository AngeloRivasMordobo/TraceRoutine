/**
 * "Share month" (TR-92): the sheet that shares the month Month shows as an image, and the alert a second share in
 * the same month meets without Pro. Who can share, and with which brand mark, is src/store/shareLimit.ts's to say;
 * Month asks it as its share button is tapped and hands the answer here, so the sheet keeps it while it is open: the
 * month's one share is used the first time the system share sheet takes the image, and until this sheet is closed
 * the other format can go too.
 */
import { useCallback, useMemo } from 'react';
import { Alert, Platform } from 'react-native';
import { track } from '../../analytics';
import type { DateKey } from '../../engine';
import { formatDayMonth, formatMonthYear, freqLabel, t } from '../../i18n';
import { appStore, useAppStore, useLogLookup } from '../../store/appStore';
import { shareLimitPrompt, shareNote, type ShareAccess } from '../../store/shareLimit';
import { buildMonthGrid } from '../month/gridModel';
import { useTheme } from '../theme';
import { shareMonthImage, type ShareFormat } from './monthImage';
import { ShareSheet } from './ShareSheet';

export function ShareMonthSheet({ y, m, access, start, onClose }: { y: number; m: number; access: ShareAccess; start?: { format?: ShareFormat; hideNames?: boolean }; onClose: () => void }) {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  const lang = useAppStore((s) => s.lang);
  const L = useLogLookup();
  // Month's own grid for the month shown, so the image holds what the screen does. The theme carries the cell style
  // and the colours of Settings → Appearance (TR-98), so its days are drawn as the screen's are.
  const grid = useMemo(() => buildMonthGrid(activities, y, m, today, L), [activities, y, m, today, L]);
  const title = formatMonthYear(y, m, lang);
  const build = useCallback(
    (format: ShareFormat, hideNames: boolean) =>
      shareMonthImage({
        grid,
        format,
        hideNames,
        mark: access.mark,
        theme: th,
        words: {
          title,
          overall: `${t('month.overall', undefined, lang)} · ${t('month.overallHelp', undefined, lang)}`,
          freq: (a) => freqLabel(a.freq, lang),
          more: (n) => t('share.more', { n }, lang),
          brand: t('app.name', undefined, lang),
          tagline: t('app.tagline', undefined, lang),
        },
      }),
    [grid, access.mark, th, title, lang],
  );
  const shared = (format: ShareFormat, hideNames: boolean) => {
    // The format and whether the names were hidden, never a name (docs/metrics.md).
    track('share_month', { format, names_hidden: hideNames });
    if (access.counts) appStore.markShared();
  };
  return (
    <ShareSheet
      title={t('share.title')}
      previewLabel={t('share.preview', { what: title })}
      build={build}
      fileName={(format) => `traceroutine-${y}-${String(m).padStart(2, '0')}-${format}`}
      namesToggle
      start={start}
      note={access.counts ? t(shareNote(Platform.OS)) : null}
      onShared={shared}
      onClose={onClose}
    />
  );
}

/**
 * The alert for a second share in the same month without Pro (`shareLimitPrompt`): `next` is the day the next share
 * is. `go` runs for a button that leads somewhere, which only Android's "About Pro" does.
 */
export function alertShareLimit(next: DateKey, go: (route: '/pro' | '/(tabs)/settings') => void): void {
  const prompt = shareLimitPrompt(Platform.OS);
  Alert.alert(
    t(prompt.title),
    t(prompt.body, { date: formatDayMonth(next) }),
    prompt.buttons.map(({ label, goTo }) => (goTo ? { text: t(label), onPress: () => go(goTo) } : { text: t(label), style: 'cancel' as const })),
  );
}
