/**
 * One area of life at a time (TR-169): "All" and the areas in use, over Today's, Month's and Stats' lists. The three
 * share the choice, so their numbers speak of the same activities, and it lasts while the app is open: the next launch
 * shows everything. Nothing is drawn until two areas are in use.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { areaChoices, inArea, shownArea, type Area } from '../areas/areas';
import type { Activity } from '../engine';
import { t } from '../i18n';
import { appStore, useAppStore } from '../store/appStore';
import { Chip } from './controls';
import { space } from './tokens';

/** The area being shown, or null for all of them. */
export function useShownArea(): Area | null {
  return useAppStore((s) => shownArea(s.area, s.activities));
}

/** The activities of the area being shown: the store's own list when it is all of them. */
export function useShownActivities(): Activity[] {
  const activities = useAppStore((s) => s.activities);
  const area = useShownArea();
  return useMemo(() => inArea(activities, area), [activities, area]);
}

export function AreaFilter({ gap = space[5] }: { gap?: number }) {
  const activities = useAppStore((s) => s.activities);
  const choices = areaChoices(activities);
  const area = useShownArea();
  if (!choices.length) return null;
  return (
    <View style={[styles.row, { marginTop: gap }]}>
      <Chip testID="area-all" label={t('areas.all')} accessibilityLabel={t('areas.allLabel')} on={!area} onPress={() => appStore.setArea(null)} />
      {choices.map((a) => <Chip key={a} testID={`area-${a}`} label={t(`areas.${a}`)} on={area === a} onPress={() => appStore.setArea(area === a ? null : a)} />)}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });
