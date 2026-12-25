import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { feedbackMailto, privacyPolicyUrl, SUPPORT_EMAIL } from '@/src/about/links';
import { adsPrivacyOptionsRequired, showAdsPrivacyOptions } from '@/src/ads/runtime';
import { areaOf } from '@/src/areas/areas';
import { track } from '@/src/analytics';
import { analyticsAllowed } from '@/src/analytics/policy';
import { activitiesCsv, backupSummary, logsCsv, parseBackup, toBackup } from '@/src/data/backup';
import { pickTextFile, shareText } from '@/src/data/files';
import { GRACE_DAYS, type CellState } from '@/src/engine';
import { formatShortDate, freqLabel, LANGS, t, tCount, type Lang } from '@/src/i18n';
import { askReminderPermission, getPermissionState, openSystemSettings, type PermissionState } from '@/src/reminders/service';
import { appStore, useAppStore, usePro } from '@/src/store/appStore';
import { hasPro, proAccess } from '@/src/store/entitlements';
import { sellsPro } from '@/src/purchases/config';
import { FREE_ACTIVE_LIMIT, isActive, showsPro } from '@/src/store/limits';
import type { AccentMode, CellStyle, TodayLayout } from '@/src/ui/appearance';
import { Cell } from '@/src/ui/Cell';
import { Button, Kicker, TextLink, Title, ToastHost } from '@/src/ui/components';
import { Input, Sheet, Toggle } from '@/src/ui/controls';
import { ActivityIcon, UIIcon, type UIIconKey } from '@/src/ui/icons';
import { alertActiveLimit } from '@/src/ui/limitAlert';
import { Logo } from '@/src/ui/Logo';
import { SiriSheet } from '@/src/ui/shortcuts/SiriSheet';
import { TimeField } from '@/src/ui/TimeField';
import { usePressState } from '@/src/ui/states';
import { useTheme, type ThemeMode } from '@/src/ui/theme';
import { showToast } from '@/src/ui/toast';
import { canPinWidget, pinWidget } from '@/src/widget/service';
import { accentRamp, activityColor, focusRing, font, radius, space, stateFill, stateInk, TOUCH, track as trackEm } from '@/src/ui/tokens';


