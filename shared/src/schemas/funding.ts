// The origin of payments (plans/herkunft-zuordner.md): what the matcher decided per account, the
// corrections of the user, its settings and what it learnt.

import { z } from "zod";
import { Id, Timestamp } from "./common.js";
import { FundingLevelSchema, FundingSourceSchema, Transaction } from "./banking.js";
import { TXQUERY_MAX_LENGTH } from "../txquery.js";

export const FundingPointView = z.object({
    key: z.string().describe("Feature key (R, M1–M8, P1–P4)"),
    value: z.string(),
    points: z.number().describe("Points for the decided hypothesis against the runner-up; positive: speaks for it"),
});

export const FundingCaseView = z.object({
    decisionId: Id,
    paymentId: Id.nullable(),
    refundIds: z.array(Id),
    repaymentId: Id.nullable(),
    source: FundingSourceSchema.nullable(),
    madeBy: z.enum(["auto", "user"]),
    level: FundingLevelSchema,
    probability: z.number().min(0).max(1).describe("When it was decided"),
    open: z.boolean(),
    stale: z.boolean(),
    priorOnly: z.boolean().describe("No feature had data: the start knowledge (as migration 0033)"),
    fresh: z.enum(["new", "changed"]).nullable().describe("A decision of the matcher nobody confirmed yet: new, or in place of an earlier decision"),
    madeByName: z.string().nullable().describe("The user who made the decision; null for the matcher or a removed user"),
    confirmation: z
        .object({
            by: z.string().nullable().describe("Name of the user; null for a removed user"),
            at: Timestamp,
        })
        .nullable()
        .describe("Who confirmed a decision of the matcher and when; null: not confirmed, or the user's own decision"),
    createdAt: Timestamp,
    points: z.array(FundingPointView).describe("Why: the points of each feature today; empty for the user's decisions"),
    repaymentPoints: z.array(FundingPointView).describe("Why the repayment belongs to the purchase"),
    alternatives: z.array(z.object({ source: FundingSourceSchema, probability: z.number() })),
    neverCredit: z.boolean().describe("The payment never runs on credit (search in the settings)"),
    paidBy: Id.nullable().describe("The counter booking that paid the payment: the origin debit is proven"),
    paidAmount: z.number().int().positive().nullable().describe("The counter booking paid only this part (cents); the rest came from the balance. null: the whole amount, or no counter booking"),
    overdue: z.boolean().describe("A credit without a repayment, older than the window of the repayment: a proof may be missing"),
});
export type FundingCaseView = z.infer<typeof FundingCaseView>;

export const FundingOverview = z.object({
    enabled: z.boolean(),
    cases: z.array(FundingCaseView),
    unpaired: z
        .array(z.object({ repaymentId: Id, best: z.object({ paymentId: Id, probability: z.number() }).nullable() }))
        .describe("Repayments without a purchase: open, with the best candidate where there is one"),
    bookings: z.array(Transaction).describe("Every booking the cases and repayments name"),
});
export type FundingOverview = z.infer<typeof FundingOverview>;

export const FundingSummaryItem = z.object({
    accountId: Id,
    fresh: z.number().int().describe("Decisions of the matcher nobody confirmed yet, new ones"),
    changed: z.number().int().describe("Decisions of the matcher nobody confirmed yet, in place of an earlier decision"),
    open: z.number().int(),
    stale: z.number().int(),
    overdue: z.number().int().describe("Credits without a repayment, older than the window of the repayment"),
});
export const FundingSummary = z.array(FundingSummaryItem).describe("Accounts with decisions of the matcher; the hint shows where one of the counts is not 0");
export const FundingCandidates = z.array(Transaction).describe("For a refund its payments, for a repayment its purchases, for a purchase its repayments; the likeliest first");
export const FundingDebits = z
    .array(Transaction)
    .describe("Counter bookings of debits that may have paid the payment: in its account, not paying another payment, from a day before it to the waiting time after it, at most its amount; the nearest first");
export type FundingSummary = z.infer<typeof FundingSummary>;

