// Bank accesses in the server API: a connection (the bank, shared by all users) and per user
// one login (credentials sealed with the user key). Calls that talk to the bank may answer
// "approval"; the client then follows the operation until it is done.

import { z } from "zod";
import { ColorKeySchema, IconKeySchema, Id, IsoDate, Name, Timestamp } from "./common.js";
import { Blz, ConnectorAccountCapabilities, ConnectorChallenge, CountryCode, Psd2Bank, Psd2BankInfo, Psd2Credentials, Psd2RedirectUrl, WebSite } from "./connector.js";

export const BankSearchQuery = z.object({ q: z.string().trim().min(2, "Mindestens zwei Zeichen").max(60) });
export const BankDirectoryEntry = z.object({ blz: z.string(), name: z.string(), place: z.string(), bic: z.string() });
export const BankDirectoryStatus = z.object({
    banks: z.number().int(),
    /** Day the directory was made (downloaded, or converted for the image). */
    generated: IsoDate,
    /** image = the copy the server came with; download = loaded from bundesbank.de. */
    origin: z.enum(["image", "download"]),
    /** Whether the server checks bundesbank.de once a day. */
    autoUpdate: z.boolean(),
    /** Last check since the server started. */
    checkedAt: Timestamp.nullable(),
    lastError: z.string().nullable(),
});
export type BankDirectoryStatus = z.infer<typeof BankDirectoryStatus>;

export const FintsUrl = z.string().trim().url("Bitte eine Adresse wie https://… eingeben").startsWith("https://", "Die FinTS-Adresse muss mit https:// beginnen").max(300);

/** consent_needed: PSD2 approval missing, ended or revoked; the user approves again at the bank. */
export const BankLoginStatus = z.enum(["setup", "ready", "credentials_lost", "pin_wrong", "error", "consent_needed"]);

/** What every login has, whatever its connector. */
const LoginCommon = {
    id: Id,
    loginHint: z.string(),
    status: BankLoginStatus,
    lastSyncAt: Timestamp.nullable(),
    lastError: z.string().nullable(),
    inFetchAll: z.boolean().describe("Whether a fetch without a target (\"Alle abrufen\") takes the login along"),
};

/** A login at a FinTS access: login name and PIN, a TAN method. */
export const BankLoginFints = z.object({
    ...LoginCommon,
    kind: z.literal("fints"),
    fints: z.object({
        tanMethod: z.object({ id: z.string(), name: z.string() }).nullable(),
        tanMedium: z.string().nullable(),
        savePin: z.boolean(),
    }),
});

/** A login at a PSD2 access: the own Enable Banking application and its approvals at the bank. */
export const BankLoginPsd2 = z.object({
    ...LoginCommon,
    kind: z.literal("psd2"),
    psd2: z.object({
        consentUntil: Timestamp.nullable().describe("When the last approval at the bank ends; null before the first approval"),
        accountConsents: z.array(z.object({ accountId: Id, until: Timestamp })).describe("Per account taken over, when the approval that reaches it ends (one access may hold several approvals)"),
    }),
});

/**
 * A login at a web access: user name and password of the online banking, sealed like a PIN. Each
 * fetch needs the approval in the bank's app, so web logins are fetched only when the user asks.
 */
export const BankLoginWeb = z.object({
    ...LoginCommon,
    kind: z.literal("web"),
});

export type BankLoginFints = z.infer<typeof BankLoginFints>;
export type BankLoginPsd2 = z.infer<typeof BankLoginPsd2>;
export type BankLoginWeb = z.infer<typeof BankLoginWeb>;
/** The approvals of a PSD2 login at the bank. */
export type Psd2Approvals = BankLoginPsd2["psd2"];

export const BankLogin = z.discriminatedUnion("kind", [BankLoginFints, BankLoginPsd2, BankLoginWeb]);
export type BankLogin = z.infer<typeof BankLogin>;

/**
 * fints: FinTS with login name and PIN; psd2: through Enable Banking with an approval at the bank;
 * web: the bank's online banking, read only, with an approval in the bank's app at every fetch.
 */
export const BankConnectionKind = z.enum(["fints", "psd2", "web"]);
export type BankConnectionKind = z.infer<typeof BankConnectionKind>;

/** What a FinTS access needs: bank code, FinTS address and, from the bank directory, the BIC. */
export const FintsBank = z.object({ blz: z.string(), fintsUrl: z.string(), bic: z.string().nullable() });
export type FintsBank = z.infer<typeof FintsBank>;

/** What every access has, whatever its connector. */
const ConnectionCommon = {
    id: Id,
    name: z.string(),
    bankName: z.string(),
    icon: IconKeySchema,
    color: ColorKeySchema,
    /** Logins of other users: only name and status. */
    otherLogins: z.array(z.object({ userName: z.string(), status: BankLoginStatus })),
    accountCount: z.number().int(),
};

