// Linking two existing bookings of different accounts, and taking a pair apart: nothing is deleted
// without a decision, and neither a fetch nor an import doubles or loses a linked booking.

import { ConnectorTransaction, formatSignedCents, type Account, type CategoryList, type ImportRecord, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const GIRO_IBAN = "DE02370502990001234567";
const SAVINGS_IBAN = "DE89370400440532013000";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let savings: number;
let cash: number;

const db = () => t.vault.database;
const bankAccount = (name: string, iban: string) =>
    Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, created_at, iban) VALUES ('giro', ?, 'landmark', 'blue', 0, '2026-01-01T00:00:00Z', ?)").run(name, iban).lastInsertRowid);
/** A booking as a fetch left it. */
const book = (accountId: number, date: string, amount: number, over: Record<string, unknown> = {}): number => {
    const row = { account_id: accountId, booking_date: date, amount, counterparty_name: "X", status: "booked", first_seen_at: "2026-11-01T00:00:00Z", source: "bank", ...over };
    const keys = Object.keys(row);
    return Number(db().prepare(`INSERT INTO transactions (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(row)).lastInsertRowid);
};
const byHand = async (accountId: number, amount: number, over: Record<string, unknown> = {}) =>
    (await api<Transaction>("POST", `/api/accounts/${accountId}/transactions`, { bookingDate: "2026-11-02", amount, counterpartyName: "Von Hand", ...over })).body;
const all = async (query = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${query}`)).body.items;
const one = async (id: number) => (await all()).find((x) => x.id === id);
const candidates = async (id: number, days?: number) =>
    (await api<Transaction[]>("GET", `/api/transactions/${id}/counter/candidates${days === undefined ? "" : `?days=${days}`}`)).body.map((x) => x.id);
const link = (id: number, transactionId: number) => api<Transaction>("POST", `/api/transactions/${id}/counter/link`, { transactionId });
const setCategory = (id: number, categoryId: number) => api("PUT", "/api/transactions/category", { ids: [id], categoryId });
const unlink = (id: number, mode: string) => api("DELETE", `/api/transactions/${id}/counter?mode=${mode}`);
const balanceOf = async (id: number) => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!.balance;
const category = async (name: string) => (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.name === name)!.id;
const actions = async () => (await api<{ action: string; details: string }[]>("GET", "/api/activity")).body.map((e) => e.action);

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = bankAccount("Giro", GIRO_IBAN);
    savings = bankAccount("Tagesgeld", SAVINGS_IBAN);
    cash = (await api<Account>("POST", "/api/accounts", { name: "Bargeld" })).body.id;
});

afterEach(async () => {
    await t.close();
});

