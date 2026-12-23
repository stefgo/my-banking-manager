// 100,000 bookings: what every visit to the app loads must not hold up the server, which answers one
// request after the other. The bound is generous for a slow machine, and all three together still
// broke it before the cache grew and the list read only what it shows.

import { afterAll, beforeAll, expect, it } from "vitest";
import { addDaysIso } from "@mbm/shared";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { insertBooking } from "./services/bookingstore.js";

const COUNT = 100_000;
let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];

beforeAll(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    const db = t.vault.database;
    const accounts: number[] = [];
    for (let i = 0; i < 5; i++) accounts.push((await api<{ id: number }>("POST", "/api/accounts", { name: `Konto ${i}`, openingBalance: 0 })).body.id);
    db.transaction(() => {
        for (let i = 0; i < COUNT; i++) {
            insertBooking(db, accounts[i % 5]!, {
                source: "import", status: "booked", booking_date: addDaysIso("2026-12-20", -(i % 5400)), amount: -100 - (i % 7),
                counterparty_name: `Laden ${i % 900}`, remittance: `Rechnung ${i} vom Kauf in der Filiale Musterstadt`, booking_text: "Kartenzahlung", first_seen_at: "2026-12-01T00:00:00.000Z",
            });
        }
    })();
}, 120_000);

afterAll(() => t.close());

it("answers accounts, balance series and the first bookings without holding up the server", async () => {
    const median = async (url: string) => {
        const times: number[] = [];
        for (let i = 0; i < 4; i++) {
            const start = performance.now();
            expect((await api("GET", url)).status).toBe(200);
            times.push(performance.now() - start);
        }
        return times.slice(1).sort((a, b) => a - b)[1]!;
    };
    const took = {
        accounts: await median("/api/accounts"),
        series: await median("/api/stats/series?scope=all&days=365"),
        list: await median("/api/transactions?scope=all&limit=200"),
    };
    if (process.env.MBM_TIMES) process.stderr.write(`TIMES ${JSON.stringify(took)}\n`);
    expect(took.accounts + took.series + took.list).toBeLessThan(1500);
    const list = (await api<{ items: unknown[]; count: number; truncated: boolean; total: number }>("GET", "/api/transactions?scope=all&limit=200")).body;
    expect([list.items.length, list.count, list.truncated]).toEqual([200, COUNT, true]);
});

it("counts and adds up the same whether the database does or a search reads every booking", async () => {
    const db = t.vault.database;
    const small = (await api<{ id: number }>("POST", "/api/accounts", { name: "Klein", openingBalance: 0 })).body.id;
    const category = (await api<{ id: number }>("POST", "/api/categories", { name: "Einkauf", parentId: null, icon: "coffee", color: "orange" })).body.id;
    const add = (day: number, amount: number, status: "booked" | "pending" = "booked") =>
        insertBooking(db, small, { source: "import", status, booking_date: `2026-12-${String(day).padStart(2, "0")}`, amount, counterparty_name: "Laden", remittance: `Kauf ${day}`, first_seen_at: "2026-12-01T00:00:00.000Z" }, {});
    const ids = [add(1, -500), add(2, 700), add(2, -250), add(3, -90, "pending"), add(4, 0), add(5, -40)];
    db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, -500, 'manual')").run(ids[0], category);
    db.prepare("UPDATE transactions SET deleted_at = '2026-12-06T00:00:00.000Z' WHERE id = ?").run(ids[5]);
    type List = { items: { id: number }[]; count: number; total: number; truncated: boolean };
    const list = async (query: string) => {
        const r = await api<List>("GET", `/api/transactions?${query}`);
        expect(r.status, query).toBe(200);
        return { ids: r.body.items.map((x) => x.id), count: r.body.count, total: r.body.total, truncated: r.body.truncated };
    };
    const filters = ["", "&limit=2", "&dir=in", "&dir=out", `&category=${category}`, "&category=none", "&stats=reportable", "&stats=internal", "&pending=true", "&deleted=true", "&from=2026-12-02&to=2026-12-03", "&from=2030-01-01"];
    for (const f of filters) {
        const plain = await list(`scope=account:${small}${f}`);
        // A search every booking matches takes the other way
        expect(plain, f).toEqual(await list(`scope=account:${small}${f}&q=${encodeURIComponent("-kommtnichtvor")}`));
    }
    expect(await list(`scope=account:${small}&limit=2`)).toEqual({ ids: [ids[4], ids[3]], count: 5, total: -140, truncated: true });
    expect((await list(`scope=account:${small}&deleted=true`)).ids).toEqual([ids[5]]);
});
