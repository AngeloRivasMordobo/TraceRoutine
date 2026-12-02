/**
 * The conversational editor (TR-98, design canvas 1h), an experiment no store build shows yet
 * (src/store/experiments.ts): the activity as a sentence, "I want to meditate every 2 days, counting from the last
 * time. On a bad day, 3 breaths is enough", where each blank opens a picker. app/editor.tsx draws it in the form's
 * place and hands it the form's own draft and the form's own ways to change it (`patch`, `patchFreq`), so Create
 * validates and saves exactly what the form would: this file draws, and sentenceModel.ts says how a draft reads.
 *
 * As the canvas draws it: the words in the muted grey at 16 points on a line twice as tall; the name underlined in the
 * accent; the frequency and what happens on a missed day on the accent tint; the minimum on a dashed underline, since
 * it is optional. A blank left empty invites in the faint grey ("what?", "something small"). Under the sentence, the
 * canvas's three shortcuts. The words between the blanks are hidden from a screen reader, which finds each blank as a
 * button named as the form names its field, with its value ("Frequency: every 2 days").
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { activePreset, applyPreset, PRESET_IDS, type Activity, type FrequencyRule } from '../../engine';
import { freqLabel, LANGS, localizedCycleSteps, t, weekdayLetters, weekdayNames, type Lang } from '../../i18n';
import { Button, Seg } from '../components';
import { Chip, ErrorText, Help, Input, Sheet, Stepper } from '../controls';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { focusRing, font, radius, space, stateFill, stateInk } from '../tokens';
import { anchorExamples, minimalSuggestions, toggleWeekday } from './editorModel';
import { BLANK_LABEL, EVERY_N_RANGE, MINIMAL_MAX, NAME_MAX, PER_WEEK_RANGE, SENTENCE_SHORTCUTS, sentencePieces, type Blank, type SentencePiece } from './sentenceModel';
import { WEEK_ORDER, WeekdayButton } from './WeekdayButton';

interface DraftProps {
  draft: Activity;
  lang: Lang;
  /** The editor's own ways to change its draft, the ones the form's fields call. */
  patch: (p: Partial<Activity>) => void;
  patchFreq: (fn: (f: FrequencyRule) => FrequencyRule) => void;
}

/** The sentence, its shortcuts, the first error Create found (under it, where the form puts one under its field) and the picker of the blank that is open. */
export function SentenceEditor({ draft, lang, patch, patchFreq, error }: DraftProps & { error: string | null }) {
  const th = useTheme();
  const [open, setOpen] = useState<Blank | null>(null);
  const preset = activePreset(draft.freq, { cycleSteps: LANGS.map((l) => localizedCycleSteps(l)) });
  const close = () => setOpen(null);
  return (
    <View>
      <View style={styles.sentence}>
        {sentencePieces(draft, lang).map((piece, i) =>
          piece.kind === 'blank' ? (
            <BlankButton key={piece.blank} piece={piece} onPress={() => setOpen(piece.blank)} />
          ) : (
            // Word by word, so the sentence wraps as a paragraph does.
            piece.text.split(' ').map((word, j) => <Word key={`${i}-${j}`} color={th.muted}>{word}</Word>)
          ),
        )}
      </View>
      <ErrorText>{error}</ErrorText>
      <View style={styles.shortcuts}>
        {SENTENCE_SHORTCUTS.map((id) => (
          <Chip key={id} testID={`sentence-preset-${id}`} label={t(`presets.${id}`)} on={preset === id} onPress={() => patchFreq((r) => applyPreset(r, id, { cycleSteps: localizedCycleSteps(lang) }))} />
        ))}
      </View>
      <Sheet visible={open !== null} onClose={close} title={open ? t(BLANK_LABEL[open]) : undefined}>
        {open && <BlankFields blank={open} draft={draft} lang={lang} patch={patch} patchFreq={patchFreq} />}
        <Button testID="sentence-done" label={t('today.confirm')} onPress={close} style={{ marginTop: space[4] }} />
      </Sheet>
    </View>
  );
}