describe("candidates", () => {
    it("come with a matching IBAN first, then by distance in days", async () => {
        const out = book(giro, "2026-11-10", -5000, { counterparty_iban: "DE89 3704 0044 0532 0130 00" });
        const farByIban = book(savings, "2026-01-01", 5000);
        const near = book(cash, "2026-11-11", 5000);
        const nearer = book(cash, "2026-11-10", 5000);
        const namesGiro = book(cash, "2026-11-20", 5000, { counterparty_iban: GIRO_IBAN });
        expect(await candidates(out)).toEqual([namesGiro, farByIban, nearer, near]);
    });

    it("are limited to the days before and after, without days all", async () => {
        const out = book(giro, "2026-11-10", -5000, { counterparty_iban: SAVINGS_IBAN });
        const before = book(cash, "2026-11-03", 5000);
        const after = book(cash, "2026-11-17", 5000);
        book(cash, "2026-11-18", 5000);
        const farByIban = book(savings, "2024-03-01", 5000);
        expect(await candidates(out, 7)).toEqual([after, before]);
        expect(await candidates(out, 6)).toEqual([]);
        expect(await candidates(out)).toHaveLength(4);
        expect((await candidates(out))[0]).toBe(farByIban);
        for (const bad of ["0", "-1", "1.5", "x"]) expect((await api("GET", `/api/transactions/${out}/counter/candidates?days=${bad}`)).status).toBe(400);
    });

    it("leave out everything that cannot be linked, but not the bookings of the same account", async () => {
        const out = book(giro, "2026-11-10", -5000);
        const good = book(savings, "2026-11-10", 5000);
        const sameAccount = book(giro, "2026-11-10", 5000);
        book(savings, "2026-11-10", 4999); // other amount
        book(savings, "2026-11-10", -5000); // same direction
        book(savings, "2026-11-10", 5000, { status: "pending" });
        book(savings, "2026-11-10", 5000, { deleted_at: "2026-11-11T00:00:00Z" });
        const returned = book(savings, "2026-11-09", 5000);
        book(savings, "2026-11-10", -5000, { is_return: 1, return_of_id: returned });
        const taken = book(savings, "2026-11-10", 5000);
        expect((await link(taken, book(cash, "2026-11-10", -5000))).status).toBe(200);
        expect(await candidates(out)).toEqual([sameAccount, good]);
    });

    it("go by the bank's day on both sides, also after the booking date was changed", async () => {
        const out = book(giro, "2026-11-10", -5000);
        const near = book(savings, "2026-11-12", 5000);
        const moved = book(cash, "2026-11-25", 5000, { original_amount: 5000, original_booking_date: "2026-11-11" });
        expect(await candidates(out, 3)).toEqual([moved, near]);
        expect(await candidates(out)).toEqual([moved, near]);
        // The asked booking itself moved: its bank's day still counts
        db().prepare("UPDATE transactions SET booking_date = '2026-10-01', original_amount = -5000, original_booking_date = '2026-11-10' WHERE id = ?").run(out);
        expect(await candidates(out, 1)).toEqual([moved]);
    });

    it("go by the changed amount", async () => {
        const out = book(giro, "2026-11-10", -5000);
        const other = book(savings, "2026-11-10", 4900);
        expect(await candidates(out)).toEqual([]);
        await api("PATCH", `/api/transactions/${other}`, { amount: 5000 });
        expect(await candidates(out)).toEqual([other]);
    });

    it("are refused for a booking that cannot be linked", async () => {
        const status = async (id: number) => (await api("GET", `/api/transactions/${id}/counter/candidates`)).status;
        expect(await status(book(giro, "2026-11-10", -1, { status: "pending" }))).toBe(409);
        expect(await status(book(giro, "2026-11-10", 0))).toBe(400);
        expect(await status(book(giro, "2026-11-10", -1, { deleted_at: "x" }))).toBe(409);
        expect(await status(99999)).toBe(404);
    });
});

