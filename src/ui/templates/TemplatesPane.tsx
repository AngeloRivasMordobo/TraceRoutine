/**
 * The "Templates" tab of the new-activity screen (TR-93): the gallery of templates, and the review of the one chosen,
 * where each of its activities can be left out or opened in the editor's form before any is created. The canvas
 * draws no templates, so both are built from what the app has: the first activity's options for the gallery's cards,
 * a Today row for the review's, Nocturne's buttons and help text. app/editor.tsx holds the state (flow.ts) and saves.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Activity } from '../../engine';
import { formatShortDate, freqLabel, t, tCount } from '../../i18n';
import { fitNotice, type Template } from '../../templates';
import { Button, TextLink } from '../components';
import { Help } from '../controls';
import { ActivityIcon, UIIcon } from '../icons';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { activityColor, focusRing, font, radius, rgba, space, stateFill, TOUCH } from '../tokens';
import type { Review } from './flow';

/** The templates, one card each: a tap opens its review. */
export function TemplateGallery({ templates, onPick }: { templates: readonly Template[]; onPick: (template: Template) => void }) {
  const th = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={[styles.intro, { color: th.muted }]}>{t('templates.intro')}</Text>
      <View style={styles.cards}>
        {templates.map((tpl) => <TemplateCard key={tpl.id} template={tpl} onPress={() => onPick(tpl)} />)}
      </View>
    </ScrollView>
  );
}

/**
 * A template in the gallery: its name, a line on the kind of frequency it shows, and how many activities it creates,
 * beside the icon of its first activity in that activity's colour. On its surface, as a first-activity option is:
 * hovered and pressed it takes a secondary control's tint, mixed into the surface (TR-150).
 */
function TemplateCard({ template, onPress }: { template: Template; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const first = template.activities[0];
  const hue = activityColor(first.color, th);
  const count = tCount('templates.count', template.activities.length);
  return (
    <Pressable
      testID={`template-${template.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${t(template.name)}. ${t(template.about)} ${count}`}
      onPress={onPress}
      {...ui.handlers}
      style={[styles.card, { borderColor: th.line, backgroundColor: stateFill(th, 'secondary', ui, { ground: th.surface }) ?? th.surface }, ui.focused && focusRing(th)]}>
      <View style={[styles.cardIcon, { backgroundColor: rgba(hue, 0.14) }]}><ActivityIcon name={first.icon} color={hue} /></View>
      <View style={styles.cardText}>
        <Text style={[styles.cardName, { color: th.text }]}>{t(template.name)}</Text>
        <Text style={[styles.cardLine, { color: th.muted }]}>{t(template.about)}</Text>
        <Text style={[styles.cardLine, { color: th.muted }]}>{count}</Text>
      </View>
      <UIIcon name="forward" color={th.faint} size={13} />
    </Pressable>
  );
}

/**
 * A template's activities before they are created: each with its icon, colour, name and frequency, a box to leave it
 * out, and "Edit" to open it in the editor's form. `fit` is how many of the chosen ones the limit of active activities
 * has a place for (`templateFit`): with fewer than chosen, the review says so above Create, which then creates nothing.
 */
export function TemplateReview({ review, fit, onToggle, onEdit, onCreate }: { review: Review; fit: number; onToggle: (index: number) => void; onEdit: (index: number) => void; onCreate: () => void }) {
  const th = useTheme();
  const chosen = review.chosen.filter(Boolean).length;
  const notice = fitNotice(fit, chosen);
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={[styles.reviewTitle, { color: th.text }]}>{t(review.template.name)}</Text>
      <Help>{t('templates.reviewHelp')}</Help>
      <View style={styles.rows}>
        {review.drafts.map((a, i) => (
          <ReviewRow key={a.id} activity={a} index={i} chosen={review.chosen[i]} onToggle={() => onToggle(i)} onEdit={() => onEdit(i)} />
        ))}
      </View>
      {!!notice && (
        <View style={[styles.notice, { borderColor: th.line, backgroundColor: th.surface }]}>
          <Text style={[styles.noticeText, { color: th.text }]}>{notice}</Text>
        </View>
      )}
      {/* The verb of the editor's own button, with how many: nothing to create with every activity left out. */}
      <Button testID="template-create" label={chosen > 1 ? t('templates.create', { n: chosen }) : t('editor.create')} disabled={!chosen} onPress={onCreate} style={styles.create} />
    </ScrollView>
  );
}

