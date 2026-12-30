// Made-up data for component tests: no real names, account numbers or bank codes. The fake API
// checks every answer against the route's schema, so a field missing here shows at once.

import type { z } from "zod";
import { DEFAULT_SETTINGS, type Account, type AccountGroup, type Category, type Transaction, type Transfer, type TransferAccount as TransferAccountSchema } from "@mbm/shared";
import type { Handlers } from "./fakeApi";

type TransferAccount = z.infer<typeof TransferAccountSchema>;

const NOW = "2026-11-20T08:00:00.000Z";

export function account(over: Partial<Account> & Pick<Account, "id" | "name">): Account {
    return {
        ident: String(1_000_000_000 + over.id),
        accountName: over.name,
        bankId: null,
        kind: "giro",
        connectionId: null,
        icon: "wallet",
        color: "blue",
        groupId: null,
        position: over.id,
        hidden: false,
        access: "manage",
        closedOn: null,
        iban: null,
        cardNumber: null,
        owner: null,
        currency: "EUR",
        openingBalance: 0,
        balance: 0,
        bookedBalance: 0,
        pendingSum: 0,
        pendingCount: 0,
        transactionCount: 0,
        createdAt: NOW,
        info: { attributes: [], notes: "", dates: [] },
        acceptsCounters: true,
        unproven: 0,
        fundingActive: false,
        fetchedAt: null,
        bankBalance: null,
        ...over,
    };
}

export function group(over: Partial<AccountGroup> & Pick<AccountGroup, "id" | "name">): AccountGroup {
    return { parentId: null, icon: "folder", color: "neutral", position: over.id, info: { attributes: [], notes: "", dates: [] }, ...over };
}

export function category(over: Partial<Category> & Pick<Category, "id" | "name">): Category {
    return { parentId: null, icon: "tag", color: null, position: over.id, flow: null, effectiveFlow: "sign", count: 0, info: { attributes: [], notes: "" }, ...over };
}

export function transaction(over: Partial<Transaction> & Pick<Transaction, "id" | "accountId" | "amount">): Transaction {
    return {
        bookingDate: "2026-11-02",
        valueDate: null,
        counterpartyName: "Beispiel GmbH",
        ultimateParty: "",
        counterpartyIban: null,
        remittance: "",
        bookingText: "",
        reference: "",
        customerReference: "",
        bankReference: "",
        mandateId: "",
        creditorId: "",
        counterpartyBic: "",
        counterpartyAccount: "",
        counterpartyBankCode: "",
        status: "booked",
        source: "manual",
        importId: null,
        marks: { declined: null, refund: false, transfer: null },
        counter: null,
        funding: null,
        paidId: null,
        paidById: null,
        counterDropped: null,
        isReturn: false,
        returnReason: "",
        returnOfId: null,
        returnedById: null,
        categoryId: null,
        categorySource: null,
        firstSeenAt: NOW,
        unread: false,
        edits: { counterparty: null, remittance: null },
        original: null,
        deletedAt: null,
        ...over,
    };
}

export function transferAccount(over: Partial<TransferAccount> & Pick<TransferAccount, "id" | "name">): TransferAccount {
    return {
        iban: null,
        connectionName: "Testbank",
        instant: false,
        payeeVerification: false,
        pinRequired: false,
        transfer: true,
        scheduled: false,
        standing: false,
        orderRules: null,
        ...over,
    };
}

/** A transfer sent from the form; by default done at the bank, so nothing waits on it. */
export function transfer(over: Partial<Transfer> & Pick<Transfer, "id" | "accountId">): Transfer {
    return {
        createdByName: "Testperson",
        mine: true,
        payeeName: "Erika Beispiel",
        payeeIban: "DE02120300000000202051",
        payeeBic: null,
        amount: 2500,
        remittance: "",
        endToEndId: "NOTPROVIDED",
        instant: false,
        execution: "now",
        action: "create",
        executionDate: null,
        recurrence: null,
        orderId: null,
        bankOrderId: null,
        previous: null,
        status: "executed",
        vop: null,
        challenge: null,
        bankMessage: null,
        bankReference: null,
        unconfirmed: false,
        transactionId: null,
        createdAt: NOW,
        finishedAt: NOW,
        ...over,
    };
}

/** What a signed-in user with nothing stored yet gets from the server. */
export function startData(): Handlers {
    return {
        status: { state: "ready", passkeys: false, passwordAllowed: true, version: "0.0.0-test", webBuild: null, webTheme: "dark" },
        me: { id: 1, name: "Testperson", role: "admin", deviceId: 1, sessionLocked: false, sessionIdleMinutes: 0 },
        profile: { settings: DEFAULT_SETTINGS, cards: [] },
        listAccounts: [],
        listGroups: [],
        listCategories: { items: [], uncategorized: 0, none: { parentId: null, position: null } },
        listSync: [],
        unreadCounts: { accounts: [], total: 0 },
        listConnections: [],
        connectorStatus: [],
        connection: { restricted: false, internal: true, address: "192.0.2.1" },
        listTransfers: [],
        activitySettings: { retention: null },
    };
}
