// The server API as one list of routes. The server registers its handlers against it, the web
// client calls through it, and `npm run contracts` writes it as contracts/server-api.yaml for the
// macOS client. A route that is not listed here does not exist.

import { z } from "zod";
import type { AccessLevel } from "./access.js";
import { IdParam, Ok } from "./schemas/common.js";
import * as S from "./schemas/system.js";
import * as P from "./schemas/profile.js";
import * as B from "./schemas/banking.js";
import * as K from "./schemas/bankaccess.js";
import * as O from "./schemas/orders.js";
import * as T from "./schemas/transfers.js";
import * as F from "./schemas/funding.js";
import { Rule, RuleCounts } from "./ruleDocument.js";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * none:     reachable in every state
 * unlocked: needs the open database, no sign-in (confirming a new TOTP secret, pairing an app)
 * user:     needs a signed-in user whose session is not locked after inactivity
 * session:  needs a signed-in user, also while the session is locked after inactivity
 */
export type Access = "none" | "unlocked" | "user" | "session";

/**
 * What a signed-in user needs for a route, on top of `access`. The server checks it before the
 * handler runs; there is no route without it.
 * own:     only touches what belongs to the user (profile, own bank login)
 * any:     every signed-in user; holds no data of accounts
 * admin:   administrators only
 * account: this level on the account of the record named in the path (`of`)
 * scoped:  lists, figures and actions on several records: the handler filters by the user's accounts
 * null:    only routes that need no sign-in
 */
export type Right = "own" | "any" | "admin" | "scoped" | { account: AccessLevel; of: "account" | "transaction" | "import" | "funding" | "transfer" | "order" };

export interface RouteDef {
    method: Method;
    path: string;
    summary: string;
    tag: string;
    access: Access;
    right: Right | null;
    params?: z.ZodType;
    query?: z.ZodType;
    body?: z.ZodType;
    response: z.ZodType;
}

const r = <T extends RouteDef>(def: T): T => def;

const List = <T extends z.ZodType>(item: T) => z.array(item);

