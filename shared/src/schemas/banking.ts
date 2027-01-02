import { z } from "zod";
import { AccessLevel } from "../access.js";
import { Cents, ColorKeySchema as ColorKey, IconKeySchema as IconKey, Id, IsoDate, Name, Timestamp } from "./common.js";
import { AccountScope, TxRange } from "./profile.js";
import { IMPORT_FIELDS } from "../csv.js";
import { FUNDING_SOURCES } from "../funding.js";
import { FORMAT_FIELDS, FORMAT_MAX_STEPS, formatIssues, REFERENCE_KINDS } from "../importFormat.js";
import { RULE_MAX_EDITS, RULE_MAX_EXTRACTS, ruleIssues } from "../ruleEngine.js";
import { parseTxQuery } from "../txquery.js";
import { PENDING_WORDS_MAX, TEXT_LIMITS } from "../limits.js";

// ---------- Own information on accounts, groups and categories ----------

export const INFO_LIMITS = { key: 60, value: 500, attributes: 50, notes: 10000, dates: 50 } as const;

export const InfoAttribute = z.object({
    key: z.string().trim().min(1, "Bitte eine Bezeichnung eingeben").max(INFO_LIMITS.key, `Bezeichnung: höchstens ${INFO_LIMITS.key} Zeichen`),
    value: z.string().trim().max(INFO_LIMITS.value, `Wert: höchstens ${INFO_LIMITS.value} Zeichen`),
});
export type InfoAttribute = z.infer<typeof InfoAttribute>;

export const Info = z.object({
    attributes: z
        .array(InfoAttribute)
        .max(INFO_LIMITS.attributes, `Höchstens ${INFO_LIMITS.attributes} Merkmale`)
        .superRefine((list, ctx) => {
            const seen = new Set<string>();
            for (const a of list) {
                const k = a.key.toLocaleLowerCase("de");
                if (seen.has(k)) ctx.addIssue({ code: "custom", message: `Die Bezeichnung „${a.key}“ kommt doppelt vor` });
                seen.add(k);
            }
        })
        .describe("Pairs of label and value in the user's order; a label occurs once (case ignored)"),
    notes: z.string().max(INFO_LIMITS.notes, `Notiz: höchstens ${INFO_LIMITS.notes} Zeichen`).describe("Free text, line breaks kept"),
});
export type Info = z.infer<typeof Info>;

/**
 * A dated entry of an account or a group: "Zinsbindung endet – 30.06.2027 – 1.250,00 €", or with the
 * current balance of the account or group in place of a fixed amount.
 */
export const InfoDate = z
    .object({
        key: z.string().trim().min(1, "Bitte eine Bezeichnung eingeben").max(INFO_LIMITS.key, `Bezeichnung: höchstens ${INFO_LIMITS.key} Zeichen`),
        date: IsoDate,
        amount: Cents.nullable().describe("Optional fixed amount in cents, signed; null with `balance`"),
        balance: z
            .boolean()
            .default(false)
            .describe("Shows the current balance of the account or group (that of its open accounts, subgroups included) in place of a fixed amount"),
    })
    .refine((d) => !d.balance || d.amount === null, { message: "Saldo oder Betrag, nicht beides", path: ["amount"] });
export type InfoDate = z.infer<typeof InfoDate>;

/** Own information of accounts and groups: that of categories plus dates. */
export const AccountInfo = Info.extend({
    dates: z
        .array(InfoDate)
        .max(INFO_LIMITS.dates, `Höchstens ${INFO_LIMITS.dates} Termine`)
        .default([])
        .describe("Dates, sorted by date; a label may occur more than once. Missing in a change: none"),
});
export type AccountInfo = z.infer<typeof AccountInfo>;

// ---------- Account groups and accounts ----------

export const AccountGroup = z.object({
    id: Id,
    parentId: Id.nullable(),
    name: z.string(),
    icon: IconKey,
    color: ColorKey,
    position: z.number().int(),
    info: AccountInfo,
}).meta({ id: "AccountGroup" });
export type AccountGroup = z.infer<typeof AccountGroup>;

export const CreateGroupRequest = z.object({
    parentId: Id.nullable().default(null),
    name: Name,
    icon: IconKey.default("folder"),
    color: ColorKey.default("neutral"),
});
export const UpdateGroupRequest = z.object({
    name: Name.optional(),
    icon: IconKey.optional(),
    color: ColorKey.optional(),
    info: AccountInfo.optional().describe("Replaces the own information as a whole"),
});

/** Moves a group or an account to `parentId` (a group, or null for the top) at `index`. */
export const MoveTreeNodeRequest = z.object({
    kind: z.enum(["group", "account"]),
    id: Id,
    parentId: Id.nullable(),
    index: z.number().int().min(0),
});

/** What an account is; `other` for accounts created by hand. Whether it is offline: `isOffline`. */
export const AccountKind = z.enum(["giro", "savings", "credit_card", "loan", "other"]);
export type AccountKind = z.infer<typeof AccountKind>;

/**
 * The bank's newest balance of a bank account, the base of its balance, and what the bank booked
 * since: bookings of the bank first seen after it, which the balance leaves out until a fetch brings
 * a balance again.
 */
export const AccountBankBalance = z.object({
    day: IsoDate.describe("Day of the bank's newest balance"),
    fetchedAt: Timestamp.describe("When the fetch brought it"),
    laterCount: z.number().int().describe("Booked bookings of the bank first seen after it, deleted ones included"),
    laterSum: Cents.describe("Their amounts as the bank gave them"),
});
export type AccountBankBalance = z.infer<typeof AccountBankBalance>;

export const Account = z.object({
    id: Id,
    ident: z.string().regex(/^[1-9]\d{9}$/).describe("Ten random digits, unique and never changed; the activity log names the account by it, konto: finds it in rules"),
    kind: AccountKind,
    connectionId: Id.nullable().describe("Bank access; null for an offline account"),
    name: z.string().describe("As the signed-in user calls it; without an own name the one of the account"),
    accountName: z.string().describe("What the bank or whoever added the account called it: the name for users without an own one, not unique, never changed"),
    bankId: z.string().nullable().describe("What the bank knows an account without an IBAN by (card or account number, account id of PayPal); null with an IBAN and for an account that never had a bank access. konto: finds it like the IBAN"),
    icon: IconKey.describe("Own symbol of the user, else the one of the account"),
    color: ColorKey.describe("Own colour of the user, else the one of the account"),
    groupId: Id.nullable().describe("Group in the tree of the signed-in user; null: at the top"),
    position: z.number().int().describe("Order among the groups and accounts of the same parent, for the signed-in user"),
    hidden: z.boolean().describe("Hidden by the signed-in user: last in the list of accounts for transfers"),
    closedOn: IsoDate.nullable().describe("Closed account: the day from which it no longer counts in any balance and is not fetched; null: open"),
    iban: z.string().nullable(),
    cardNumber: z.string().nullable().describe("Card number of a credit card"),
    owner: z.string().nullable().describe("Holder as the bank reports it (set when taken over and by each fetch); null: not known"),
    currency: z.string().describe("Currency of the account (ISO 4217): as the bank reports it, EUR for an offline account"),
    openingBalance: Cents.nullable().describe("Offline account: the balance before the first booking, as set by the user; null for a bank account, whose balance comes from the bank"),
    balance: Cents.describe("Current balance, pending bookings included"),
    bookedBalance: Cents.describe("Current balance without pending bookings: of a bank account the newest balance of the bank"),
    pendingSum: Cents,
    pendingCount: z.number().int(),
    transactionCount: z.number().int(),
    createdAt: Timestamp,
    info: AccountInfo,
    acceptsCounters: z.boolean().describe("MBM may book counter bookings here (by hand or by the rule action \"Gegenbuchung anlegen\"): always for offline accounts, for bank accounts only where the server allows it"),
    unproven: Cents.describe("Cents the bookings do not explain in the sections of the reconciliation with the bank's balance that count; 0 without a balance history"),
    access: AccessLevel.describe("What the signed-in user may do with the account; manage for an administrator"),
    fundingActive: z.boolean().describe("The matcher works on the account (open, bank balance, switched on, with a decision or a gap in the reconciliation): the origin of its payments can be set"),
    fetchedAt: Timestamp.nullable().describe("Last successful fetch of the bookings from the bank; null for an offline account and one not fetched since it was attached"),
    bankBalance: AccountBankBalance.nullable().describe("The bank's newest balance and what was booked since; null for an offline account, a closed one and one the bank gave no balance for"),
}).meta({ id: "Account" });
export type Account = z.infer<typeof Account>;

