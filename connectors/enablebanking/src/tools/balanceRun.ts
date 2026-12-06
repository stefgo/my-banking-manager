// Where PayPal took the money for a payment from, worked out from the balance: PayPal reports the
// payment, not the debit from the bank account or card that funded it. "Balance first": a payment
// takes what the PayPal balance holds, PayPal fetches the rest from outside. A purchase with
// "Pay in 30 days" is paid by the credit and takes nothing; its repayment about 30 days later is
// what PayPal fetches. An assumption, not a fact: MBM no longer books by it; only eb-info shows
// whether the balance would add up this way. Which purchases were paid later, the matcher of
// @mbm/shared works out (plans/herkunft-zuordner.md).

export interface FundingItem {
    /** Signed, in cents. */
    amount: number;
    date: string;
    /** Bought with "Pay in 30 days": touches neither the balance nor the outside. */
    onCredit?: boolean;
    /** Never funded from outside (a payout to the bank account): takes the balance, even below zero. */
    noFunding?: boolean;
}

export interface FundingRun {
    /** The balance after the last item. */
    end: number;
    /** Per item: what PayPal fetched from outside for it (0 for credits and items on credit). */
    outside: number[];
}

/** By date; on the same day credits first (money comes in before it goes out), else as given. */
export function fundingOrder<T extends { amount: number; date: string }>(items: readonly T[]): T[] {
    return items
        .map((item, i) => ({ item, i }))
        .sort((a, b) => a.item.date.slice(0, 10).localeCompare(b.item.date.slice(0, 10)) || Number(a.item.amount < 0) - Number(b.item.amount < 0) || a.i - b.i)
        .map((x) => x.item);
}

/** Runs items in the order given (see `fundingOrder`) from the balance `start`. */
export function runFunding(items: readonly FundingItem[], start: number): FundingRun {
    let balance = start;
    const outside = items.map((item) => {
        if (item.onCredit) return 0;
        if (item.amount >= 0) {
            balance += item.amount;
            return 0;
        }
        const need = -item.amount;
        if (item.noFunding) {
            balance -= need;
            return 0;
        }
        const take = Math.min(Math.max(balance, 0), need);
        balance -= take;
        return need - take;
    });
    return { end: balance, outside };
}

/** The smallest start balance ≥ 0 with which the run ends at `balance`; null if none does. */
export function minimalStart(items: readonly FundingItem[], balance: number): number | null {
    if (runFunding(items, 0).end > balance) return null;
    // The end grows with the start, by at most one cent per cent: the first start that reaches it hits it
    let lo = 0;
    let hi = Math.max(1, balance + items.reduce((sum, item) => sum + Math.abs(item.amount), 0));
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (runFunding(items, mid).end >= balance) hi = mid;
        else lo = mid + 1;
    }
    return runFunding(items, lo).end === balance ? lo : null;
}
