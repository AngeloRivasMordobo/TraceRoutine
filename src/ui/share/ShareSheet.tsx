/**
 * The sheet an image is shared from (TR-92): its preview, the format (square or story), the option to hide the
 * activities' names where the image has them, and Share, which hands the PNG to the system share sheet. The preview
 * is the very view the PNG is exported from, laid out at the size the export needs and shown scaled down
 * (`exportLayout`, `previewFit`). The canvas draws no such sheet: it is built from the app's own sheet, segmented
 * control, switch and button.
 */
import { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type Svg from 'react-native-svg';
import { shareImage } from '../../data/files';
import { t } from '../../i18n';
import { Button, Seg } from '../components';
import { ErrorText, Sheet, Toggle } from '../controls';
import { useTheme } from '../theme';
import { tellScreenReader } from '../toast';
import { font, radius, space } from '../tokens';
import type { ImageModel } from './draw';
import { shareSvg } from './exportImage';
import { exportLayout, previewFit, SHARE_FORMATS, type ShareFormat } from './monthImage';
import { ShareImage } from './ShareImage';

/** The preview's height: 300 points where the screen has them, never under 140. `chrome` is what the rest of the sheet takes. */
const PREVIEW = { max: 300, min: 140, chrome: 420 } as const;

export interface ShareSheetProps {
  title: string;
  /** What a screen reader hears for the preview. */
  previewLabel: string;
  /** The image in a format, with the names hidden or not. */
  build: (format: ShareFormat, hideNames: boolean) => ImageModel;
  /** The PNG's name for a format, without its extension. No activity's name goes in it. */
  fileName: (format: ShareFormat) => string;
  /** Whether the image has names to hide. */
  namesToggle?: boolean;
  /** The choices the sheet opens with: square, names shown, unless it says otherwise. */
  start?: { format?: ShareFormat; hideNames?: boolean };
  /** A line under Share: the free share's limit. */
  note?: string | null;
  /** Once the system share sheet has taken the image. */
  onShared?: (format: ShareFormat, hideNames: boolean) => void;
  onClose: () => void;
}

export function ShareSheet({ title, previewLabel, build, fileName, namesToggle = false, start, note, onShared, onClose }: ShareSheetProps) {
  const th = useTheme();
  const screen = useWindowDimensions();
  const [format, setFormat] = useState<ShareFormat>(start?.format ?? 'square');
  const [hideNames, setHideNames] = useState(start?.hideNames ?? false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const svg = useRef<Svg>(null);
  const hidden = namesToggle && hideNames;
  const model = useMemo(() => build(format, hidden), [build, format, hidden]);
  const { layout, options } = exportLayout(Platform.OS, screen.scale, model);
  const fit = previewFit(layout, { width: screen.width - 2 * space[6], height: Math.min(PREVIEW.max, Math.max(PREVIEW.min, screen.height - PREVIEW.chrome)) });

  const share = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const sent = await shareSvg({ svg: svg.current, options, fileName: `${fileName(format)}.png`, send: shareImage });
    setBusy(false);
    if (sent) return onShared?.(format, hidden);
    // The sheet covers the tabs' toast, so the words go under the button, and to a screen reader.
    setFailed(true);
    tellScreenReader(t('share.failed'));
  };

  return (
    <Sheet visible onClose={onClose} title={title}>
      <View style={styles.previewRow} accessible accessibilityRole="image" accessibilityLabel={previewLabel}>
        <View style={[styles.preview, { width: fit.width, height: fit.height, borderColor: th.line }]}>
          <View style={{ width: layout.width, height: layout.height, transform: [{ translateX: fit.translateX }, { translateY: fit.translateY }, { scale: fit.scale }] }}>
            <ShareImage ref={svg} model={model} width={layout.width} height={layout.height} />
          </View>
        </View>
      </View>
      <Seg<ShareFormat> options={SHARE_FORMATS.map((value) => ({ value, label: t(`share.${value}`) }))} value={format} onChange={setFormat} />
      {namesToggle && (
        <View style={styles.option}>
          <View style={styles.optionWords}>
            <Text style={[styles.optionLabel, { color: th.text }]}>{t('share.hideNames')}</Text>
            <Text style={[styles.optionHelp, { color: th.subtle }]}>{t('share.hideNamesHelp')}</Text>
          </View>
          <Toggle value={hideNames} onValueChange={setHideNames} accessibilityLabel={t('share.hideNames')} />
        </View>
      )}
      <Button testID="share-confirm" label={t('share.share')} disabled={busy} onPress={() => void share()} style={styles.share} />
      {failed && <ErrorText>{t('share.failed')}</ErrorText>}
      {!!note && <Text style={[styles.note, { color: th.subtle }]}>{note}</Text>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  previewRow: { alignItems: 'center' },
  /** The image's own corners are square; its frame on the sheet rounds them, as a card's. */
  preview: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: 44 },
  optionWords: { flex: 1 },
  optionLabel: { fontFamily: font.family, fontSize: font.size.body },
  optionHelp: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
  share: { marginTop: space[2] },
  note: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, textAlign: 'center' },
});