export const ReconcileSectionView = z
    .object({
        from: IsoDate.describe("Day of the balance before; its bookings belong to the section before"),
        to: IsoDate.describe("Day of the balance at the end; its bookings belong to this section"),
        startBalance: Cents,
        endBalance: Cents,
        booked: Cents.describe("Sum of the booked bookings with a bank day in (from, to]"),
        count: z.number().int(),
        diff: Cents.describe("endBalance − startBalance − booked"),
        rest: Cents.describe("What is left of diff once opposite differences at most 13 days apart cancelled out"),
        status: z.enum(["pending", "proven", "unproven", "overproven"]).describe("pending: younger than 13 days; proven: rest 0; unproven: rest positive; overproven: rest negative"),
        gap: z.boolean().describe("The matcher saw a gap over the amount of a payment in it"),
    })
    .meta({ id: "ReconcileSection" });
export type ReconcileSectionView = z.infer<typeof ReconcileSectionView>;
export const Reconciliation = z
    .object({
        accountId: Id,
        sections: z.array(ReconcileSectionView).describe("Newest first"),
        unproven: Cents.describe("Sum of the rests of the unproven sections"),
        overproven: Cents.describe("Sum of the rests of the overproven sections, as a positive amount"),
        pending: z.number().int().describe("Sections still pending"),
    })
    .meta({ id: "Reconciliation" })
    .describe("The bank's balance against the bookings, between every two days with a balance");
export type Reconciliation = z.infer<typeof Reconciliation>;

/** An offline account has no bank access: its bookings are entered or imported, never fetched. */
export const isOffline = (account: Pick<Account, "connectionId">): boolean => account.connectionId === null;

/** A closed account keeps its bookings, but has no balance, no fetch and no transfers. */
export const isClosed = (account: Pick<Account, "closedOn">): boolean => account.closedOn !== null;

export const CreateOfflineAccountRequest = z.object({
    name: Name,
    icon: IconKey.default("banknote"),
    color: ColorKey.default("green"),
    groupId: Id.nullable().default(null),
    openingBalance: Cents.default(0),
});
/** What only the signed-in user sees; null follows the account. */
export const AccountViewRequest = z.object({
    name: Name.nullable().optional(),
    icon: IconKey.nullable().optional(),
    color: ColorKey.nullable().optional(),
    hidden: z.boolean().optional(),
});
/** What all share of an account, apart from its name. */
export const UpdateAccountRequest = z.object({
    openingBalance: Cents.optional(),
    info: AccountInfo.optional().describe("Replaces the own information as a whole"),
});

export const CloseAccountRequest = z.object({
    date: IsoDate.describe("The day from which the account no longer counts; not in the future"),
});

export const ReconcileRequest = z.object({
    date: IsoDate,
    balance: Cents.describe("Counted balance at the end of `date`"),
});
export const ReconcileResponse = z.object({
    difference: Cents,
    transactionId: Id.nullable(),
});

// ---------- Transactions ----------

export const TxStatus = z.enum(["booked", "pending"]);
/**
 * Who delivered a booking: the bank, a CSV file, the user by hand, or MBM itself: the side of a pair
 * MBM made as counter booking (counter), a credit or settlement of the matcher (matcher), the
 * balance adjustment of an offline account (adjustment).
 */
export const TxSource = z.enum(["bank", "import", "manual", "counter", "matcher", "adjustment"]);
export type TxSource = z.infer<typeof TxSource>;
/** Sources of bookings made in MBM: they follow their record, can be changed in full and are deleted for good. */
export const MADE_IN_MBM: readonly TxSource[] = ["manual", "counter", "matcher", "adjustment"];
export const madeInMbm = (source: TxSource): boolean => MADE_IN_MBM.includes(source);
export const Settlement = z.enum(["entry", "settled"]);
export type Settlement = z.infer<typeof Settlement>;
export const CategorySource = z.enum(["rule", "manual", "auto"]);
/** A payment the bank reported as rejected or cancelled and that MBM keeps as booked all the same. */
export const Declined = z.enum(["rejected", "cancelled"]);
export type Declined = z.infer<typeof Declined>;
/** The connector's mark of a move between own pots (PayPal: repayment of "Später bezahlen", credit, payout). */
export const TransferMark = z.enum(["repayment", "credit", "payout"]);
export type TransferMark = z.infer<typeof TransferMark>;

/** What the connector marked a booking as. */
export const TxMarks = z.object({
    declined: Declined.nullable().describe(
        "The bank reported this payment as rejected or cancelled, which it does once the payment is refunded; MBM keeps it as booked and settles it in the balance",
    ),
    refund: z.boolean().describe("The bank reported this booking as the refund of a payment; MBM settles it in the balance"),
    transfer: TransferMark.nullable().describe("A move between own pots"),
});
export type TxMarks = z.infer<typeof TxMarks>;

/** How the pair came about: linked or made by the user, found by MBM, by a rule, or booked by the matcher. */
export const CounterOrigin = z.enum(["user", "auto", "rule", "matcher"]);
export type CounterOrigin = z.infer<typeof CounterOrigin>;

/** The pair a booking is in, seen from the booking. */
export const TxCounter = z.object({
    transactionId: Id.describe("The other side; both sides name each other"),
    accountId: Id.describe("Account of the other side"),
    made: z.enum(["self", "other"]).nullable().describe("Which side MBM made as counter booking or settlement: this one, the other one; null: two bookings linked"),
    origin: CounterOrigin,
    rule: z.object({ id: Id, name: z.string() }).nullable().describe("The rule that linked the pair or made the side; null when none did or it was deleted"),
    edited: z.boolean().describe("The side MBM made was changed by a user since (amount, date, texts or category)"),
    paidReleased: z.boolean().describe("The user took the payment of the side MBM made away; the search of the rule gives it none again"),
});
export type TxCounter = z.infer<typeof TxCounter>;

/** Where the money of a payment came from. */
export const FundingSourceSchema = z.enum(FUNDING_SOURCES);
export const FundingLevelSchema = z.enum(["sure", "likely", "possible", "low"]);

/** What the matcher decided about a booking: as the payment, a refund or repayment of it, or as its credit or settlement. */
export const TxFunding = z.object({
    decisionId: Id,
    role: z.enum(["payment", "refund", "repayment", "entry"]).describe("entry: a credit or settlement the matcher booked"),
    source: FundingSourceSchema.nullable().describe("null: a repayment the user said has no purchase"),
    madeBy: z.enum(["auto", "user"]),
    level: FundingLevelSchema.describe("How sure the matcher was; sure for the user's decisions"),
    open: z.boolean().describe("Not sure enough: source is a proposal, MBM books as before (0033)"),
    stale: z.boolean().describe("The matcher would decide otherwise today, though not sure enough to change it"),
    paymentId: Id.nullable(),
    repaymentId: Id.nullable(),
    refundIds: z.array(Id),
    overdueDays: z.number().int().nullable().describe("A credit without a repayment older than the window of the repayment: days since the purchase; null otherwise"),
});
export type TxFunding = z.infer<typeof TxFunding>;

export const TxEditField = z.enum(["counterparty", "remittance"]);
export type TxEditField = z.infer<typeof TxEditField>;
export const TxEdit = z.object({
    value: z.string().nullable().describe("The text to show; null: the bank's value, chosen on purpose"),
    source: z.enum(["rule", "manual"]),
});
export type TxEdit = z.infer<typeof TxEdit>;

