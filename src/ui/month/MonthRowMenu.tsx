/**
 * The quick menu of a Month row (TR-116, TR-54): a long-press on an activity's header opens it, with Edit, Archive and
 * View stats. A tap on the header still opens the editor, and a screen reader finds Archive and View stats among the
 * header's actions (`useRowActions`). Archiving takes the row out of the grid, which MonthGrid animates.
 */
import { useRouter } from 'expo-router';
import type { Activity } from '../../engine';
import { t } from '../../i18n';
import { appStore } from '../../store/appStore';
import { Button } from '../components';
import { Sheet } from '../controls';

/** What a row's menu does, for the month `y`-`m` the grid shows. */
export function useRowActions(y: number, m: number) {
  const router = useRouter();
  return {
    edit: (a: Activity) => router.push({ pathname: '/editor', params: { id: a.id } }),
    // Archiving always succeeds: only bringing an activity back can meet the active limit.
    archive: (a: Activity) => {
      appStore.setArchived(a.id, true);
    },
    // Stats on this month and this activity alone, as Month's overall number opens it (TR-118).
    stats: (a: Activity) => router.navigate({ pathname: '/(tabs)/stats', params: { y, m, activity: a.id, at: String(Date.now()) } }),
  };
}

/** The menu for `activity`, mounted while it is open. Each button closes it first, then acts. */
export function MonthRowMenu({ activity, y, m, onClose }: { activity: Activity; y: number; m: number; onClose: () => void }) {
  const act = useRowActions(y, m);
  const run = (action: (a: Activity) => void) => () => {
    onClose();
    action(activity);
  };
  return (
    <Sheet visible onClose={onClose} title={activity.name}>
      <Button label={t('today.edit')} variant="secondary" onPress={run(act.edit)} />
      <Button label={t('editor.archive')} variant="secondary" onPress={run(act.archive)} />
      <Button label={t('month.viewStats')} variant="ghost" onPress={run(act.stats)} />
    </Sheet>
  );
}
