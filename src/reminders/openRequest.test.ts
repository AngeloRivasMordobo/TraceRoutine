/**
 * A reminder tapped on its body asks for Today (TR-152): the request waits until the navigator takes it.
 */
import { describe, expect, it } from 'vitest';
import { peekOpenRequest, requestToday, subscribeOpenRequest, takeOpenRequest } from './openRequest';

describe('the request for Today from a tapped reminder', () => {
  it('waits until it is taken, once, and tells who listens', () => {
    const told: (string | null | undefined)[] = [];
    const stop = subscribeOpenRequest(() => told.push(peekOpenRequest()?.focus));
    expect(peekOpenRequest()).toBeNull();
    requestToday('gym');
    expect(peekOpenRequest()).toEqual({ focus: 'gym' });
    expect(peekOpenRequest()).toEqual({ focus: 'gym' }); // a peek leaves it there
    expect(takeOpenRequest()).toEqual({ focus: 'gym' });
    expect(takeOpenRequest()).toBeNull();
    expect(told).toEqual(['gym', undefined]);
    stop();
    requestToday(null);
    expect(told).toHaveLength(2);
    takeOpenRequest();
  });
  it('keeps the newest tap when two come before the navigator is up', () => {
    requestToday('gym');
    requestToday('read');
    expect(takeOpenRequest()).toEqual({ focus: 'read' });
  });
});
