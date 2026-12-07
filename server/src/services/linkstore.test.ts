// Links between bookings (migration 0041): only linkstore.ts writes them, and it keeps a booking in
// one pair at most, which no index can say (plans/datenbank-neuordnung.md, E4).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { insertCounterLink, insertPaidLink, markCounterEdited, removeCounterLink, removePaidLink } from "./linkstore.js";

const NOW = "2026-11-01T00:00:00Z";
let t: TestApp;
const db = () => t.vault.database;
let account: number;

const booking = (amount: number) =>
    Number(db().prepare("INSERT INTO transactions (account_id, booking_date, amount, status, first_seen_at, source) VALUES (?, '2026-10-01', ?, 'booked', ?, 'bank')").run(account, amount, NOW).lastInsertRowid);
const pair = (fromId: number, toId: number, created = false) => insertCounterLink(db(), { fromId, toId, created, origin: "user", ruleId: null });
const link = (fromId: number) => db().prepare("SELECT to_id AS t, edited AS e, paid_released AS r FROM transaction_links WHERE kind = 'counter' AND from_id = ?").get(fromId);

beforeEach(async () => {
    t = await createTestApp();
    await setUpSignedIn(t);
    account = Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, opening_balance, created_at) VALUES ('other', 'Konto', 'wallet', 'teal', 0, 0, ?)").run(NOW).lastInsertRowid);
});
afterEach(() => t.close());

describe("links between bookings", () => {
    it("puts a booking in one pair at most, on either side", () => {
        const [a, b, c] = [booking(-100), booking(100), booking(100)];
        pair(a, b);
        for (const [from, to] of [[a, c], [c, a], [b, c], [c, b]] as const) expect(() => pair(from, to)).toThrow("Dieser Umsatz hat schon eine Gegenbuchung.");
        removeCounterLink(db(), b);
        pair(c, a);
        expect(link(c)).toEqual({ t: a, e: 0, r: 0 });
    });

    it("marks only the side MBM made as changed, and keeps the payment taken away for good", () => {
        const [origin, made, payment, other, linked] = [booking(-100), booking(100), booking(-100), booking(50), booking(-50)];
        pair(made, origin, true);
        pair(other, linked);
        markCounterEdited(db(), origin);
        markCounterEdited(db(), other);
        expect([link(made), link(other)]).toEqual([
            { t: origin, e: 0, r: 0 },
            { t: linked, e: 0, r: 0 },
        ]);
        markCounterEdited(db(), made);
        insertPaidLink(db(), made, payment);
        expect(removePaidLink(db(), made, true)).toBe(true);
        expect(removePaidLink(db(), made, true)).toBe(false);
        expect(link(made)).toEqual({ t: origin, e: 1, r: 1 });
        // A deleted booking takes its links along
        db().prepare("DELETE FROM transactions WHERE id = ?").run(origin);
        expect(db().prepare("SELECT count(*) AS n FROM transaction_links WHERE ? IN (from_id, to_id)").get(made)).toEqual({ n: 0 });
    });

    it("is the only code that writes links", () => {
        const root = path.resolve(import.meta.dirname, "..");
        const files = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "migrations" ? [] : files(path.join(dir, e.name))) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
        const writes = /(INSERT INTO|UPDATE|DELETE FROM) transaction_links\b/;
        const offenders = files(root).filter((f) => !f.endsWith("linkstore.ts") && writes.test(readFileSync(f, "utf8")));
        expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
    });
});
