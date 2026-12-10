// Use cases of the origin of payments (plans/herkunft-zuordner.md): corrections of the user, settings
// and what the matcher learnt.

import type { FundingSource } from "@mbm/shared";
import * as accounts from "../services/accounts.js";
import type { Change } from "../services/change.js";
import * as funding from "../services/funding.js";
import * as fundingview from "../services/fundingview.js";
import { bookingLabelOf } from "./labels.js";

/** What every correction changes for the clients. */
const touched = (c: Change) => c.touch("accounts", "transactions", "funding");

export function markSeen(c: Change, accountId: number, userId: number): void {
    accounts.requireAccount(c.db, accountId);
    fundingview.markFundingSeen(c.db, accountId, userId);
    c.touch("funding");
}

export function setSource(c: Change, paymentId: number, source: FundingSource, counterId: number | undefined): void {
    funding.setFundingSource(c.db, paymentId, source, c.actor.userId, counterId);
    c.log("funding_source", ...bookingLabelOf(c.db, paymentId));
    touched(c);
}

export function setSources(c: Change, ids: number[], source: FundingSource) {
    const result = funding.setFundingSources(c.db, ids, source, c.actor.userId);
    if (result.set) {
        c.log("funding_sources", null, `${result.set} ${result.set === 1 ? "Zahlung" : "Zahlungen"}`);
        touched(c);
    }
    return result;
}

export function setRepayment(c: Change, id: number, otherId: number | null): void {
    funding.setFundingRepayment(c.db, id, otherId, c.actor.userId);
    c.log("funding_repayment", ...bookingLabelOf(c.db, id));
    touched(c);
}

export function setRefund(c: Change, refundId: number, paymentId: number | null): void {
    funding.setFundingRefund(c.db, refundId, paymentId, c.actor.userId);
    c.log("funding_refund", ...bookingLabelOf(c.db, refundId));
    touched(c);
}

export function retry(c: Change, id: number): void {
    const accountId = funding.retryFunding(c.db, id);
    c.log("funding_retry", accounts.getAccount(c.db, accountId).name);
    touched(c);
}

export function updateSettings(c: Change, accountId: number, settings: Parameters<typeof fundingview.setFundingSettings>[2]) {
    const account = accounts.requireAccount(c.db, accountId);
    const saved = fundingview.setFundingSettings(c.db, accountId, settings);
    c.assessFunding(accountId);
    c.log("funding_settings", account.name);
    return saved;
}

export function resetModel(c: Change, accountId: number): void {
    const account = accounts.requireAccount(c.db, accountId);
    fundingview.resetFundingLearning(c.db, accountId);
    c.assessFunding(accountId);
    c.log("funding_reset", account.name);
}
