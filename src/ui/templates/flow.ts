/**
 * Where the new-activity screen is in its two tabs (TR-93): the tab shown, the template being reviewed with its
 * activities as they will be created, and the one of them open in the editor's form to be changed before saving.
 *
 * It lives here rather than in the screen's own state for two reasons. The form that changes a template's activity is
 * the editor's one form, on the same screen: a second editor pushed over the first would sit over a route the root
 * Stack finds by its id, which traceroutine://new would then move up from under it (src/navigation/links.ts). And a
 * test can put the screen in each of these states before it draws it.
 *
 * One new-activity screen exists at a time (its route is singular); it calls `reset` as it closes. Pure TypeScript:
 * nothing is saved here, the store takes the chosen activities when Create is tapped (`appStore.createActivities`).
 */
import { useSyncExternalStore } from 'react';
import type { Activity } from '../../engine';
import type { Template } from '../../templates';

/** The tabs of the new-activity screen: the editor's form, and the templates. */
export type Pane = 'new' | 'templates';

/** One of a template's activities, open in the editor's form. */
export interface ReviewPart {
  /** Its place in the review. */
  index: number;
  /** The activity as the form has it now. */
  draft: Activity;
  /** Whether the form has changed it: leaving the form then asks first. */
  touched: boolean;
}

/** A template being reviewed before its activities are created. */
export interface Review {
  template: Template;
  /** Its activities as they will be created, in the template's order. */
  drafts: readonly Activity[];
  /** Which of them will be created; the others are left out. */
  chosen: readonly boolean[];
  /** Whether one of them was changed in the form: leaving the review then asks first. */
  edited: boolean;
  part: ReviewPart | null;
}

export interface TemplatesFlow {
  pane: Pane;
  review: Review | null;
}

const START: TemplatesFlow = { pane: 'new', review: null };
let flow: TemplatesFlow = START;
const listeners = new Set<() => void>();
function set(next: TemplatesFlow): void {
  flow = next;
  listeners.forEach((listener) => listener());
}
/** The review with `change` applied; nothing when no template is being reviewed. */
function review(change: (r: Review) => Review): void {
  if (flow.review) set({ ...flow, review: change(flow.review) });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const templatesFlow = {
  get: (): TemplatesFlow => flow,
  subscribe,
  /** Shows a tab. A template being reviewed stays as it is under the other tab. */
  show(pane: Pane): void {
    if (pane !== flow.pane) set({ ...flow, pane });
  },
  /** Opens the review of `template`, with `drafts` (`templateActivities`), every one of them chosen. */
  open(template: Template, drafts: readonly Activity[]): void {
    set({ pane: 'templates', review: { template, drafts, chosen: drafts.map(() => true), edited: false, part: null } });
  },
  /** Leaves an activity out of what will be created, or puts it back. */
  toggle(index: number): void {
    review((r) => ({ ...r, chosen: r.chosen.map((on, i) => (i === index ? !on : on)) }));
  },
  /** Opens one of the activities in the editor's form. */
  edit(index: number): void {
    review((r) => (r.drafts[index] ? { ...r, part: { index, draft: r.drafts[index], touched: false } } : r));
  },
  /** A change the form makes to the activity it has open. */
  change(fn: (draft: Activity) => Activity): void {
    review((r) => (r.part ? { ...r, part: { ...r.part, draft: fn(r.part.draft), touched: true } } : r));
  },
  /** The form is done: the review takes `activity` in place of the one that was opened. */
  keep(activity: Activity): void {
    review((r) => (r.part ? { ...r, drafts: r.drafts.map((d, i) => (i === r.part?.index ? activity : d)), edited: r.edited || r.part.touched, part: null } : r));
  },
  /** The form is left without keeping what it changed. */
  drop(): void {
    review((r) => (r.part ? { ...r, part: null } : r));
  },
  /** Back to all the templates: the review is gone, with what was changed in it. */
  close(): void {
    if (flow.review) set({ ...flow, review: null });
  },
  /** As the screen opens: the "New" tab, no template. */
  reset(): void {
    if (flow !== START) set(START);
  },
};

/** Where the new-activity screen is, for app/editor.tsx. */
export function useTemplatesFlow(): TemplatesFlow {
  return useSyncExternalStore(subscribe, templatesFlow.get, templatesFlow.get);
}