/** Settings (TR-63 … TR-69). Every change applies instantly. */
export default function SettingsScreen() {
  const th = useTheme();
  const lang = useAppStore((s) => s.lang);
  usePro(); // drawn again when Pro is bought, restored or ends
  const pro = hasPro();
  const themeMode = useAppStore((s) => s.themeMode);
  const cellStyle = useAppStore((s) => s.cellStyle);
  const todayLayout = useAppStore((s) => s.todayLayout);
  const accentMode = useAppStore((s) => s.accentMode);
  const morningSummary = useAppStore((s) => s.morningSummary);
  const morningTime = useAppStore((s) => s.morningTime);
  const wellness = useAppStore((s) => s.wellness);
  const analyticsOptOut = useAppStore((s) => s.analyticsOptOut);
  const proInterest = useAppStore((s) => s.proInterest);
  const streaks = useAppStore((s) => s.streaks);
  const streakGrace = useAppStore((s) => s.streakGrace);
  const activities = useAppStore((s) => s.activities);
  const logs = useAppStore((s) => s.logs);
  const today = useAppStore((s) => s.today);
  const archived = activities.filter((a) => a.archived);
  const activeCount = activities.filter((a) => isActive(a, today)).length;
  const router = useRouter();
  const [perm, setPerm] = useState<PermissionState>('undetermined');
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [typed, setTyped] = useState('');
  const [siri, setSiri] = useState(false);
  const version = Constants.expoConfig?.version ?? '0.1';

  const [adPrivacy, setAdPrivacy] = useState(false);

  useEffect(() => { void getPermissionState().then(setPerm); }, []);
  useEffect(() => { void adsPrivacyOptionsRequired().then(setAdPrivacy); }, []);

  const enableReminders = () => { void askReminderPermission().then(setPerm); };

  // Android's home screen asks before it adds a widget; one that cannot be asked gets the way to add it by hand.
  const addWidget = () => {
    const ask = (size: 'week' | 'month') => { if (!pinWidget(size)) showToast(t('widget.cannotAdd')); };
    Alert.alert(t('widget.add'), t('widget.addHelp'), [
      { text: t('widget.addWeek'), onPress: () => ask('week') },
      { text: t('widget.addMonth'), onPress: () => ask('month') },
      { text: t('editor.cancel'), style: 'cancel' },
    ]);
  };

  const exportCsv = async () => {
    const list = Object.values(logs);
    const nameOf = (id: string) => activities.find((a) => a.id === id)?.name ?? id;
    await shareText(`traceroutine-activities-${today}.csv`, activitiesCsv(activities, (a) => freqLabel(a.freq), (a) => { const area = areaOf(a); return area ? t(`areas.${area}`) : ''; }), 'text/csv');
    await shareText(`traceroutine-logs-${today}.csv`, logsCsv(list, nameOf), 'text/csv');
    track('export', { activities: activities.length, logs: list.length });
  };
  const exportBackup = async () => {
    const snap = appStore.snapshot();
    await shareText(`traceroutine-backup-${today}.json`, toBackup(snap.activities, snap.logs, snap.settings, snap.dailyNotes, snap.routines), 'application/json');
    track('backup');
  };
  const importBackup = async () => {
    const text = await pickTextFile();
    if (text === null) return;
    const parsed = parseBackup(text);
    if (!parsed.ok) return Alert.alert(parsed.error === 'newer_version' ? t('settings.importNewer') : t('settings.importError'));
    const s = backupSummary(parsed.backup);
    const summary = t('settings.importPreview', { activities: s.activities, logs: s.logs, from: s.from ? formatShortDate(s.from) : '–', to: s.to ? formatShortDate(s.to) : '–' });
    // Activities the limit of 5 active ones has no place for come in archived (TR-161): the preview says how many.
    const note = archivedNote(appStore.archivedByImport(parsed.backup, 'merge'), appStore.archivedByImport(parsed.backup, 'replace'));
    const preview = note ? `${summary}\n\n${note}` : summary;
    const apply = async (mode: 'replace' | 'merge') => {
      const cameArchived = await appStore.importSnapshot(parsed.backup, mode).catch(() => null);
      // The import is written all at once or not at all (TR-66): nothing changed, on the phone or on screen.
      if (cameArchived === null) return Alert.alert(t('settings.importFailed'));
      track('import', { mode, logs: s.logs });
      if (cameArchived) {
        // Some came in archived: the limit was reached, as when Create is refused at it, and the event says it was an
        // import (TR-163). An alert, which stays until it is read, says how many and where to bring them back.
        track('free_limit_reached', { active: appStore.activeCount(), source: 'import' });
        Alert.alert(t('settings.importDone'), tCount('settings.importArchived', cameArchived, { limit: FREE_ACTIVE_LIMIT }));
      } else showToast(t('settings.importDone'));
    };
    Alert.alert(t('settings.backupImport'), preview, [
      { text: t('editor.cancel'), style: 'cancel' },
      { text: t('settings.importMerge'), onPress: () => void apply('merge') },
      { text: t('settings.importReplace'), style: 'destructive', onPress: () => void apply('replace') },
    ]);
  };
  // Bringing one back counts against the active limit like creating one; the store refuses it at the limit.
  const unarchive = (id: string) => {
    if (appStore.setArchived(id, false)) return;
    track('free_limit_reached', { active: activeCount });
    alertActiveLimit((to) => router.push(to));
  };
  const deleteAll = async () => { await appStore.clearAll(); setDeleteStep(0); setTyped(''); showToast(t('settings.deleted')); };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Kicker>{t('tabs.settings')}</Kicker>
        <Title>{t('settings.title')}</Title>

        {/* The design lists settings as flat rows with a leading icon and a hairline between them. */}
        <View style={{ marginTop: space[8] }}>
          <Row icon="globe" label={t('settings.language')}>
            <PillSeg<Lang>
              options={LANGS.map((l) => ({ value: l, label: l.toUpperCase() }))}
              value={lang}
              onChange={(l) => { appStore.setLang(l); track('language', { lang: l }); }}
              testID="settings-lang"
            />
          </Row>
          <Row icon="theme" label={t('settings.theme')}>
            <PillSeg<ThemeMode>
              options={[{ value: 'dark', label: t('settings.dark') }, { value: 'light', label: t('settings.light') }, { value: 'auto', label: t('settings.auto') }]}
              value={themeMode}
              onChange={(v) => { appStore.setThemeMode(v); track('theme', { theme: v }); }}
              testID="settings-theme"
            />
          </Row>
          <Row icon="bell" label={t(`reminders.permission${perm.charAt(0).toUpperCase()}${perm.slice(1)}`)}>
            {perm === 'granted' ? null : perm === 'denied'
              ? <Button label={t('reminders.openSystemSettings')} variant="secondary" onPress={openSystemSettings} />
              : <Button label={t('reminders.enable')} onPress={enableReminders} />}
          </Row>
          <Row icon="bell" label={t('settings.morningSummary')} help={t('settings.morningSummaryHelp')}>
            <Toggle value={morningSummary} onValueChange={appStore.setMorningSummary} accessibilityLabel={t('settings.morningSummary')} />
          </Row>
          {morningSummary && (
            <Row icon="bell" label={t('settings.morningTime')}>
              <TimeField value={morningTime} onChange={appStore.setMorningTime} accessibilityLabel={t('settings.morningTime')} width={88} />
            </Row>
          )}
          {/* Optional streaks (TR-97), off by default. They show only in the advanced stats, so the switch is here only
              for someone who has them: without Pro there is no row at all, on either platform. */}
          {proAccess(Platform.OS) === 'open' && (
            <>
              <Row icon="stats" label={t('settings.streaks')} help={t('settings.streaksHelp')}>
                <Toggle value={streaks} onValueChange={appStore.setStreaks} accessibilityLabel={t('settings.streaks')} />
              </Row>
              {streaks && (
                <Row icon="stats" label={t('settings.streakGrace')} help={t('settings.streakGraceHelp')}>
                  <PillSeg<string> options={GRACE_DAYS.map((days) => ({ value: String(days), label: String(days) }))} value={String(streakGrace)} onChange={(days) => appStore.setStreakGrace(Number(days))} testID="settings-grace" />
                </Row>
              )}
            </>
          )}
          {/* Mood and sleep (TR-95), off until turned on: Today's row, Month's row and Stats' card show only with it.
              Turning it off hides them and keeps what was logged. It sends no event. */}
          <Row icon="mood" label={t('wellness.title')} help={t('wellness.settingHelp')}>
            <Toggle value={wellness} onValueChange={appStore.setWellness} accessibilityLabel={t('wellness.title')} />
          </Row>
          {/* Routines (TR-94), which the canvas does not draw: a row like the others here, which opens their list.
              navigate, not push: the second tap of a double tap finds the list open and opens no second one. */}
          <ActionRow icon="routine" label={t('routines.title')} onPress={() => router.navigate('/routines')} testID="settings-routines" />
          {/* Pauses (TR-167): vacations, trips, an illness. */}
          <ActionRow icon="pause" label={t('pauses.title')} onPress={() => router.navigate('/pauses')} testID="settings-pauses" />
          {/* Siri and the Shortcuts app are Apple's (TR-172); Android's way in is a long press on the app's icon. */}
          {Platform.OS === 'ios' && <ActionRow icon="microphone" label={t('shortcuts.title')} onPress={() => setSiri(true)} testID="settings-siri" />}
          {/* The home-screen widget (TR-91): Android lets an app ask the home screen for it. An iPhone has no such way in:
              there it is added from the home screen itself. Only for someone who has it, like the streaks above. */}
          {Platform.OS === 'android' && proAccess(Platform.OS) === 'open' && canPinWidget() && (
            <ActionRow icon="month" label={t('widget.add')} onPress={addWidget} testID="settings-widget" />
          )}
          <ActionRow icon="download" label={t('settings.exportCsv')} onPress={() => void exportCsv()} testID="settings-export-csv" />
          <ActionRow icon="download" label={t('settings.backupExport')} onPress={() => void exportBackup()} />
          <ActionRow icon="download" label={t('settings.backupImport')} onPress={() => void importBackup()} />
          {/* iOS sends no usage stats of its own (only Google's ads SDK collects data, TR-165), so a sharing switch
              would describe something the build does not do. Android keeps the row that is live on Google Play. */}
          {analyticsAllowed(Platform.OS) && (
            <Row icon="info" label={t('settings.analytics')} help={t('settings.analyticsHelp')}>
              <Toggle value={!analyticsOptOut} onValueChange={(on) => appStore.setAnalyticsOptOut(!on)} accessibilityLabel={t('settings.analytics')} />
            </Row>
          )}
          <ActionRow icon="privacy" label={t('settings.privacy')} onPress={() => void Linking.openURL(privacyPolicyUrl(lang))} />
          {/* Google's form to change the answer given for ads (TR-165), only where Google says it must be offered
              (the EEA, the UK, Switzerland). Builds without ads never show it. */}
          {adPrivacy && <ActionRow icon="privacy" label={t('ads.privacy')} onPress={() => void showAdsPrivacyOptions().catch(() => {})} testID="settings-ad-privacy" />}
          <ActionRow
            icon="chat"
            label={t('settings.feedback')}
            onPress={() => {
              // No mail app (it can be deleted on iOS): show the address instead of failing silently.
              Linking.openURL(feedbackMailto(t('settings.feedbackSubject'), version, Constants.platform ? Object.keys(Constants.platform)[0] : ''))
                .catch(() => Alert.alert(t('settings.feedback'), SUPPORT_EMAIL));
            }}
          />
          <ActionRow icon="trash" label={t('settings.deleteAll')} danger onPress={() => setDeleteStep(1)} testID="settings-delete-all" />
        </View>

        {/* Appearance (TR-98): the variations the canvas offers in its Tweaks. Each starts as the app has always drawn
            (filled cells, Today's list, a colour per activity) and applies at once, like the theme. The group sits
            under the rows above, as Archived does, so none of them moves. */}
        <Text style={[styles.groupLabel, { color: th.muted }]}>{t('settings.appearance')}</Text>
        <CellSample />
        <Row icon="month" label={t('settings.cellStyle')}>
          <PillSeg<CellStyle>
            options={[{ value: 'filled', label: t('settings.cellFilled') }, { value: 'outlined', label: t('settings.cellOutlined') }, { value: 'dots', label: t('settings.cellDots') }]}
            value={cellStyle}
            onChange={appStore.setCellStyle}
            testID="settings-cells"
          />
        </Row>
        <Row icon="today" label={t('settings.todayLayout')}>
          <PillSeg<TodayLayout>
            options={[{ value: 'list', label: t('settings.todayList') }, { value: 'blocks', label: t('settings.todayBlocks') }]}
            value={todayLayout}
            onChange={appStore.setTodayLayout}
            testID="settings-today"
          />
        </Row>
        <Row icon="paint" label={t('settings.accentMode')}>
          <PillSeg<AccentMode>
            options={[{ value: 'activity', label: t('settings.accentActivity') }, { value: 'mono', label: t('settings.accentMono') }]}
            value={accentMode}
            onChange={appStore.setAccentMode}
            testID="settings-colors"
          />
        </Row>

        {archived.length > 0 && (
          <>
            <Text style={[styles.groupLabel, { color: th.muted }]}>{t('settings.archivedTitle')}</Text>
            {archived.map((a) => (
              <View key={a.id} style={[styles.archivedRow, { borderBottomColor: th.surface2 }]}>
                <ActivityIcon name={a.icon} color={activityColor(a.color, th)} size={16} />
                <Text style={[styles.archivedName, { color: th.text }]} numberOfLines={1}>{a.name}</Text>
                <TextLink label={t('settings.unarchive')} color={th.accent} onPress={() => unarchive(a.id)} hitSlop={UNARCHIVE_SLOP} style={styles.unarchive} />
              </View>
            ))}
          </>
        )}

        {/* The Pro card: accent hairline over a fading tint, with the brand mark. Not on an iPhone build that sells
            nothing (TR-69): no benefits, no counter of the free plan and no "Let me know when it's ready".
            The tint is the theme's (TR-133): the canvas's accent-900 on the dark ground, a light one on the light
            ground, so the title and the body keep the theme's inks, the body in neutral-500 as the canvas has it. */}
        {showsPro(Platform.OS) && (
          <View style={[styles.pro, { borderColor: accentRamp[800] }]}>
            {/* Sized by the four edges alone: a width of "100%" on a view placed absolutely is the card's width
                less its padding, which left a strip without the tint down the card's right side (Android, 2026-12-20). */}
            <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
              <Defs>
                <LinearGradient id="proGround" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={th.proTint} stopOpacity={0.55} />
                  <Stop offset="1" stopColor={th.proTint} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#proGround)" />
            </Svg>
            <View style={styles.proHead}>
              <Logo size={8} gap={2.5} variant="compact" />
              <Text style={[styles.proName, { color: th.text }]}>{`${t('app.name')} Pro`}</Text>
            </View>
            {sellsPro(Platform.OS) ? (
              // Where Pro is sold (TR-96): what it is in a line, how much of the free limit is left, and the way to
              // the Pro screen, which has the plans; someone who has it reads that they do, with no counter.
              <>
                <Text style={[styles.proBody, { color: th.muted }]}>{t(pro ? 'settings.proOwned' : 'settings.proBodySold')}</Text>
                {!pro && (
                  <Text style={[styles.proNote, { color: th.accentText }]}>
                    {t('settings.freeLimit', { limit: FREE_ACTIVE_LIMIT, left: Math.max(0, FREE_ACTIVE_LIMIT - activeCount) })}
                  </Text>
                )}
                <Button label={t('settings.proSee')} variant={pro ? 'ghost' : 'primary'} onPress={() => router.navigate('/pro')} style={{ marginTop: space[4] }} testID="settings-pro" />
              </>
            ) : (
              <>
                <Text style={[styles.proBody, { color: th.muted }]}>{t('settings.proBody')}</Text>
                <Text style={[styles.proNote, { color: th.accentText }]}>
                  {t('settings.freeLimit', { limit: FREE_ACTIVE_LIMIT, left: Math.max(0, FREE_ACTIVE_LIMIT - activeCount) })}
                </Text>
                <Button
                  label={proInterest ? t('settings.proNotified') : t('settings.notifyMe')}
                  variant={proInterest ? 'ghost' : 'primary'}
                  disabled={proInterest}
                  onPress={() => { appStore.markProInterest(); track('pro_interest'); }}
                  style={{ marginTop: space[4] }}
                />
              </>
            )}
          </View>
        )}

        <Text style={[styles.foot, { color: th.faint }]}>
          {`${t('app.name')} ${version} · ${t('settings.localData')}`}
        </Text>
        <View style={{ height: space[12] }} />
      </ScrollView>

      <Sheet visible={deleteStep === 1} onClose={() => setDeleteStep(0)} title={t('settings.deleteTitle')}>
        <Text style={{ color: th.muted }}>{t('settings.deleteBody')}</Text>
        <Button label={t('settings.deleteBackupFirst')} variant="secondary" onPress={() => { setDeleteStep(0); void exportBackup(); }} style={{ marginTop: space[4] }} />
        <Button testID="delete-continue" label={t('settings.deleteContinue')} variant="ghost" onPress={() => setDeleteStep(2)} />
      </Sheet>
      <Sheet visible={deleteStep === 2} onClose={() => { setDeleteStep(0); setTyped(''); }} title={t('settings.deleteType')}>
        <Input testID="delete-word" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder={t('settings.deleteWord')}  />
        {/* Until the word is typed the button is disabled, and dimmed as every disabled control is (TR-150). */}
        <Button testID="delete-confirm" label={t('settings.deleteAll')} tone="danger" disabled={typed.trim().toUpperCase() !== t('settings.deleteWord')} onPress={() => void deleteAll()} style={{ marginTop: space[4] }} />
      </Sheet>
      <SiriSheet visible={siri} onClose={() => setSiri(false)} />
      <ToastHost />
    </SafeAreaView>
  );
}

