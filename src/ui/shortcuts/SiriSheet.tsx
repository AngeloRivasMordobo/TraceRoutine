import { StyleSheet, Text } from 'react-native';
import { t } from '@/src/i18n';
import { siriPhrases } from '@/src/shortcuts/model';
import { useAppStore } from '@/src/store/appStore';
import { isActive } from '@/src/store/limits';
import { Sheet } from '@/src/ui/controls';
import { useTheme } from '@/src/ui/theme';
import { font, space } from '@/src/ui/tokens';

/**
 * What can be asked of Siri, and how an automation of the Shortcuts app marks an activity on its own (TR-172), from
 * Settings on iOS. The example names the first activity of the list, so the phrase can be said as it is written.
 */
export function SiriSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const th = useTheme();
  const example = useAppStore((s) => s.activities.find((a) => isActive(a, s.today))?.name) ?? t('shortcuts.example');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('shortcuts.title')}>
      <Text style={[styles.body, { color: th.muted }]}>{t('shortcuts.intro')}</Text>
      {siriPhrases(example).map((phrase) => (
        <Text key={phrase} style={[styles.phrase, { color: th.text }]}>{t('shortcuts.quoted', { phrase })}</Text>
      ))}
      <Text style={[styles.body, styles.automation, { color: th.muted }]}>{t('shortcuts.automation', { action: t('shortcuts.markTitle') })}</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  phrase: { fontFamily: font.medium, fontSize: font.size.body, marginTop: space[3] },
  automation: { marginTop: space[6] },
});
