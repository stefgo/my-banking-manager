import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { routes, type AccessGrant, type AccessLevel, type Account, type ActivityEntry, type RouteDef, type Transaction, type TransactionList, type UnreadCounts, type User } from "@mbm/shared";
import type { Role } from "@mbm/shared";
import { viewerOf } from "./services/access.js";
import { insertTestBooking } from "./testing/bookings.js";
import { apiFor, confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

// Rights of the users: what each route asks for, and that nothing of an account a member does not
// see reaches them in any answer.

type Api = ReturnType<typeof apiFor>;

/** Texts and amounts of the hidden account; none of them may be in an answer to a member. */
const HIDDEN = {
    account: "Geheimkonto",
    iban: "DE02120300000000202051",
    group: "Geheimgruppe",
    party: "Verborgen GmbH",
    payeeIban: "DE75512108001245126199",
    remittance: "Verdeckter Zweck",
    file: "geheim.csv",
    mandate: "MANDAT-GEHEIM",
    order: "Heimlicher Dauerauftrag",
    transfer: "Heimlicher Empfänger",
    connection: "Verdeckte Bank",
    rule: "Regel Geheim",
    ownName: "Annas Spitzname",
    shownGroup: "Annas Haushalt",
};
const HIDDEN_AMOUNTS = [7654321, 6543217, 5432176, 4321765];

let t: TestApp;
let anna: Api;
let ben: Api;
let secret = "";
let benId = 0;
let ids: { shown: number; hidden: number; second: number; shownTx: number; hiddenTx: number; pairShown: number; pairHidden: number; hiddenTransfer: number; hiddenStanding: number; hiddenImport: number; shownGroup: number; hiddenGroup: number };

const db = () => t.vault.database;
const grant = (accounts: { accountId: number; level: AccessLevel }[], role: Role = "member") => anna("PUT", `/api/users/${benId}/access`, { role, accounts, code: confirmCode(t, secret) });

beforeEach(async () => {
    t = await createTestApp();
    ({ api: anna, secret } = await setUpSignedIn(t));
    const shownGroup = (await anna<{ id: number }>("POST", "/api/account-groups", { name: HIDDEN.shownGroup })).body.id;
    const hiddenGroup = (await anna<{ id: number }>("POST", "/api/account-groups", { name: HIDDEN.group })).body.id;
    const account = async (name: string, groupId: number) => (await anna<Account>("POST", "/api/accounts", { name, groupId })).body.id;
    const shown = await account("Haushaltskonto", shownGroup);
    const second = await account("Kasse", shownGroup);
    const hidden = await account(HIDDEN.account, hiddenGroup);
    db().prepare("UPDATE accounts SET iban = ? WHERE id = ?").run(HIDDEN.iban, hidden);
    // What Anna calls an account Ben does see is hers alone
    expect((await anna("PATCH", `/api/accounts/${shown}/view`, { name: HIDDEN.ownName })).status).toBe(200);
    const day = new Date().toISOString().slice(0, 10);
    const book = (account_id: number, amount: number, counterparty_name: string, more: Record<string, unknown> = {}) => insertTestBooking(db(), { account_id, booking_date: day, amount, counterparty_name, remittance: "Einkauf", source: "bank", ...more });
    const shownTx = book(shown, -1250, "Bäckerei Huber", { counterparty_iban: "DE89370400440532013000" });
    const hiddenTx = book(hidden, -HIDDEN_AMOUNTS[0]!, HIDDEN.party, { counterparty_iban: HIDDEN.payeeIban, remittance: HIDDEN.remittance, mandate_id: HIDDEN.mandate });
    const pairHidden = book(hidden, -5000, HIDDEN.party, { remittance: HIDDEN.remittance });
    const pairShown = book(shown, 5000, "Übertrag");
    expect((await anna("POST", `/api/transactions/${pairHidden}/counter/link`, { transactionId: pairShown })).status).toBe(200);
    const imported = await anna<{ importId: number }>("POST", `/api/accounts/${hidden}/import`, {
        fileName: HIDDEN.file,
        content: `Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck\n01.10.2026;-65432,17;${HIDDEN.party};${HIDDEN.remittance}`,
    });
    expect(imported.status).toBe(200);
    db().prepare("INSERT INTO payees (name, iban, created_at) VALUES (?, ?, ?)").run(HIDDEN.transfer, HIDDEN.payeeIban, day);
    const hiddenTransfer = Number(
        db()
            .prepare(
                `INSERT INTO transfers (request_id, account_id, created_by_name, payee_name, payee_iban, amount, remittance, end_to_end_id, status, created_at, updated_at, finished_at)
                 VALUES (?, ?, 'Anna', ?, ?, ?, ?, 'E2E-1', 'executed', ?, ?, ?)`,
            )
            .run(randomUUID(), hidden, HIDDEN.transfer, HIDDEN.payeeIban, HIDDEN_AMOUNTS[2], HIDDEN.remittance, `${day}T08:00:00.000Z`, `${day}T08:00:00.000Z`, `${day}T08:00:00.000Z`).lastInsertRowid,
    );
    const hiddenStanding = Number(
        db()
            .prepare(
                `INSERT INTO standing_orders (account_id, bank_order_id, payee_name, payee_iban, amount, remittance, unit, every, execution_day, first_date, can_change, can_delete, fetched_at)
                 VALUES (?, 'O1', ?, ?, ?, ?, 'month', 1, 1, '2026-01-01', 1, 1, ?)`,
            )
            .run(hidden, HIDDEN.order, HIDDEN.payeeIban, HIDDEN_AMOUNTS[3], HIDDEN.remittance, `${day}T08:00:00.000Z`).lastInsertRowid,
    );
    const connection = Number(db().prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES (?, 'fints', 'Bank', 'landmark', 'blue', ?)").run(HIDDEN.connection, day).lastInsertRowid);
    db().prepare("INSERT INTO fints_connections (connection_id, blz, fints_url) VALUES (?, '12030000', 'https://bank.example.invalid/fints')").run(connection);
    db().prepare("UPDATE accounts SET connection_id = ?, external_id = 'GEHEIM-1', opening_balance = NULL WHERE id = ?").run(connection, hidden);
    const created = await anna<User>("POST", "/api/users", { name: "Ben", password: "bens-langes-passwort", accounts: [{ accountId: shown, level: "read" }], code: confirmCode(t, secret) });
    expect(created).toMatchObject({ status: 200, body: { role: "member" } });
    benId = created.body.id;
    ben = (await signInCreatedUser(t, "Ben", "bens-langes-passwort")).api;
    ids = { shown, hidden, second, shownTx, hiddenTx, pairShown, pairHidden, hiddenTransfer, hiddenStanding, hiddenImport: imported.body.importId, shownGroup, hiddenGroup };
});

afterEach(async () => {
    await t.close();
});

const signedIn = Object.entries(routes as Record<string, RouteDef>).filter(([, d]) => d.access === "user" || d.access === "session");
const pathOf = (d: RouteDef, id: number | string) => d.path.replace(":kind", "standing").replace(":field", "remittance").replace(":key", "theme").replace(":id", String(id));

/** The record of each kind in the hidden account. */
const hiddenRecord = (of: string): number =>
    ({ account: ids.hidden, transaction: ids.hiddenTx, import: ids.hiddenImport, transfer: ids.hiddenTransfer, order: ids.hiddenStanding, funding: 999 })[of]!;

describe("the right of each route", () => {
    it("is given for every route a signed-in user calls, and only there", () => {
        for (const [name, d] of Object.entries(routes as Record<string, RouteDef>)) expect(d.right === null, name).toBe(d.access === "none" || d.access === "unlocked");
    });

    it("is not checked by account only where that is known", () => {
        // A new route of these kinds: does its handler filter by `viewer`, or hold no data of accounts? Then add it here.
        const named = (right: string) => signedIn.filter(([, d]) => d.right === right).map(([name]) => name).sort();
        expect(named("scoped")).toMatchSnapshot();
        expect(named("any")).toMatchSnapshot();
        expect(named("own")).toMatchSnapshot();
    });

    it("keeps members from everything of administrators", async () => {
        const list = signedIn.filter(([, d]) => d.right === "admin");
        expect(list.length).toBeGreaterThan(30);
        for (const [name, d] of list) expect(await ben(d.method, pathOf(d, 1), d.method === "GET" ? undefined : {}), name).toMatchObject({ status: 403, body: { error: "no_permission" } });
    });

    it("answers a record of a hidden account like one that does not exist", async () => {
        for (const [name, d] of signedIn) {
            if (typeof d.right !== "object" || d.right === null) continue;
            const hidden = await ben(d.method, pathOf(d, hiddenRecord(d.right.of)), d.method === "GET" ? undefined : {});
            const missing = await ben(d.method, pathOf(d, 987654), d.method === "GET" ? undefined : {});
            expect(hidden.status, name).toBe(404);
            expect(hidden, name).toEqual(missing);
        }
    });

    it("asks for the level: too low a one is refused, the right one passes the check", async () => {
        const order: AccessLevel[] = ["read", "edit", "manage"];
        const seen = new Set<string>();
        for (const level of order) {
            expect((await grant([{ accountId: ids.hidden, level }])).status).toBe(200);
            for (const [name, d] of signedIn) {
                if (typeof d.right !== "object" || d.right === null || d.right.of === "funding") continue;
                const enough = order.indexOf(level) >= order.indexOf(d.right.account);
                // What passes and writes would change the records of the next routes: only reads are run
                if (enough && d.method !== "GET") continue;
                const res = await ben<{ error?: string }>(d.method, pathOf(d, hiddenRecord(d.right.of)), d.method === "GET" ? undefined : {});
                if (enough) expect(res.body.error, `${name} with ${level}`).not.toBe("no_permission");
                else expect(res, `${name} with ${level}`).toMatchObject({ status: 403, body: { error: "no_permission" } });
                seen.add(name);
            }
        }
        expect(seen.size).toBeGreaterThan(30);
    });
});

describe("what a member gets to see", () => {
    /** Every answer to a member, for lists over all accounts and for the ids of the hidden one. */
    async function answers(api: Api): Promise<Map<string, string>> {
        const queries: Record<string, string[]> = {
            listTransactions: ["scope=all&range=all", `scope=account:${ids.hidden}&range=all`, `scope=group:${ids.hiddenGroup}&range=all`, "scope=all&range=all&q=Verborgen"],
            series: ["scope=all&range=all", `scope=account:${ids.hidden}&range=all`],
            flows: ["scope=all&range=all", `scope=account:${ids.hidden}&range=all`],
            cashflow: ["scope=all&from=2026-01-01&to=2027-12-31"],
            categorySums: ["scope=all&from=2026-01-01&to=2027-12-31"],
            forecast: ["scope=all", `scope=account:${ids.hidden}`],
            listOrders: ["scope=all", `scope=account:${ids.hidden}`],
            upcomingOrders: ["scope=all&days=90", `scope=account:${ids.hidden}&days=90`],
            payees: ["", `accountId=${ids.hidden}`],
            listTransfers: ["limit=50", `accountId=${ids.hidden}&limit=50`],
            activity: ["limit=100", `limit=100&kind=transaction&ref=${ids.pairShown}`, `limit=100&kind=transaction&ref=${ids.pairHidden}`],
            searchBanks: ["q=xyz"],
            clientSettings: ["client=web"],
            profile: ["client=web"],
        };
        const out = new Map<string, string>();
        for (const [name, d] of signedIn) {
            if (d.method !== "GET") continue;
            const urls = d.path.includes(":id")
                ? [ids.shown, ids.hidden, ids.shownTx, ids.hiddenTx, ids.pairShown, ids.pairHidden, ids.hiddenTransfer, ...Array.from({ length: 12 }, (_, i) => i + 1)].map((id) => pathOf(d, id))
                : (queries[name] ?? [""]).map((q) => (q ? `${d.path}?${q}` : d.path));
            for (const url of urls) out.set(`${name} ${url}`, JSON.stringify((await api(d.method, url)).body ?? null));
        }
        return out;
    }

    const leaks = (all: Map<string, string>) =>
        [...all].flatMap(([url, text]) => {
            const names = Object.values(HIDDEN).filter((v) => text.includes(v));
            const amounts = HIDDEN_AMOUNTS.filter((a) => new RegExp(`(?<!\\d)-?${a}(?!\\d)`).test(text));
            return [...names, ...amounts].map((v) => `${url}: ${v}`);
        });

    it("never holds anything of a hidden account, whatever the level on the others", async () => {
        expect((await anna("POST", "/api/rules", { name: HIDDEN.rule, query: "Verborgen", actions: {} })).status).toBeLessThan(500);
        // The search finds what it looks for: with the rights of an administrator all of it is there
        expect(leaks(await answers(anna)).length).toBeGreaterThan(20);
        for (const level of ["read", "edit", "manage"] as const) {
            expect((await grant([{ accountId: ids.shown, level }])).status).toBe(200);
            expect(leaks(await answers(ben)), level).toEqual([]);
        }
    });

    it("are their accounts with their level, their own groups, and figures over these only", async () => {
        const accounts = (await ben<Account[]>("GET", "/api/accounts")).body;
        expect(accounts.map((a) => [a.id, a.access])).toEqual([[ids.shown, "read"]]);
        expect((await ben<{ id: number }[]>("GET", "/api/account-groups")).body).toEqual([]);
        const all = (await ben<TransactionList>("GET", "/api/transactions?scope=all&range=all")).body;
        expect(all.items.every((x) => x.accountId === ids.shown)).toBe(true);
        const figures = async (api: Api, scope: string) => (await api("GET", `/api/stats/cashflow?scope=${scope}&from=2026-01-01&to=2027-12-31`)).body;
        expect(await figures(ben, "all")).toEqual(await figures(anna, `account:${ids.shown}`));
    });

    it("of a pair with a hidden account is that there is one, not with whom", async () => {
        const tx = (await ben<Transaction>("GET", `/api/transactions/${ids.pairShown}`)).body;
        expect(tx.counter).toMatchObject({ accountId: ids.hidden });
        expect((await ben("GET", `/api/transactions/${ids.pairHidden}`)).status).toBe(404);
    });
});

describe("actions across accounts", () => {
    it("on several bookings are refused as a whole if one is hidden or may not be edited", async () => {
        await grant([{ accountId: ids.shown, level: "edit" }, { accountId: ids.second, level: "read" }]);
        const other = insertTestBooking(db(), { account_id: ids.second, booking_date: "2026-10-01", amount: -100, source: "bank" });
        const { body: category } = await anna<{ id: number }>("POST", "/api/categories", { name: "Essen", icon: "tag", color: "blue", parentId: null });
        const assign = (list: number[]) => ben("PUT", "/api/transactions/category", { ids: list, categoryId: category.id });
        expect((await assign([ids.shownTx, ids.hiddenTx])).status).toBe(404);
        expect((await assign([ids.shownTx, other])).status).toBe(403);
        expect((await anna<Transaction>("GET", `/api/transactions/${ids.shownTx}`)).body.categoryId).toBeNull();
        expect((await assign([ids.shownTx])).status).toBe(200);
        expect((await ben("POST", "/api/transactions/read", { ids: [ids.hiddenTx], unread: true })).status).toBe(404);
    });

    it("need the level edit on both sides of a pair", async () => {
        await grant([{ accountId: ids.shown, level: "manage" }]);
        expect((await ben("DELETE", `/api/transactions/${ids.pairShown}/counter?mode=keep`)).status).toBe(403);
        expect((await ben("POST", `/api/transactions/${ids.shownTx}/counter`, { accountId: ids.hidden, categoryId: null })).status).toBe(404);
        expect((await ben("POST", `/api/transactions/${ids.shownTx}/counter/link`, { transactionId: ids.hiddenTx })).status).toBe(404);
        await grant([{ accountId: ids.shown, level: "edit" }, { accountId: ids.hidden, level: "read" }]);
        expect((await ben("DELETE", `/api/transactions/${ids.pairShown}/counter?mode=keep`)).status).toBe(403);
        await grant([{ accountId: ids.shown, level: "edit" }, { accountId: ids.hidden, level: "edit" }]);
        expect((await ben("DELETE", `/api/transactions/${ids.pairShown}/counter?mode=keep`)).status).toBe(200);
    });

    it("never change or delete a counter booking in an account that may not be edited", async () => {
        await grant([{ accountId: ids.shown, level: "manage" }]);
        const cash = (await anna<{ id: number }>("POST", "/api/accounts", { name: "Kasse", openingBalance: 0 })).body.id;
        const origin = insertTestBooking(db(), { account_id: ids.shown, booking_date: "2026-10-02", amount: -700, source: "bank" });
        const made = (await anna<Transaction>("POST", `/api/transactions/${origin}/counter`, { accountId: cash, categoryId: null })).body;
        const kept = async () => (await anna<Transaction>("GET", `/api/transactions/${made.id}`)).body;
        for (const levels of [[], [{ accountId: cash, level: "read" as const }]]) {
            await grant([{ accountId: ids.shown, level: "manage" }, ...levels]);
            expect((await ben("PATCH", `/api/transactions/${origin}`, { amount: -99900 })).status).toBe(403);
            expect((await ben("PATCH", `/api/transactions/${origin}`, { bookingDate: "2026-10-05" })).status).toBe(403);
            expect((await ben("DELETE", `/api/transactions/${origin}`)).status).toBe(403);
            expect(await kept()).toMatchObject({ amount: 700, bookingDate: "2026-10-02", deletedAt: null });
        }
        await grant([{ accountId: ids.shown, level: "manage" }, { accountId: cash, level: "edit" }]);
        expect((await ben("PATCH", `/api/transactions/${origin}`, { amount: -900 })).status).toBe(200);
        expect(await kept()).toMatchObject({ amount: 900 });
        expect((await ben("DELETE", `/api/transactions/${origin}`)).status).toBe(200);
    });

    it("take an import back only with the counter bookings it led to", async () => {
        await grant([{ accountId: ids.shown, level: "manage" }]);
        const cash = (await anna<{ id: number }>("POST", "/api/accounts", { name: "Kasse 2", openingBalance: 0 })).body.id;
        const source = (await anna<{ id: number }>("POST", "/api/accounts", { name: "Quelle", openingBalance: 0 })).body.id;
        const importId = Number(db().prepare("INSERT INTO imports (account_id, file_name, imported_at, user_id, rows, imported, skipped, column_map) VALUES (?, 'test.csv', '2026-10-01T08:00:00.000Z', 1, 1, 1, 0, '{}')").run(source).lastInsertRowid);
        const origin = insertTestBooking(db(), { account_id: source, booking_date: "2026-10-02", amount: -300, source: "import", import_id: importId });
        const made = (await anna<Transaction>("POST", `/api/transactions/${origin}/counter`, { accountId: cash, categoryId: null })).body;
        await grant([{ accountId: source, level: "manage" }]);
        expect((await ben("DELETE", `/api/imports/${importId}`)).status).toBe(403);
        expect((await anna("GET", `/api/transactions/${made.id}`)).status).toBe(200);
        expect((await anna("GET", `/api/transactions/${origin}`)).status).toBe(200);
        await grant([{ accountId: source, level: "manage" }, { accountId: cash, level: "edit" }]);
        expect((await ben("DELETE", `/api/imports/${importId}`)).status).toBe(200);
        expect((await anna("GET", `/api/transactions/${made.id}`)).status).toBe(404);
    });

    it("name no other account in the payment of an origin", async () => {
        await grant([{ accountId: ids.shown, level: "edit" }]);
        expect((await ben("POST", `/api/transactions/${ids.shownTx}/funding/source`, { source: "balance", counterId: ids.hiddenTx })).status).toBe(404);
    });

    it("start no transfer from an account the member may only look at", async () => {
        const send = (accountId: number) => ben("POST", "/api/transfers", { requestId: randomUUID(), accountId, payeeName: "Erika Mustermann", payeeIban: "DE89370400440532013000", amount: 100, remittance: "Test" });
        expect(await send(ids.shown)).toMatchObject({ status: 403, body: { error: "no_permission" } });
        expect((await send(ids.hidden)).status).toBe(404);
    });
});

describe("granting", () => {
    it("gives whoever adds an account the level manage", async () => {
        const { body } = await ben<Account>("POST", "/api/accounts", { name: "Bens Sparschwein" });
        expect(viewerOf(db(), benId).levels.get(body.id)).toBe("manage");
        expect((await ben("PATCH", `/api/accounts/${body.id}`, { openingBalance: 500 })).status).toBe(200);
        expect((await ben("POST", "/api/accounts", { name: "Woanders", groupId: ids.hiddenGroup })).status).toBe(404);
    });

    it("needs a code, writes the log and works from the side of the account too", async () => {
        expect((await anna("PUT", `/api/users/${benId}/access`, { role: "member", accounts: [] })).status).toBe(400);
        expect((await anna("PUT", `/api/accounts/${ids.second}/access`, { users: [{ userId: benId, level: "edit" }], code: confirmCode(t, secret) })).status).toBe(200);
        const grants = (await anna<AccessGrant[]>("GET", "/api/access")).body;
        expect(grants).toEqual([{ userId: benId, accountId: ids.shown, level: "read" }, { userId: benId, accountId: ids.second, level: "edit" }]);
        const log = (await anna<ActivityEntry[]>("GET", "/api/activity?limit=20")).body;
        expect(log.find((e) => e.action === "access_changed")).toMatchObject({ userName: "Anna", target: "Ben" });
        expect((await anna("PUT", `/api/accounts/${ids.second}/access`, { users: [], code: confirmCode(t, secret) })).status).toBe(200);
        expect((await ben("GET", `/api/transactions?scope=account:${ids.second}&range=all`)).body).toMatchObject({ items: [] });
    });

    it("makes nothing new for the member, and withdrawing removes their read state", async () => {
        const counts = async () => (await ben<UnreadCounts>("GET", "/api/transactions/unread")).body;
        await grant([{ accountId: ids.second, level: "read" }]);
        expect((await counts()).total).toBe(0);
        const csv = "Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck\n02.10.2026;-12,50;Kiosk;Zeitung";
        await anna("POST", `/api/accounts/${ids.second}/import`, { fileName: "a.csv", content: csv });
        await anna("POST", `/api/accounts/${ids.shown}/import`, { fileName: "b.csv", content: csv });
        expect(await counts()).toEqual({ accounts: [{ accountId: ids.second, count: 1 }], total: 1 });
        await grant([]);
        expect((db().prepare("SELECT count(*) AS n FROM transaction_unread WHERE user_id = ?").get(benId) as { n: number }).n).toBe(0);
        await grant([{ accountId: ids.second, level: "read" }]);
        expect((await counts()).total).toBe(0);
    });

    it("tells the clients of the user at once", async () => {
        const told: number[] = [];
        const real = t.ctx.events.accessChanged.bind(t.ctx.events);
        t.ctx.events.accessChanged = (userId: number) => {
            told.push(userId);
            real(userId);
        };
        await grant([]);
        expect(told).toEqual([benId]);
        expect((await ben("GET", `/api/transactions/${ids.shownTx}`)).status).toBe(404);
        // Nothing changed: nobody is told
        await grant([]);
        expect(told).toEqual([benId]);
    });

    it("is refused while a transfer of the user runs from an account they would lose", async () => {
        await grant([{ accountId: ids.shown, level: "edit" }]);
        const real = t.ctx.transfers.activeOf.bind(t.ctx.transfers);
        t.ctx.transfers.activeOf = (userId, on) => userId === benId && on(ids.shown);
        expect(await grant([{ accountId: ids.shown, level: "read" }])).toMatchObject({ status: 409, body: { error: "transfer_running" } });
        expect((await anna("PUT", `/api/accounts/${ids.shown}/access`, { users: [], code: confirmCode(t, secret) })).status).toBe(409);
        expect((await grant([{ accountId: ids.shown, level: "manage" }])).status).toBe(200);
        t.ctx.transfers.activeOf = real;
    });

    it("keeps the last administrator", async () => {
        const demote = () => anna("PUT", "/api/users/1/access", { role: "member", accounts: [], code: confirmCode(t, secret) });
        expect(await demote()).toMatchObject({ status: 409, body: { error: "last_admin" } });
        expect(await anna("DELETE", "/api/users/1", { code: confirmCode(t, secret) })).toMatchObject({ status: 409 });
        await grant([], "admin");
        expect((await ben<Account[]>("GET", "/api/accounts")).body).toHaveLength(3);
        expect((await demote()).status).toBe(200);
        expect((await anna("GET", "/api/users")).status).toBe(403);
    });

    it("leaves no user behind when an account does not exist", async () => {
        const res = await anna("POST", "/api/users", { name: "Cora", password: "coras-langes-passwort", accounts: [{ accountId: 987654, level: "read" }], code: confirmCode(t, secret) });
        expect(res.status).toBe(400);
        expect((await anna<User[]>("GET", "/api/users")).body.map((u) => u.name)).toEqual(["Anna", "Ben"]);
    });
});

describe("a member's own", () => {
    it("devices and log entries are all they see and may end", async () => {
        const devices = (await ben<{ id: number; userId: number }[]>("GET", "/api/devices")).body;
        expect(devices).toHaveLength(1);
        const annas = (db().prepare("SELECT id FROM devices WHERE user_id = 1").get() as { id: number }).id;
        expect((await ben("DELETE", `/api/devices/${annas}`)).status).toBeGreaterThanOrEqual(403);
        const log = (await ben<ActivityEntry[]>("GET", "/api/activity?limit=100")).body;
        expect(log.every((e) => e.userName === "Ben")).toBe(true);
    });

    it("import makes no categories, which are the administrators'", async () => {
        await grant([{ accountId: ids.shown, level: "edit" }]);
        const content = "Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck\n02.10.2026;-12,50;Kiosk;Zeitung";
        expect((await ben("POST", `/api/accounts/${ids.shown}/import`, { fileName: "a.csv", content, createCategories: true })).status).toBe(403);
        expect((await ben("POST", `/api/accounts/${ids.shown}/import`, { fileName: "a.csv", content })).status).toBe(200);
    });
});
