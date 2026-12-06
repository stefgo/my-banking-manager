// Principle G1 of plans/paypal-belege.md: code about PayPal touches PayPal accounts only; whatever
// goes beyond them (current account, card, other accounts) is done by rules the user can see.
//
// - The rule system, the search syntax, the links and the general building blocks name no PayPal.
// - A fetch without rules changes nothing in the current account or on the card.
// - With the rules saved from the drafts of the PayPal module, the pairs come up, each in its own
//   PayPal account, as with the same rules set up by hand.
//
// Known exceptions carry the step that removes them; a test fails once one is no longer needed.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ConnectorTransaction, type PaypalTemplates, type Rule, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Files of the rule system and of the general building blocks. */
const GENERAL = [
    "server/src/services/rules.ts",
    "server/src/services/rulelink.ts",
    "server/src/services/rulecreate.ts",
    "server/src/services/rulepaid.ts",
    "server/src/services/reconcile.ts",
    "shared/src/reconcile.ts",
    "server/src/services/returns.ts",
    "server/src/services/querytarget.ts",
    "server/src/services/counterlink.ts",
    "shared/src/txquery.ts",
    "shared/src/ruleEngine.ts",
    "clients/web/src/lib/suggest.ts",
    "clients/web/src/lib/ruleRun.ts",
];

/** Files that still name PayPal, with the step of the plan that removes it. */
const KNOWN: Record<string, string> = {};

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

let banks = 0;
/**
 * An account at a bank access of its own, PayPal accounts all at one (one PSD2 access per bank). A
 * PayPal account takes counter bookings, as migration 0028 and the PayPal module set it.
 */
function account(connector: "fints" | "enablebanking", kind: string, name: string): number {
    const fints = connector === "fints";
    banks++;
    const known = fints ? undefined : (db().prepare("SELECT id FROM bank_connections WHERE connector = 'enablebanking'").get() as { id: number } | undefined);
    const conn =
        known?.id ??
        Number(
            db()
                .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (?, ?, 'Bank', ?, ?, 'landmark', 'blue', ?, ?, ?)")
                .run(name, connector, fints ? `1203${banks}000` : "", fints ? `https://bank${banks}.example/` : "", NOW, fints ? "" : "PayPal", fints ? "" : "DE").lastInsertRowid,
        );
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at, accepts_counters) VALUES (?, ?, ?, ?, 'landmark', 'blue', 0, ?, ?)")
            .run(conn, name, kind, name, NOW, fints ? 0 : 1).lastInsertRowid,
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
                bank({ bookingDate: "2026-11-05", amount: -1000, counterpartyName: "Bankkonto", remittance: "", bookingText: "Auszahlung auf Bankkonto", transfer: "payout" }),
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
        // Only the bookings the banks sent, without a category, texts of rules or a counter booking
        expect(outside.map((x) => x.source)).toEqual(["bank", "bank", "bank"]);
        expect(outside.every((x) => x.categoryId === null && !x.edits.counterparty && !x.edits.remittance && x.counterTransactionId === null)).toBe(true);
        // MBM adds nothing to the PayPal account either
        expect(rows.filter((x) => x.accountId === paypal).map((x) => x.source)).toEqual(["bank", "bank", "bank"]);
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

    it("pairs each booking with its own PayPal account by the rules of the drafts, as by the same rules by hand", async () => {
        const run = async (byDrafts: boolean) => {
            await t.close();
            t = await createTestApp();
            ({ api } = await setUpSignedIn(t));
            const [pp1, pp2] = [account("enablebanking", "giro", "PayPal"), account("enablebanking", "giro", "PayPal 2")];
            const giro = account("fints", "giro", "Giro");
            const [card1, card2] = [account("fints", "credit_card", "Karte"), account("fints", "credit_card", "Karte 2")];
            const fill = { [pp1]: { mandate: "M1", card: card1 }, [pp2]: { mandate: "M2", card: card2 } };
            for (const pp of [pp1, pp2]) {
                if (byDrafts) {
                    const { templates } = (await api<PaypalTemplates>("GET", `/api/accounts/${pp}/paypal-templates`)).body;
                    for (const d of templates) {
                        const query = d.gap === "mandate" ? `${d.query}${fill[pp]!.mandate}` : d.query;
                        const accountIds = d.gap === "accounts" ? [fill[pp]!.card] : d.accountIds;
                        expect((await api<Rule>("POST", "/api/rules", { name: d.name, query, categoryId: d.categoryId, accountIds, extracts: d.extracts, link: d.link, create: d.create })).status).toBe(200);
                    }
                } else {
                    await api("POST", "/api/rules", { query: `gegenseite:paypal <-0 mandat:${fill[pp]!.mandate}`, create: { accountId: pp } });
                    await api("POST", "/api/rules", { query: "paypal", accountIds: [fill[pp]!.card], create: { accountId: pp } });
                    await api("POST", "/api/rules", { query: 'umsatzart:"Auszahlung auf Bankkonto"', accountIds: [pp], link: { query: "konto:anders gegenseite:paypal abstand>=0 abstand<=8" } });
                }
            }
            const payout = (pp: number, day: string) => bank({ bookingDate: day, amount: -1000, counterpartyName: "Bankkonto", bookingText: "Auszahlung auf Bankkonto", transfer: "payout" });
            fetched(pp1, [bank({ bookingDate: "2026-11-02", amount: -2500, counterpartyName: "Shop A" }), payout(pp1, "2026-11-05")], 0);
            fetched(pp2, [bank({ bookingDate: "2026-11-03", amount: -1700, counterpartyName: "Shop C" })], 0);
            const debit = (day: string, amount: number, mandateId: string) =>
                bank({ bookingDate: day, amount, counterpartyName: "PayPal Europe S.a.r.l. et Cie S.C.A", remittance: "PayPal Einkauf", bookingText: "Lastschrift", mandateId, creditorId: "LU96ZZZ0000000000000000058" });
            fetched(giro, [debit("2026-11-04", -2500, "M1"), debit("2026-11-05", -1700, "M2"), bank({ bookingDate: "2026-11-06", amount: 1000, counterpartyName: "PayPal Europe S.a.r.l. et Cie S.C.A", remittance: "PayPal Auszahlung" })], 100_000);
            fetched(card1, [bank({ bookingDate: "2026-11-02", amount: -800, counterpartyName: "PAYPAL *SHOPB" }), bank({ bookingDate: "2026-11-09", amount: 300, counterpartyName: "PAYPAL *SHOPB" })], -500);
            fetched(card2, [bank({ bookingDate: "2026-11-03", amount: -400, counterpartyName: "PAYPAL *SHOPD" })], -400);
            const rows = await all();
            const name = new Map([[pp1, "PayPal"], [pp2, "PayPal 2"], [giro, "Giro"], [card1, "Karte"], [card2, "Karte 2"]]);
            return rows
                .filter((x) => x.counterTransactionId !== null && x.counterRole !== "created" && (x.amount < 0 || x.accountId !== giro))
                .map((x) => {
                    const other = rows.find((o) => o.id === x.counterTransactionId)!;
                    return `${name.get(x.accountId)} ${x.amount} → ${name.get(other.accountId)} ${other.amount} ${other.counterRole}`;
                })
                .sort();
        };
        const drafts = await run(true);
        expect(drafts).toEqual(
            [
                "Giro -2500 → PayPal 2500 created",
                "Giro -1700 → PayPal 2 1700 created",
                "Karte -800 → PayPal 800 created",
                "Karte 300 → PayPal -300 created",
                "Karte 2 -400 → PayPal 2 400 created",
                "PayPal -1000 → Giro 1000 linked",
            ].sort(),
        );
        expect(await run(false)).toEqual(drafts);
    });
});