/** The days the canvas draws to show a cell style (its cards 1b to 1d): done, done, the minimum, done, skipped, done, a day to do, an off day, and today. */
const SAMPLE_DAYS: { state: CellState; today?: boolean }[] = [
  { state: 'done' }, { state: 'done' }, { state: 'min' }, { state: 'done' }, { state: 'skip' }, { state: 'done' }, { state: 'future' }, { state: 'none' }, { state: 'pending', today: true },
];

/**
 * A few days as Month draws them now, over the Appearance choices (TR-98): the canvas's sample of a cell style, 16
 * points a cell and 3 apart, in the first activity colour, so the cell style and the colours show here as they are
 * chosen. It is a drawing: it takes no tap and a screen reader skips it.
 */
function CellSample() {
  const th = useTheme();
  const hue = activityColor('sky', th);
  return (
    <View style={styles.sample} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {SAMPLE_DAYS.map((d, i) => <Cell key={i} state={d.state} color={hue} size={16} isToday={d.today} />)}
    </View>
  );
}

/**
 * What the import's preview says about the limit of 5 active activities (TR-161): how many of the backup's would come
 * in archived with each choice, one number when both agree (as on a phone with nothing active), or nothing when none
 * would. A Merge usually archives more, since what is active on the phone stays; on a phone already over the limit
 * (a backup imported by build 1.0.0) a Replace can.
 */
