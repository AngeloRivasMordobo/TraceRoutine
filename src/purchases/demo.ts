/**
 * A store that sells nothing real, for a QA build whose seed link asked for it (`store=demo`, src/purchases/config.ts):
 * the Pro screen can be walked, on a phone or in the end-to-end flows, before the products exist in the stores, and
 * with no store account. Its catalogue is made up and marked as a demo, it charges nothing, and what it "sells" lasts
 * until the app is relaunched. No store build can reach it.
 */
import type { Billing } from './billing';
import type { Outcome, Owned, Plan } from './model';

/** The demo catalogue. The prices are examples in a made-up currency, so no screenshot of it passes for a store's price. */
export const DEMO_PLANS: readonly Plan[] = [
  { id: 'annual', product: 'demo.annual', price: 'DEMO 19.99', trial: { n: 7, unit: 'day' } },
  { id: 'monthly', product: 'demo.monthly', price: 'DEMO 2.99', trial: null },
];

export function demoBilling(): Billing {
  let owned: Owned | null = null;
  const heard = new Set<(owned: Owned | null) => void>();
  const own = (next: Owned): Outcome => {
    owned = next;
    heard.forEach((tell) => tell(owned));
    return { status: 'owned', owned: next };
  };
  return {
    owned: async () => owned,
    plans: async () => [...DEMO_PLANS],
    // Both "renew" on a fixed far day, so the screen for someone who has Pro can be checked without a clock; only the year starts free.
    buy: async (id) => own({ until: '2099-12-31', renews: true, trial: id === 'annual', manageUrl: null }),
    restore: async () => (owned ? { status: 'owned', owned } : { status: 'none' }),
    listen(tell) {
      heard.add(tell);
      return () => {
        heard.delete(tell);
      };
    },
  };
}