describe("linking", () => {
    it("ties both sides and changes no category, neither a missing one nor one of a rule or by hand", async () => {
        const food = await category("Lebensmittel");
        const [a, b, c] = [book(giro, "2026-11-10", -5000), book(savings, "2026-11-11", 5000), book(giro, "2026-11-12", -700)];
        const d = book(savings, "2026-11-12", 700);
        await setCategory(c, food);
        db().prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, 700, 'rule')").run(d, food);
        expect((await link(a, b)).body).toMatchObject({ id: a, counterTransactionId: b, counterRole: "linked", categoryId: null });
        expect(await one(b)).toMatchObject({ counterTransactionId: a, counterRole: "linked", categoryId: null });
        await link(c, d);
        for (let i = 0; i < 2; i++) {
            expect(await one(c)).toMatchObject({ categoryId: food, categorySource: "manual" });
            expect(await one(d)).toMatchObject({ categoryId: food, categorySource: "rule" });
            await unlink(c, "keep");
        }
        expect((await actions()).filter((x) => x === "counter_linked")).toHaveLength(2);
    });

    it("is refused where the two do not fit", async () => {
        const out = book(giro, "2026-11-10", -5000);
        const refused = async (other: number) => (await link(out, other)).status;
        expect(await refused(out)).toBe(400);
        expect(await refused(book(savings, "2026-11-10", 4999))).toBe(400);
        expect(await refused(book(savings, "2026-11-10", 5000, { status: "pending" }))).toBe(409);
        expect(await refused(book(savings, "2026-11-10", 5000, { deleted_at: "x" }))).toBe(409);
        expect(await refused(99999)).toBe(404);
        const returned = book(savings, "2026-11-09", 5000);
        book(savings, "2026-11-10", -5000, { is_return: 1, return_of_id: returned });
        expect(await refused(returned)).toBe(409);
        const good = book(savings, "2026-11-10", 5000);
        expect((await one(out))!.counterTransactionId).toBeNull();
        expect((await link(out, good)).status).toBe(200);
        expect(await refused(book(savings, "2026-11-10", 5000))).toBe(409);
        expect((await api("POST", `/api/transactions/${out}/counter`, { accountId: cash })).status).toBe(409);
    });

    it("links two bookings of the same account, such as a purchase and its refund", async () => {
        const purchase = book(giro, "2026-11-10", -2500);
        const refund = book(giro, "2026-11-20", 2500);
        expect((await link(refund, purchase)).body).toMatchObject({ counterTransactionId: purchase, counterAccountId: giro, counterAuto: false, counterRule: null });
        expect(await one(purchase)).toMatchObject({ counterTransactionId: refund, counterAccountId: giro });
    });

    it("treats a former counter booking whose origin went with its account like any other", async () => {
        const out = book(giro, "2026-11-10", -5000);
        const counter = (await api<Transaction>("POST", `/api/transactions/${out}/counter`, { accountId: cash })).body;
        db().prepare("DELETE FROM accounts WHERE id = ?").run(giro);
        const other = book(savings, "2026-11-10", -5000);
        expect((await link(other, counter.id)).body.counterRole).toBe("linked");
        expect((await one(counter.id))!.counterRole).toBe("linked");
    });
});

describe("the list", () => {
    it("names the account of the other side and finds linked bookings of every kind, as long as they are linked", async () => {
        const a = book(giro, "2026-11-10", -5000);
        const b = book(savings, "2026-11-10", 5000);
        const atm = book(giro, "2026-11-11", -2000);
        book(giro, "2026-11-12", -10);
        await link(a, b);
        const made = (await api<Transaction>("POST", `/api/transactions/${atm}/counter`, { accountId: cash })).body;
        const found = async () => (await all("&q=" + encodeURIComponent("ist:verknüpft"))).map((x) => [x.id, x.counterAccountId]).sort((x, y) => x[0]! - y[0]!);
        expect(await found()).toEqual([[a, savings], [b, giro], [atm, cash], [made.id, giro]]);
        // Being new does not change with a link
        db().prepare("INSERT INTO transaction_unread (user_id, transaction_id) VALUES (1, ?)").run(a);
        expect((await all("&q=" + encodeURIComponent("ist:neu ist:verknüpft"))).map((x) => x.id)).toEqual([a]);
        await unlink(a, "keep");
        expect((await found()).map((x) => x[0])).toEqual([atm, made.id]);
        expect(await one(a)).toMatchObject({ counterAccountId: null, unread: true });
        expect((await all("&q=" + encodeURIComponent("-ist:verknüpft")))).toHaveLength(3);
    });
});