export const BankConnection = z.discriminatedUnion("kind", [
    z.object({
        ...ConnectionCommon,
        kind: z.literal("fints"),
        fints: FintsBank,
        myLogin: BankLoginFints.nullable().describe("The signed-in user's login; null if they have none yet"),
    }),
    z.object({
        ...ConnectionCommon,
        kind: z.literal("psd2"),
        psd2: Psd2Bank.describe("The bank as Enable Banking names it"),
        myLogin: BankLoginPsd2.nullable().describe("The signed-in user's login; null if they have none yet"),
    }),
    z.object({
        ...ConnectionCommon,
        kind: z.literal("web"),
        web: z.object({ site: WebSite.describe("The online banking the access reads") }),
        myLogin: BankLoginWeb.nullable().describe("The signed-in user's login; null if they have none yet"),
    }),
]);
export type BankConnection = z.infer<typeof BankConnection>;

export const CreateConnectionRequest = z.object({
    blz: Blz,
    fintsUrl: FintsUrl,
    name: Name.optional(),
    icon: IconKeySchema.optional(),
    color: ColorKeySchema.optional(),
    /** true: a further access even if there is one for the same bank, e.g. for a second login. */
    additional: z.boolean().default(false),
});
export const RenameConnectionRequest = z.object({ name: Name });
export const DeleteConnectionQuery = z.object({
    /** keep: accounts become offline accounts with their bookings; delete: they go too. */
    accounts: z.enum(["keep", "delete"]),
});

export const SetLoginRequest = z.object({
    loginName: z.string().trim().min(1, "Bitte den Anmeldenamen eingeben").max(30),
    customerId: z.string().trim().max(30).optional(),
    pin: z.string().min(1, "Bitte die PIN eingeben").max(64),
    /** false: the PIN is never stored; the client sends it with every call that talks to the bank. */
    savePin: z.boolean().default(true),
});
/**
 * For calls that talk to the bank: the PIN, if the login does not store it. Used for this
 * request only and never written anywhere.
 */
export const PinBody = z.object({ pin: z.string().min(1).max(64).optional() }).default({});

export const ChangePinRequest = z.object({ pin: z.string().min(1).max(64), savePin: z.boolean().optional() });

export const TanMethodOption = z.object({ id: z.string(), name: z.string(), decoupled: z.boolean(), needsMedium: z.boolean() });
export const SetLoginResponse = z.object({ login: BankLogin, tanMethods: z.array(TanMethodOption) });

export const SetLoginFetchAllRequest = z.object({ inFetchAll: z.boolean() });
export const ChooseTanMethodRequest = z.object({ tanMethod: z.string().regex(/^9\d\d$/), tanMedium: z.string().max(32).optional() });

/** Answer of a call that talks to the bank. */
export const bankOutcome = <T extends z.ZodType>(data: T) =>
    z.discriminatedUnion("status", [
        z.object({ status: z.literal("done"), data }),
        z.object({ status: z.literal("approval"), operationId: z.string(), challenge: ConnectorChallenge }),
    ]);

export const TanMediaResult = z.object({ media: z.array(z.object({ name: z.string(), active: z.boolean() })) });

export const OfferedAccount = z.object({
    externalId: z.string(),
    name: z.string(),
    iban: z.string().nullable(),
    /** Card number of a credit card. */
    cardNumber: z.string().nullable(),
    owner: z.string(),
    currency: z.string(),
    kind: z.enum(["giro", "savings", "credit_card", "loan", "depot", "other"]),
    /** Giro, savings, credit card and loan accounts in euro can be taken over; depots and other currencies not. */
    supported: z.boolean(),
    capabilities: ConnectorAccountCapabilities,
    /** Already in MBM (through another login or earlier): its id. */
    accountId: Id.nullable(),
    /** In MBM and reached by the own login, so a fetch with it covers the account. */
    linked: z.boolean(),
    /** Left out on purpose (not taken over, or detached): a fetch does not report it as new. */
    ignored: z.boolean(),
    /** Name of another bank access the account is in MBM through already: it cannot be taken over here as well. */
    heldBy: z.string().nullable(),
    /** In MBM through this access, but not released for the signed-in user: an administrator has to. */
    noAccess: z.boolean(),
});
export type OfferedAccount = z.infer<typeof OfferedAccount>;
export const OfferedAccounts = z.object({
    accounts: z.array(OfferedAccount),
    /** When the bank sent this list. */
    fetchedAt: z.string(),
});

export const ImportAccountsRequest = z.object({
    accounts: z
        .array(
            z.object({
                externalId: z.string().min(1),
                name: Name.optional(),
                groupId: Id.nullable().default(null),
                icon: IconKeySchema.optional(),
                color: ColorKeySchema.optional(),
            }),
        )
        .max(100),
    /** Offered accounts not in MBM that should stay out: a fetch no longer reports them as new. */
    ignore: z.array(z.string().min(1)).max(100).default([]),
});
export const ImportAccountsResponse = z.object({ created: z.array(Id), linked: z.array(Id) });

export const DetachAccountRequest = z.object({
    /** keep: the account stays as an offline account with its bookings; delete: it goes with them. */
    mode: z.enum(["keep", "delete"]),
});

// ---------- PSD2 through Enable Banking ----------

