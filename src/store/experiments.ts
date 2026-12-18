/**
 * Experiments no store build shows yet (TR-98).
 *
 * The conversational editor (design canvas 1h: "I want to meditate every 2 days, counting from the last time. On a
 * bad day 3 breaths are enough", each blank a picker) is one: TR-90 kept the form as the editor and left this one to
 * be tried with people first. It is built behind this one flag, off in every build: a new activity opens in the form.
 * A QA build (src/qa.ts) can turn it on with its seed link (`&editor=conversation`, src/navigation/qaSeed.ts), in
 * memory until the app is relaunched; no other build can. Turning it on for people (a share of installations, a
 * remote flag) is a decision of its own, and changes only `editorVariant`.
 */
import { QA_BUILD } from '../qa';

/** The editors a new activity can open in: the form (canvas 1g), or the sentence (canvas 1h). */
export const EDITOR_VARIANTS = ['form', 'conversation'] as const;
export type EditorVariant = (typeof EDITOR_VARIANTS)[number];

export const isEditorVariant = (value: unknown): value is EditorVariant => (EDITOR_VARIANTS as readonly unknown[]).includes(value);

let qaEditor: EditorVariant = 'form';

/** QA builds only: the editor a new activity opens in, until the app is relaunched. Any other build ignores it. */
export function setEditorVariantForQa(variant: EditorVariant): void {
  qaEditor = QA_BUILD ? variant : 'form';
}

/** The editor a new activity opens in: the form, in every store build. An edit always opens the form. */
export function editorVariant(): EditorVariant {
  return qaEditor;
}
