/**
 * The editor's "Complete it from Health" (TR-101): which of three goals marks the activity done on its own, and what is
 * left to do for it to work. Picking a goal asks the system for that metric alone, there and then. A Pro feature: locked
 * on Android without Pro, and not drawn on iOS nor in a build without the health link (`healthAccess`).
 */
import { useEffect } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Activity, HealthLink, HealthMetric } from '../../engine';
import { healthAccess } from '../../health/flag';
import { LOOKBACK_DAYS, valueFor } from '../../health/health';
import { HEALTH_METRICS, METRICS, newLink } from '../../health/link';
import { askHealth, openHealthSettings, refreshHealth, useHealthStatus } from '../../health/status';
import { formatNumber, t } from '../../i18n';
import { usePro } from '../../store/appStore';
import { proRoute } from '../../store/limits';
import { Button, Tag } from '../components';
import { Chip, Help, Stepper } from '../controls';
import { UIIcon } from '../icons';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { focusRing, font, radius, space, stateFill } from '../tokens';
import { healthStoreName } from './healthText';

/** Google's own address for installing or updating Health Connect, and the page a browser shows without Google Play. */
const PLAY_APP = 'market://details?id=com.google.android.apps.healthdata&url=healthconnect%3A%2F%2Fonboarding';
const PLAY_WEB = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
const openPlay = () => void Linking.openURL(PLAY_APP).catch(() => Linking.openURL(PLAY_WEB)).catch(() => {});

export function HealthSection({ activity, onChange, onLocked }: { activity: Activity; onChange: (health: HealthLink | null) => void; onLocked: () => void }) {
  const th = useTheme();
  usePro();
  const access = healthAccess(Platform.OS);
  const link = activity.health ?? null;
  const metric = access === 'open' ? link?.metric : undefined;
  const store = healthStoreName(Platform.OS);

  // What the system lets the app read can change outside it, so it is read again on each return.
  useEffect(() => {
    if (!metric) return;
    void refreshHealth(metric);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshHealth(metric); });
    return () => sub.remove();
  }, [metric]);

  if (access === 'hidden') return null;
  if (access === 'locked') return <LockedEntry title={t('health.title', { store })} onPress={onLocked} />;

  const pick = (m: HealthMetric | null) => {
    if (m === (link?.metric ?? null)) return;
    onChange(m && newLink(m));
    if (m) void askHealth(m);
  };
  const range = link && METRICS[link.metric];
  return (
    <View>
      <View style={[styles.rule, { borderTopColor: th.surface2 }]} />
      <Text style={[styles.title, { color: th.text }]}>{t('health.title', { store })}</Text>
      <Text style={[styles.help, { color: th.subtle }]}>{t('health.help', { store, n: LOOKBACK_DAYS })}</Text>
      <View style={styles.chips}>
        <Chip testID="health-none" label={t('health.none')} on={!link} onPress={() => pick(null)} />
        {HEALTH_METRICS.map((m) => <Chip key={m} testID={`health-${m}`} label={t(`health.${m}`)} on={link?.metric === m} onPress={() => pick(m)} />)}
      </View>
      {link && range && (
        <>
          <View style={styles.goal}>
            <Stepper
              value={link.goal}
              min={range.min}
              max={range.max}
              by={range.step}
              text={formatNumber(link.goal)}
              onChange={(goal) => onChange({ ...link, goal })}
              accessibilityLabel={t(`health.${link.metric}Goal`)}
            />
            <Text style={[styles.goalText, { color: th.icon }]}>{t(`health.${link.metric}Goal`)}</Text>
          </View>
          {link.metric === 'workout' && !!activity.minimal?.trim() && <Help>{t('health.workoutMinimum')}</Help>}
          {valueFor(activity, link.metric, 1) !== null && <Help>{t('health.keepsValue', { store })}</Help>}
          <HealthAccessHelp metric={link.metric} store={store} />
        </>
      )}
    </View>
  );
}

/** What is left to do before the metric can be read, with its button, or where to look when nothing arrives. */
function HealthAccessHelp({ metric, store }: { metric: HealthMetric; store: string }) {
  const status = useHealthStatus(metric);
  const android = Platform.OS === 'android';
  if (!status) return null;
  if (status === 'unavailable') return <Help>{t('health.unavailable', { store })}</Help>;
  if (status === 'install') {
    return (
      <>
        <Help>{t('health.install', { store })}</Help>
        <View style={styles.buttons}><Button testID="health-install" variant="secondary" label={t('health.openPlay')} onPress={openPlay} /></View>
      </>
    );
  }
  if (status === 'ask') {
    return (
      <>
        <Help>{t('health.ask', { store })}</Help>
        <View style={styles.buttons}>
          <Button testID="health-allow" variant="secondary" label={t('health.allow')} onPress={() => void askHealth(metric)} />
          {/* Android stops asking after two refusals: the permission is then given in Health Connect itself. */}
          {android && <Button testID="health-open" variant="ghost" label={t('health.open', { store })} onPress={() => void openHealthSettings()} />}
        </View>
      </>
    );
  }
  // iOS never says that reading was refused, so this is all the app can say, whatever the answer was.
  return <Help>{`${t('health.private')} ${t(android ? 'health.nothingAndroid' : 'health.nothingIos')}`}</Help>;
}

/** Without Pro, where the app may talk about it: the section's name with the "Pro" tag, leading where the other locked entries do (`proRoute`). */
function LockedEntry({ title, onPress }: { title: string; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable
      testID="health-locked"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t('templates.pro')}, ${t('health.lockedHelp')}`}
      accessibilityHint={t(proRoute(Platform.OS) === '/pro' ? 'templates.proHintSold' : 'templates.proHint')}
      onPress={onPress}
      {...ui.handlers}
      style={[styles.locked, { borderColor: th.line, backgroundColor: stateFill(th, 'secondary', ui) }, ui.focused && focusRing(th)]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, styles.lockedTitle, { color: th.text }]}>{title}</Text>
        <Text style={[styles.help, { color: th.subtle }]}>{t('health.lockedHelp')}</Text>
      </View>
      <Tag label={t('templates.pro')} tone="accent" />
      <UIIcon name="forward" color={th.faint} size={13} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rule: { borderTopWidth: 1, marginTop: space[8] },
  title: { fontFamily: font.medium, fontSize: font.size.body, marginTop: space[5] },
  help: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[4] },
  goal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[4], marginTop: space[4] },
  goalText: { fontFamily: font.family, fontSize: font.size.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], marginTop: space[3] },
  locked: { flexDirection: 'row', alignItems: 'center', gap: space[4], borderWidth: 1, borderRadius: radius.md, padding: space[5], marginTop: space[8] },
  lockedTitle: { marginTop: 0 },
});
