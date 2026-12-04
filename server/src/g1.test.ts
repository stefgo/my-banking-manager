// Principle G1 of plans/paypal-belege.md: code about PayPal touches PayPal accounts only; whatever
// goes beyond them (current account, card, other accounts) is done by rules the user can see.
//
// - The rule system, the search syntax, the links and the general building blocks name no PayPal.
// - A fetch without rules changes nothing in the current account or on the card.
//
// Known exceptions carry the step that removes them; a test fails once one is no longer needed.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ConnectorTransaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Files of the rule system and of the general building blocks. */
const GENERAL = [
    "server/src/services/rules.ts",
    "server/src/services/rulelink.ts",
    "server/src/services/rulecreate.ts",
    "server/src/services/returns.ts",
    "server/src/services/querytarget.ts",
    "server/src/services/counterlink.ts",
    "shared/src/txquery.ts",
    "shared/src/ruleEngine.ts",
    "clients/web/src/lib/suggest.ts",
    "clients/web/src/lib/ruleRun.ts",
];

/** Files that still name PayPal, with the step of the plan that removes it. */
const KNOWN: Record<string, string> = {
    "server/src/services/counterlink.ts": "Schritt 3 (E6): das feste Merkmal „paypal“ entfällt",
};

describe("G1: no exceptions in the rule system", () => {
    it.each(GENERAL)("%s names no PayPal", (file) => {
        const named = /paypal/i.test(readFileSync(ROOT + file, "utf8"));
        if (KNOWN[file]) expect(named, `Ausnahme nicht mehr nötig, aus KNOWN entfernen: ${KNOWN[file]}`).toBe(true);
        else expect(named, `${file} nennt PayPal`).toBe(false);
    });
});

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];

const NOW = "2026-01-01T00:00:00Z";
const db = () => t.vault.database;

function account(connector: "fints" | "enablebanking", kind: string, name: string): number {
    const fints = connector === "fints";
    const conn = Number(
        db()
            .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (?, ?, 'Bank', ?, ?, 'landmark', 'blue', ?, ?, ?)")
            .run(name, connector, fints ? `1203${name.length}000` : "", fints ? `https://${name}.example/` : "", NOW, fints ? "" : "PayPal", fints ? "" : "DE").lastInsertRowid,
    );
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, ?, ?, ?, 'landmark', 'blue', 0, ?)")
            .run(conn, name, kind, name, NOW).lastInsertRowid,
    );
}

const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const balance = (booked: number) => ({ externalId: "x", booked, currency: "EUR", date: null, pending: null, available: null, creditLine: null });
const fetched = (accountId: number, txs: Record<string, unknown>[], booked: number) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), balance(booked), null);
const all = async () => (await api<TransactionList>("GET", "/api/transactions?scope=all&range=all")).body.items;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
});

afterEach(async () => {
    await t.close();
});

describe("G1: the boundary of a fetch", () => {
    /** PayPal payments, the debits of PayPal on the current account and the card, a payout. */
    const fetchAll = (paypal: number, giro: number, card: number) => {
        fetched(
            paypal,
            [
                bank({ bookingDate: "2026-11-02", amount: -2500, counterpartyName: "Shop A", remittance: "Bestellung 1", bookingText: "PAYMENT" }),
                bank({ bookingDate: "2026-11-03", amount: -4000, counterpartyName: "Shop B", remittance: "Bestellung 2", bookingText: "PAYMENT" }),
                bank({ bookingDate: "2026-11-05", amount: -1000, counterpartyName: "Ich", remittance: "Auszahlung", bookingText: "MONEY_TRANSFER", transfer: "payout" }),
            ],
            0,
        );
        fetched(
            giro,
            [
                bank({ bookingDate: "2026-11-04", amount: -2500, counterpartyName: "PayPal Europe S.a.r.l. et Cie S.C.A", counterpartyIban: "LU89751000135104200E", remittance: "PP.1234 PayPal Shop A", bookingText: "Lastschrift", mandateId: "M1", creditorId: "LU96ZZZ0000000000000000058" }),
                bank({ bookingDate: "2026-11-06", amount: 1000, counterpartyName: "PayPal Europe S.a.r.l. et Cie S.C.A", counterpartyIban: "LU89751000135104200E", remittance: "PayPal Auszahlung", bookingText: "Gutschrift" }),
            ],
            100_000,
        );
        fetched(card, [bank({ bookingDate: "2026-11-03", amount: -4000, counterpartyName: "PAYPAL *SHOPB", remittance: "PAYPAL *SHOPB 4029357733" })], -4000);
    };

    it("changes nothing in the current account and on the card without rules", async () => {
        const paypal = account("enablebanking", "giro", "PayPal");
        const giro = account("fints", "giro", "Giro");
        const card = account("fints", "credit_card", "Karte");
        fetchAll(paypal, giro, card);
        const rows = await all();
        const outside = rows.filter((x) => x.accountId === giro || x.accountId === card);
        // Only the bookings the banks sent, without a category and without texts of rules
        expect(outside.map((x) => x.source)).toEqual(["bank", "bank", "bank"]);
        expect(outside.every((x) => x.categoryId === null && !x.edits.counterparty && !x.edits.remittance)).toBe(true);
        // Known exception until Schritt 3 (E6): the fixed feature "paypal" links them with what MBM
        // added in the PayPal account. Afterwards no booking outside has a counter booking.
        for (const x of outside.filter((o) => o.counterTransactionId !== null)) {
            const other = rows.find((o) => o.id === x.counterTransactionId)!;
            expect(other.accountId, "verknüpft nur mit dem PayPal-Konto").toBe(paypal);
            expect(x.counterAuto && x.counterRule === null).toBe(true);
        }
    });

    it("makes counter bookings only in the account the rule names", async () => {
        const paypal = account("enablebanking", "giro", "PayPal");
        const giro = account("fints", "giro", "Giro");
        const card = account("fints", "credit_card", "Karte");
        const cash = Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, created_at) VALUES ('giro', 'Ziel', 'landmark', 'blue', 0, ?)").run(NOW).lastInsertRowid);
        await api("POST", "/api/rules", { name: "Lastschrift", query: "umsatzart:lastschrift", create: { accountId: cash } });
        fetchAll(paypal, giro, card);
        const made = (await all()).filter((x) => x.counterRole === "created");
        expect(made.map((x) => x.accountId)).toEqual([cash]);
    });
});
