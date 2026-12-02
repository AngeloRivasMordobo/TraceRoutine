/**
 * Where the new-activity screen is in its two tabs (TR-93): the tab, the template being reviewed, the activities left
 * out, and the one open in the editor's form, kept or dropped.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { templateActivities, templateById } from '../../templates';
import { templatesFlow } from './flow';

let n = 0;
const morning = templateById('morning')!;
const drafts = () => templateActivities(morning, { today: '2026-12-02', lang: 'en', newId: () => `t${++n}` });

beforeEach(() => templatesFlow.reset());

describe('the new-activity screen and its templates (TR-93)', () => {
  it('opens on the "New" tab, with no template', () => {
    expect(templatesFlow.get()).toEqual({ pane: 'new', review: null });
  });
  it('tells its listeners each change, and nothing when nothing changes', () => {
    let told = 0;
    const stop = templatesFlow.subscribe(() => { told += 1; });
    const before = templatesFlow.get();
    templatesFlow.show('new');
    templatesFlow.close();
    templatesFlow.drop();
    templatesFlow.toggle(0);
    templatesFlow.edit(0);
    templatesFlow.reset();
    expect(templatesFlow.get()).toBe(before);
    expect(told).toBe(0);
    templatesFlow.show('templates');
    templatesFlow.open(morning, drafts());
    templatesFlow.toggle(0);
    expect(told).toBe(3);
    stop();
    templatesFlow.reset();
    expect(told).toBe(3);
  });
  it('reviews a template with every activity chosen, and keeps the review under the other tab', () => {
    const made = drafts();
    templatesFlow.open(morning, made);
    expect(templatesFlow.get()).toEqual({ pane: 'templates', review: { template: morning, drafts: made, chosen: [true, true, true], edited: false, part: null } });
    templatesFlow.show('new');
    expect(templatesFlow.get().pane).toBe('new');
    expect(templatesFlow.get().review?.drafts).toBe(made);
  });
  it('leaves an activity out and puts it back', () => {
    templatesFlow.open(morning, drafts());
    templatesFlow.toggle(1);
    expect(templatesFlow.get().review?.chosen).toEqual([true, false, true]);
    templatesFlow.toggle(1);
    templatesFlow.toggle(2);
    expect(templatesFlow.get().review?.chosen).toEqual([true, true, false]);
  });
  it("opens an activity in the form, takes the form's changes, and keeps them in its place in the review", () => {
    const made = drafts();
    templatesFlow.open(morning, made);
    templatesFlow.edit(2);
    expect(templatesFlow.get().review?.part).toEqual({ index: 2, draft: made[2], touched: false });
    templatesFlow.change((d) => ({ ...d, name: 'Read 20 minutes' }));
    expect(templatesFlow.get().review?.part).toMatchObject({ touched: true, draft: { name: 'Read 20 minutes', id: made[2].id } });
    expect(templatesFlow.get().review?.drafts[2].name).toBe('Read 10 minutes'); // not yet: the form can still be left
    const part = templatesFlow.get().review!.part!;
    templatesFlow.keep(part.draft);
    expect(templatesFlow.get().review).toMatchObject({ part: null, edited: true, chosen: [true, true, true] });
    expect(templatesFlow.get().review?.drafts.map((d) => d.name)).toEqual(['Drink water', 'Stretch', 'Read 20 minutes']);
  });
  it('drops what the form changed when it is left, and the review is as it was', () => {
    const made = drafts();
    templatesFlow.open(morning, made);
    templatesFlow.edit(0);
    templatesFlow.change((d) => ({ ...d, name: 'Tea' }));
    templatesFlow.drop();
    expect(templatesFlow.get().review).toMatchObject({ part: null, edited: false });
    expect(templatesFlow.get().review?.drafts).toEqual(made);
  });
  it('does not count a form opened and closed with nothing changed as a change', () => {
    const made = drafts();
    templatesFlow.open(morning, made);
    templatesFlow.edit(0);
    templatesFlow.keep(made[0]);
    expect(templatesFlow.get().review?.edited).toBe(false);
    templatesFlow.edit(7); // no such activity
    expect(templatesFlow.get().review?.part).toBeNull();
  });
  it('goes back to all the templates, and starts again as the screen closes', () => {
    templatesFlow.open(morning, drafts());
    templatesFlow.close();
    expect(templatesFlow.get()).toEqual({ pane: 'templates', review: null });
    templatesFlow.open(morning, drafts());
    templatesFlow.edit(1);
    templatesFlow.reset();
    expect(templatesFlow.get()).toEqual({ pane: 'new', review: null });
  });
});