export const Transaction = z.object({
    id: Id,
    accountId: Id,
    bookingDate: IsoDate,
    valueDate: IsoDate.nullable(),
    amount: Cents,
    /** Holder of the counterparty's account (for a card payment often the processing bank). */
    counterpartyName: z.string(),
    /**
     * Ultimate creditor of a debit or ultimate debtor of a credit as the bank reports it (e.g. the
     * shop of a card payment); "" if none. Lists show it instead of the name.
     */
    ultimateParty: z.string(),
    counterpartyIban: z.string().nullable(),
    remittance: z.string(),
    /** Booking text of the bank, e.g. "Kartenzahlung", "Lastschrift"; "" if none. */
    bookingText: z.string(),
    /** End-to-end reference of the booking; "" if none. Never used to link a transfer. */
    reference: z.string(),
    customerReference: z.string().describe("Customer reference (KREF) the payer gave the order; \"\" if none"),
    bankReference: z.string().describe("The bank's own reference of the booking; \"\" if none"),
    /** SEPA mandate of a direct debit; "" if none. */
    mandateId: z.string(),
    /** SEPA creditor identifier of a direct debit; "" if none. */
    creditorId: z.string(),
    counterpartyBic: z.string().describe("BIC of the counterparty; \"\" if none"),
    counterpartyAccount: z.string().describe("Account of the counterparty when the bank names no IBAN; \"\" if none"),
    counterpartyBankCode: z.string().describe("National bank code that goes with counterpartyAccount; \"\" if none"),
    status: TxStatus,
    source: TxSource,
    importId: Id.nullable(),
    marks: TxMarks,
    counter: TxCounter.nullable().describe("The other side of a move between own accounts, or of a settlement in the same account; null without one"),
    funding: TxFunding.nullable().describe("The origin of the payment this booking belongs to; null where the matcher decided nothing"),
    paidId: Id.nullable().describe("At a counter booking a rule made with \"Zahlung suchen\": the payment it paid; null otherwise"),
    paidById: Id.nullable().describe("At a payment: the counter booking, not deleted, that paid it; null otherwise"),
    counterDropped: z
        .object({ at: Timestamp, accountId: Id.nullable() })
        .nullable()
        .describe("MBM deleted the counter booking it had made for this booking, since the bank gave the booking back (return debit); accountId: where it was, null when that account is gone"),
    isReturn: z.boolean().describe("Gives back an earlier booking (return debit, cancellation)"),
    returnReason: z.string().describe("Reason code of the return as the bank sends it; \"\" if none"),
    returnOfId: Id.nullable().describe("The booking this return gives back"),
    returnedById: Id.nullable().describe("The return, not deleted, that gave this booking back"),
    categoryId: Id.nullable(),
    categorySource: CategorySource.nullable(),
    firstSeenAt: Timestamp.describe("When MBM first saw the booking; stays when the bank takes over one by hand or from a file"),
    unread: z.boolean().describe("New: not looked at yet by the signed-in user"),
    edits: z
        .object({ counterparty: TxEdit.nullable(), remittance: TxEdit.nullable() })
        .describe("Values shown instead of the bank's. All other fields keep the bank's values"),
    original: z
        .object({ amount: Cents, bookingDate: IsoDate })
        .nullable()
        .describe("The bank's (or the file's) amount and booking date once the user changed one of them; amount and bookingDate hold the values that count. null: unchanged"),
    deletedAt: Timestamp.nullable().describe("Deleted by the user: kept so that no fetch brings it back, left out of lists and figures; null for others"),
}).meta({ id: "Transaction" });
export type Transaction = z.infer<typeof Transaction>;

type PairSide = { accountId: number; counter: Pick<TxCounter, "accountId" | "made"> | null };

/**
 * Settled with a booking in the same account: `entry` is the side MBM made there, `settled` the
 * booking it settles; null for any other booking. Neither a counter booking nor a rule makes a
 * pair within one account.
 */
export function settlementOf(tx: PairSide): Settlement | null {
    if (!tx.counter || tx.counter.accountId !== tx.accountId) return null;
    return tx.counter.made === "self" ? "entry" : tx.counter.made === "other" ? "settled" : null;
}

/** The matcher booked the settlement of this pair, not the user. */
export const isAutoSettled = (tx: PairSide & { counter: Pick<TxCounter, "accountId" | "made" | "origin"> | null }): boolean =>
    settlementOf(tx) !== null && tx.counter!.origin === "matcher";

/** MBM linked two bookings that were there, by itself or by a rule. */
export const isAutoLinked = (counter: Pick<TxCounter, "made" | "origin"> | null): boolean =>
    counter !== null && (counter.origin === "auto" || (counter.origin === "rule" && counter.made === null));

/** Two bookings that were there, linked by hand. */
export const isHandLinked = (counter: Pick<TxCounter, "made" | "origin"> | null): boolean => counter !== null && counter.made === null && !isAutoLinked(counter);

/** Either side of a pair whose counter booking was created in another account, by hand or by a rule. */
export const isCounterCreated = (tx: PairSide): boolean => tx.counter !== null && tx.counter.made !== null && settlementOf(tx) === null;

/** A stored value as the database holds it. */
const DbValue = z.union([z.string(), z.number(), z.null()]);

const DbRow = z.record(z.string(), DbValue);

/** What MBM stored about a booking, as it is: its rows in the tables, for the booking details of users who want to see it. */
export const TxTechnical = z.object({
    booking: DbRow.describe("Its row in transactions"),
    record: DbRow.describe("Its row in transaction_records, raw left out"),
    raw: z.unknown().describe("The column raw of its record: parsed when it holds JSON, its text when not, null when empty"),
    createdByName: z.string().nullable().describe("Name of the user in created_by; null without one"),
    links: z.array(DbRow).describe("Its rows in transaction_links, as either side"),
    fundingMembers: z.array(DbRow).describe("Its rows in funding_decision_members"),
    categories: z.array(DbRow).describe("Its rows in transaction_categories"),
    edits: z.array(DbRow).describe("Its rows in transaction_edits"),
});
export type TxTechnical = z.infer<typeof TxTechnical>;

const TxCategoryFilter = z.string().regex(/^(all|(none|\d+)(,(none|\d+)){0,99})$/).default("all").describe("all, or a comma-separated list of category ids and none");
const TxDirFilter = z.enum(["all", "in", "out"]).default("all");
const TxStatsFilter = z
    .enum(["all", "reportable", "internal"])
    .default("all")
    .describe("reportable: only bookings that count in figures, as the cashflow counts them (no returns, no categories left out of figures); internal: only the others");
const TxDeletedFilter = z.enum(["true", "false"]).transform((v) => v === "true").optional().describe("true: only deleted bookings, which are left out otherwise");

/** Most bookings one list request returns; `truncated` says when more match. */
export const TX_LIMIT_MAX = 20000;

export const TransactionQuery = z.object({
    scope: AccountScope.default("all"),
    range: TxRange.optional(),
    from: IsoDate.optional(),
    to: IsoDate.optional(),
    q: z
        .string()
        .trim()
        .max(TEXT_LIMITS.query)
        .superRefine((v, ctx) => {
            const r = parseTxQuery(v);
            if (!r.ok) ctx.addIssue({ code: "custom", message: r.error });
        })
        .optional()
        .describe(
            "Search: words (space = AND), \"phrases\", wildcards * and ?, UND/ODER/NICHT (or AND/OR/NOT, -word), parentheses, " +
                "fields gegenseite: zweck: iban: konto: kategorie: betrag: datum: (or counterparty: purpose: account: category: amount: date:), " +
                "comparisons > >= < <= = for amounts and dates, ist:neu (or is:new) for new bookings, ist:verknüpft (or is:linked) for those with a counter booking, ist:autoverknüpft (or is:autolinked) for those MBM linked itself",
        ),
    category: TxCategoryFilter,
    dir: TxDirFilter,
    stats: TxStatsFilter,
    pending: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
    deleted: TxDeletedFilter,
    stored: z.enum(["true", "false"]).transform((v) => v === "true").optional().describe("Reads q like a search stored for all users (\"nie auf Kredit\"): konto: finds no names and no groups, ist:neu nothing"),
    limit: z.coerce.number().int().min(1).max(TX_LIMIT_MAX).default(5000),
});
export type TransactionQuery = z.input<typeof TransactionQuery>;

export const TransactionList = z.object({
    items: z.array(Transaction),
    total: Cents.describe("Sum of all matching bookings"),
    count: z.number().int(),
    truncated: z.boolean(),
});
export type TransactionList = z.infer<typeof TransactionList>;

const ManualTransactionFields = {
    bookingDate: IsoDate,
    valueDate: IsoDate.nullable().optional(),
    amount: Cents,
    counterpartyName: z.string().trim().max(140),
    counterpartyIban: z.string().trim().max(40).nullable().optional(),
    remittance: z.string().trim().max(400),
    status: TxStatus,
    /** Missing or null: no category; rules never run on a booking by hand by themselves. */
    categoryId: Id.nullable().optional(),
};
export const ManualTransactionRequest = z.object({
    ...ManualTransactionFields,
    // A new booking moves money; a change may set an amount to 0
    amount: Cents.refine((v) => v !== 0, "Betrag darf nicht 0 sein"),
    counterpartyName: ManualTransactionFields.counterpartyName.default(""),
    remittance: ManualTransactionFields.remittance.default(""),
    status: ManualTransactionFields.status.default("booked"),
});
// Without defaults: a field left out of a change stays as it is. Of a booking from the bank, an
// import or one MBM added, only amount and booking date can change. The amount may become 0.
export const UpdateTransactionRequest = z.object(ManualTransactionFields).partial();

export const AssignCategoryRequest = z.object({
    ids: z.array(Id).min(1).max(5000),
    categoryId: Id.nullable(),
});
export const AssignCategoryResponse = z.object({ changed: z.number().int() });

export const UnreadCounts = z.object({
    accounts: z.array(z.object({ accountId: Id, count: z.number().int() })).describe("Accounts with new bookings only"),
    total: z.number().int(),
});
export type UnreadCounts = z.infer<typeof UnreadCounts>;

