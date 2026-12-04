import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WrongSecretError } from "../crypto/keystore.js";
import type { Db } from "../db/database.js";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { analyse, PAYPAL_CREDITOR_ID, PAYPAL_IBAN } from "./paypalAnalysis.js";
import { collect, isRecentEnough, openReadOnly } from "./paypalCollect.js";

const PASSWORD = "sehr-geheimes-passwort";
const NOW = "2026-01-01T00:00:00Z";

let t: TestApp;
const db = (): Db => t.vault.database;

function connection(connector: "fints" | "enablebanking", aspsp = ""): number {
    const fints = connector === "fints";
    return Number(
        db()
            .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES ('Bank', ?, 'Bank', ?, ?, 'landmark', 'blue', ?, ?, ?)")
            .run(connector, fints ? "12030000" : "", fints ? "https://fints.example/" : "", NOW, aspsp, fints ? "" : "DE").lastInsertRowid,
    );
}

function account(connectionId: number | null, kind: string, externalId: string | null): number {
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, ?, ?, 'Konto', 'landmark', 'blue', 0, ?)")
            .run(connectionId, externalId, kind, NOW).lastInsertRowid,
    );
}

function booking(accountId: number, over: Record<string, unknown>): number {
    const row: Record<string, unknown> = { account_id: accountId, booking_date: "2026-02-01", amount: -1000, counterparty_name: "", status: "booked", raw: "{}", first_seen_at: NOW, source: "bank", ...over };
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
        const repay = booking(paypal, { counterparty_name: "PayPal", raw: '{"transfer":"repayment"}', amount: -500 });
        const debit = booking(giro, { counterparty_name: "PayPal Europe", counterparty_iban: PAYPAL_IBAN, creditor_id: PAYPAL_CREDITOR_ID, booking_date: "2026-02-04", original_booking_date: "2026-02-03" });
        booking(card, { counterparty_name: "PAYPAL *SHOP", booking_date: "2026-02-02", amount: -2000 });
        booking(giro, { counterparty_name: "PayPal Europe", status: "pending" });
        booking(giro, { counterparty_name: "PayPal Europe", deleted_at: NOW });
        booking(savings, { counterparty_name: "PayPal Europe" });
        booking(offline, { counterparty_name: "PayPal Europe" });
        const rule = Number(db().prepare("INSERT INTO rules (name, query, edits, position, created_at) VALUES ('PayPal', 'gegenseite:paypal', ?, 0, ?)").run(JSON.stringify([{ op: "set", field: "counterparty", value: "PayPal" }]), NOW).lastInsertRowid);

        const input = collect(db());
        expect(input.accounts).toEqual([
            { id: paypal, kind: "paypal" },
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
