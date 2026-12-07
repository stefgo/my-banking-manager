import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WrongSecretError } from "../crypto/keystore.js";
import type { Db } from "../db/database.js";
import { createConnection, createPsd2Connection } from "../services/bankaccess.js";
import { insertCounterLink } from "../services/linkstore.js";
import { insertRule } from "../services/rulestore.js";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { analyse, PAYPAL_CREDITOR_ID, PAYPAL_IBAN } from "./paypalAnalysis.js";
import { openReadOnly } from "./cli.js";
import { collect, isRecentEnough } from "./paypalCollect.js";

const PASSWORD = "sehr-geheimes-passwort";
const NOW = "2026-01-01T00:00:00Z";

let t: TestApp;
const db = (): Db => t.vault.database;

function connection(connector: "fints" | "enablebanking", aspsp = ""): number {
    const fints = connector === "fints";
    return fints
        ? createConnection(db(), { blz: "37050299", fintsUrl: "https://fints.example/", bankName: "Bank", name: "Bank" }, null).id
        : createPsd2Connection(db(), { aspsp, country: "DE", name: "Bank" }).id;
}

function account(connectionId: number | null, kind: string, externalId: string | null): number {
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, ?, ?, 'Konto', 'landmark', 'blue', 0, ?)")
            .run(connectionId, externalId, kind, NOW).lastInsertRowid,
    );
}

function booking(accountId: number, over: Record<string, unknown>): number {
    const row: Record<string, unknown> = { account_id: accountId, booking_date: "2026-02-01", amount: -1000, counterparty_name: "", status: "booked", first_seen_at: NOW, source: "bank", ...over };
    const keys = Object.keys(row);
    return Number(
        db()
            .prepare(`INSERT INTO transactions (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`)
            .run(...Object.values(row)).lastInsertRowid,
    );
}

beforeEach(async () => {
    t = await createTestApp();
    await setUpSignedIn(t, "Anna", PASSWORD);
});

afterEach(async () => {
    await t.close();
});

describe("paypal-info collect", () => {
    it("reads PayPal, current accounts and credit cards with their booked bookings and the first rule", async () => {
        const paypal = account(connection("enablebanking", "PayPal"), "giro", "pp");
        const fints = connection("fints");
        const giro = account(fints, "giro", "DE1");
        const card = account(fints, "credit_card", "4111");
        const savings = account(fints, "savings", "DE2");
        const offline = account(null, "giro", null);

        const pay = booking(paypal, { counterparty_name: "Shop", booking_text: "Zahlung" });
        const repay = booking(paypal, { counterparty_name: "PayPal", transfer: "repayment", amount: -500 });
        const debit = booking(giro, { counterparty_name: "PayPal Europe", counterparty_iban: PAYPAL_IBAN, creditor_id: PAYPAL_CREDITOR_ID, booking_date: "2026-02-04", original_booking_date: "2026-02-03" });
        booking(card, { counterparty_name: "PAYPAL *SHOP", booking_date: "2026-02-02", amount: -2000 });
        booking(giro, { counterparty_name: "PayPal Europe", status: "pending" });
        booking(giro, { counterparty_name: "PayPal Europe", deleted_at: NOW });
        booking(savings, { counterparty_name: "PayPal Europe" });
        booking(offline, { counterparty_name: "PayPal Europe" });
        const rule = insertRule(
            db(),
            { name: "PayPal", query: "gegenseite:paypal", categoryId: null, accountIds: null, groupIds: [], extracts: [], edits: [{ op: "set", field: "counterparty", value: "PayPal" }], link: null, create: null },
            0,
        );

        const input = collect(db());
        expect(input.accounts).toEqual([
            { id: paypal, kind: "paypal", fetchedAt: null },
            { id: giro, kind: "giro" },
            { id: card, kind: "card" },
        ]);
        expect(input.rows.map((r) => r.accountId).sort()).toEqual([paypal, paypal, giro, card].sort());
        expect(input.rows.find((r) => r.id === repay)?.transfer).toBe("repayment");
        // The bank's day counts, not the one changed by hand
        expect(input.rows.find((r) => r.id === debit)).toMatchObject({ date: "2026-02-03", creditorId: PAYPAL_CREDITOR_ID, iban: PAYPAL_IBAN });
        expect(input.ruleHits.get(debit)).toEqual({ ruleId: rule, rank: 1, actions: ["Texte"] });
        expect(input.ruleHits.has(pay)).toBe(false);
        expect(analyse(input).join("\n")).toContain("Regel");
    });

    it("tells which bookings MBM made and whether their category counts in figures", () => {
        const paypal = account(connection("enablebanking", "PayPal"), "giro", "pp");
        const made = booking(paypal, { amount: 1000, source: "manual" });
        const counted = booking(paypal, { amount: -300 });
        const neutral = booking(paypal, { amount: -400 });
        const split = booking(paypal, { amount: -500 });
        const plain = booking(paypal, { amount: -600 });
        insertCounterLink(db(), { fromId: made, toId: booking(paypal, { amount: -1000 }), created: true, origin: "user", ruleId: null });
        const cat = (name: string, excluded: number) =>
            Number(db().prepare("INSERT INTO categories (parent_id, name, icon, color, position, excluded_from_stats) VALUES (NULL, ?, 'tag', 'green', 0, ?)").run(name, excluded).lastInsertRowid);
        const food = cat("Essen", 0);
        const move = cat("Umbuchung", 1);
        const share = db().prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, ?, 'manual')");
        share.run(counted, food, -300);
        share.run(neutral, move, -400);
        share.run(split, move, -200);
        share.run(split, food, -300);

        const rows = new Map(collect(db()).rows.map((r) => [r.id, r]));
        expect(rows.get(made)).toMatchObject({ counterCreated: true, categoryCounts: null });
        expect(rows.get(counted)).toMatchObject({ counterCreated: false, categoryCounts: true });
        expect(rows.get(neutral)?.categoryCounts).toBe(false);
        expect(rows.get(split)?.categoryCounts).toBe(true);
        expect(rows.get(plain)?.categoryCounts).toBeNull();
        const declined = booking(paypal, { amount: -800, declined: "cancelled" });
        expect(collect(db()).rows.find((r) => r.id === declined)?.declined).toBe("cancelled");
        expect(rows.get(plain)?.declined).toBeNull();
        const imported = booking(paypal, { amount: -700, source: "import" });
        expect(collect(db()).rows.find((r) => r.id === imported)?.source).toBe("import");
        expect(rows.get(plain)?.source).toBe("bank");
    });

    it("opens the data directory read only with the user's password, while the server has it open", async () => {
        const paypal = account(connection("enablebanking", "PayPal"), "giro", "pp");
        booking(paypal, { counterparty_name: "Shop" });

        const ro = await openReadOnly(t.dataDir, "Anna", PASSWORD);
        try {
            expect(isRecentEnough(ro)).toBe(true);
            expect(collect(ro).rows).toHaveLength(1);
            expect(() => ro.prepare("DELETE FROM transactions").run()).toThrow();
        } finally {
            ro.close();
        }
        expect(db().prepare("SELECT count(*) AS n FROM transactions").get()).toEqual({ n: 1 });
        await expect(openReadOnly(t.dataDir, "Anna", "falsch")).rejects.toBeInstanceOf(WrongSecretError);
    });
});
