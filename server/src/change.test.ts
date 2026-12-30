import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChange } from "./services/change.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
});

afterEach(async () => {
    await t.close();
});

const actor = { userId: 1, userName: "Anna", deviceId: null };
const logged = (action: string) => t.vault.database.prepare("SELECT count(*) AS n FROM activity_log WHERE action = ?").get(action) as { n: number };

describe("a change", () => {
    it("writes all or nothing, and says what it touched", () => {
        const db = t.vault.database;
        expect(() =>
            runChange(db, actor, (c) => {
                c.log("rules_applied");
                c.touch("rules");
                throw new Error("half way");
            }),
        ).toThrow("half way");
        expect(logged("rules_applied").n).toBe(0);

        const { value, changes } = runChange(db, actor, (c) => {
            c.log("rules_applied");
            c.touch("rules", "rules");
            c.touchOwn("unread");
            c.touchUser("groups");
            c.touchProfile();
            c.signOutDevice(7);
            return 42;
        });
        expect(value).toBe(42);
        expect(logged("rules_applied").n).toBe(1);
        expect(changes).toEqual({ topics: ["activity", "rules"], own: ["unread"], user: ["groups"], profile: true, signedOut: [7], access: [] });
    });

    it("assesses the origin of payments once per account and touches what that changes", () => {
        const { changes } = runChange(t.vault.database, actor, (c) => {
            c.assessFunding(999);
            c.assessFunding(999);
        });
        expect(changes.topics.sort()).toEqual(["accounts", "categories", "funding", "transactions"]);
    });

    it("tells the clients only after the commit, and nothing when it fails", async () => {
        const changed = vi.spyOn(t.ctx.events, "changed");
        // Unknown category: the use case fails before it touches anything
        expect((await api("DELETE", "/api/categories/99999")).status).toBe(404);
        expect(changed).not.toHaveBeenCalled();
        const category = await api<{ id: number }>("POST", "/api/categories", { parentId: null, name: "Markt" });
        expect(changed).toHaveBeenLastCalledWith("categories");
        expect((await api("DELETE", `/api/categories/${category.body.id}`)).status).toBe(200);
        expect(changed.mock.lastCall?.sort()).toEqual(["activity", "categories", "rules", "transactions"]);
    });
});

describe("routes the other tests do not call", () => {
    it("announce what they changed", async () => {
        const changed = vi.spyOn(t.ctx.events, "changed");
        const profileChanged = vi.spyOn(t.ctx.events, "profileChanged");
        const signOutDevice = vi.spyOn(t.ctx.events, "signOutDevice");

        const cards = (await api<{ cards: { id: number }[] }>("GET", "/api/profile?client=web")).body.cards;
        expect((await api("PUT", "/api/profile/cards/order", { ids: cards.map((c) => c.id).reverse() })).status).toBe(200);
        expect(profileChanged).toHaveBeenCalledTimes(1);
        expect((await api("DELETE", `/api/profile/cards/${cards[0]!.id}`)).status).toBe(200);
        expect(profileChanged).toHaveBeenCalledTimes(2);

        const category = (await api<{ id: number }>("POST", "/api/categories", { parentId: null, name: "Markt" })).body;
        const a = (await api<{ id: number }>("POST", "/api/rules", { query: "gegenseite:rewe", categoryId: category.id })).body;
        const b = (await api<{ id: number }>("POST", "/api/rules", { query: "gegenseite:aldi", categoryId: category.id })).body;
        expect((await api("PUT", "/api/rules/order", { ids: [b.id, a.id] })).status).toBe(200);
        expect(changed).toHaveBeenLastCalledWith("rules");

        expect((await api("POST", "/api/auth/logout")).status).toBe(200);
        expect(signOutDevice).toHaveBeenCalledTimes(1);
        expect(changed.mock.lastCall).toContain("devices");
        expect(logged("logout").n).toBe(1);
    });
});