/** A word of the sentence that is no blank. A screen reader skips it: the blanks say what they hold. */
function Word({ color, children }: { color: string; children: string }) {
  return (
    <Text style={[styles.word, { color }]} importantForAccessibility="no" accessibilityElementsHidden>
      {children}
    </Text>
  );
}

/**
 * A blank of the sentence, with the punctuation after it. The frequency and the missed-day choice are the canvas's
 * accent pills, which take a chosen control's pressed tint; the name and the minimum are underlined words, which turn
 * the accent text pressed or hovered, as every control that is only words does (TR-150). The sentence's lines are 32
 * points apart, as the canvas sets them, and a blank takes taps over the whole height of its line.
 */
function BlankButton({ piece, onPress }: { piece: Extract<SentencePiece, { kind: 'blank' }>; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const pill = piece.blank === 'frequency' || piece.blank === 'anchor';
  return (
    <View style={styles.glued}>
      <Pressable
        testID={`sentence-${piece.blank}`}
        accessibilityRole="button"
        accessibilityLabel={`${t(BLANK_LABEL[piece.blank])}: ${piece.text}`}
        onPress={onPress}
        {...ui.handlers}
        style={[styles.blank, ui.focused && focusRing(th)]}>
        {pill ? (
          <View style={[styles.pill, { backgroundColor: stateFill(th, 'secondary', ui, { ground: th.accentTint }) ?? th.accentTint }]}>
            <Text style={[styles.pillText, { color: th.onAccentTint }]}>{piece.text}</Text>
          </View>
        ) : (
          <View style={styles.typed}>
            <Text style={[styles.typedText, { color: stateInk(th, piece.filled ? th.text : th.faint, ui) }]}>{piece.text}</Text>
            {/* The name's line is the accent's; the minimum's is dashed and neutral, since it is optional. A dashed line
                on one side alone is not drawn on every phone, so it is a view with no height and a dashed border. */}
            <View style={piece.blank === 'minimal' ? [styles.dashes, { borderColor: th.subtle }] : [styles.line, { backgroundColor: th.meter }]} />
          </View>
        )}
      </Pressable>
      {!!piece.tail && <Word color={th.muted}>{piece.tail}</Word>}
    </View>
  );
}

/**
 * What a blank's picker holds, as the form's field for it does, changed through the same functions: the name's field;
 * the frequency's presets with the stepper or the weekdays of the one chosen; the two answers to "If you miss a day"
 * with the form's words under them; the minimum's field with the suggestions its name brings.
 */
export function BlankFields({ blank, draft, lang, patch, patchFreq }: DraftProps & { blank: Blank }) {
  const th = useTheme();
  const f = draft.freq;
  if (blank === 'name') {
    return <Input testID="editor-name" value={draft.name} onChangeText={(name) => patch({ name })} placeholder={t('editor.namePlaceholder')} maxLength={NAME_MAX} autoFocus accessibilityLabel={t('editor.name')} />;
  }
  if (blank === 'minimal') {
    const suggestions = (draft.minimal ?? '').trim() ? [] : minimalSuggestions(draft.name);
    return (
      <View>
        <Input value={draft.minimal ?? ''} onChangeText={(minimal) => patch({ minimal })} placeholder={t('editor.minimalPlaceholder')} maxLength={MINIMAL_MAX} autoFocus accessibilityLabel={t('editor.minimal')} />
        <Help>{t('editor.minimalHelp')}</Help>
        {suggestions.length > 0 && (
          <View style={[styles.row, { marginTop: space[3] }]}>
            {suggestions.map((k) => <Chip key={k} label={t(k)} accessibilityLabel={t('editor.minimalSuggestion', { text: t(k) })} onPress={() => patch({ minimal: t(k) })} />)}
          </View>
        )}
      </View>
    );
  }
  if (blank === 'anchor') {
    const cycle = f.type === 'cycle';
    const anchor = f.anchor ?? 'calendar';
    const ex = anchorExamples(f.n ?? 2);
    const body = anchor === 'calendar'
      ? cycle ? t('anchor.cycleCalendarBody') : t('anchor.calendarBody', { b: ex.b, c: ex.c })
      : cycle ? t('anchor.cycleRelativeBody') : t('anchor.relativeBody', { b: ex.b, d: ex.d, e: ex.e });
    return (
      <View>
        <Seg<'calendar' | 'relative'>
          options={[
            { value: 'calendar', label: cycle ? t('anchor.cycleCalendarTitle') : t('anchor.calendarTitle') },
            { value: 'relative', label: cycle ? t('anchor.cycleRelativeTitle') : t('anchor.relativeTitle') },
          ]}
          value={anchor}
          onChange={(v) => patchFreq((r) => ({ ...r, anchor: v }))}
        />
        {/* The sentence only writes a new activity, where both answers look the same until the first day missed. */}
        <Help>{`${body} ${t('editor.anchorHelpNew')}`}</Help>
      </View>
    );
  }
  const preset = activePreset(f, { cycleSteps: LANGS.map((l) => localizedCycleSteps(l)) });
  const letters = weekdayLetters(lang);
  const dayNames = weekdayNames(lang).map((d) => d.charAt(0).toUpperCase() + d.slice(1));
  return (
    <View>
      <View style={styles.row}>
        {PRESET_IDS.map((p) => (
          <Chip key={p} testID={`sentence-freq-${p}`} label={t(`presets.${p}`)} on={preset === p} onPress={() => patchFreq((r) => applyPreset(r, p, { cycleSteps: localizedCycleSteps(lang) }))} />
        ))}
      </View>
      {f.type === 'everyN' && (
        <View style={[styles.row, styles.fine]}>
          <Text style={[styles.fineText, { color: th.icon }]}>{t('editor.every')}</Text>
          <Stepper value={f.n ?? 2} min={EVERY_N_RANGE.min} max={EVERY_N_RANGE.max} onChange={(v) => patchFreq((r) => ({ ...r, n: v }))} accessibilityLabel={t('editor.days')} />
          <Text style={[styles.fineText, { color: th.icon }]}>{t('editor.days')}</Text>
        </View>
      )}
      {f.type === 'weekdays' && (
        <View style={[styles.row, { marginTop: space[4] }]}>
          {WEEK_ORDER.map((d) => <WeekdayButton key={d} name={dayNames[d]} letter={letters[d]} on={(f.days ?? []).includes(d)} onPress={() => patchFreq((r) => toggleWeekday(r, d))} />)}
        </View>
      )}
      {f.type === 'perWeek' && (
        <>
          <View style={[styles.row, styles.fine]}>
            <Stepper value={f.times ?? 3} min={PER_WEEK_RANGE.min} max={PER_WEEK_RANGE.max} onChange={(v) => patchFreq((r) => ({ ...r, times: v }))} accessibilityLabel={t('editor.timesPerWeek')} />
            <Text style={[styles.fineText, { color: th.icon }]}>{t('editor.timesPerWeek')}</Text>
          </View>
          <Help>{t('editor.youChoose')}</Help>
        </>
      )}
      {/* A cycle's steps are written, moved and removed in the form; here it is the cycle the preset brings. */}
      {f.type === 'cycle' && <Help>{`${freqLabel({ ...f, anchor: 'calendar' }, lang)}. ${t('conversation.cycleSteps')}`}</Help>}
    </View>
  );
}

const styles = StyleSheet.create({
  // The canvas's paragraph: 16 points on a 32-point line. Word by word in a row that wraps, a space apart.
  sentence: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4.5 },
  word: { fontFamily: font.family, fontSize: 16, lineHeight: 32 },
  /** A blank and the comma or the full stop after it, which never start a line. */
  glued: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  blank: { minHeight: 32, justifyContent: 'center', flexShrink: 1 },
  pill: { borderRadius: radius.tag, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { fontFamily: font.medium, fontSize: 16 },
  typed: { paddingHorizontal: 2 },
  typedText: { fontFamily: font.family, fontSize: 16 },
  line: { height: 1.5 },
  dashes: { height: 0, borderWidth: 0.75, borderStyle: 'dashed', borderRadius: 1 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[5] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  fine: { alignItems: 'center', gap: space[4], marginTop: space[4] },
  fineText: { fontFamily: font.family, fontSize: font.size.sm },
});