describe("taking a pair apart", () => {
    it("needs a decision", async () => {
        const a = book(giro, "2026-11-10", -5000);
        const b = book(savings, "2026-11-10", 5000);
        await link(a, b);
        expect((await api("DELETE", `/api/transactions/${a}/counter`)).status).toBe(400);
        expect((await unlink(a, "both")).status).toBe(400);
        expect((await one(a))!.counterTransactionId).toBe(b);
        expect((await unlink(a, "keep")).status).toBe(200);
        expect((await unlink(a, "keep")).status).toBe(409);
    });

    it("keep: both stay with their category and can be linked again", async () => {
        const transfer = await category("Umbuchung");
        const a = book(giro, "2026-11-10", -5000);
        const b = book(savings, "2026-11-10", 5000);
        await link(a, b);
        for (const id of [a, b]) await setCategory(id, transfer);
        await unlink(b, "keep");
        for (const id of [a, b]) expect(await one(id)).toMatchObject({ counterTransactionId: null, counterRole: null, categoryId: transfer });
        expect((await link(a, b)).status).toBe(200);
        expect(await actions()).toContain("counter_unlinked");
        expect(await actions()).not.toContain("transaction_deleted");
    });

    it("keep: a counter booking MBM made becomes an ordinary one by hand", async () => {
        const transfer = await category("Umbuchung");
        const a = book(giro, "2026-11-10", -5000);
        const made = (await api<Transaction>("POST", `/api/transactions/${a}/counter`, { accountId: cash, categoryId: transfer })).body;
        expect([(await one(a))!.counterRole, made.counterRole]).toEqual(["origin", "created"]);
        await unlink(a, "keep");
        for (const id of [a, made.id]) expect(await one(id)).toMatchObject({ counterRole: null, categoryId: transfer });
        expect(await balanceOf(cash)).toBe(5000);
        // Linked by hand now: it follows no more and stays when the other side goes
        await link(a, made.id);
        await api("PATCH", `/api/transactions/${a}`, { amount: -6000 });
        expect(await one(made.id)).toMatchObject({ amount: 5000, counterRole: "linked" });
        await api("DELETE", `/api/transactions/${a}`);
        expect(await one(made.id)).toMatchObject({ amount: 5000, counterRole: null });
    });

    it.each(["origin", "created"] as const)("delete, asked at the %s side: the counter booking MBM made goes", async (side) => {
        const a = book(giro, "2026-11-10", -5000);
        const made = (await api<Transaction>("POST", `/api/transactions/${a}/counter`, { accountId: cash, categoryId: await category("Umbuchung") })).body;
        expect((await unlink(side === "origin" ? a : made.id, "delete")).status).toBe(200);
        expect((await all()).map((x) => x.id)).toEqual([a]);
        expect(await one(a)).toMatchObject({ counterTransactionId: null, categoryId: null });
        expect(await all("&deleted=true")).toEqual([]);
        expect(await balanceOf(cash)).toBe(0);
        const log = (await api<{ action: string; target: string; details: string }[]>("GET", "/api/activity")).body;
        expect(log.find((e) => e.action === "transaction_deleted")).toMatchObject({ target: "Bargeld", details: `10.11.2026, ${formatSignedCents(5000)}` });
    });

    it("delete: of linked bookings the other one goes; one of the bank can be restored, without its link", async () => {
        const transfer = await category("Umbuchung");
        const a = book(giro, "2026-11-10", -5000);
        const b = book(savings, "2026-11-10", 5000);
        db().prepare("INSERT INTO balances (account_id, amount, currency, booked_at, fetched_at) VALUES (?, 80000, 'EUR', '2026-11-20', '2026-11-20T00:00:00Z')").run(savings);
        const before = await balanceOf(savings);
        await setCategory(a, transfer);
        await link(a, b);
        await unlink(a, "delete");
        expect(await one(a)).toMatchObject({ counterTransactionId: null, categoryId: transfer });
        expect((await all("&deleted=true")).map((x) => x.id)).toEqual([b]);
        expect(await balanceOf(savings)).toBe(before);
        expect((await api<Transaction>("POST", `/api/transactions/${b}/restore`)).body).toMatchObject({ counterTransactionId: null, counterRole: null });
    });

    it("delete: a linked booking entered by hand goes for good", async () => {
        const hand = await byHand(cash, 5000);
        const a = book(giro, "2026-11-10", -5000);
        await link(hand.id, a);
        await unlink(a, "delete");
        expect((await all()).map((x) => x.id)).toEqual([a]);
        expect(await all("&deleted=true")).toEqual([]);
    });
});