export const MarkReadRequest = z
    .object({
        ids: z.array(Id).min(1).max(20000).optional(),
        scope: AccountScope.optional().describe("All bookings of these accounts; only for marking as read"),
        unread: z.boolean().default(false).describe("true marks as new again"),
    })
    .refine((v) => (v.ids === undefined) !== (v.scope === undefined), "Entweder Umsätze oder Konten angeben")
    .refine((v) => !(v.scope && v.unread), "Nur einzelne Umsätze lassen sich als neu markieren");
export const MarkReadResponse = z.object({ changed: z.number().int() });

export const CounterBookingRequest = z.object({
    accountId: Id.describe("An account that accepts counter bookings (acceptsCounters)"),
    categoryId: Id.nullable().optional().describe("Category of both bookings. Missing or null: none, the booking keeps its own"),
});

export const LinkCounterRequest = z.object({
    transactionId: Id.describe("The booking with the opposite amount, on another account or the same"),
});

// ---------- Links among stored bookings ----------

export const CounterLinkSummary = z.object({
    auto: z.number().int().describe("Pairs MBM linked itself"),
    rules: z.array(z.object({ id: Id, name: z.string(), pairs: z.number().int() })).describe("Of those, the pairs of each rule that is still there, most first; the others have none"),
    manual: z.number().int().describe("Pairs linked by hand"),
    created: z.number().int().describe("Pairs with a counter booking MBM made in another account"),
    settled: z.number().int().describe("Bookings settled in the balance: a counter booking MBM made in the same account, by the matcher or (in older entries) by hand"),
});
export type CounterLinkSummary = z.infer<typeof CounterLinkSummary>;

export const CounterLinkSide = z.object({
    transactionId: Id,
    accountId: Id,
    bookingDate: IsoDate,
    bankDate: IsoDate.describe("The bank's day; differs from bookingDate when that was changed. Days between the two sides count from it"),
    amount: Cents,
    counterparty: z.string().describe("As shown in the list"),
    remittance: z.string().describe("As shown in the list"),
    iban: z.string().nullable().describe("IBAN of the counterparty; for the search"),
    bookingText: z.string().describe("Kind of booking the bank names; for the search"),
    reference: z.string().describe("End-to-end reference; empty without one"),
    categoryId: Id.nullable().describe("Own category as the list shows it (the largest share of a split); null without one. For the search"),
});
export type CounterLinkSide = z.infer<typeof CounterLinkSide>;

export const CounterLinkPair = z.object({
    key: z.string(),
    out: CounterLinkSide,
    in: CounterLinkSide,
    rule: z.object({ id: Id, name: z.string() }).nullable().describe("The rule that finds the pair; null: only amount and days fit, as in counterCandidates (the extended search)"),
    sure: z
        .boolean()
        .describe("The only pair for both bookings: selected by default. Otherwise one of them fits other bookings as well, or the pair comes from the extended search"),
});
export type CounterLinkPair = z.infer<typeof CounterLinkPair>;

const EXTENDED_DAYS = "Extended search: also pairs of opposite amounts at most this many days apart (bank's day), without a feature; without it none";
/** One side of a pair must be in the selection; what fits is judged among all bookings. */
export const CounterLinkQuery = z.object({
    scope: AccountScope.default("all"),
    from: IsoDate.optional(),
    to: IsoDate.optional(),
    days: z.coerce.number().int().min(1).max(30).optional().describe(EXTENDED_DAYS),
});
export const CounterLinkPreview = z.object({
    pairs: z.array(CounterLinkPair).describe("Newest first"),
    planHash: z.string().describe("Sent back with applyCounterLinks; a different result is refused"),
});
export type CounterLinkPreview = z.infer<typeof CounterLinkPreview>;
export const ApplyCounterLinksRequest = z.object({
    scope: AccountScope.default("all"),
    from: IsoDate.optional(),
    to: IsoDate.optional(),
    days: z.number().int().min(1).max(30).optional().describe(EXTENDED_DAYS),
    planHash: z.string().min(1).max(128),
    deviations: z.array(z.object({ key: z.string().max(50), selected: z.boolean() })).max(1_000_000).default([]).describe("Pairs whose choice differs from the one the preview made"),
});
export const ApplyCounterLinksResponse = z.object({ linked: z.number().int() });

export const CounterCandidatesQuery = z.object({
    days: z.coerce.number().int().min(1).max(36500).optional().describe("Only bookings at most this many days before or after the booking; without it all"),
});

/** No default: nothing is deleted without a decision. */
export const DeleteCounterQuery = z.object({
    mode: z
        .enum(["keep", "delete"])
        .describe("keep: only separates the two, both stay; delete: also deletes the counter booking (of a pair MBM made always that one, of a linked pair the other booking)"),
});

export const Payee = z.object({ name: z.string(), iban: z.string().nullable(), uses: z.number().int() });
export const PayeeQuery = z.object({ accountId: z.coerce.number().int().positive().optional() });
export const Mandate = z.object({
    mandateId: z.string().describe("SEPA mandate reference as the bank sends it"),
    creditorId: z.string().describe("SEPA creditor identifier; \"\" if none"),
    counterparty: z.string().describe("The counterparty its debits name most often"),
    accountId: Id.describe("Own account the debits are booked on"),
    count: z.number().int(),
    first: IsoDate,
    last: IsoDate,
});
export type Mandate = z.infer<typeof Mandate>;

// ---------- Balance history and figures ----------

export const SeriesQuery = z.object({
    scope: AccountScope.default("all"),
    days: z.coerce.number().int().min(7).max(730).default(30),
    /** Takes precedence over `days`: the days of this range ("all" starts at the first booking). */
    range: TxRange.optional(),
    from: IsoDate.optional().describe("Takes precedence over range and days; missing with to: the first booking"),
    to: IsoDate.optional().describe("Takes precedence over range and days; missing with from: today"),
});
export const SeriesPoint = z.object({ date: IsoDate, balance: Cents });
export const SeriesResponse = z.object({
    points: z.array(
        SeriesPoint.extend({
            balance: Cents.describe("Balance at the end of the day, pending bookings included"),
            booked: Cents.describe("Balance at the end of the day from booked bookings alone, without pending ones"),
        }),
    ),
});

export const ForecastQuery = z.object({ scope: AccountScope.default("all") });
export const ForecastResponse = z.object({
    start: SeriesPoint.describe("The balance today the forecast starts from, without bookings dated later and without pending ones"),
    points: z.array(SeriesPoint).describe("One per day after today. Empty without an open account"),
    items: z
        .array(
            z.object({
                accountId: Id,
                date: IsoDate,
                amount: Cents,
                name: z.string(),
                source: z.enum(["booking", "pending", "transfer", "scheduled", "standing", "series"]).describe("booking: dated later; pending: not booked yet, on its day or the first one ahead; transfer: sent with MBM and not booked yet; series: comes every month"),
            }),
        )
        .describe("Payments on their day"),
    rest: z
        .object({
            perDay: Cents,
            mean: Cents.describe("Mean of the last twelve months"),
            pastYear: Cents.nullable().describe("The same days of the past year, with the growth of a year; null with less than a year of bookings"),
            pastYearPlain: Cents.nullable().describe("The same without the growth"),
            pastYearOneOff: Cents.nullable().describe("What of the past year was left out, with the growth, as the year before did not have it on the same days; null with less than two years of bookings"),
            total: Cents.describe("Over all days, with those since the last fetch"),
            missing: z.array(Id).describe("Accounts with less than 13 weeks of bookings, which have no rest"),
        })
        .describe("Everything else, as an amount per day"),
    lowest: SeriesPoint,
    asOf: IsoDate.nullable().describe("Day of the oldest last fetch; null when all accounts are up to date"),
});
export type ForecastResponse = z.infer<typeof ForecastResponse>;

/** The days of a balance series; optionally only the bookings the filters of the list keep. */
export const FlowsQuery = SeriesQuery.extend({
    category: TxCategoryFilter.describe("all, or a comma-separated list of category ids and none: only the shares in these categories, which then count even if left out of figures otherwise"),
    dir: TxDirFilter.describe("in or out: only bookings with a positive or negative amount"),
});
export const FlowPoint = z.object({ date: IsoDate, income: Cents, expenses: Cents.describe("Negative or zero") });
export const FlowsResponse = z.object({
    /** One point per day of the series, days without bookings with zero; own transfers left out as in the cashflow. */
    points: z.array(FlowPoint),
});

export const StatsQuery = z.object({
    scope: AccountScope.default("all"),
    from: IsoDate,
    to: IsoDate.describe("Last day; today counts up to the newest booking, which the bank may date later"),
});
export const CashflowResponse = z.object({
    income: Cents,
    expenses: Cents.describe("Negative or zero"),
    count: z.number().int(),
    pendingAhead: z
        .object({ income: Cents, expenses: Cents, count: z.number().int() })
        .describe("The part of the sums above from pending bookings dated after today; a period that looks back leaves it out"),
});
export const CategorySumsResponse = z.object({
    sums: z.array(z.object({ categoryId: Id.nullable(), amount: Cents, count: z.number().int() })),
});

