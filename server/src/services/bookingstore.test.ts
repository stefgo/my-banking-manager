// Bookings and their records (migration 0043): only bookingstore.ts makes, replaces and removes them,
// so that every booking has exactly one record in its own account (plans/datenbank-neuordnung.md, E4).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { deleteBookings, insertBooking, recordOf, replaceRecord, setBookingValues, setRecordSource, type RecordInput } from "./bookingstore.js";

const NOW = "2026-11-01T00:00:00Z";
let t: TestApp;
const db = () => t.vault.database;
let account: number;

const bank = (amount: number, fingerprint: string | null = null, status: "booked" | "pending" = "booked"): RecordInput => ({
    source: "bank",
    status,
    booking_date: "2026-10-01",
    amount,
    first_seen_at: NOW,
    fingerprint,
    counterparty_name: "Laden",
});
const booking = (id: number) => db().prepare("SELECT record_id, booking_date, amount, created_by FROM transactions WHERE id = ?").get(id) as { record_id: number; booking_date: string; amount: number; created_by: number | null };
const records = () => (db().prepare("SELECT count(*) AS n FROM transaction_records").get() as { n: number }).n;

beforeEach(async () => {
    t = await createTestApp();
    await setUpSignedIn(t);
    account = Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, opening_balance, created_at) VALUES ('other', 'Konto', 'wallet', 'teal', 0, 0, ?)").run(NOW).lastInsertRowid);
});
afterEach(() => t.close());

describe("bookings and their records", () => {
    it("stores a booking with its record, the values that count its own where given", () => {
        const id = insertBooking(db(), account, bank(-500, "f1"), { bookingDate: "2026-10-03", amount: -600 });
        expect(booking(id)).toMatchObject({ booking_date: "2026-10-03", amount: -600, created_by: null });
        expect(recordOf(db(), id)).toMatchObject({ source: "bank", booking_date: "2026-10-01", amount: -500, fingerprint: "f1", counterparty_name: "Laden", currency: "EUR", remittance: "" });
        expect(db().prepare("SELECT source, record_source, bank_amount FROM transactions_full WHERE id = ?").get(id)).toEqual({ source: "bank", record_source: "bank", bank_amount: -500 });
        expect(() => insertBooking(db(), account, bank(-1, "f1"))).toThrow(/UNIQUE/);
        expect(records()).toBe(1);
        expect(() => recordOf(db(), 999)).toThrow("Booking 999 does not exist.");
    });

    it("gives a booking a new record, keeping its id, and lets the old record go", () => {
        const id = insertBooking(db(), account, bank(-500, "p1", "pending"), { bookingDate: "2026-10-05", amount: -700 });
        const old = booking(id).record_id;
        // The new record may take the fingerprint of the old one
        replaceRecord(db(), id, { ...bank(-480, "p1"), booking_date: "2026-10-02" }, false);
        expect(booking(id)).toMatchObject({ booking_date: "2026-10-05", amount: -700 });
        expect(booking(id).record_id).not.toBe(old);
        expect(recordOf(db(), id)).toMatchObject({ status: "booked", amount: -480, fingerprint: "p1" });
        replaceRecord(db(), id, bank(-490, "b1"), true);
        expect(booking(id)).toMatchObject({ booking_date: "2026-10-01", amount: -490 });
        expect(records()).toBe(1);
    });

    it("changes the record along with the values only for a booking made in MBM", () => {
        const fromBank = insertBooking(db(), account, bank(-500));
        const byHand = insertBooking(db(), account, { source: "manual", status: "booked", booking_date: "2026-10-01", amount: -500, first_seen_at: NOW, value_date: "2026-10-01" });
        for (const id of [fromBank, byHand]) setBookingValues(db(), id, { booking_date: "2026-10-04", amount: -650, value_date: "2026-10-04" });
        expect([booking(fromBank), booking(byHand)]).toMatchObject([
            { booking_date: "2026-10-04", amount: -650 },
            { booking_date: "2026-10-04", amount: -650 },
        ]);
        expect(recordOf(db(), fromBank)).toMatchObject({ booking_date: "2026-10-01", amount: -500, value_date: null });
        expect(recordOf(db(), byHand)).toMatchObject({ booking_date: "2026-10-04", amount: -650, value_date: "2026-10-04" });
        // Only what is given changes
        setBookingValues(db(), byHand, { amount: -1 });
        expect(recordOf(db(), byHand)).toMatchObject({ booking_date: "2026-10-04", amount: -1, value_date: "2026-10-04" });
        // A counter booking turned into one by hand still follows
        setRecordSource(db(), fromBank, "manual");
        setBookingValues(db(), fromBank, { amount: -2 });
        expect(recordOf(db(), fromBank)).toMatchObject({ source: "manual", amount: -2 });
    });

    it("removes bookings with their records and what hangs on them", () => {
        const [a, b, c] = [insertBooking(db(), account, bank(-1, "a")), insertBooking(db(), account, bank(-2, "b")), insertBooking(db(), account, bank(-3))];
        db().prepare("INSERT INTO transaction_links (kind, from_id, to_id, created, origin, created_at) VALUES ('counter', ?, ?, 0, 'user', ?)").run(a, b, NOW);
        expect(deleteBookings(db(), [])).toBe(0);
        expect(deleteBookings(db(), [a, b, 999])).toBe(2);
        expect(db().prepare("SELECT id FROM transactions").all()).toEqual([{ id: c }]);
        expect(records()).toBe(1);
        expect(db().prepare("SELECT count(*) AS n FROM transaction_links").get()).toEqual({ n: 0 });
        // A record still named by its booking cannot go any other way
        expect(() => db().prepare("DELETE FROM transaction_records WHERE id = ?").run(booking(c).record_id)).toThrow(/FOREIGN KEY/);
        // The fingerprint of a removed booking is free again
        expect(() => insertBooking(db(), account, bank(-1, "a"))).not.toThrow();
    });

    it("is the only code that makes, replaces and removes bookings and records", () => {
        const root = path.resolve(import.meta.dirname, "..");
        const files = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "migrations" ? [] : files(path.join(dir, e.name))) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
        // Making and removing, and the record a booking names or the values it counts
        const writes = /(INSERT INTO|DELETE FROM) (transactions|transaction_records)\b|UPDATE transactions SET[^"`;]*\b(record_id|booking_date|amount)\b/;
        const offenders = files(root).filter((f) => !f.endsWith("bookingstore.ts") && writes.test(readFileSync(f, "utf8")));
        expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
    });
});
