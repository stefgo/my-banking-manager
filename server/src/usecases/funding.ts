// Use cases of the origin of payments: corrections of the user, settings
// and what the matcher learnt.

import type { FundingSource } from "@mbm/shared";
import { requireRecords } from "../services/access.js";
import * as accounts from "../services/accounts.js";
import { accountTag } from "../services/accountviews.js";
import type { Change } from "../services/change.js";
import * as funding from "../services/funding.js";
import * as fundingstore from "../services/fundingstore.js";
import * as fundingview from "../services/fundingview.js";
import { badRequest } from "../errors.js";
import { bookingLabelOf } from "./labels.js";

/** What every correction changes for the clients. */
const touched = (c: Change) => c.touch("accounts", "transactions", "funding");

/** Confirms decisions of the matcher; whoever confirms, they are confirmed for everyone. */
export function confirm(c: Change, ids: number[]): { confirmed: number } {
    requireRecords(c.db, c.viewer, "funding", ids, "edit");
    const confirmed = fundingstore.confirmDecisions(c.db, ids, c.actor.userId, (id) => badRequest(`Die Zuordnung ${id} ist nicht zu bestätigen.`, "not_confirmable"));
    if (confirmed) {
        // The bookings stay as they are: the entry names them all
        const bookings = fundingstore.bookingsOf(c.db, ids);
        c.watch(bookings);
        c.log("funding_confirmed", null, `${confirmed} ${confirmed === 1 ? "Zuordnung" : "Zuordnungen"}`, { bookings, unchanged: true });
        // The examples of learning change with a confirmation (E2): the matcher looks again
        for (const accountId of fundingstore.accountsOf(c.db, ids)) c.assessFunding(accountId);
        c.touch("funding");
    }
    return { confirmed };
}

export function setSource(c: Change, paymentId: number, source: FundingSource, counterId: number | undefined): void {
    const ids = [paymentId, ...(counterId !== undefined ? [counterId] : [])];
    requireRecords(c.db, c.viewer, "transaction", ids, "edit");
    c.watch(ids);
    funding.setFundingSource(c.db, paymentId, source, c.actor.userId, counterId);
    c.log("funding_source", ...bookingLabelOf(c.db, paymentId), { bookings: ids });
    touched(c);
}

export function setSources(c: Change, ids: number[], source: FundingSource) {
    requireRecords(c.db, c.viewer, "transaction", ids, "edit");
    c.watch(ids);
    const result = funding.setFundingSources(c.db, ids, source, c.actor.userId);
    if (result.set) {
        c.log("funding_sources", null, `${result.set} ${result.set === 1 ? "Zahlung" : "Zahlungen"}`, { bookings: ids });
        touched(c);
    }
    return result;
}

export function setRepayment(c: Change, id: number, otherId: number | null): void {
    const ids = [id, ...(otherId !== null ? [otherId] : [])];
    requireRecords(c.db, c.viewer, "transaction", ids, "edit");
    c.watch(ids);
    funding.setFundingRepayment(c.db, id, otherId, c.actor.userId);
    c.log("funding_repayment", ...bookingLabelOf(c.db, id), { bookings: ids });
    touched(c);
}

export function setRefund(c: Change, refundId: number, paymentId: number | null): void {
    const ids = [refundId, ...(paymentId !== null ? [paymentId] : [])];
    requireRecords(c.db, c.viewer, "transaction", ids, "edit");
    c.watch(ids);
    funding.setFundingRefund(c.db, refundId, paymentId, c.actor.userId);
    c.log("funding_refund", ...bookingLabelOf(c.db, refundId), { bookings: ids });
    touched(c);
}

export function retry(c: Change, id: number): void {
    const bookings = fundingstore.bookingsOf(c.db, [id]);
    c.watch(bookings);
    const accountId = funding.retryFunding(c.db, id);
    c.log("funding_retry", accountTag(c.db, accountId), null, { bookings });
    touched(c);
}

export function updateSettings(c: Change, accountId: number, settings: Parameters<typeof fundingview.setFundingSettings>[2]) {
    const account = accounts.requireAccount(c.db, accountId);
    const saved = fundingview.setFundingSettings(c.db, accountId, settings);
    c.assessFunding(accountId);
    c.log("funding_settings", { ident: account.ident, name: account.name });
    return saved;
}

export function resetModel(c: Change, accountId: number): void {
    const account = accounts.requireAccount(c.db, accountId);
    fundingview.resetFundingLearning(c.db, accountId);
    c.assessFunding(accountId);
    c.log("funding_reset", { ident: account.ident, name: account.name });
}