// ---------- Categories and rules ----------

/** How a category's shares count in income and expenses: by the sign of each share, as income, as expenses or not at all. */
export const CategoryFlow = z.enum(["sign", "income", "expense", "none"]);
export type CategoryFlow = z.infer<typeof CategoryFlow>;

export const Category = z.object({
    id: Id,
    parentId: Id.nullable(),
    name: z.string(),
    icon: IconKey,
    color: ColorKey.nullable().describe("Empty for a subcategory: it takes the colour of its nearest ancestor with one"),
    position: z.number().int(),
    flow: CategoryFlow.nullable().describe("How it counts in income and expenses; empty takes that of its parent, at the top level by sign"),
    effectiveFlow: CategoryFlow.describe("How it counts: its own setting or the nearest ancestor's, else by sign"),
    count: z.number().int().describe("Bookings in this category itself"),
    info: Info,
}).meta({ id: "Category" });
export type Category = z.infer<typeof Category>;

/** Where "Ohne Kategorie" sits in the tree; its bookings belong to `parentId` like a subcategory's. */
export const UncategorizedSlot = z.object({
    parentId: Id.nullable().describe("Parent category, null for the top level"),
    position: z.number().int().nullable().describe("Position among the parent's categories, null for last"),
});
export type UncategorizedSlot = z.infer<typeof UncategorizedSlot>;

export const CategoryList = z.object({
    items: z.array(Category),
    uncategorized: z.number().int(),
    none: UncategorizedSlot,
});
export type CategoryList = z.infer<typeof CategoryList>;

export const CreateCategoryRequest = z.object({
    parentId: Id.nullable().default(null),
    name: Name,
    icon: IconKey.optional(),
    color: ColorKey.nullable().optional(),
});
export const UpdateCategoryRequest = z.object({
    name: Name.optional(),
    icon: IconKey.optional(),
    color: ColorKey.nullable().optional(),
    flow: CategoryFlow.nullable().optional().describe("How it counts in income and expenses; null takes that of its parent again"),
    info: Info.optional().describe("Replaces the own information as a whole"),
});
export const MoveCategoryRequest = z.object({
    id: Id,
    parentId: Id.nullable(),
    index: z.number().int().min(0).describe("Index among the new siblings, \"Ohne Kategorie\" counted"),
});
export const MoveUncategorizedRequest = z.object({
    parentId: Id.nullable(),
    index: z.number().int().min(0).describe("Index among the new siblings"),
});
export const DeleteCategoryQuery = z.object({
    moveTo: z.coerce.number().int().positive().optional(),
});

const RuleQuery = z
    .string()
    .trim()
    .max(TEXT_LIMITS.query)
    .superRefine((v, ctx) => {
        const r = parseTxQuery(v, { mode: "rule" });
        if (!r.ok) ctx.addIssue({ code: "custom", message: r.error });
    })
    .describe("Search syntax of the transaction list, without kategorie: and relative dates");

const RuleStepId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/, "Kennung: Buchstaben, Ziffern, - und _");
const RulePartName = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,23}$/, "Name: Buchstaben, Ziffern und _, beginnend mit einem Buchstaben");

export const RuleSourceField = z.enum(["party", "ultimateParty", "counterpartyName", "remittance", "bookingText", "reference", "mandateId", "creditorId"]);
export type RuleSourceField = z.infer<typeof RuleSourceField>;

const RuleExtractInput = z.union([z.strictObject({ field: RuleSourceField }), z.strictObject({ step: RuleStepId, part: RulePartName })]);

export const RuleExtract = z
    .discriminatedUnion("type", [
        z.strictObject({ id: RuleStepId, input: RuleExtractInput, type: z.literal("pattern"), pattern: z.string().min(1).max(TEXT_LIMITS.pattern) }),
        z.strictObject({ id: RuleStepId, input: RuleExtractInput, type: z.literal("separator"), separator: z.string().min(1).max(TEXT_LIMITS.separator), parts: z.array(RulePartName).min(1).max(20) }),
        z.strictObject({
            id: RuleStepId,
            input: RuleExtractInput,
            type: z.literal("keywords"),
            prefix: z.string().max(TEXT_LIMITS.keywordAffix),
            suffix: z.string().max(TEXT_LIMITS.keywordAffix),
            keywords: z.array(z.strictObject({ text: z.string().min(1).max(TEXT_LIMITS.keyword), part: RulePartName })).min(1).max(30),
        }),
    ])
    .meta({ id: "RuleExtract" });
export type RuleExtract = z.infer<typeof RuleExtract>;

export const RuleEdit = z
    .discriminatedUnion("op", [
        z.strictObject({ op: z.literal("set"), field: TxEditField, value: z.string().min(1).max(TEXT_LIMITS.editValue).describe("Text with placeholders") }),
        z.strictObject({ op: z.literal("remove"), field: TxEditField, text: z.string().min(1).max(TEXT_LIMITS.editText) }),
        z.strictObject({ op: z.literal("replace"), field: TxEditField, text: z.string().min(1).max(TEXT_LIMITS.editText), with: z.string().max(TEXT_LIMITS.editValue).describe("Text with placeholders") }),
    ])
    .meta({ id: "RuleEdit" });
export type RuleEdit = z.infer<typeof RuleEdit>;

// ---------- Topics of rules ----------

export const RuleTopicMode = z.enum(["first", "all"]).describe("first: only the first rule of the topic that hits acts. all: every rule that hits");
export type RuleTopicMode = z.infer<typeof RuleTopicMode>;
const RuleTopicName = z.string().trim().min(1, "Bitte einen Namen eingeben").max(TEXT_LIMITS.ruleTopic, `Name: höchstens ${TEXT_LIMITS.ruleTopic} Zeichen`);
export const RuleTopic = z
    .object({ id: Id, name: z.string(), mode: RuleTopicMode, active: z.boolean().describe("false: none of its rules acts"), position: z.number().int() })
    .meta({ id: "RuleTopic" })
    .describe("A group of rules; all topics run in their order");
export type RuleTopic = z.infer<typeof RuleTopic>;
export const CreateRuleTopicRequest = z.object({ name: RuleTopicName, mode: RuleTopicMode.default("first") });
export const UpdateRuleTopicRequest = z.object({ name: RuleTopicName.optional(), mode: RuleTopicMode.optional(), active: z.boolean().optional() });
export const OrderRuleTopicsRequest = z.object({ ids: z.array(Id).describe("Every topic once") });
export const DeleteRuleTopicQuery = z.object({
    moveTo: z.coerce.number().int().positive().optional().describe("The topic its rules move to, after those there; needed while it has rules"),
});

/** The topic a rule goes to when none is named: the first where only the first rule acts, else the first. */
export const defaultTopic = <T extends { mode: RuleTopicMode }>(topics: readonly T[]): T | undefined => topics.find((t) => t.mode === "first") ?? topics[0];

export const SUPPLIED_RULES = ["transfer-reference", "transfer-iban"] as const;
export const SuppliedRuleKey = z.enum(SUPPLIED_RULES);
export type SuppliedRuleKey = z.infer<typeof SuppliedRuleKey>;
export const RestoreRulesResponse = z.object({ restored: z.number().int().describe("Supplied rules made anew; those still there stay as they are") });

export const RuleLinkSeveral = z.enum(["none", "nearest"]).describe("Where several bookings fit. none: links nothing. nearest: the one on the nearest day, as long as no other is as near");
export type RuleLinkSeveral = z.infer<typeof RuleLinkSeveral>;

export const RuleLink = z
    .strictObject({
        query: z
            .string()
            .trim()
            .max(TEXT_LIMITS.query)
            .superRefine((v, ctx) => {
                const r = parseTxQuery(v, { mode: "counter" });
                if (!r.ok) ctx.addIssue({ code: "custom", message: r.error });
            })
            .describe("Search for the other side: the syntax of rules, with betrag:gegen, abstand:…, konto:gleich, konto:anders, iban:gegen, referenz:gegen and {name} for extracted values"),
        several: RuleLinkSeveral.default("none"),
    })
    .meta({ id: "RuleLink" })
    .describe("The action \"Mit Gegenbuchung verknüpfen\": links the booking the rule wins to the other booking its search finds");
export type RuleLink = z.infer<typeof RuleLink>;

