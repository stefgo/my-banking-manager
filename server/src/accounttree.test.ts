import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessLevel, Account, AccountGroup, CounterLinkPreview, Topic, TransactionList, User } from "@mbm/shared";
import { insertTestBooking } from "./testing/bookings.js";
import { apiFor, confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

// The tree of accounts is each user's own: groups, order and what is set by group.

type Api = ReturnType<typeof apiFor>;

let t: TestApp;
let anna: Api;
let ben: Api;
let secret = "";
let benId = 0;
let bensSession = "";
let giro = 0;
let cash = 0;
let depot = 0;

const db = () => t.vault.database;
const group = async (api: Api, name: string, parentId: number | null = null) => (await api<AccountGroup>("POST", "/api/account-groups", { name, parentId })).body.id;
const move = async (api: Api, kind: "group" | "account", id: number, parentId: number | null, index = 0) => (await api("POST", "/api/account-tree/move", { kind, id, parentId, index })).status;
const groups = async (api: Api) => (await api<AccountGroup[]>("GET", "/api/account-groups")).body;
const accounts = async (api: Api) => (await api<Account[]>("GET", "/api/accounts")).body;
const grant = (list: [number, AccessLevel][]) => anna("PUT", `/api/users/${benId}/access`, { role: "member", accounts: list.map(([accountId, level]) => ({ accountId, level })), code: confirmCode(t, secret) });
const listed = async (api: Api, scope: string, q = "") => [...new Set((await api<TransactionList>("GET", `/api/transactions?scope=${scope}&range=all&q=${encodeURIComponent(q)}`)).body.items.map((x) => x.accountId))].sort();

/** The tree as text: "Alltag(Giro Karten())  Bargeld". */
async function tree(api: Api): Promise<string> {
    const [gs, as] = [await groups(api), await accounts(api)];
    const level = (parent: number | null): string =>
        [...gs.filter((g) => g.parentId === parent).map((g) => ({ p: g.position, text: `${g.name}(${level(g.id)})` })), ...as.filter((a) => a.groupId === parent).map((a) => ({ p: a.position, text: a.name }))]
            .sort((a, b) => a.p - b.p)
            .map((x) => x.text)
            .join(" ");
    return level(null);
}

beforeEach(async () => {
    t = await createTestApp();
    ({ api: anna, secret } = await setUpSignedIn(t, undefined, undefined, { defaultAccountGroups: false }));
    const add = async (name: string) => (await anna<Account>("POST", "/api/accounts", { name })).body.id;
    [giro, cash, depot] = [await add("Giro"), await add("Bargeld"), await add("Depot")];
    for (const id of [giro, cash, depot]) insertTestBooking(db(), { account_id: id, booking_date: "2026-11-02", amount: -1000, counterparty_name: "Beispiel GmbH", source: "bank" });
    const access = [{ accountId: giro, level: "read" }, { accountId: cash, level: "read" }];
    benId = (await anna<User>("POST", "/api/users", { name: "Ben", password: "bens-langes-passwort", accounts: access, code: confirmCode(t, secret) })).body.id;
    ({ api: ben, session: bensSession } = await signInCreatedUser(t, "Ben", "bens-langes-passwort"));
});

afterEach(async () => {
    await t.close();
});

describe("the tree of a user", () => {
    it("starts without groups and is built with the level read, unseen by others", async () => {
        const haushalt = await group(anna, "Haushalt");
        expect(await move(anna, "account", giro, haushalt)).toBe(200);
        expect(await tree(ben)).toBe("Giro Bargeld");
        const alltag = await group(ben, "Alltag");
        expect(await tree(ben)).toBe("Giro Bargeld Alltag()");
        expect(await move(ben, "account", cash, alltag)).toBe(200);
        expect(await move(ben, "group", await group(ben, "Karten", alltag), alltag, 0)).toBe(200);
        expect(await move(ben, "group", alltag, null, 0)).toBe(200);
        expect(await tree(ben)).toBe("Alltag(Karten() Bargeld) Giro");
        expect(await tree(anna)).toBe("Bargeld Depot Haushalt(Giro)");
    });

    it("answers a group of somebody else like one that does not exist, wherever one is named", async () => {
        const [theirs, own] = [await group(anna, "Haushalt"), await group(ben, "Alltag")];
        await move(anna, "account", giro, theirs);
        for (const id of [theirs, 9999]) {
            expect((await ben("PATCH", `/api/account-groups/${id}`, { name: "X" })).status).toBe(404);
            expect((await ben("DELETE", `/api/account-groups/${id}`)).status).toBe(404);
            expect((await ben("POST", "/api/account-groups", { name: "X", parentId: id })).status).toBe(404);
            expect((await ben("POST", "/api/accounts", { name: "X", groupId: id })).status).toBe(404);
            expect(await move(ben, "account", giro, id)).toBe(404);
            expect(await move(ben, "group", own, id)).toBe(404);
            expect(await move(ben, "group", id, null)).toBe(404);
            expect((await ben("POST", "/api/sync", { groupId: id })).status).toBe(404);
            expect(await listed(ben, `group:${id}`)).toEqual([]);
        }
        expect(await move(ben, "account", depot, own)).toBe(404);
        expect(db().prepare("SELECT count(*) AS n FROM accounts WHERE name = 'X'").get()).toEqual({ n: 0 });
        // An administrator has no way into the tree of a member either
        expect((await anna("PATCH", `/api/account-groups/${own}`, { name: "X" })).status).toBe(404);
        // Not even the database lets somebody's account lie in a group of somebody else
        expect(() => db().prepare("UPDATE account_views SET group_id = ? WHERE user_id = 1").run(own)).toThrow(/FOREIGN KEY/);
    });

    it("decides what a group stands for, in the list, the search and the links between accounts", async () => {
        const [a, b] = [await group(anna, "Alltag"), await group(ben, "Alltag")];
        await move(anna, "account", giro, a);
        await move(anna, "account", depot, a);
        await move(ben, "account", cash, b);
        expect(await listed(anna, `group:${a}`)).toEqual([giro, depot]);
        expect(await listed(ben, `group:${b}`)).toEqual([cash]);
        expect(await listed(anna, "all", "konto:alltag")).toEqual([giro, depot]);
        expect(await listed(ben, "all", "konto:alltag")).toEqual([cash]);
        db().prepare("UPDATE accounts SET iban = 'DE02120300000000202051' WHERE id = ?").run(depot);
        insertTestBooking(db(), { account_id: giro, booking_date: "2026-11-03", amount: -500, counterparty_iban: "DE02120300000000202051", source: "bank" });
        insertTestBooking(db(), { account_id: depot, booking_date: "2026-11-03", amount: 500, source: "bank" });
        const pairs = async (id: number) => (await anna<CounterLinkPreview>("GET", `/api/counter-links/preview?scope=group:${id}`)).body.pairs.length;
        expect([await pairs(a), await pairs(b)]).toEqual([1, 0]);
    });

    it("keeps the place of an account the user no longer sees", async () => {
        const alltag = await group(ben, "Alltag");
        await move(ben, "account", cash, alltag);
        await move(ben, "account", giro, alltag, 1);
        await ben("PATCH", `/api/accounts/${cash}/view`, { name: "Kasse" });
        await grant([[giro, "read"]]);
        expect(await tree(ben)).toBe("Alltag(Giro)");
        // An index counts what the user sees
        await move(ben, "group", await group(ben, "Karten"), alltag, 0);
        expect(await tree(ben)).toBe("Alltag(Karten() Giro)");
        await grant([[giro, "read"], [cash, "read"]]);
        expect(await tree(ben)).toBe("Alltag(Kasse Karten() Giro)");
        // Also when the group went in the meantime
        await grant([[giro, "read"]]);
        expect((await ben("DELETE", `/api/account-groups/${alltag}`)).status).toBe(200);
        await grant([[giro, "read"], [cash, "read"]]);
        expect(await tree(ben)).toBe("Kasse Karten() Giro");
    });

    it("shows a new account in the group its maker chose, and to others at the end", async () => {
        const [first, second] = [await group(ben, "Alltag"), await group(anna, "Haushalt")];
        const made = (await ben<Account>("POST", "/api/accounts", { name: "Giro", groupId: first })).body;
        expect(made).toMatchObject({ name: "Giro", accountName: "Giro", groupId: first });
        expect(await tree(ben)).toBe("Giro Bargeld Alltag(Giro)");
        await move(anna, "account", depot, second);
        expect(await tree(anna)).toBe("Giro Bargeld Haushalt(Depot) Giro");
    });

    it("refuses a group in itself and more than four levels", async () => {
        const ids: number[] = [];
        for (const name of ["A", "B", "C", "D"]) ids.push(await group(ben, name, ids.at(-1) ?? null));
        expect((await ben("POST", "/api/account-groups", { name: "E", parentId: ids[3] })).status).toBe(400);
        expect(await move(ben, "group", ids[0]!, ids[2]!)).toBe(400);
        expect(await move(ben, "group", await group(ben, "E"), ids[3]!)).toBe(400);
    });

    it("tells only the user, and the log nothing", async () => {
        const told: Topic[] = [];
        const real = t.ctx.events.changed.bind(t.ctx.events);
        t.ctx.events.changed = (...topics: Topic[]) => {
            told.push(...topics);
            real(...topics);
        };
        const before = db().prepare("SELECT count(*) AS n FROM activity_log").get();
        const id = await group(ben, "Alltag");
        await move(ben, "account", giro, id);
        await ben("PATCH", `/api/account-groups/${id}`, { color: "red" });
        await ben("DELETE", `/api/account-groups/${id}`);
        expect(told).toEqual([]);
        expect(db().prepare("SELECT count(*) AS n FROM activity_log").get()).toEqual(before);
    });

    it("tells every connection of the user what to reload, also a second tab of the same browser", async () => {
        const told: Topic[][] = [];
        const ws = await t.app.injectWS("/api/events", { headers: { cookie: bensSession } });
        ws.on("message", (data) => {
            const event = JSON.parse(String(data)) as { type: string; topics?: Topic[] };
            if (event.type === "changed") told.push([...event.topics!].sort());
        });
        const after = async (change: Promise<unknown>) => {
            await change;
            await vi.waitFor(() => expect(told.length).toBeGreaterThan(0));
            return told.splice(0).at(-1);
        };
        // A new group renumbers the accounts beside it
        expect(await after(group(ben, "Alltag"))).toEqual(["accounts", "groups"]);
        expect(await after(move(ben, "account", giro, null))).toEqual(["accounts", "groups"]);
        expect(await after(ben("PATCH", `/api/accounts/${giro}/view`, { color: "red" }))).toEqual(["accounts"]);
        expect(await after(ben("PATCH", `/api/accounts/${giro}/view`, { name: "Haushalt" }))).toEqual(["accounts", "activity", "transactions"]);
        expect(await after(ben("POST", "/api/accounts", { name: "Neu" }))).toEqual(["groups"]);
        ws.terminate();
    });

    it("hides an account for the user only", async () => {
        expect((await ben<Account>("PATCH", `/api/accounts/${giro}/view`, { hidden: true })).body.hidden).toBe(true);
        expect((await accounts(anna)).some((a) => a.hidden)).toBe(false);
        await ben("PATCH", `/api/accounts/${giro}/view`, { hidden: false });
        expect(db().prepare("SELECT count(*) AS n FROM account_views WHERE user_id = ?").get(benId)).toEqual({ n: 0 });
    });

    it("goes with the user and leaves the others alone", async () => {
        const [outer, theirs] = [await group(ben, "Alltag"), await group(anna, "Haushalt")];
        await move(ben, "account", giro, await group(ben, "Karten", outer));
        await move(anna, "account", giro, theirs);
        db().prepare("DELETE FROM users WHERE id = ?").run(benId);
        expect(db().prepare("SELECT user_id AS u FROM account_groups").all()).toEqual([{ u: 1 }]);
        expect(await tree(anna)).toBe("Bargeld Depot Haushalt(Giro)");
        // An account goes from every tree
        expect((await anna("DELETE", `/api/accounts/${giro}`, { code: confirmCode(t, secret), password: "sehr-geheimes-passwort" })).status).toBe(200);
        expect(await tree(anna)).toBe("Bargeld Depot Haushalt()");
    });
});
