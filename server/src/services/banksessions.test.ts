import { describe, expect, it } from "vitest";
import { BankSessions, CONSENT_MS, OFFERED_MS, OPERATION_MS } from "./banksessions.js";

function sessions() {
    const s = new BankSessions();
    let now = 1_000_000;
    s.clock = () => now;
    return { s, later: (ms: number) => (now += ms) };
}

const op = (userId: number) => ({ userId, loginId: 7, connector: "fints", finish: () => null });
const list = { accounts: [], fetchedAt: "2026-12-10T10:00:00.000Z" };

describe("bank sessions", () => {
    it("gives an operation only to its user, until it runs out", () => {
        const { s, later } = sessions();
        s.addOperation("op-1", op(1));
        expect(s.operation("op-1", 2)).toBeNull();
        expect(s.operation("op-1", 1)).toMatchObject({ loginId: 7 });
        later(OPERATION_MS);
        expect(s.operation("op-1", 1)).toBeNull();
    });

    it("keeps the account list and the names of the TAN methods for a while", () => {
        const { s, later } = sessions();
        s.setOffered(7, 1, list);
        s.setMethodNames(7, 1, new Map([["923", "pushTAN 2.0"]]));
        later(OFFERED_MS - 1);
        expect(s.offered(7)).toEqual(list);
        expect(s.methodName(7, "923")).toBe("pushTAN 2.0");
        later(1);
        expect(s.offered(7)).toBeNull();
        expect(s.methodName(7, "923")).toBeUndefined();
    });

    it("takes an approval once, only for the user who started it, and only in time", () => {
        const { s, later } = sessions();
        s.addConsent("a", { userId: 1, loginId: 7, connectionId: 3 });
        expect(s.takeConsent("a", 2)).toBeNull();
        expect(s.takeConsent("a", 1)).toEqual({ userId: 1, loginId: 7, connectionId: 3 });
        expect(s.takeConsent("a", 1)).toBeNull();
        s.addConsent("b", { userId: 1, loginId: 7, connectionId: 3 });
        later(CONSENT_MS);
        expect(s.takeConsent("b", 1)).toBeNull();
    });

    it("lets a new approval of a login replace the one before", () => {
        const { s } = sessions();
        s.addConsent("a", { userId: 1, loginId: 7, connectionId: 3 });
        s.addConsent("b", { userId: 1, loginId: 7, connectionId: 3 });
        s.addConsent("c", { userId: 1, loginId: 8, connectionId: 4 });
        expect(s.takeConsent("a", 1)).toBeNull();
        expect(s.takeConsent("b", 1)).not.toBeNull();
        expect(s.takeConsent("c", 1)).not.toBeNull();
    });

    it("forgets what a removed user started, and everything when the server locks", () => {
        const { s } = sessions();
        s.addOperation("op-1", op(1));
        s.addOperation("op-2", op(2));
        s.setOffered(7, 1, list);
        s.setOffered(8, 2, list);
        s.dropUser(1);
        expect(s.operation("op-1", 1)).toBeNull();
        expect(s.offered(7)).toBeNull();
        expect(s.operation("op-2", 2)).not.toBeNull();
        expect(s.offered(8)).toEqual(list);
        s.clear();
        expect(s.size).toBe(0);
    });
});