export const RuleCreate = z
    .strictObject({
        accountId: Id.describe("Account the counter booking goes to; it must accept counter bookings"),
        matchQuery: z
            .string()
            .trim()
            .max(TEXT_LIMITS.query)
            .superRefine((v, ctx) => {
                const r = parseTxQuery(v, { mode: "counter" });
                if (!r.ok) ctx.addIssue({ code: "custom", message: r.error });
            })
            .nullable()
            .optional()
            .describe(
                "\"Zahlung suchen\": search in the target account for the payment the counter booking paid, relative to the counter booking (betrag:gegen, abstand, konto:gleich, {name}); only a single payment is taken. null or missing: none",
            ),
    })
    .meta({ id: "RuleCreate" })
    .describe("The action \"Gegenbuchung anlegen\": books the opposite amount of the booking the rule wins in this account and links the two");
export type RuleCreate = z.infer<typeof RuleCreate>;

const RuleName = z.string().trim().max(TEXT_LIMITS.name, `Name: höchstens ${TEXT_LIMITS.name} Zeichen`);
const RuleAccounts = z.array(Id).max(500).nullable();

const checkRuleScope = (v: { accountIds?: number[] | null }, ctx: z.RefinementCtx) => {
    if (v.accountIds?.length === 0) ctx.addIssue({ code: "custom", path: ["accountIds"], message: "Bitte mindestens ein Konto wählen" });
};

const checkRule = (
    v: { categoryId?: number | null; accountIds?: number[] | null; extracts?: RuleExtract[]; edits?: RuleEdit[]; link?: RuleLink | null; create?: RuleCreate | null },
    ctx: z.RefinementCtx,
) => {
    checkRuleScope(v, ctx);
    if (!v.extracts || !v.edits) return;
    for (const message of ruleIssues({ categoryId: v.categoryId, extracts: v.extracts, edits: v.edits, link: v.link ?? null, create: v.create ?? null })) ctx.addIssue({ code: "custom", message });
};

const RuleDraftFields = {
    name: RuleName.default(""),
    query: RuleQuery,
    categoryId: Id.nullable().default(null),
    accountIds: RuleAccounts.default(null),
    extracts: z.array(RuleExtract).max(RULE_MAX_EXTRACTS).default([]),
    edits: z.array(RuleEdit).max(RULE_MAX_EDITS).default([]),
    link: RuleLink.nullable().default(null),
    create: RuleCreate.nullable().default(null),
};

export const CreateRuleRequest = z
    .object({
        ...RuleDraftFields,
        topicId: Id.optional().describe("Its topic; missing: that of `before`, else the first of mode first"),
        before: Id.nullable().default(null).describe("The rule of the same topic it goes in front of, moving that one and those after it down; null: after all others of the topic"),
    })
    .superRefine(checkRule);
/** Extracts and actions are sent together, since one reads the other. */
export const UpdateRuleRequest = z
    .object({
        name: RuleName.optional(),
        query: RuleQuery.optional(),
        categoryId: Id.nullable().optional(),
        accountIds: RuleAccounts.optional(),
        extracts: z.array(RuleExtract).max(RULE_MAX_EXTRACTS).optional(),
        edits: z.array(RuleEdit).max(RULE_MAX_EDITS).optional(),
        link: RuleLink.nullable().optional(),
        create: RuleCreate.nullable().optional(),
        active: z.boolean().optional(),
        topicId: Id.optional().describe("Another topic: the rule goes after all others there"),
    })
    .refine(
        (v) => (v.extracts === undefined) === (v.edits === undefined) && (v.link === undefined || v.extracts !== undefined) && (v.create === undefined || v.extracts !== undefined),
        "Ausschnitte und Aktionen gehören zusammen",
    )
    .superRefine(checkRuleScope);
export const OrderRulesRequest = z.object({
    topicId: Id.optional().describe("The topic to order; missing: the first of mode first"),
    ids: z.array(Id).describe("Every rule of the topic once, in the new order; rules of other topics among them move here"),
});

export const PaypalTemplateKey = z
    .enum(["debits", "card", "payouts"])
    .describe("debits: direct debits of PayPal on a current account; card: PayPal on a credit card; payouts: payouts from PayPal to a bank account");
export type PaypalTemplateKey = z.infer<typeof PaypalTemplateKey>;
export const PaypalTemplateGap = z.enum(["mandate", "accounts"]).describe("mandate: the query ends in mandat: without a value; accounts: the accounts of the rule are to be chosen");
export type PaypalTemplateGap = z.infer<typeof PaypalTemplateGap>;
export const PaypalTemplate = z
    .object({
        key: PaypalTemplateKey,
        name: z.string(),
        query: z.string().describe("Search syntax; with gap mandate it ends in mandat: for the user to fill in"),
        accountIds: z.array(Id).nullable().describe("null: all accounts; empty with gap accounts"),
        extracts: z.array(RuleExtract).describe("Pieces the actions use, e.g. the shop for the payment search"),
        link: z.object({ query: z.string(), several: RuleLinkSeveral }).nullable(),
        create: RuleCreate.nullable(),
        gap: PaypalTemplateGap.nullable().describe("What the user fills in before the rule can be saved; null: nothing"),
    })
    .meta({ id: "PaypalTemplate" })
    .describe("A rule draft for a PayPal account; saved, it is a rule like any other");
export type PaypalTemplate = z.infer<typeof PaypalTemplate>;
export const PaypalTemplates = z.object({
    templates: z.array(PaypalTemplate),
    rules: z.array(Id).describe("Rules that make counter bookings in this account, in their order"),
});
export type PaypalTemplates = z.infer<typeof PaypalTemplates>;

export const TestRuleRequest = z
    .object({
        ...RuleDraftFields,
        ruleId: Id.optional().describe("The stored rule this draft replaces, for its place in the order"),
        topicId: Id.optional().describe("The topic the draft goes to, at its end unless ruleId is there already; missing: that of ruleId, else the first of mode first"),
    })
    // A draft may not have an action yet; what its condition hits still shows
    .superRefine((v, ctx) => checkRule({ ...v, categoryId: v.categoryId ?? 0 }, ctx));

export const RuleCounterSide = z.object({
    transactionId: Id,
    accountId: Id,
    bookingDate: IsoDate,
    amount: Cents,
    counterparty: z.string().describe("Bank's value"),
    remittance: z.string().describe("Bank's value"),
});
export type RuleCounterSide = z.infer<typeof RuleCounterSide>;
export const RuleCounterMatch = z
    .object({
        matches: z.number().int().describe("Bookings the search for the other side finds"),
        other: RuleCounterSide.nullable().describe("The other side when the rule links one; null when none fits or it stays open which"),
    })
    .describe("What the action \"Mit Gegenbuchung verknüpfen\" finds");
export type RuleCounterMatch = z.infer<typeof RuleCounterMatch>;
export const RuleCreateSkip = z
    .enum(["has_counter", "pending", "returned", "same_account", "closed", "not_allowed", "zero"])
    .describe(
        "Why no counter booking is made: has_counter: the booking has one already; pending: not booked yet; returned: a return or given back; same_account: the target is the booking's own account; closed: the target was closed before the booking; not_allowed: the target accepts no counter bookings; zero: amount 0",
    );
export type RuleCreateSkip = z.infer<typeof RuleCreateSkip>;
export const RuleCreateMatch = z
    .object({
        accountId: Id,
        skip: RuleCreateSkip.nullable().describe("null: MBM makes the counter booking"),
        paid: RuleCounterMatch.nullable().describe("What the search for the payment finds (\"Zahlung suchen\"), relative to the counter booking; null without the search"),
    })
    .describe("What the action \"Gegenbuchung anlegen\" does with a booking");
export type RuleCreateMatch = z.infer<typeof RuleCreateMatch>;

const StepIndex = z.number().int().nullable();
export const RulePathCounter = z.object({
    kind: z.enum(["link", "create"]),
    state: z
        .enum(["linked", "made", "nothing", "open", "taken", "stands", "has_counter", "impossible"])
        .describe(
            "linked: links `other`. made: makes a counter booking in `accountId`. nothing: the search finds none, the next rule goes on. open: several fit, the user decides. taken: decided before. stands: the booking has one already, from this rule. has_counter: it has one already, not from this rule. impossible: it can have none, `skip` says why for create",
        ),
    matches: z.number().int().describe("Bookings the search finds"),
    other: RuleCounterSide.nullable(),
    accountId: Id.nullable().describe("Account of create"),
    skip: RuleCreateSkip.nullable(),
    takenBy: StepIndex.describe("With taken: the place in `steps` of the rule that decided; null: the rule of another booking"),
});
export type RulePathCounter = z.infer<typeof RulePathCounter>;
export const RulePath = z
    .object({
        steps: z
            .array(
                z.object({
                    topicId: Id,
                    ruleId: Id.nullable().describe("null: the draft being tried"),
                    skippedBy: StepIndex.describe("The place in `steps` of the rule that ended the topic before; then it gives nothing"),
                    category: z.object({ id: Id, takenBy: StepIndex.describe("The place in `steps` of the rule whose category counts; null: this one") }).nullable(),
                    counterparty: z.string().nullable().describe("The text after this rule; null: unchanged"),
                    remittance: z.string().nullable().describe("The text after this rule; null: unchanged"),
                    counter: RulePathCounter.nullable(),
                }),
            )
            .describe("Every rule that hits, in the order they run"),
        foundBy: z.object({ ruleId: Id.nullable(), other: RuleCounterSide }).nullable().describe("The rule that finds, or has linked, this booking as the other side of `other`; null where it is one of `steps`"),
    })
    .meta({ id: "RulePath" })
    .describe("The way of a booking through the rules of today, worked out anew each time");
