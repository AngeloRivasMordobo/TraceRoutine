import { afterEach, describe, expect, it, vi } from 'vitest';

/** Whether this is a QA build (src/qa.ts): a store build unless a test says so. */
const qa = vi.hoisted(() => ({ build: false }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));

const { EDITOR_VARIANTS, editorVariant, isEditorVariant, setEditorVariantForQa } = await import('./experiments');

afterEach(() => {
  qa.build = true;
  setEditorVariantForQa('form');
  qa.build = false;
});

describe('the conversational editor, an experiment behind one flag (TR-98)', () => {
  it('is off: a new activity opens in the form, the editor TR-90 decided on', () => {
    expect(EDITOR_VARIANTS).toEqual(['form', 'conversation']);
    expect(editorVariant()).toBe('form');
  });
  it('stays off in a store build whatever asks for it', () => {
    setEditorVariantForQa('conversation');
    expect(editorVariant()).toBe('form');
  });
  it('can be turned on in a QA build, and off again', () => {
    qa.build = true;
    setEditorVariantForQa('conversation');
    expect(editorVariant()).toBe('conversation');
    setEditorVariantForQa('form');
    expect(editorVariant()).toBe('form');
  });
  it('knows its two editors and no other', () => {
    expect(['form', 'conversation'].map(isEditorVariant)).toEqual([true, true]);
    expect(['Conversation', 'chat', '', '1', undefined, null].map(isEditorVariant)).toEqual(Array(6).fill(false));
  });
});