describe("changing and deleting linked bookings", () => {
    it("leaves the other side alone, whichever is younger", async () => {
        for (const first of ["hand", "bank"]) {
            const early = first === "bank" ? book(giro, "2026-11-10", -5000) : null;
            const handId = (await byHand(cash, 5000)).id;
            const bankId = early ?? book(giro, "2026-11-10", -5000);
            await link(bankId, handId);
            await api("PATCH", `/api/transactions/${bankId}`, { amount: -4000, bookingDate: "2026-11-05" });
            expect(await one(handId)).toMatchObject({ amount: 5000, bookingDate: "2026-11-02", counterTransactionId: bankId });
            await api("DELETE", `/api/transactions/${bankId}`);
            expect(await one(handId)).toMatchObject({ amount: 5000, counterTransactionId: null });
            await api("DELETE", `/api/transactions/${handId}`);
        }
    });

    it("unties what goes along with a deleted PayPal payment", async () => {
        const paypal = bankAccount("PayPal", "DE00000000000000000001");
        const payment = book(paypal, "2026-11-10", -2000);
        const added = book(paypal, "2026-11-10", 2000, { funding_of_id: payment });
        const debit = book(giro, "2026-11-11", -2000);
        expect(await candidates(debit)).toEqual([added]);
        await link(debit, added);
        await api("DELETE", `/api/transactions/${payment}`);
        expect(await one(debit)).toMatchObject({ counterTransactionId: null, counterRole: null });
        expect((await all("&deleted=true")).map((x) => x.id).sort()).toEqual([payment, added].sort());
    });

    it("unties with the account of the other side", async () => {
        const a = book(giro, "2026-11-10", -5000);
        await link(a, (await byHand(cash, 5000)).id);
        expect((await api("DELETE", `/api/accounts/${cash}`)).status).toBe(200);
        expect(await one(a)).toMatchObject({ counterTransactionId: null, counterRole: null });
    });
});

describe("fetch and import", () => {
    const fetched = (accountId: number, txs: Record<string, unknown>[]) =>
        applyFetch(
            db(),
            accountId,
            ConnectorTransaction.array().parse(
                txs.map((x) => ({
                    valueDate: x.bookingDate, currency: "EUR", status: "booked", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
                    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...x,
                })),
            ),
            null,
            null,
        );

    it("takes over a linked booking entered by hand, which keeps its link", async () => {
        const hand = await byHand(giro, -5000, { counterpartyName: "Tagesgeld" });
        const other = book(savings, "2026-11-02", 5000);
        await link(hand.id, other);
        fetched(giro, [{ bookingDate: "2026-11-02", amount: -5000, counterpartyName: "Tagesgeld" }]);
        expect((await all()).filter((x) => x.accountId === giro).map((x) => [x.id, x.source, x.counterTransactionId])).toEqual([[hand.id, "bank", other]]);
    });

    it("takes over no counter booking MBM made", async () => {
        const out = book(savings, "2026-11-02", -5000);
        const made = (await api<Transaction>("POST", `/api/transactions/${out}/counter`, { accountId: cash })).body;
        fetched(cash, [{ bookingDate: "2026-11-02", amount: 5000, counterpartyName: "Tagesgeld" }]);
        expect(await one(made.id)).toMatchObject({ source: "manual", counterRole: "created" });
        expect((await all()).filter((x) => x.accountId === cash)).toHaveLength(2);
    });

    it("removing an import keeps a linked booking entered by hand and takes a counter booking MBM made", async () => {
        await api("POST", `/api/accounts/${giro}/import`, { fileName: "a.csv", content: "Datum;Betrag;Name\n02.11.2026;-50,00;Automat\n03.11.2026;-70,00;Automat\n" });
        const [seventy, fifty] = (await all()).sort((a, b) => a.amount - b.amount);
        const hand = await byHand(cash, 5000);
        await link(fifty!.id, hand.id);
        await api("POST", `/api/transactions/${seventy!.id}/counter`, { accountId: cash });
        const record = (await api<ImportRecord[]>("GET", "/api/imports")).body[0]!;
        expect((await api("DELETE", `/api/imports/${record.id}`)).status).toBe(200);
        expect((await all()).map((x) => [x.id, x.counterTransactionId, x.counterRole])).toEqual([[hand.id, null, null]]);
    });
});