export type RulePath = z.infer<typeof RulePath>;

export const RuleSample = z.object({
    transactionId: Id,
    accountId: Id,
    bookingDate: IsoDate,
    amount: Cents,
    counterparty: z.string().describe("Bank's value"),
    remittance: z.string().describe("Bank's value"),
    values: z.record(z.string(), z.string()).describe("Extracted values"),
    newCounterparty: z.string().nullable().describe("After the draft, built on the changes of rules further up; null: the draft changes nothing"),
    newRemittance: z.string().nullable(),
    hit: z.boolean().describe("False: the condition fits, but a value the actions need is missing"),
    takenBy: Id.nullable().describe("The rule further up that leaves the draft nothing to do for this booking"),
    counter: RuleCounterMatch.nullable().describe("null: no link action, no hit, or the booking has a counter booking already"),
    create: RuleCreateMatch.nullable().describe("null: no action \"Gegenbuchung anlegen\" or no hit"),
    path: RulePath.nullable().describe("The way through all rules with the draft in its place; null: no hit, or the draft has no action yet"),
});
export type RuleSample = z.infer<typeof RuleSample>;
export const RuleTestResult = z.object({
    matches: z.number().int().describe("Bookings that fit the accounts and the query"),
    hits: z.number().int().describe("Of those, bookings where every needed value was found"),
    missed: z.number().int().describe("Bookings that fit but lack a needed value"),
    wins: z.number().int().describe("Hits the draft has a part in"),
    takenBy: z.array(z.object({ ruleId: Id, count: z.number().int() })).describe("Rules further up and how many hits each takes"),
    samples: z.array(RuleSample).max(20),
});
export type RuleTestResult = z.infer<typeof RuleTestResult>;

export const RuleRunMode = z.enum(["empty", "all"]).describe("empty: only fields without a value. all: every field with a rule result");
export type RuleRunMode = z.infer<typeof RuleRunMode>;
export const RuleChangeField = z.enum(["counterparty", "remittance", "category", "counter"]);
export type RuleChangeField = z.infer<typeof RuleChangeField>;
export const RuleChangeKind = z
    .enum(["fill", "change", "replace", "reset", "ambiguous", "create"])
    .describe(
        "fill: no value yet. change: from an earlier rule. replace: set by hand or otherwise. reset: back to the bank's value. ambiguous: a link that finds several other sides; nothing to choose. create: a counter booking to make (field counter)",
    );
export type RuleChangeKind = z.infer<typeof RuleChangeKind>;

export const RuleFieldChange = z.object({
    field: RuleChangeField,
    kind: RuleChangeKind,
    before: z.string().nullable().describe("Text shown now; for a category its id as text; null for a link"),
    after: z.string().nullable().describe("Text shown afterwards; for a category its id as text, for a link the id of the other side, for create the id of the target account; null for an ambiguous link"),
    selected: z.boolean().describe("Chosen at first"),
    ruleId: Id.nullable().describe("The rule the value is from; null for a reset"),
});
export type RuleFieldChange = z.infer<typeof RuleFieldChange>;

export const RuleRunItem = z.object({
    key: z.string().describe("Stable across fetches: account and fingerprint for a pending booking of the bank, else the booking id"),
    transactionId: Id,
    accountId: Id,
    bookingDate: IsoDate,
    amount: Cents,
    counterparty: z.string().describe("Bank's value"),
    remittance: z.string().describe("Bank's value"),
    manual: z.boolean().describe("A booking made by hand; never chosen at first"),
    split: z.boolean().describe("A split booking; rules never replace its categories"),
    changes: z.array(RuleFieldChange).min(1),
    counter: RuleCounterMatch.nullable().describe("What the link of the rule finds; null without a change of field counter"),
});
export type RuleRunItem = z.infer<typeof RuleRunItem>;

export const RuleRunKept = z.object({
    transactionId: Id,
    accountId: Id,
    bookingDate: IsoDate,
    amount: Cents,
    counterparty: z.string().describe("Text shown now"),
    remittance: z.string().describe("Text shown now"),
    categoryIds: z.array(Id).describe("Its categories; several for a split booking"),
});
export type RuleRunKept = z.infer<typeof RuleRunKept>;

export const RulePreviewQuery = z.object({
    ruleId: z.coerce.number().int().positive().optional().describe("Only bookings this rule has a part in, and the fields it decides"),
    topicId: z.coerce.number().int().positive().optional().describe("The same for all rules of a topic; ruleId goes first"),
    mode: RuleRunMode.default("empty"),
});
export const RulePreview = z.object({
    items: z.array(RuleRunItem).describe("Every change, newest first"),
    unchanged: z.number().int().describe("Bookings in scope that stay as they are"),
    kept: z.array(RuleRunKept).describe("Those bookings, newest first"),
    planHash: z.string().describe("Sent back with applyRules; a different result is refused"),
});
export type RulePreview = z.infer<typeof RulePreview>;

export const ApplyRulesRequest = z.object({
    ruleId: Id.optional().describe("As in the preview"),
    topicId: Id.optional().describe("As in the preview"),
    mode: RuleRunMode,
    planHash: z.string().min(1).max(128),
    deviations: z
        .array(z.object({ key: z.string().max(100), field: RuleChangeField, selected: z.boolean() }))
        .max(1_000_000)
        .default([])
        .describe("Fields whose choice differs from the one the preview made"),
});
export const ApplyRulesResponse = z.object({ changed: z.number().int().describe("Bookings written") });

export const TxEditParams = z.object({ id: z.coerce.number().int().positive(), field: TxEditField });
export const SetTransactionEditRequest = z.object({
    value: z.string().trim().min(1, "Bitte einen Text eingeben").max(400).nullable().describe("The text to show; null: the bank's value"),
});

// ---------- CSV import ----------

export const ColumnMapSchema = z.object({
    ...(Object.fromEntries(IMPORT_FIELDS.map((f) => [f, z.number().int().min(0).nullable()])) as Record<(typeof IMPORT_FIELDS)[number], z.ZodNullable<z.ZodNumber>>),
    // Added later: column maps of existing API callers do not name them
    bookingText: z.number().int().min(0).nullable().default(null),
    reference: z.number().int().min(0).nullable().default(null),
    customerReference: z.number().int().min(0).nullable().default(null),
    bankReference: z.number().int().min(0).nullable().default(null),
    mandateId: z.number().int().min(0).nullable().default(null),
    creditorId: z.number().int().min(0).nullable().default(null),
    counterpartyBic: z.number().int().min(0).nullable().default(null),
});

const FormatId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/, "Kennung: Buchstaben, Ziffern, - und _, beginnend mit einem Buchstaben");

/** Where a value comes from: a column by name or position, or a part of an earlier step. */
export const FormatValueRef = z.union([
    z.strictObject({ column: z.string().min(1).max(120) }),
    z.strictObject({ columnIndex: z.number().int().min(0).max(499) }),
    z.strictObject({ step: FormatId, part: FormatId }),
]).meta({ id: "ImportFormatValueRef" });
export type FormatValueRef = z.infer<typeof FormatValueRef>;

const FormatSeparatorStep = z.strictObject({
    id: FormatId,
    input: FormatValueRef,
    type: z.literal("separator"),
    separator: z.string().min(1).max(TEXT_LIMITS.separator).describe("Fixed text that splits the value"),
    parts: z.array(FormatId).min(1).max(20).describe("Names of the pieces, in order"),
});

const FormatKeywordsStep = z.strictObject({
    id: FormatId,
    input: FormatValueRef,
    type: z.literal("keywords"),
    prefix: z.string().max(TEXT_LIMITS.keywordAffix).describe("Fixed text before a keyword; not needed at the start of the value"),
    suffix: z.string().max(TEXT_LIMITS.keywordAffix).describe("Fixed text after a keyword"),
    keywords: z.array(z.strictObject({ text: z.string().min(1).max(TEXT_LIMITS.keyword), part: FormatId })).min(1).max(30),
});

const ReferenceKind = z.enum(REFERENCE_KINDS).meta({ id: "ReferenceKind" });
const ReferenceKinds = z.array(ReferenceKind).max(REFERENCE_KINDS.length);