export const routes = {
    // ---------- System ----------
    status: r({ method: "GET", path: "/api/status", summary: "State of the server", tag: "System", access: "none", right: null, response: S.StatusResponse }),
    setup: r({ method: "POST", path: "/api/setup", summary: "Set up encryption with the first user; their password opens the database", tag: "System", access: "none", right: null, body: S.SetupRequest, response: S.SetupResponse }),
    recover: r({ method: "POST", path: "/api/recover", summary: "Open the database with the recovery key and set a new password for a user; with `resetTotp` also start a new second factor", tag: "System", access: "none", right: null, body: S.RecoverRequest, response: S.RecoverResponse }),
    recoverTotp: r({ method: "POST", path: "/api/recover/totp", summary: "Phone lost: start a new second factor with password and recovery key, confirmed with `confirmTotp`. The bank logins stay", tag: "System", access: "none", right: null, body: S.RecoverTotpRequest, response: S.TotpSetup }),
    lock: r({ method: "POST", path: "/api/lock", summary: "Lock the database until a user enters their password", tag: "System", access: "user", right: "any", response: Ok }),
    newRecoveryKey: r({ method: "POST", path: "/api/system/recovery-key", summary: "Replace the recovery key of the installation; confirmed with the signed-in user's password and TOTP code, or a passkey", tag: "System", access: "user", right: "admin", body: S.NewRecoveryKeyRequest, response: S.RecoveryKeyResponse }),
    connection: r({ method: "GET", path: "/api/system/connection", summary: "How the server sees this connection: address and whether password and TOTP are allowed from it (passwordNetworks)", tag: "System", access: "user", right: "any", response: S.Connection }),
    backups: r({ method: "GET", path: "/api/system/backups", summary: "The backups of key store and database below <dataDir>/backups/, and how often they are made", tag: "System", access: "user", right: "admin", response: S.BackupsResponse }),
    createBackup: r({ method: "POST", path: "/api/system/backups", summary: "Back up key store and database now, encrypted, into <dataDir>/backups/; the oldest beyond backupKeep go. Nothing is sent to the client", tag: "System", access: "user", right: "admin", response: S.BackupsResponse }),
    versions: r({ method: "GET", path: "/api/system/versions", summary: "Versions of server, web client, connectors, runtime and database schema", tag: "System", access: "user", right: "any", response: S.VersionsResponse }),
    activity: r({ method: "GET", path: "/api/activity", summary: "Activity log, newest first; with kind and ref only the entries that name that record", tag: "System", access: "user", right: "scoped", query: S.ActivityQuery, response: List(S.ActivityEntry) }),
    activityRefs: r({ method: "GET", path: "/api/activity/:id/refs", summary: "All records an entry of the activity log names, with their changes", tag: "System", access: "user", right: "scoped", params: IdParam, response: List(S.ActivityRef) }),
    activitySettings: r({ method: "GET", path: "/api/activity/settings", summary: "How long the activity log keeps its entries", tag: "System", access: "user", right: "admin", response: S.ActivitySettings }),
    setActivitySettings: r({ method: "PUT", path: "/api/activity/settings", summary: "Change how long the activity log keeps its entries; confirmed with the password or a passkey. Older entries go at once", tag: "System", access: "user", right: "admin", body: S.SetActivitySettingsRequest, response: S.ActivitySettings }),
    activityRetentionPreview: r({ method: "GET", path: "/api/activity/retention-preview", summary: "How many entries a retention would remove now", tag: "System", access: "user", right: "admin", query: S.ActivityRetentionQuery, response: S.ActivityRetentionPreview }),

    // ---------- Sign-in ----------
    login: r({ method: "POST", path: "/api/auth/login", summary: "Sign in with name, password and TOTP code. Also opens a locked database and a locked session; a session of the same user needs no code", tag: "Auth", access: "none", right: null, body: S.LoginRequest, response: S.LoginResponse }),
    passkeyLoginOptions: r({ method: "POST", path: "/api/auth/passkey/options", summary: "Challenge and PRF input for signing in or unlocking with a passkey", tag: "Auth", access: "none", right: null, response: S.PasskeyLoginOptions }),
    passkeyLogin: r({ method: "POST", path: "/api/auth/passkey/login", summary: "Sign in with a passkey (its PRF output opens a locked database); also unlocks a locked session. No TOTP code", tag: "Auth", access: "none", right: null, body: S.PasskeyLoginRequest, response: S.LoginResponse }),
    passkeyChallenge: r({ method: "POST", path: "/api/auth/passkey/challenge", summary: "Challenge for confirming a step with one of the own passkeys", tag: "Auth", access: "user", right: "own", response: S.PasskeyChallenge }),
    confirmTotp: r({ method: "POST", path: "/api/auth/totp", summary: "Confirm a new TOTP secret and sign in", tag: "Auth", access: "unlocked", right: null, body: S.TotpConfirmRequest, response: S.LoginResponse }),
    pair: r({ method: "POST", path: "/api/auth/pair", summary: "Exchange a pairing code for a device token", tag: "Auth", access: "unlocked", right: null, body: S.PairRequest, response: S.PairResponse }),
    logout: r({ method: "POST", path: "/api/auth/logout", summary: "Sign out this device", tag: "Auth", access: "session", right: "own", response: Ok }),
    me: r({ method: "GET", path: "/api/auth/me", summary: "The signed-in user and whether the session is locked", tag: "Auth", access: "session", right: "own", response: S.Me }),
    lockSession: r({ method: "POST", path: "/api/auth/session/lock", summary: "Lock this session (no input for the configured time)", tag: "Auth", access: "session", right: "own", response: Ok }),
    changePassword: r({ method: "POST", path: "/api/auth/password", summary: "Change the own password; confirmed with the current password and TOTP code. The bank logins stay", tag: "Auth", access: "user", right: "own", body: S.ChangePasswordRequest, response: Ok }),
    startTotpChange: r({ method: "POST", path: "/api/auth/totp/change", summary: "Start replacing the own second factor; confirmed with the password and the TOTP code or recovery key, or a passkey", tag: "Auth", access: "user", right: "own", body: S.StartTotpChangeRequest, response: S.TotpSetup }),
    confirmTotpChange: r({ method: "POST", path: "/api/auth/totp/change/confirm", summary: "Confirm the new second factor: it replaces the old one, other sessions end, this one stays", tag: "Auth", access: "user", right: "own", body: S.ConfirmTotpChangeRequest, response: Ok }),

    // ---------- Users and devices ----------
    listUsers: r({ method: "GET", path: "/api/users", summary: "All users", tag: "Users", access: "user", right: "admin", response: List(S.User) }),
    createUser: r({ method: "POST", path: "/api/users", summary: "Add a user; TOTP is set up at the first sign-in. Confirmed with the signed-in user's TOTP code or a passkey", tag: "Users", access: "user", right: "admin", body: S.CreateUserRequest, response: S.User }),
    deleteUser: r({ method: "DELETE", path: "/api/users/:id", summary: "Remove a user and sign out all their devices; confirmed with the signed-in user's TOTP code or a passkey. Their passkeys go", tag: "Users", access: "user", right: "admin", params: IdParam, body: S.ConfirmCodeRequest, response: Ok }),
    setUserPassword: r({ method: "POST", path: "/api/users/:id/password", summary: "Reset another user's password; their bank logins need the credentials again. Confirmed with the signed-in user's TOTP code or a passkey. Their passkeys go. Refused for the own user", tag: "Users", access: "user", right: "admin", params: IdParam, body: S.SetPasswordRequest, response: Ok }),
    resetUserTotp: r({ method: "POST", path: "/api/users/:id/reset-totp", summary: "Another user sets up TOTP again at their next sign-in; their passkeys are removed. Confirmed with the signed-in user's password or a passkey. Refused for the own user", tag: "Users", access: "user", right: "admin", params: IdParam, body: S.ConfirmPasswordRequest, response: Ok }),
    listAccess: r({ method: "GET", path: "/api/access", summary: "The levels of all members on all accounts", tag: "Users", access: "user", right: "admin", response: List(S.AccessGrant) }),
    setUserAccess: r({ method: "PUT", path: "/api/users/:id/access", summary: "Set the role of a user and the levels of a member on the accounts; confirmed with the signed-in user's TOTP code or a passkey. Refused for the last administrator and while a transfer of the user runs on an account that goes", tag: "Users", access: "user", right: "admin", params: IdParam, body: S.SetUserAccessRequest, response: Ok }),
    setAccountAccess: r({ method: "PUT", path: "/api/accounts/:id/access", summary: "Set which members may do what with an account; confirmed like setUserAccess", tag: "Users", access: "user", right: "admin", params: IdParam, body: S.SetAccountAccessRequest, response: Ok }),
    listDevices: r({ method: "GET", path: "/api/devices", summary: "Signed-in browsers and device tokens: of all users for an administrator, else the own ones", tag: "Users", access: "user", right: "scoped", response: List(S.Device) }),
    startPairing: r({ method: "POST", path: "/api/pairing", summary: "Start pairing an app: a code for the QR code, for five minutes and one use. The device exists once an app uses it. Confirmed with the signed-in user's TOTP code or a passkey", tag: "Users", access: "user", right: "own", body: S.StartPairingRequest, response: S.StartPairingResponse }),
    revokeDevice: r({ method: "DELETE", path: "/api/devices/:id", summary: "Sign out a device", tag: "Users", access: "user", right: "scoped", params: IdParam, response: Ok }),

    // ---------- Profile ----------
    listPasskeys: r({ method: "GET", path: "/api/profile/passkeys", summary: "The signed-in user's passkeys", tag: "Profile", access: "user", right: "own", response: List(S.Passkey) }),
    passkeyRegisterOptions: r({ method: "POST", path: "/api/profile/passkeys/options", summary: "Options for adding a passkey; confirmed with password and TOTP code", tag: "Profile", access: "user", right: "own", body: S.PasskeyRegisterOptionsRequest, response: S.PasskeyRegisterOptions }),
    addPasskey: r({ method: "POST", path: "/api/profile/passkeys", summary: "Add a passkey: the registration and a sign-in with it, which brings the PRF output", tag: "Profile", access: "user", right: "own", body: S.AddPasskeyRequest, response: S.Passkey }),
    renamePasskey: r({ method: "PATCH", path: "/api/profile/passkeys/:id", summary: "Rename an own passkey", tag: "Profile", access: "user", right: "own", params: IdParam, body: S.RenamePasskeyRequest, response: S.Passkey }),
    deletePasskey: r({ method: "DELETE", path: "/api/profile/passkeys/:id", summary: "Remove an own passkey: it opens nothing any more", tag: "Profile", access: "user", right: "own", params: IdParam, response: Ok }),
    profile: r({ method: "GET", path: "/api/profile", summary: "Settings and overview cards of the signed-in user", tag: "Profile", access: "user", right: "own", query: P.ClientQuery, response: P.Profile }),
    clientSettings: r({ method: "GET", path: "/api/profile/settings", summary: "Settings of the signed-in user for one device class", tag: "Profile", access: "user", right: "own", query: P.ClientQuery, response: P.SettingsSchema }),
    setSetting: r({ method: "PUT", path: "/api/profile/settings/:key", summary: "Change one setting", tag: "Profile", access: "user", right: "own", params: P.SettingParams, query: P.ClientQuery, body: P.SetSettingRequest, response: Ok }),
    createCard: r({ method: "POST", path: "/api/profile/cards", summary: "Add a card to the overview", tag: "Profile", access: "user", right: "own", body: P.CreateCardRequest, response: P.Card }),
    updateCard: r({ method: "PATCH", path: "/api/profile/cards/:id", summary: "Change a card", tag: "Profile", access: "user", right: "own", params: IdParam, body: P.UpdateCardRequest, response: P.Card }),
    deleteCard: r({ method: "DELETE", path: "/api/profile/cards/:id", summary: "Remove a card", tag: "Profile", access: "user", right: "own", params: IdParam, response: Ok }),
    orderCards: r({ method: "PUT", path: "/api/profile/cards/order", summary: "Reorder the cards", tag: "Profile", access: "user", right: "own", body: P.OrderCardsRequest, response: Ok }),
    resetCards: r({ method: "POST", path: "/api/profile/cards/reset", summary: "Restore the default overview", tag: "Profile", access: "user", right: "own", response: List(P.Card) }),

    // ---------- Account groups and accounts ----------
    listGroups: r({ method: "GET", path: "/api/account-groups", summary: "Account groups of the signed-in user", tag: "Accounts", access: "user", right: "own", response: List(B.AccountGroup) }),
    createGroup: r({ method: "POST", path: "/api/account-groups", summary: "Add an own group", tag: "Accounts", access: "user", right: "own", body: B.CreateGroupRequest, response: B.AccountGroup }),
    updateGroup: r({ method: "PATCH", path: "/api/account-groups/:id", summary: "Rename an own group, change symbol, colour or information", tag: "Accounts", access: "user", right: "own", params: IdParam, body: B.UpdateGroupRequest, response: B.AccountGroup }),
    deleteGroup: r({ method: "DELETE", path: "/api/account-groups/:id", summary: "Dissolve an own group; its content moves up", tag: "Accounts", access: "user", right: "own", params: IdParam, response: Ok }),
    reconciliation: r({ method: "GET", path: "/api/accounts/:id/reconciliation", summary: "The bank's balance against the bookings of an account: sections between two days with a balance, what is left over and its status", tag: "Accounts", access: "user", right: { account: "read", of: "account" }, params: IdParam, response: B.Reconciliation }),
    moveTreeNode: r({ method: "POST", path: "/api/account-tree/move", summary: "Move a group or an account in the own tree", tag: "Accounts", access: "user", right: "own", body: B.MoveTreeNodeRequest, response: Ok }),
    listAccounts: r({ method: "GET", path: "/api/accounts", summary: "Accounts with balance", tag: "Accounts", access: "user", right: "scoped", response: List(B.Account) }),
    createOfflineAccount: r({ method: "POST", path: "/api/accounts", summary: "Add an offline account", tag: "Accounts", access: "user", right: "scoped", body: B.CreateOfflineAccountRequest, response: B.Account }),
    updateAccount: r({ method: "PATCH", path: "/api/accounts/:id", summary: "Change what all share of an account, apart from its name", tag: "Accounts", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: B.UpdateAccountRequest, response: B.Account }),
    setAccountView: r({ method: "PATCH", path: "/api/accounts/:id/view", summary: "Own name, symbol and colour of an account and whether it is hidden, for the signed-in user only", tag: "Accounts", access: "user", right: { account: "read", of: "account" }, params: IdParam, body: B.AccountViewRequest, response: B.Account }),
    deleteAccount: r({ method: "DELETE", path: "/api/accounts/:id", summary: "Remove an offline account with its bookings; confirmed with the signed-in user's password or a passkey", tag: "Accounts", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: S.ConfirmPasswordRequest, response: Ok }),
    closeAccount: r({ method: "POST", path: "/api/accounts/:id/close", summary: "Close an account: it keeps its bookings, but is not fetched and has no balance; its stored orders go", tag: "Accounts", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: B.CloseAccountRequest, response: B.Account }),
    reopenAccount: r({ method: "POST", path: "/api/accounts/:id/reopen", summary: "Open a closed account again", tag: "Accounts", access: "user", right: { account: "manage", of: "account" }, params: IdParam, response: B.Account }),
    paypalTemplates: r({ method: "GET", path: "/api/accounts/:id/paypal-templates", summary: "Rule drafts for a PayPal account: its direct debits, its card payments and its payouts; 404 for any other account", tag: "Accounts", access: "user", right: "admin", params: IdParam, response: B.PaypalTemplates }),
    reconcile: r({ method: "POST", path: "/api/accounts/:id/reconcile", summary: "Book the difference to a counted balance", tag: "Accounts", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: B.ReconcileRequest, response: B.ReconcileResponse }),

    // ---------- Transactions ----------
    listTransactions: r({ method: "GET", path: "/api/transactions", summary: "Bookings matching the filters, newest first", tag: "Transactions", access: "user", right: "scoped", query: B.TransactionQuery, response: B.TransactionList }),
    createTransaction: r({ method: "POST", path: "/api/accounts/:id/transactions", summary: "Book by hand; on an account with a bank balance only the history before it changes", tag: "Transactions", access: "user", right: { account: "edit", of: "account" }, params: IdParam, body: B.ManualTransactionRequest, response: B.Transaction }),
    getTransaction: r({ method: "GET", path: "/api/transactions/:id", summary: "One booking as the lists show it, also a deleted one; unread for the signed-in user", tag: "Transactions", access: "user", right: { account: "read", of: "transaction" }, params: IdParam, response: B.Transaction }),
    updateTransaction: r({ method: "PATCH", path: "/api/transactions/:id", summary: "Change a booking; of one from the bank, an import or added by MBM only amount and booking date", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: B.UpdateTransactionRequest, response: B.Transaction }),
    deleteTransaction: r({ method: "DELETE", path: "/api/transactions/:id", summary: "Delete a booking: one entered by hand for good, others kept as deleted so that no fetch brings them back", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, response: Ok }),
    purgeTransaction: r({ method: "DELETE", path: "/api/transactions/:id/purge", summary: "Delete a deleted booking from an import for good; a new import or fetch may bring it back", tag: "Transactions", access: "user", right: { account: "manage", of: "transaction" }, params: IdParam, response: Ok }),
    transactionTechnical: r({ method: "GET", path: "/api/transactions/:id/technical", summary: "Everything stored about a booking, as it is (column names, raw), for the booking details", tag: "Transactions", access: "user", right: { account: "read", of: "transaction" }, params: IdParam, response: B.TxTechnical }),
    restoreTransaction: r({ method: "POST", path: "/api/transactions/:id/restore", summary: "Bring back a deleted booking", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, response: B.Transaction }),
    assignCategory: r({ method: "PUT", path: "/api/transactions/category", summary: "Assign a category to bookings", tag: "Transactions", access: "user", right: "scoped", body: B.AssignCategoryRequest, response: B.AssignCategoryResponse }),
    unreadCounts: r({ method: "GET", path: "/api/transactions/unread", summary: "Number of new bookings of the signed-in user per account", tag: "Transactions", access: "user", right: "scoped", response: B.UnreadCounts }),
    markRead: r({ method: "POST", path: "/api/transactions/read", summary: "Mark bookings as read or as new again, for the signed-in user", tag: "Transactions", access: "user", right: "scoped", body: B.MarkReadRequest, response: B.MarkReadResponse }),
    setTransactionEdit: r({ method: "PUT", path: "/api/transactions/:id/edits/:field", summary: "Show an own text instead of the bank's; null shows the bank's value on purpose", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: B.TxEditParams, body: B.SetTransactionEditRequest, response: B.Transaction }),
    clearTransactionEdit: r({ method: "DELETE", path: "/api/transactions/:id/edits/:field", summary: "Take back the own decision for a field; rules may fill it at their next run", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: B.TxEditParams, response: B.Transaction }),
    createCounterBooking: r({ method: "POST", path: "/api/transactions/:id/counter", summary: "Book the opposite amount in an account that accepts counter bookings (always offline accounts)", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: B.CounterBookingRequest, response: B.Transaction }),
    rulePath: r({ method: "GET", path: "/api/transactions/:id/rule-path", summary: "The way of a booking through the rules of today: which hit, what each gives and what was decided before", tag: "Transactions", access: "user", right: "admin", params: IdParam, response: B.RulePath }),
    counterCandidates: r({ method: "GET", path: "/api/transactions/:id/counter/candidates", summary: "Bookings this one can be linked to, on any account including its own, best match first (at most 50)", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, query: B.CounterCandidatesQuery, response: List(B.Transaction) }),
    linkCounterBooking: r({ method: "POST", path: "/api/transactions/:id/counter/link", summary: "Link a booking to an existing one with the opposite amount, on another account or the same", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: B.LinkCounterRequest, response: B.Transaction }),
    releasePaid: r({ method: "DELETE", path: "/api/transactions/:id/paid", summary: "Take the payment away from the counter booking that paid it, from either side; the search never gives it one again", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, response: Ok }),
    deleteCounterBooking: r({ method: "DELETE", path: "/api/transactions/:id/counter", summary: "Separate a booking from its counter booking, or delete the counter booking", tag: "Transactions", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, query: B.DeleteCounterQuery, response: Ok }),

    // ---------- Origin of payments ----------
    fundingSummary: r({ method: "GET", path: "/api/funding", summary: "Accounts with decisions of the matcher: new, changed, open, stale ones and credits without a repayment", tag: "Funding", access: "user", right: "scoped", response: F.FundingSummary }),
    funding: r({ method: "GET", path: "/api/accounts/:id/funding", summary: "What the matcher decided for an account, with why, and the repayments without a purchase", tag: "Funding", access: "user", right: { account: "read", of: "account" }, params: IdParam, response: F.FundingOverview }),
    confirmFunding: r({ method: "POST", path: "/api/funding/confirm", summary: "Confirm decisions of the matcher: no longer new or changed, for every user; who confirmed and when is kept", tag: "Funding", access: "user", right: "scoped", body: F.FundingConfirmRequest, response: F.FundingConfirmResponse }),
    setFundingSource: r({ method: "POST", path: "/api/transactions/:id/funding/source", summary: "Set where the money of a payment came from; the matcher keeps it and learns from it", tag: "Funding", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: F.FundingSourceRequest, response: Ok }),
    setFundingSources: r({ method: "POST", path: "/api/funding/source", summary: "Set the origin of several payments at once; skips those that cannot have one, with the reason", tag: "Funding", access: "user", right: "scoped", body: F.FundingSourcesRequest, response: F.FundingSourcesResponse }),
    setFundingRepayment: r({ method: "POST", path: "/api/transactions/:id/funding/repayment", summary: "Pair a repayment with a purchase, from either side, or say there is none", tag: "Funding", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: F.FundingRepaymentRequest, response: Ok }),
    setFundingRefund: r({ method: "POST", path: "/api/transactions/:id/funding/refund", summary: "Pair a refund with a payment, or say it has none", tag: "Funding", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, body: F.FundingRefundRequest, response: Ok }),
    fundingCandidates: r({ method: "GET", path: "/api/transactions/:id/funding/candidates", summary: "Bookings to pick from in a correction: payments of a refund, purchases of a repayment, repayments of a purchase", tag: "Funding", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, response: F.FundingCandidates }),
    fundingDebits: r({ method: "GET", path: "/api/transactions/:id/funding/debits", summary: "Counter bookings of debits that may have paid a payment, to pick from for the origin debit", tag: "Funding", access: "user", right: { account: "edit", of: "transaction" }, params: IdParam, response: F.FundingDebits }),
    retryFunding: r({ method: "POST", path: "/api/funding/:id/retry", summary: "Wrongly decided: the matcher looks again without the origin and the repayment of this decision", tag: "Funding", access: "user", right: { account: "edit", of: "funding" }, params: IdParam, response: Ok }),
    fundingSettings: r({ method: "GET", path: "/api/accounts/:id/funding-settings", summary: "Settings of the matcher of an account", tag: "Funding", access: "user", right: { account: "read", of: "account" }, params: IdParam, response: F.FundingSettingsData }),
    updateFundingSettings: r({ method: "PUT", path: "/api/accounts/:id/funding-settings", summary: "Change the settings of the matcher of an account; it runs again", tag: "Funding", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: F.FundingSettingsData, response: F.FundingSettingsData }),
    fundingModel: r({ method: "GET", path: "/api/accounts/:id/funding-model", summary: "What the matcher of an account learnt: start knowledge and learnt distributions, corrections", tag: "Funding", access: "user", right: { account: "read", of: "account" }, params: IdParam, response: F.FundingModelView }),
    resetFundingModel: r({ method: "POST", path: "/api/accounts/:id/funding-model/reset", summary: "Take every decision so far out of learning; the bookings stay", tag: "Funding", access: "user", right: { account: "manage", of: "account" }, params: IdParam, response: Ok }),
    counterLinkSummary: r({ method: "GET", path: "/api/counter-links/summary", summary: "Number of linked pairs of each kind", tag: "Transactions", access: "user", right: "admin", response: B.CounterLinkSummary }),
    previewCounterLinks: r({ method: "GET", path: "/api/counter-links/preview", summary: "Pairs among the stored bookings that can be linked; writes nothing", tag: "Transactions", access: "user", right: "admin", query: B.CounterLinkQuery, response: B.CounterLinkPreview }),
    applyCounterLinks: r({ method: "POST", path: "/api/counter-links/apply", summary: "Link the chosen pairs of a checked preview", tag: "Transactions", access: "user", right: "admin", body: B.ApplyCounterLinksRequest, response: B.ApplyCounterLinksResponse }),
    mandates: r({ method: "GET", path: "/api/mandates", summary: "SEPA mandates of the stored bookings with their account, most used first; for suggestions after mandat:", tag: "Transactions", access: "user", right: "scoped", response: List(B.Mandate) }),
    payees: r({ method: "GET", path: "/api/payees", summary: "Counterparties used before, most used first", tag: "Transactions", access: "user", right: "scoped", query: B.PayeeQuery, response: List(B.Payee) }),
    series: r({ method: "GET", path: "/api/stats/series", summary: "Daily balance", tag: "Transactions", access: "user", right: "scoped", query: B.SeriesQuery, response: B.SeriesResponse }),
    forecast: r({ method: "GET", path: "/api/stats/forecast", summary: "Expected balance of the next 30 days", tag: "Transactions", access: "user", right: "scoped", query: B.ForecastQuery, response: B.ForecastResponse }),
    flows: r({ method: "GET", path: "/api/stats/flows", summary: "Daily income and expenses without own transfers, optionally filtered like the list", tag: "Transactions", access: "user", right: "scoped", query: B.FlowsQuery, response: B.FlowsResponse }),
    cashflow: r({ method: "GET", path: "/api/stats/cashflow", summary: "Income and expenses without own transfers", tag: "Transactions", access: "user", right: "scoped", query: B.StatsQuery, response: B.CashflowResponse }),
    categorySums: r({ method: "GET", path: "/api/stats/categories", summary: "Sums per category", tag: "Transactions", access: "user", right: "scoped", query: B.StatsQuery, response: B.CategorySumsResponse }),

    // ---------- Categories and rules ----------
    listCategories: r({ method: "GET", path: "/api/categories", summary: "Category tree", tag: "Categories", access: "user", right: "scoped", response: B.CategoryList }),
    createCategory: r({ method: "POST", path: "/api/categories", summary: "Add a category", tag: "Categories", access: "user", right: "admin", body: B.CreateCategoryRequest, response: B.Category }),
    updateCategory: r({ method: "PATCH", path: "/api/categories/:id", summary: "Change a category", tag: "Categories", access: "user", right: "admin", params: IdParam, body: B.UpdateCategoryRequest, response: B.Category }),
    deleteCategory: r({ method: "DELETE", path: "/api/categories/:id", summary: "Delete a category; its bookings move to `moveTo` or lose their category", tag: "Categories", access: "user", right: "admin", params: IdParam, query: B.DeleteCategoryQuery, response: Ok }),
    moveCategory: r({ method: "POST", path: "/api/categories/move", summary: "Move a category in the tree", tag: "Categories", access: "user", right: "admin", body: B.MoveCategoryRequest, response: Ok }),
    moveUncategorized: r({ method: "POST", path: "/api/categories/uncategorized/move", summary: "Move \"Ohne Kategorie\" in the tree", tag: "Categories", access: "user", right: "admin", body: B.MoveUncategorizedRequest, response: Ok }),
    listRules: r({ method: "GET", path: "/api/rules", summary: "Rules in the order they are tried, topic by topic", tag: "Categories", access: "user", right: "admin", response: List(Rule) }),
    ruleCounts: r({ method: "GET", path: "/api/rules/counts", summary: "What each rule hits today; reads every booking, so ask only where it shows", tag: "Categories", access: "user", right: "admin", response: List(RuleCounts) }),
    createRule: r({ method: "POST", path: "/api/rules", summary: "Add a rule", tag: "Categories", access: "user", right: "admin", body: B.CreateRuleRequest, response: Rule }),
    updateRule: r({ method: "PATCH", path: "/api/rules/:id", summary: "Change a rule", tag: "Categories", access: "user", right: "admin", params: IdParam, body: B.UpdateRuleRequest, response: Rule }),
    deleteRule: r({ method: "DELETE", path: "/api/rules/:id", summary: "Delete a rule", tag: "Categories", access: "user", right: "admin", params: IdParam, response: Ok }),
    restoreRules: r({ method: "POST", path: "/api/rules/restore", summary: "Make deleted rules MBM comes with anew", tag: "Categories", access: "user", right: "admin", response: B.RestoreRulesResponse }),
    orderRules: r({ method: "PUT", path: "/api/rules/order", summary: "Reorder the rules of a topic, or move rules into it", tag: "Categories", access: "user", right: "admin", body: B.OrderRulesRequest, response: Ok }),
    listRuleTopics: r({ method: "GET", path: "/api/rule-topics", summary: "Topics of the rules in the order they run", tag: "Categories", access: "user", right: "admin", response: List(B.RuleTopic) }),
    createRuleTopic: r({ method: "POST", path: "/api/rule-topics", summary: "Add a topic after all others", tag: "Categories", access: "user", right: "admin", body: B.CreateRuleTopicRequest, response: B.RuleTopic }),
    updateRuleTopic: r({ method: "PATCH", path: "/api/rule-topics/:id", summary: "Rename a topic, change its mode, switch it on or off", tag: "Categories", access: "user", right: "admin", params: IdParam, body: B.UpdateRuleTopicRequest, response: B.RuleTopic }),
    deleteRuleTopic: r({ method: "DELETE", path: "/api/rule-topics/:id", summary: "Delete a topic; its rules move to another one", tag: "Categories", access: "user", right: "admin", params: IdParam, query: B.DeleteRuleTopicQuery, response: Ok }),
    orderRuleTopics: r({ method: "PUT", path: "/api/rule-topics/order", summary: "Reorder the topics", tag: "Categories", access: "user", right: "admin", body: B.OrderRuleTopicsRequest, response: Ok }),
    testRule: r({ method: "POST", path: "/api/rules/test", summary: "Try a rule draft on the stored bookings; writes nothing", tag: "Categories", access: "user", right: "admin", body: B.TestRuleRequest, response: B.RuleTestResult }),
    previewRules: r({ method: "GET", path: "/api/rules/preview", summary: "Every change a rule run would make; writes nothing", tag: "Categories", access: "user", right: "admin", query: B.RulePreviewQuery, response: B.RulePreview }),
    applyRules: r({ method: "POST", path: "/api/rules/apply", summary: "Write the chosen changes of a checked rule run", tag: "Categories", access: "user", right: "admin", body: B.ApplyRulesRequest, response: B.ApplyRulesResponse }),

    // ---------- CSV import ----------
    importPreview: r({ method: "POST", path: "/api/accounts/:id/import/preview", summary: "Read a CSV file and show what would be imported", tag: "Import", access: "user", right: { account: "edit", of: "account" }, params: IdParam, body: B.ImportRequest, response: B.ImportPreview }),
    importCommit: r({ method: "POST", path: "/api/accounts/:id/import", summary: "Import a CSV file; duplicates are skipped", tag: "Import", access: "user", right: { account: "edit", of: "account" }, params: IdParam, body: B.ImportRequest, response: B.ImportResult }),
    listImports: r({ method: "GET", path: "/api/imports", summary: "Past imports", tag: "Import", access: "user", right: "scoped", response: List(B.ImportRecord) }),
    undoImport: r({ method: "DELETE", path: "/api/imports/:id", summary: "Delete an import: its remaining bookings and the record", tag: "Import", access: "user", right: { account: "edit", of: "import" }, params: IdParam, response: Ok }),
    listImportFormats: r({ method: "GET", path: "/api/import-formats", summary: "Import formats: those of the app and own ones", tag: "Import", access: "user", right: "any", response: List(B.ImportFormat) }),
    detectImportFormat: r({ method: "POST", path: "/api/import-formats/detect", summary: "Choose the format for a CSV file by its header", tag: "Import", access: "user", right: "any", body: B.DetectImportFormatRequest, response: B.DetectedImportFormat }),
    createImportFormat: r({ method: "POST", path: "/api/import-formats", summary: "Save an own import format", tag: "Import", access: "user", right: "admin", body: B.CreateImportFormatRequest, response: B.ImportFormat }),
    updateImportFormat: r({ method: "PATCH", path: "/api/import-formats/:id", summary: "Change an own import format", tag: "Import", access: "user", right: "admin", params: IdParam, body: B.UpdateImportFormatRequest, response: B.ImportFormat }),
    deleteImportFormat: r({ method: "DELETE", path: "/api/import-formats/:id", summary: "Delete an own import format", tag: "Import", access: "user", right: "admin", params: IdParam, response: Ok }),
    // ---------- Bank accesses ----------
    searchBanks: r({ method: "GET", path: "/api/banks", summary: "Search the bank directory of the Bundesbank by bank code, BIC or name", tag: "Banks", access: "user", right: "any", query: K.BankSearchQuery, response: List(K.BankDirectoryEntry) }),
    bankDirectory: r({ method: "GET", path: "/api/bank-directory", summary: "State of the bank directory and of its daily update from bundesbank.de", tag: "Banks", access: "user", right: "any", response: K.BankDirectoryStatus }),
    checkBankDirectory: r({ method: "POST", path: "/api/bank-directory/check", summary: "Check bundesbank.de for a new bank directory now", tag: "Banks", access: "user", right: "any", response: K.BankDirectoryStatus }),
    connectorStatus: r({ method: "GET", path: "/api/connectors", summary: "Configured connectors and whether they answer", tag: "Banks", access: "user", right: "any", response: List(K.ConnectorStatus) }),
    listConnections: r({ method: "GET", path: "/api/bank-connections", summary: "Bank accesses with the own login and the other users' logins", tag: "Banks", access: "user", right: "scoped", response: List(K.BankConnection) }),
    createConnection: r({ method: "POST", path: "/api/bank-connections", summary: "Add a bank access (checks the FinTS address); an existing one for the same bank is returned, unless `additional` asks for a further one", tag: "Banks", access: "user", right: "scoped", body: K.CreateConnectionRequest, response: K.BankConnection }),
    renameConnection: r({ method: "PATCH", path: "/api/bank-connections/:id", summary: "Rename a bank access", tag: "Banks", access: "user", right: "admin", params: IdParam, body: K.RenameConnectionRequest, response: K.BankConnection }),
    deleteConnection: r({ method: "DELETE", path: "/api/bank-connections/:id", summary: "Remove a bank access with all logins; its accounts are kept as offline accounts or deleted. Confirmed with the signed-in user's password or a passkey", tag: "Banks", access: "user", right: "admin", params: IdParam, query: K.DeleteConnectionQuery, body: S.ConfirmPasswordRequest, response: Ok }),
    setLogin: r({ method: "PUT", path: "/api/bank-connections/:id/login", summary: "Set the own login (login name, PIN) and fetch the TAN methods it may use", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.SetLoginRequest, response: K.SetLoginResponse }),
    changePin: r({ method: "PATCH", path: "/api/bank-connections/:id/login", summary: "Change the stored PIN of the own login or whether it is stored", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.ChangePinRequest, response: K.BankLogin }),
    deleteLogin: r({ method: "DELETE", path: "/api/bank-connections/:id/login", summary: "Remove the own login; accounts stay", tag: "Banks", access: "user", right: "own", params: IdParam, response: Ok }),
    chooseTanMethod: r({ method: "PUT", path: "/api/bank-connections/:id/login/tan-method", summary: "Choose the TAN method (and medium) of the own login", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.ChooseTanMethodRequest, response: K.BankLogin }),
    setLoginFetchAll: r({ method: "PUT", path: "/api/bank-connections/:id/login/fetch-all", summary: "Whether a fetch without a target (\"Alle abrufen\") takes the own login along", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.SetLoginFetchAllRequest, response: K.BankLogin }),
    tanMedia: r({ method: "POST", path: "/api/bank-connections/:id/login/tan-media", summary: "Fetch the active TAN media of the own login", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.PinBody, response: K.bankOutcome(K.TanMediaResult) }),
    lastOfferedAccounts: r({ method: "GET", path: "/api/bank-connections/:id/login/accounts", summary: "The account list the own login last fetched, with the current state of each account; null before the first fetch. Does not ask the bank", tag: "Banks", access: "user", right: "scoped", params: IdParam, response: K.OfferedAccounts.nullable() }),
    offeredAccounts: r({ method: "POST", path: "/api/bank-connections/:id/login/accounts", summary: "Fetch the accounts the own login reaches (approval may be needed)", tag: "Banks", access: "user", right: "scoped", params: IdParam, body: K.PinBody, response: K.bankOutcome(K.OfferedAccounts) }),
    importAccounts: r({ method: "POST", path: "/api/bank-connections/:id/accounts", summary: "Take over accounts of the last account list into MBM, or link known ones to the own login", tag: "Banks", access: "user", right: "scoped", params: IdParam, body: K.ImportAccountsRequest, response: K.ImportAccountsResponse }),
    detachAccount: r({ method: "POST", path: "/api/accounts/:id/detach", summary: "Detach a bank account from its bank access: keep it as an offline account or delete it; the bank's account is ignored from then on", tag: "Banks", access: "user", right: { account: "manage", of: "account" }, params: IdParam, body: K.DetachAccountRequest, response: Ok }),
    bankOperation: r({ method: "GET", path: "/api/bank-operations/:id", summary: "State of a bank operation waiting for an approval", tag: "Banks", access: "user", right: "own", params: K.BankOperationParam, response: K.bankOutcome(z.unknown()) }),
    bankOperationTan: r({ method: "POST", path: "/api/bank-operations/:id/tan", summary: "Hand in the TAN of a bank operation", tag: "Banks", access: "user", right: "own", params: K.BankOperationParam, body: K.BankTanRequest, response: K.bankOutcome(z.unknown()) }),
    startSync: r({ method: "POST", path: "/api/sync", summary: "Fetch balances and bookings from the banks: one account, one access, one account group or all; runs in the background", tag: "Banks", access: "user", right: "scoped", body: K.SyncRequest, response: List(K.SyncRun) }),
    listSync: r({ method: "GET", path: "/api/sync", summary: "Fetch runs of the signed-in user (running and recent)", tag: "Banks", access: "user", right: "own", response: List(K.SyncRun) }),
    syncTan: r({ method: "POST", path: "/api/sync/:id/tan", summary: "Hand in the TAN a fetch run waits for", tag: "Banks", access: "user", right: "own", params: K.SyncRunParam, body: K.BankTanRequest, response: K.SyncRun }),
    cancelSync: r({ method: "DELETE", path: "/api/sync/:id", summary: "Cancel a fetch run", tag: "Banks", access: "user", right: "own", params: K.SyncRunParam, response: Ok }),
    listOrders: r({ method: "GET", path: "/api/orders", summary: "Standing orders and scheduled transfers as last fetched from the banks", tag: "Banks", access: "user", right: "scoped", query: O.OrdersQuery, response: O.OrdersResponse }),
    upcomingOrders: r({ method: "GET", path: "/api/orders/upcoming", summary: "The single runs of orders in the coming days, by date", tag: "Banks", access: "user", right: "scoped", query: O.UpcomingQuery, response: O.UpcomingResponse }),
    fetchOrders: r({ method: "POST", path: "/api/orders/fetch", summary: "Fetch only the orders from the banks: one account, one access, one account group or all; runs in the background like a fetch run", tag: "Banks", access: "user", right: "scoped", body: K.SyncRequest, response: List(K.SyncRun) }),
    psd2Banks: r({ method: "POST", path: "/api/psd2/banks", summary: "PSD2: banks of a country that Enable Banking offers; the credentials are checked on the way and not stored", tag: "Banks", access: "user", right: "own", body: K.Psd2BankSearchRequest, response: K.Psd2BankSearchResponse }),
    createPsd2Connection: r({ method: "POST", path: "/api/psd2/connections", summary: "PSD2: add a bank access through Enable Banking; an existing one for the same bank is returned", tag: "Banks", access: "user", right: "scoped", body: K.CreatePsd2ConnectionRequest, response: K.BankConnection }),
    setPsd2Login: r({ method: "PUT", path: "/api/bank-connections/:id/psd2-login", summary: "PSD2: set the own Enable Banking application (typed in or from another own PSD2 login) and check it", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.SetPsd2LoginRequest, response: K.BankLogin }),
    createWebConnection: r({ method: "POST", path: "/api/web/connections", summary: "Web access: add a bank access through its online banking, read only; an existing one for the same site is returned. Refused without its connector", tag: "Banks", access: "user", right: "scoped", body: K.CreateWebConnectionRequest, response: K.BankConnection }),
    setWebLogin: r({ method: "PUT", path: "/api/bank-connections/:id/web-login", summary: "Web access: set the own login (user name, password of the online banking); stored sealed, checked at the first fetch", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.SetWebLoginRequest, response: K.BankLogin }),
    startConsent: r({ method: "POST", path: "/api/bank-connections/:id/consent", summary: "PSD2: start the approval at the bank for the own login; answers with the address to open", tag: "Banks", access: "user", right: "own", params: IdParam, body: K.StartConsentRequest, response: K.StartConsentResponse }),
    completeConsent: r({ method: "POST", path: "/api/psd2/consent", summary: "PSD2: finish an approval of the signed-in user with what the bank's redirect brought back", tag: "Banks", access: "user", right: "scoped", body: K.CompleteConsentRequest, response: K.CompleteConsentResponse }),
    cancelBankOperation: r({ method: "DELETE", path: "/api/bank-operations/:id", summary: "Cancel a bank operation", tag: "Banks", access: "user", right: "own", params: K.BankOperationParam, response: Ok }),

    // ---------- Transfers ----------
    transferAccounts: r({ method: "GET", path: "/api/transfers/accounts", summary: "Accounts the signed-in user can send transfers from (own bank login that allows it)", tag: "Transfers", access: "user", right: "scoped", response: List(T.TransferAccount) }),
    createTransfer: r({ method: "POST", path: "/api/transfers", summary: "Submit a transfer, a scheduled transfer or a standing order with verification of payee; runs in the background. The same request ID gives the same transfer. 403 confirm_required: the password is due again", tag: "Transfers", access: "user", right: "scoped", body: T.CreateTransferRequest, response: T.Transfer }),
    listTransfers: r({ method: "GET", path: "/api/transfers", summary: "History of the transfers of all users from the accounts the signed-in user sees, newest first", tag: "Transfers", access: "user", right: "scoped", query: T.TransfersQuery, response: List(T.Transfer) }),
    getTransfer: r({ method: "GET", path: "/api/transfers/:id", summary: "One transfer with its current state", tag: "Transfers", access: "user", right: { account: "read", of: "transfer" }, params: IdParam, response: T.Transfer }),
    deleteTransfer: r({ method: "DELETE", path: "/api/transfers/:id", summary: "Remove a finished transfer from the history; nothing changes at the bank. 409 transfer_running while it still runs", tag: "Transfers", access: "user", right: { account: "edit", of: "transfer" }, params: IdParam, response: Ok }),
    confirmTransfer: r({ method: "POST", path: "/api/transfers/:id/confirm", summary: "Go on although the payee's name differs or could not be checked; the bank then asks for the approval", tag: "Transfers", access: "user", right: { account: "edit", of: "transfer" }, params: IdParam, response: T.Transfer }),
    transferTan: r({ method: "POST", path: "/api/transfers/:id/tan", summary: "Hand in the TAN a transfer waits for", tag: "Transfers", access: "user", right: { account: "edit", of: "transfer" }, params: IdParam, body: K.BankTanRequest, response: T.Transfer }),
    cancelTransfer: r({ method: "POST", path: "/api/transfers/:id/cancel", summary: "Cancel a transfer that waits for the confirmation or the approval", tag: "Transfers", access: "user", right: { account: "edit", of: "transfer" }, params: IdParam, response: T.Transfer }),
    changeOrder: r({ method: "POST", path: "/api/orders/:kind/:id/change", summary: "Change a standing order or scheduled transfer at the bank; runs like a transfer (confirm, approve, cancel under /api/transfers/:id)", tag: "Transfers", access: "user", right: { account: "edit", of: "order" }, params: T.OrderParam, body: T.ChangeOrderRequest, response: T.Transfer }),
    deleteOrder: r({ method: "POST", path: "/api/orders/:kind/:id/delete", summary: "Delete a standing order or scheduled transfer at the bank; runs like a transfer", tag: "Transfers", access: "user", right: { account: "edit", of: "order" }, params: T.OrderParam, body: T.DeleteOrderRequest, response: T.Transfer }),
    listPayees: r({ method: "GET", path: "/api/transfers/payees", summary: "Saved payees (last used first) and counterparties of debits that could become payees", tag: "Transfers", access: "user", right: "scoped", response: T.PayeesResponse }),
    deletePayee: r({ method: "DELETE", path: "/api/transfers/payees/:id", summary: "Remove a payee from the list", tag: "Transfers", access: "user", right: "admin", params: IdParam, response: Ok }),
    confirmPassword: r({ method: "POST", path: "/api/session/password", summary: "Enter the password (or use a passkey) again for this session (asked before a transfer after a while)", tag: "Transfers", access: "user", right: "own", body: S.ConfirmPasswordRequest, response: Ok }),
} as const;

export type Routes = typeof routes;

export type RouteParams<R extends RouteDef> = R["params"] extends z.ZodType ? z.input<R["params"]> : undefined;
export type RouteQuery<R extends RouteDef> = R["query"] extends z.ZodType ? z.input<R["query"]> : undefined;
export type RouteBody<R extends RouteDef> = R["body"] extends z.ZodType ? z.input<R["body"]> : undefined;
export type RouteResponse<R extends RouteDef> = z.infer<R["response"]>;