/** One activity of the review, laid out as a Today row is: its box, then its icon and name over its frequency, then Edit. */
function ReviewRow({ activity, index, chosen, onToggle, onEdit }: { activity: Activity; index: number; chosen: boolean; onToggle: () => void; onEdit: () => void }) {
  const th = useTheme();
  const hue = activityColor(activity.color, th);
  const line = [freqLabel(activity.freq), activity.end ? t('today.until', { date: formatShortDate(activity.end) }) : ''].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { borderColor: chosen ? rgba(hue, 0.4) : th.surface2 }]}>
      <IncludeBox name={activity.name} hue={hue} on={chosen} onPress={onToggle} testID={`template-check-${index}`} />
      <View style={[styles.rowText, !chosen && styles.leftOut]}>
        <View style={styles.nameRow}>
          <ActivityIcon name={activity.icon} color={hue} size={15} />
          <Text style={[styles.name, { color: th.text }]} numberOfLines={1}>{activity.name}</Text>
        </View>
        <Text style={[styles.sub, { color: th.subtle }]}>{line}</Text>
      </View>
      <TextLink testID={`template-edit-${index}`} label={t('today.edit')} accessibilityLabel={t('templates.editNamed', { name: activity.name })} color={th.accent} onPress={onEdit} style={styles.edit} hitSlop={EDIT_SLOP} />
    </View>
  );
}

/** "Edit" takes its row's whole height, so its taps reach only sideways, never over the next row's (TR-75). */
const EDIT_SLOP = { left: 8, right: 8 };

/**
 * The box that keeps an activity in what will be created, or leaves it out: a checkbox named after the activity, filled
 * with its colour while it is in. It is 24 across and takes taps over 44. Hovered and pressed it takes a secondary
 * control's tint, mixed into its colour when filled (TR-150).
 */
function IncludeBox({ name, hue, on, onPress, testID }: { name: string; hue: string; on: boolean; onPress: () => void; testID: string }) {
  const th = useTheme();
  const ui = usePressState();
  const ground = on ? hue : undefined;
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked: on }} onPress={onPress} hitSlop={BOX_SLOP} {...ui.handlers} style={[styles.boxHit, ui.focused && focusRing(th)]}>
      <View style={[styles.box, { borderColor: on ? hue : th.muted, backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground ?? 'transparent' }]}>
        {on && <UIIcon name="check" color={th.onAccent} size={15} />}
      </View>
    </Pressable>
  );
}

const BOX = 24;
const BOX_HIT = 36;
const BOX_SLOP = (TOUCH - BOX_HIT) / 2;
/** An activity left out fades, as a skipped row does on Today; its empty box says the same without the fade. */
const LEFT_OUT = 0.55;

const styles = StyleSheet.create({
  body: { padding: space[6], paddingBottom: space[12] },
  intro: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  cards: { marginTop: space[6], gap: space[3] },
  card: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: TOUCH + 12, padding: space[4], borderRadius: radius.md, borderWidth: 1 },
  cardIcon: { width: TOUCH, height: TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: 2 },
  cardName: { fontFamily: font.medium, fontSize: font.size.md },
  cardLine: { fontFamily: font.family, fontSize: font.size.xs, lineHeight: 16 },
  reviewTitle: { fontFamily: font.medium, fontSize: font.size.lg },
  rows: { marginTop: space[6], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderWidth: 1, borderRadius: radius.lg, paddingVertical: space[3], paddingHorizontal: space[4] },
  rowText: { flex: 1 },
  leftOut: { opacity: LEFT_OUT },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontFamily: font.medium, fontSize: font.size.body, flexShrink: 1 },
  sub: { fontFamily: font.family, fontSize: font.size.xs, marginTop: 3 },
  edit: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space[2] },
  boxHit: { width: BOX_HIT, height: BOX_HIT, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  box: { width: BOX, height: BOX, borderRadius: radius.tag, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  notice: { marginTop: space[6], borderWidth: 1, borderRadius: radius.md, padding: space[4] },
  noticeText: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  create: { marginTop: space[6] },
});