export const FormatStep = z.discriminatedUnion("type", [FormatSeparatorStep, FormatKeywordsStep]);
export type FormatStep = z.infer<typeof FormatStep>;

/** How a file is read and taken apart. Keys and fixed values are English; texts are as in the file. */
export const ImportFormatDefinition = z
    .strictObject({
        version: z.literal(1),
        file: z.strictObject({
            encoding: z.enum(["auto", "utf-8", "windows-1252"]),
            delimiter: z.string().min(1).max(TEXT_LIMITS.delimiter).describe("Column delimiter, or \"auto\""),
            quote: z.enum(["\"", "'"]).nullable(),
            headerLine: z.union([z.literal("auto"), z.literal("none"), z.number().int().min(1).max(1000)]).describe("Number of the header among the lines with content"),
        }),
        steps: z.array(FormatStep).max(FORMAT_MAX_STEPS),
        fields: z.strictObject(
            Object.fromEntries(FORMAT_FIELDS.map((f) => [f, z.array(FormatValueRef).min(1).max(8).optional()])) as Record<(typeof FORMAT_FIELDS)[number], z.ZodOptional<z.ZodArray<typeof FormatValueRef>>>,
        ),
        values: z.strictObject({
            dateOrder: z.enum(["auto", "dmy", "mdy", "ymd"]),
            decimalSeparator: z.enum(["auto", ",", "."]),
            categorySeparator: z.string().min(1).max(TEXT_LIMITS.delimiter).describe("Separator of category paths, or \"auto\""),
            pendingWords: z.array(z.string().min(1).max(TEXT_LIMITS.pendingWord)).max(PENDING_WORDS_MAX).describe("Words in the status that mark a pending booking; empty for the usual ones"),
            referenceMatch: z
                .strictObject({ reference: ReferenceKinds.optional(), customerReference: ReferenceKinds.optional(), bankReference: ReferenceKinds.optional() })
                .optional()
                .describe("Per reference field of the file: the kinds of reference of a booking already stored that are searched for its value before it is filled in. Its own kind always counts; without an entry, all kinds"),
        }),
    })
    .superRefine((def, ctx) => {
        for (const message of formatIssues(def as ImportFormatDefinition)) ctx.addIssue({ code: "custom", message });
    })
    .meta({ id: "ImportFormatDefinition" });
export type ImportFormatDefinition = z.infer<typeof ImportFormatDefinition>;

export const ImportFormat = z.object({
    key: z.string().describe("builtin:… for a format of the app, custom:<id> for an own one"),
    id: Id.nullable().describe("Id of an own format; null for a format of the app"),
    name: z.string(),
    builtin: z.boolean(),
    definition: ImportFormatDefinition,
});
export type ImportFormat = z.infer<typeof ImportFormat>;

const FormatName = z.string().trim().min(1, "Bitte einen Namen eingeben").max(TEXT_LIMITS.name, `Name: höchstens ${TEXT_LIMITS.name} Zeichen`);
export const CreateImportFormatRequest = z.object({ name: FormatName, definition: ImportFormatDefinition });
export const UpdateImportFormatRequest = z.object({ name: FormatName.optional(), definition: ImportFormatDefinition.optional() });

export const ImportRequest = z.object({
    fileName: z.string().max(255),
    content: z.string().max(20_000_000),
    columns: ColumnMapSchema.optional().describe("Plain column assignment; ignored when `format` is given"),
    format: ImportFormatDefinition.optional().describe("How to read the file; without it and without `columns` the format is chosen by the header"),
    createCategories: z.boolean().optional().describe("Create the categories the file names but that do not exist yet"),
    replaceCategoryLines: z.array(z.number().int().min(1)).max(1_000_000).optional().describe("Rows of the file (`line` of the preview) whose differing category replaces the stored one; without them a stored category stays"),
    excludeLines: z.array(z.number().int().min(1)).max(1_000_000).optional().describe("Rows of the file (`line` of the preview) whose new booking or filled-in values are left out; does not affect `replaceCategoryLines`"),
});

export const DetectImportFormatRequest = z.object({ content: z.string().max(20_000_000) });
export const DetectedImportFormat = z.object({
    format: ImportFormatDefinition.describe("The format to read the file with"),
    formatKey: z.string().nullable().describe("The stored format chosen by the header; null for the automatic column assignment"),
});

export const ImportFillField = z.enum(["bookingText", "reference", "customerReference", "bankReference", "mandateId", "creditorId", "counterpartyBic", "counterpartyAccount", "counterpartyBankCode"]);
export type ImportFillField = z.infer<typeof ImportFillField>;

export const ImportPreviewRow = z.object({
    line: z.number().int(),
    date: IsoDate.nullable(),
    amount: Cents.nullable(),
    name: z.string(),
    iban: z.string().nullable(),
    counterpartyAccount: z.string().describe("Account of the counterparty when the file names no IBAN; \"\" if none"),
    counterpartyBankCode: z.string().describe("National bank code that goes with counterpartyAccount; \"\" if none"),
    purpose: z.string(),
    shownName: z.string().nullable().describe("New row: the counterparty after the rules; null: as in the file"),
    shownPurpose: z.string().nullable().describe("New row: the purpose after the rules; null: as in the file"),
    bookingText: z.string().describe("Kind of booking the file names (\"Lastschrift\" …)"),
    fillsBookingText: z.boolean().describe("Duplicate without a kind of booking that takes the one of the file"),
    reference: z.string().describe("End-to-end reference"),
    customerReference: z.string(),
    bankReference: z.string(),
    mandateId: z.string(),
    creditorId: z.string(),
    counterpartyBic: z.string(),
    fillsDetails: z.boolean().describe("Duplicate with an empty reference, mandate, creditor id, BIC, account number or bank code that takes the one of the file; account number and bank code only without an IBAN; a reference only if no kind of reference searched for it holds it already"),
    fills: z.array(ImportFillField).describe("Duplicate: the fields empty in the stored booking that take the value of this row"),
    pending: z.boolean(),
    categoryId: Id.nullable().describe("Category the row gets; for a duplicate the category the file names"),
    newCategory: z.string().nullable().describe("Category named by the file that does not exist yet (\"Parent › Child › …\")"),
    state: z.enum(["new", "duplicate", "invalid"]),
    storedCategoryId: Id.nullable().describe("Duplicate: the category of the booking already stored"),
    categoryState: z
        .enum(["same", "differs", "empty", "split"])
        .nullable()
        .describe("Duplicate whose file names a category: same as the stored booking, differs from it, the stored booking has none, or it is split (never overwritten)"),
    error: z.string().nullable(),
});

export const ImportPreview = z.object({
    header: z.array(z.string()),
    columns: ColumnMapSchema.describe("Columns assigned directly; a field fed by a step has none"),
    format: ImportFormatDefinition.describe("The format the preview was made with"),
    formatKey: z.string().nullable().describe("The stored format chosen by the header; null for the automatic column assignment or a format sent with the request"),
    rows: z.array(ImportPreviewRow),
    newCategories: z.array(z.string()).describe("Missing categories named by the new rows and the duplicates with a differing or empty category"),
    counts: z.object({
        new: z.number().int(),
        duplicate: z.number().int(),
        invalid: z.number().int(),
        differs: z.number().int().describe("Duplicates whose stored category differs from the file's"),
        filled: z.number().int().describe("Duplicates with an empty kind of booking, detail or category the file fills in"),
    }),
});
export type ImportPreview = z.infer<typeof ImportPreview>;

export const ImportResult = z.object({
    importId: Id,
    imported: z.number().int(),
    skipped: z.number().int(),
    invalid: z.number().int(),
    createdCategories: z.number().int(),
    recategorized: z.number().int().describe("Bookings already stored whose category was replaced by the one of the file"),
    categoriesFilled: z.number().int().describe("Bookings already stored without a category that got the one of the file"),
    bookingTextsFilled: z.number().int().describe("Bookings already stored whose empty kind of booking came from the file"),
    detailsFilled: z.number().int().describe("Bookings already stored with an empty reference, mandate, creditor id or BIC that came from the file"),
    filled: z.number().int().describe("Bookings already stored that got a kind of booking, a detail, a category in place of none, or several of these"),
    excluded: z.number().int().describe("Rows that would have changed something but were left out"),
});

export const ImportRecord = z.object({
    id: Id,
    accountId: Id,
    fileName: z.string(),
    importedAt: Timestamp,
    createdByName: z.string().nullable().describe("Who imported the file; null once the user is deleted"),
    rows: z.number().int(),
    imported: z.number().int(),
    skipped: z.number().int(),
    remaining: z.number().int().describe("Bookings of this import that still exist"),
    deleted: z.number().int().describe("Bookings of this import that were deleted; they keep a new import from bringing them back until the import is removed"),
});
export type ImportRecord = z.infer<typeof ImportRecord>;