function archivedNote(merge: number, replace: number): string | null {
  if (!merge && !replace) return null;
  if (merge === replace) return tCount('settings.importArchives', merge, { limit: FREE_ACTIVE_LIMIT });
  return t('settings.importArchivesEach', { merge, replace, limit: FREE_ACTIVE_LIMIT });
}

/**
 * The design's pill toggle: one rounded outline, the active option tinted from the accent ramp. The pill clips its
 * options to its rounded outline, and a view that clips drops a touch outside its own bounds before it asks its
 * options, so it takes their slop too: without it they took taps over their 30 points only (TR-75). Each option's test
 * id is `testID` and its value ("settings-theme-light"), for the end-to-end flows (TR-76).
 */
function PillSeg<T extends string>({ options, value, onChange, testID }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID: string }) {
  const th = useTheme();
  return (
    <View style={[styles.pill, { borderColor: th.line }]} hitSlop={PILL_SLOP} accessibilityRole="radiogroup">
      {options.map((o) => (
        <PillOption key={o.value} testID={`${testID}-${o.value}`} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

/**
 * Unarchive takes its row's whole height (styles.unarchive), so its taps reach only sideways: a slop above or below
 * would run over the next row's Unarchive and bring back the wrong activity (TR-75).
 */
const UNARCHIVE_SLOP = { left: 8, right: 8 };

/** The pill's options are 30 tall; their taps (and the pill's, see PillSeg) reach 7 above and below, over 44, inside the row (TR-75). */
const PILL_SLOP = { top: 7, bottom: 7 };

/**
 * One option of the pill toggle. accentTint is accent-800 in the dark theme, as before; the light theme's own tint keeps
 * the label (onAccentTint, accent-800 there) readable instead of painting it on its own colour. Hovered and pressed each
 * takes the secondary tints, the chosen one's mixed into its accent tint, and the focus ring inside the pill, which clips
 * (TR-150).
 */
function PillOption({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID: string }) {
  const th = useTheme();
  const ui = usePressState();
  const ground = on ? th.accentTint : undefined;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={PILL_SLOP}
      {...ui.handlers}
      style={[styles.pillOpt, { backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground }, ui.focused && focusRing(th, true)]}>
      <Text style={[styles.pillLabel, { color: on ? th.onAccentTint : th.subtle }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A settings row that performs an action, with the design's trailing caret. Hovered or pressed, its words turn the
 * accent text, as the canvas hovers these rows (TR-150). The danger row keeps its colour and takes a ghost button's
 * tint of it instead, as the other danger controls do.
 */
function ActionRow({ icon, label, onPress, danger, testID }: { icon: UIIconKey; label: string; onPress: () => void; danger?: boolean; testID?: string }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      {...ui.handlers}
      style={[styles.row, { borderBottomColor: th.surface2 }, danger && { backgroundColor: stateFill(th, 'ghost', ui, { ink: th.danger }) }, ui.focused && focusRing(th)]}>
      <UIIcon name={icon} color={danger ? th.danger : th.icon} size={16} />
      <Text style={[styles.rowLabel, { color: danger ? th.danger : stateInk(th, th.text, ui), flex: 1 }]}>{label}</Text>
      {!danger && <UIIcon name="forward" color={th.faint} size={13} />}
    </Pressable>
  );
}


function Row({ icon, label, help, children }: { icon: UIIconKey; label: string; help?: string; children: React.ReactNode }) {
  const th = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: th.surface2 }]}>
      <UIIcon name={icon} color={th.icon} size={16} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: th.text }]}>{label}</Text>
        {!!help && <Text style={[styles.rowHelp, { color: th.subtle }]}>{help}</Text>}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[6] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: TOUCH, paddingVertical: 13, borderBottomWidth: 1 },
  rowLabel: { fontFamily: font.family, fontSize: font.size.body },
  rowHelp: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
  groupLabel: { fontFamily: font.medium, fontSize: font.size.xs, letterSpacing: trackEm('label', font.size.xs), textTransform: 'uppercase', marginTop: space[8], marginBottom: space[3] },
  pill: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.pill, overflow: 'hidden' },
  pillOpt: { paddingHorizontal: 13, paddingVertical: 5, minHeight: 30, alignItems: 'center', justifyContent: 'center' },
  pillLabel: { fontFamily: font.medium, fontSize: font.size.xs },
  pro: { borderWidth: 1, borderRadius: radius.lg, padding: space[6], marginTop: space[10], overflow: 'hidden' },
  proHead: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[2] },
  proName: { fontFamily: font.medium, fontSize: font.size.body },
  proBody: { fontFamily: font.family, fontSize: font.size.xs, lineHeight: 18 },
  proNote: { fontFamily: font.family, fontSize: font.size.meta, marginTop: space[3] },
  // The canvas's sample row of cells: 3 apart, with room for today's ring round the last one.
  sample: { flexDirection: 'row', gap: 3, paddingVertical: space[2], paddingHorizontal: 2 },
  archivedRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[3], borderBottomWidth: 1 },
  // Unarchive takes the row's whole height, 44, over the row's padding, so its taps never reach the next row (TR-75).
  unarchive: { minHeight: TOUCH, justifyContent: 'center', marginVertical: -space[3] },
  archivedName: { flex: 1, fontFamily: font.family, fontSize: font.size.sm },
  foot: { marginTop: space[10], fontSize: font.size.meta, fontFamily: font.family, textAlign: 'center' },
});
