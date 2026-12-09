import { describe, expect, it } from "vitest";
import { AccountScope } from "./schemas/profile.js";
import { isScopeList, joinScope, scopeParts, singleAccount, singleGroup } from "./scope.js";

describe("account scope", () => {
    it("takes one, several or all", () => {
        for (const ok of ["all", "group:3", "account:7", "group:3,account:7,account:9"]) expect(AccountScope.safeParse(ok).success).toBe(true);
        for (const bad of ["", "all,account:1", "account:", "account:1,", "konto:1", "group:1;account:2"]) expect(AccountScope.safeParse(bad).success).toBe(false);
        const many = (n: number) => Array.from({ length: n }, (_, i) => `account:${i + 1}`).join(",");
        expect(AccountScope.safeParse(many(50)).success).toBe(true);
        expect(AccountScope.safeParse(many(51)).success).toBe(false);
    });

    it("splits and joins in one way: groups first, each by id, without doubles", () => {
        expect(scopeParts("all")).toEqual([]);
        expect(scopeParts("group:3,account:7")).toEqual([{ kind: "group", id: 3 }, { kind: "account", id: 7 }]);
        expect(joinScope(scopeParts("account:9,group:4,account:7,group:3,account:9"))).toBe("group:3,group:4,account:7,account:9");
        expect(joinScope([])).toBe("all");
    });

    it("knows one account or one group", () => {
        expect(singleAccount("account:7")).toBe(7);
        expect(singleAccount("account:7,account:8")).toBeNull();
        expect(singleAccount("group:7")).toBeNull();
        expect(singleGroup("group:3")).toBe(3);
        expect(singleGroup("group:3,account:1")).toBeNull();
        expect(singleGroup("all")).toBeNull();
        expect(isScopeList("group:3,account:1")).toBe(true);
        expect(isScopeList("account:1")).toBe(false);
    });
});
