import type Database from "better-sqlite3-multiple-ciphers";
import { initial } from "./0001-initial.js";
import { unread } from "./0002-unread.js";
import { bookingDetails } from "./0003-booking-details.js";
import { importFormats } from "./0004-import-formats.js";
import { bookingReturns } from "./0005-booking-returns.js";
import { counterpartyAccount } from "./0006-counterparty-account.js";
import { ruleActions } from "./0007-rule-actions.js";
import { bookingReferences } from "./0008-booking-references.js";
import { transactionsFetchedAt } from "./0009-transactions-fetched-at.js";
import { orderWrites } from "./0010-order-writes.js";
import { foreignKeyIndexes } from "./0011-foreign-key-indexes.js";
import { bookingGuards } from "./0012-booking-guards.js";
import { accountKind } from "./0013-account-kind.js";
import { transferChecks } from "./0014-transfer-checks.js";
import { psd2Connections } from "./0015-psd2-connections.js";
import { paypalFunding } from "./0016-paypal-funding.js";
import { bookingEdits } from "./0017-booking-edits.js";
import { psd2AccountConsents } from "./0018-psd2-account-consents.js";
import { accountClosed } from "./0019-account-closed.js";
import { stableIds } from "./0020-stable-ids.js";
import { ruleGroups } from "./0021-rule-groups.js";
import { counterCreated } from "./0022-counter-created.js";
import { counterAuto } from "./0023-counter-auto.js";
import { dropCounterDefault } from "./0024-drop-counter-default.js";
import { infoDates } from "./0025-info-dates.js";
import { ruleLink } from "./0026-rule-link.js";
import { ruleCreate } from "./0027-rule-create.js";
import { paypalFromRules } from "./0028-paypal-from-rules.js";
import { balanceHistory } from "./0029-balance-history.js";
import { voidedHint } from "./0030-voided-hint.js";
import { declinedPayments } from "./0031-declined-payments.js";
import { transactionMarks } from "./0032-transaction-marks.js";
import { refundSettlements } from "./0033-refund-settlements.js";
import { fundingDecisions } from "./0034-funding-decisions.js";
import { fundingNeverCredit } from "./0035-funding-never-credit.js";
import { rulePaid } from "./0036-rule-paid.js";
import { fundingCreditFromGap } from "./0037-funding-credit-from-gap.js";
import { accountSyncState } from "./0038-account-sync-state.js";
import { bankAccess } from "./0039-bank-access.js";
import { fundingMembers } from "./0040-funding-members.js";
import { transactionLinks } from "./0041-transaction-links.js";
import { ruleDefinitions } from "./0042-rule-definitions.js";
import { transactionRecords } from "./0043-transaction-records.js";
import { balancePoints } from "./0044-balance-points.js";
import { transactionViews } from "./0045-transaction-views.js";
import { connectorKind } from "./0046-connector-kind.js";
import { transferOrders } from "./0047-transfer-orders.js";
import { unusedColumns } from "./0048-unused-columns.js";
import { fundingExternal } from "./0049-funding-external.js";
import { fundingConfirmed } from "./0050-funding-confirmed.js";
import { categoryFlow } from "./0051-category-flow.js";
import { webConnections } from "./0052-web-connections.js";
import { loginFetchAll } from "./0053-login-fetch-all.js";
import { activityRefs } from "./0054-activity-refs.js";
import { passkeys } from "./0055-passkeys.js";
import { accountOwner } from "./0056-account-owner.js";
import { settingsIos } from "./0057-settings-ios.js";
import { severalFints } from "./0058-several-fints.js";
import { permissions } from "./0059-permissions.js";
import { accountIdent } from "./0060-account-ident.js";
import { ruleAccounts } from "./0061-rule-accounts.js";
import { accountTree } from "./0062-account-tree.js";
import { ruleTopics } from "./0063-rule-topics.js";
import { transferRules } from "./0064-transfer-rules.js";

export interface Migration {
    name: string;
    up: (db: Database.Database) => void;
    /**
     * Runs with foreign keys off (a table rebuild: dropping the old table must not cascade).
     * They are checked before the commit, and switched on again afterwards.
     */
    foreignKeysOff?: boolean;
}

// One file per migration. Each runs once, in this order, inside a transaction. Never change one
// that shipped; add the next file and list it here.
export const migrations: Migration[] = [initial, unread, bookingDetails, importFormats, bookingReturns, counterpartyAccount, ruleActions, bookingReferences, transactionsFetchedAt, orderWrites,
    foreignKeyIndexes, bookingGuards, accountKind, transferChecks, psd2Connections, paypalFunding, bookingEdits, psd2AccountConsents, accountClosed, stableIds, ruleGroups, counterCreated, counterAuto, dropCounterDefault,
    infoDates, ruleLink, ruleCreate, paypalFromRules, balanceHistory, voidedHint, declinedPayments, transactionMarks, refundSettlements, fundingDecisions, fundingNeverCredit, rulePaid, fundingCreditFromGap,
    accountSyncState, bankAccess, fundingMembers, transactionLinks, ruleDefinitions, transactionRecords, balancePoints, transactionViews, connectorKind, transferOrders, unusedColumns, fundingExternal, fundingConfirmed, categoryFlow,
    webConnections, loginFetchAll, activityRefs, passkeys, accountOwner, settingsIos, severalFints, permissions, accountIdent, ruleAccounts, accountTree, ruleTopics, transferRules];

/** Runs one migration inside a transaction. */
export function applyMigration(db: Database.Database, m: Migration, note?: () => void): void {
    // The pragma has no effect inside a transaction, so it is set around it
    const fkWasOn = m.foreignKeysOff ? (db.pragma("foreign_keys", { simple: true }) as number) === 1 : false;
    if (fkWasOn) db.pragma("foreign_keys = OFF");
    try {
        db.transaction(() => {
            m.up(db);
            note?.();
            if (m.foreignKeysOff && (db.pragma("foreign_key_check") as unknown[]).length > 0) {
                throw new Error(`Migration ${m.name} leaves broken foreign keys.`);
            }
        })();
    } finally {
        if (fkWasOn) db.pragma("foreign_keys = ON");
    }
}