export const FundingSettingsData = z.object({
    enabled: z.boolean(),
    repaymentDays: z.number().int().min(1).max(365),
    refundDays: z.number().int().min(1).max(730),
    toleranceCents: z.number().int().min(0).max(10000),
    waitDays: z.number().int().min(0).max(60),
    quietDays: z.number().int().min(0).max(365),
    assignLevel: z.enum(["sure", "likely"]),
    levels: z
        .object({ sure: z.number().min(0).max(1), likely: z.number().min(0).max(1), possible: z.number().min(0).max(1) })
        .refine((l) => l.sure >= l.likely && l.likely >= l.possible, "Die Schwellen müssen von „sicher“ nach „möglich“ fallen."),
    neverCreditQuery: z.string().max(TXQUERY_MAX_LENGTH).nullable().describe("Search: payments it finds never run on credit; null: none"),
    creditFromGap: z.boolean().describe("A gap in the balance over a payment's amount closes as pay later without a repayment; false: the case stays open with the proposal"),
});
export type FundingSettingsData = z.infer<typeof FundingSettingsData>;

/** What the user threw out of a decision of the matcher; it is never chosen again and teaches the matcher. */
export const FundingRejection = z.object({
    part: z.enum(["source", "repayment", "refund", "entry"]).describe("source: the origin; repayment: the pairing with the repayment; refund: the pairing with a refund; entry: the credit or settlement the matcher booked"),
    transactionId: Id.nullable().describe("The booking thrown out: the repayment, the refund, or the booking the entry was for; null for the origin"),
});
export type FundingRejection = z.infer<typeof FundingRejection>;

export const FundingSourceRequest = z.object({
    source: FundingSourceSchema,
    counterId: Id.optional().describe("Only with debit: the counter booking of the debit that paid the payment (one of fundingDebits); smaller than the payment, the rest came from the balance"),
});
export const FundingSourcesRequest = z.object({
    ids: z.array(Id).min(1).max(5000).describe("Payments whose money came from `source`"),
    source: FundingSourceSchema,
});
export const FundingSkipReason = z
    .enum(["not_found", "not_payment", "pending", "has_counter", "inactive", "paid"])
    .describe("not_payment: no payment (money in, a transfer, a refund); has_counter: linked to another booking; inactive: an account in which the matcher does not work; paid: a counter booking pays it, only for several at once");
export type FundingSkipReason = z.infer<typeof FundingSkipReason>;
export const FundingSourcesResponse = z.object({
    set: z.number().int().describe("Payments whose origin was set"),
    skipped: z.array(z.object({ id: Id, reason: FundingSkipReason })),
});
export type FundingSourcesResponse = z.infer<typeof FundingSourcesResponse>;
export const FundingConfirmRequest = z.object({ ids: z.array(Id).min(1).max(5000).describe("Decisions of the matcher to confirm: active, not open, beyond the start knowledge") });
export const FundingConfirmResponse = z.object({ confirmed: z.number().int().describe("Decisions confirmed now; those confirmed before are left as they were") });
export type FundingConfirmResponse = z.infer<typeof FundingConfirmResponse>;
export const FundingRepaymentRequest = z.object({ otherId: Id.nullable().describe("From a repayment: its purchase; from a purchase: its repayment. null: none") });
export const FundingRefundRequest = z.object({ paymentId: Id.nullable().describe("The payment the refund belongs to; null: none") });

export const FundingModelView = z.object({
    modelVersion: z.number().int(),
    examples: z.number().describe("Weighted examples the learning counts"),
    corrections: z.number().int(),
    kept: z.object({ left: z.number().int(), of: z.number().int() }).describe("Own decisions beyond the start knowledge the user left as they were"),
    priorOnly: z.number().int().describe("Cases at the start knowledge: no feature had data"),
    features: z.array(
        z.object({
            key: z.string(),
            task: z.enum(["refundPair", "repaymentPair", "source"]),
            label: z.string().describe("yes/no for a pairing, a source for the origin"),
            values: z.array(z.object({ value: z.string(), start: z.number(), now: z.number() })),
        }),
    ),
    corrected: z.array(z.object({ decisionId: Id, paymentId: Id.nullable(), state: z.enum(["active", "rejected", "replaced"]), madeBy: z.enum(["auto", "user"]), source: FundingSourceSchema.nullable(), rejections: z.array(FundingRejection), changedAt: Timestamp })),
});
export type FundingModelView = z.infer<typeof FundingModelView>;