/** Banks of a country; with credentials typed in (used for this request only) or those of the own login at another PSD2 access (by connection id). */
export const Psd2BankSearchRequest = z
    .object({ country: CountryCode, credentials: Psd2Credentials.optional(), fromConnection: Id.optional() })
    .refine((r) => (r.credentials === undefined) !== (r.fromConnection === undefined), "Entweder Zugangsdaten oder einen eigenen PSD2-Zugang angeben");
export const Psd2BankSearchResponse = z.object({ banks: z.array(Psd2BankInfo) });

export const CreatePsd2ConnectionRequest = Psd2Bank.extend({
    name: Name.optional(),
    icon: IconKeySchema.optional(),
    color: ColorKeySchema.optional(),
});

/** The own Enable Banking application: typed in, or taken from another own PSD2 login (by connection id). */
export const SetPsd2LoginRequest = z
    .object({ credentials: Psd2Credentials.optional(), fromConnection: Id.optional() })
    .refine((r) => (r.credentials === undefined) !== (r.fromConnection === undefined), "Entweder Zugangsdaten oder einen eigenen PSD2-Zugang angeben");

export const StartConsentRequest = z.object({
    /** The client's own address plus /bank-callback; must be registered in the application. */
    redirectUrl: Psd2RedirectUrl,
});
export const StartConsentResponse = z.object({ url: z.string() });

/** What the bank's redirect brought back to /bank-callback (or the address pasted by hand). */
export const CompleteConsentRequest = z.object({
    state: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/, "Die Adresse gehört zu keiner Freigabe"),
    code: z.string().min(1).max(2_000),
});
/** The access after the approval; `newAccounts`: accounts of the approval not taken over or hidden yet. */
export const CompleteConsentResponse = z.intersection(BankConnection, z.object({ newAccounts: z.number().int() }));

// ---------- Web access (online banking, read only) ----------

export const CreateWebConnectionRequest = z.object({
    site: WebSite,
    name: Name.optional(),
    icon: IconKeySchema.optional(),
    color: ColorKeySchema.optional(),
});

/** User name and password of the online banking; stored sealed with the user key. */
export const SetWebLoginRequest = z.object({
    userName: z.string().trim().min(1, "Bitte den Benutzernamen eingeben").max(100),
    password: z.string().min(1, "Bitte das Passwort eingeben").max(200),
});

export const BankOperationParam = z.object({ id: z.string().uuid() });
export const BankTanRequest = z.object({ tan: z.string().trim().min(1).max(64) });

/** `embedded`: runs inside the server's process; otherwise a service of its own behind a socket. */
export const ConnectorStatus = z.object({ name: z.string(), embedded: z.boolean(), reachable: z.boolean(), version: z.string().nullable(), productConfigured: z.boolean() });

// ---------- Fetching (sync) ----------

export const SyncRequest = z.object({
    /**
     * One account; else one bank access; else the bank accounts of one account group (with its
     * subgroups) or of a list of accounts; else all accounts the user's logins reach.
     */
    accountId: Id.optional(),
    connectionId: Id.optional(),
    groupId: Id.optional(),
    accountIds: z.array(Id).max(500).optional(),
    /** PINs of logins that do not store theirs, by connection id; used for this run only. */
    pins: z.record(z.string(), z.string().min(1).max(64)).optional(),
});

export const SyncRunStatus = z.enum(["running", "approval", "done", "error"]);

export const SyncRun = z.object({
    id: z.string(),
    connectionId: Id,
    connectionName: z.string(),
    status: SyncRunStatus,
    /** What the user has to do while the status is "approval". */
    challenge: ConnectorChallenge.nullable(),
    accountIds: z.array(Id),
    newTransactions: z.number().int(),
    /** Accounts the bank reports that MBM does not have yet. */
    newAccounts: z.array(z.string()),
    /** Accounts of MBM the bank no longer reports. */
    missingAccounts: z.array(Id),
    /** PSD2: accounts left out because the approval that reaches them has ended; the others are fetched. */
    consentEndedAccounts: z.array(Id),
    /** The run fetches only standing orders and scheduled transfers. */
    ordersOnly: z.boolean(),
    /** Set when bookings arrived but the orders could not be fetched; the run still counts as done. */
    ordersMessage: z.string().nullable(),
    /** Bookings left out because they are not in euro. */
    foreignCurrency: z.number().int(),
    /** Bookings the connector could not read; they are missing from the accounts. */
    unreadable: z.number().int(),
    /** Accounts of whose bookings only a part came; the next fetch starts at the same day again. */
    incompleteAccounts: z.array(Id),
    /** Accounts in another currency than euro, taken over by an earlier version; they are not fetched. */
    foreignAccounts: z.array(Id),
    /** Accounts that had a balance of the bank before but got none from this run; their balance stays the older one. */
    noBalanceAccounts: z.array(Id),
    /** Error code ("pin_required", "pin_wrong", "consent_expired", "bank_error", …) and text, if the run failed. */
    error: z.string().nullable(),
    message: z.string().nullable(),
    startedAt: Timestamp,
    finishedAt: Timestamp.nullable(),
}).meta({ id: "SyncRun" });
export type SyncRun = z.infer<typeof SyncRun>;

export const SyncRunParam = z.object({ id: z.string().uuid() });
