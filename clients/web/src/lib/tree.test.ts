import { describe, expect, it } from "vitest";
import type { Account, AccountGroup, Category } from "@mbm/shared";
import { accountTree, accountsInScope, accountsInTreeOrder, prunedTree, treeMembers, categoryColor, categoryPath, categorySubtree, childRows, dropPosition, groupRows, hasBalance, indexCategories, inScope, isChosen, isInSubtree, scopeName, subtreeHasNone, sumBooked } from "./tree";

const NO_INFO = { attributes: [], notes: "", dates: [] };
const group = (id: number, parentId: number | null, position: number, name = `G${id}`): AccountGroup => ({ id, parentId, name, icon: "folder", color: "neutral", position, info: NO_INFO });
const account = (id: number, groupId: number | null, position: number, balance = 0): Account => ({
    id, ident: String(1_000_000_000 + id), kind: "other", connectionId: null, name: `A${id}`, accountName: `A${id}`, bankId: null, icon: "wallet", color: "green", groupId, position, hidden: false, closedOn: null, iban: null, cardNumber: null, owner: null,
    currency: "EUR", openingBalance: 0, balance, bookedBalance: balance, pendingSum: 0, pendingCount: 0, transactionCount: 0, createdAt: "", info: NO_INFO, acceptsCounters: true, unproven: 0, fundingActive: false, fetchedAt: null, bankBalance: null, access: "manage",
});

const groups = [group(1, null, 0, "Privat"), group(2, 1, 0, "Alltag"), group(3, null, 1)];
const accounts = [account(10, 2, 0, 500), account(11, 1, 1, 200), account(12, null, 2, 50)];

describe("accountTree", () => {
    it("mixes groups and accounts in their shared order", () => {
        const tree = accountTree(groups, accounts);
        expect(tree.map((n) => (n.kind === "group" ? `g${n.group.id}` : `a${n.account.id}`))).toEqual(["g1", "g3", "a12"]);
        const privat = tree[0]!;
        expect(privat.kind === "group" && privat.children.map((n) => (n.kind === "group" ? `g${n.group.id}` : `a${n.account.id}`))).toEqual(["g2", "a11"]);
    });

    it("lists the accounts in the order of the sidebar, not by their position alone", () => {
        expect(accountsInTreeOrder(groups, accounts).map((a) => a.id)).toEqual([10, 11, 12]);
        const mixed = [account(20, 3, 0), account(21, 1, 0), account(22, 1, 1)];
        expect(accountsInTreeOrder([group(1, null, 0), group(3, null, 1)], mixed).map((a) => a.id)).toEqual([21, 22, 20]);
        expect(accountsInTreeOrder([], accounts).map((a) => a.id)).toEqual([12, 10, 11]);
    });
});

describe("prunedTree", () => {
    it("keeps the accounts asked for and the groups above them, nothing else", () => {
        const tree = prunedTree(accountTree(groups, accounts), (a) => a.id === 10);
        const { groups: g, accounts: a } = treeMembers(tree);
        expect(g.map((x) => x.id)).toEqual([1, 2]);
        expect(a.map((x) => x.id)).toEqual([10]);
        expect(treeMembers(prunedTree(accountTree(groups, accounts), () => false))).toEqual({ groups: [], accounts: [] });
    });
});

describe("scopes", () => {
    it("collects accounts of a group and its subgroups", () => {
        expect(accountsInScope("group:1", groups, accounts).map((a) => a.id).sort()).toEqual([10, 11]);
        expect(accountsInScope("account:12", groups, accounts).map((a) => a.id)).toEqual([12]);
        expect(accountsInScope("all", groups, accounts)).toHaveLength(3);
        expect(scopeName("group:2", groups, accounts)).toBe("Alltag");
    });

    it("takes several groups and accounts, without what is gone", () => {
        expect(accountsInScope("group:2,account:12,account:99", groups, accounts).map((a) => a.id).sort()).toEqual([10, 12]);
        expect(scopeName("group:2,account:12", groups, accounts)).toBe("Alltag, A12");
        expect(scopeName("group:2,group:3,account:12", groups, accounts)).toBe("Alltag und 2 weitere");
        expect(scopeName("account:12,account:99", groups, accounts)).toBe("A12");
        expect(scopeName("account:99", groups, accounts)).toBe("Unbekannt");
    });

    it("marks nodes below the selected group", () => {
        expect(inScope("group:2", "group:1", groups, accounts)).toBe(true);
        expect(inScope("account:10", "group:1", groups, accounts)).toBe(true);
        expect(inScope("account:12", "group:1", groups, accounts)).toBe(false);
        expect(inScope("group:1", "group:1", groups, accounts)).toBe(false);
    });

    it("marks nodes below each chosen group, not the chosen ones", () => {
        expect(inScope("account:10", "group:2,account:12", groups, accounts)).toBe(true);
        expect(inScope("account:11", "group:2,account:12", groups, accounts)).toBe(false);
        expect(inScope("account:12", "group:2,account:12", groups, accounts)).toBe(false);
        expect(isChosen("account:12", "group:2,account:12")).toBe(true);
        expect(isChosen("account:1", "account:12")).toBe(false);
    });
});

describe("balances", () => {
    const closed = (a: Account): Account => ({ ...a, closedOn: "2026-11-01" });

    it("sums open accounts only", () => {
        expect(sumBooked(accounts)).toBe(750);
        expect(sumBooked([closed(accounts[0]!), accounts[1]!])).toBe(200);
    });

    it("sums the booked balances of open accounts for the head", () => {
        const pending = { ...accounts[0]!, bookedBalance: accounts[0]!.balance + 40 };
        expect(sumBooked([pending, accounts[1]!])).toBe(740);
        expect(sumBooked([closed(pending), accounts[1]!])).toBe(200);
    });

    it("has none without an open account, subgroups included", () => {
        const of = (scope: "group:1" | "group:2" | "group:3", list: Account[]) => hasBalance(accountsInScope(scope, groups, list));
        expect(of("group:1", accounts)).toBe(true);
        // Without accounts
        expect(of("group:3", accounts)).toBe(false);
        // One of two closed: the outer group still has one, the inner one none
        const one = [closed(accounts[0]!), accounts[1]!];
        expect(of("group:1", one)).toBe(true);
        expect(of("group:2", one)).toBe(false);
        // All closed, also in the subgroup
        expect(of("group:1", one.map(closed))).toBe(false);
    });
});

describe("groupRows", () => {
    // 1 open ( 2 open, 3 empty, 4 closed ( 5 empty ) ), 6 empty, 7 closed
    const gs = [group(1, null, 0), group(2, 1, 0), group(3, 1, 1), group(4, 1, 2), group(5, 4, 0), group(6, null, 1), group(7, null, 2)];
    const gone = (id: number, groupId: number) => ({ ...account(id, groupId, 0), closedOn: "2026-11-01" });
    const as = [account(10, 2, 0, 500), gone(11, 4), gone(12, 7), account(13, null, 9, 50)];
    const rows = (cfg: Partial<Parameters<typeof groupRows>[2]> = {}) =>
        groupRows(gs, as, { groupIds: null, rootGroupId: null, depth: 4, empty: "show", closed: "show", ...cfg }).map((r) => `${r.group.id}@${r.depth}`);

    it("lists groups alone, down to the depth", () => {
        expect(rows()).toEqual(["1@0", "2@1", "3@1", "4@1", "5@2", "6@0", "7@0"]);
        expect(rows({ depth: 2 })).toEqual(["1@0", "2@1", "3@1", "4@1", "6@0", "7@0"]);
        expect(rows({ rootGroupId: 4 })).toEqual(["5@0"]);
    });

    it("hides empty groups and groups with closed accounts alone", () => {
        expect(rows({ empty: "hide" })).toEqual(["1@0", "2@1", "4@1", "7@0"]);
        // The empty group below the closed one moves up
        expect(rows({ closed: "hide" })).toEqual(["1@0", "2@1", "3@1", "5@1", "6@0"]);
        expect(rows({ empty: "hide", closed: "hide" })).toEqual(["1@0", "2@1"]);
    });

    it("shows just one kind, or both", () => {
        expect(rows({ empty: "only" })).toEqual(["3@0", "5@0", "6@0"]);
        expect(rows({ closed: "only" })).toEqual(["4@0", "7@0"]);
        expect(rows({ closed: "only", empty: "hide", depth: 1 })).toEqual(["4@0", "7@0"]);
        expect(rows({ empty: "only", closed: "only" })).toEqual(["3@0", "4@0", "5@1", "6@0", "7@0"]);
    });

    it("shows just the picked groups, in tree order and whatever the other settings say", () => {
        expect(rows({ groupIds: [7, 5, 1] })).toEqual(["1@0", "5@1", "7@0"]);
        expect(rows({ groupIds: [5, 6], rootGroupId: 1, depth: 1, empty: "hide" })).toEqual(["5@0", "6@0"]);
        // Dissolved groups are left out
        expect(rows({ groupIds: [2, 99] })).toEqual(["2@0"]);
        expect(rows({ groupIds: [] })).toEqual([]);
    });
});

describe("categories", () => {
    const cat = (id: number, parentId: number | null, color: string | null): Category => ({
        id, parentId, name: `C${id}`, icon: "tag", color, position: id, flow: null, effectiveFlow: "sign", count: 0, info: NO_INFO,
    });
    const idx = indexCategories([cat(1, null, "amber"), cat(2, 1, null), cat(3, 1, "red"), cat(4, null, "neutral"), cat(5, 4, null)]);

    it("takes the parent's colour until a subcategory has its own", () => {
        expect(categoryColor(idx, 2)).toBe("amber");
        expect(categoryColor(idx, 3)).toBe("red");
        expect(categoryColor(idx, null)).toBe("neutral");
    });

    it("names the path", () => {
        expect(categoryPath(idx, 2)).toBe("C1 › C2");
    });

    describe("at any depth", () => {
        // 1 › 2 › 6 › 7, and 4 › 5 › 8
        const deep = indexCategories([
            cat(1, null, "amber"), cat(2, 1, null), cat(3, 1, "red"), cat(4, null, "neutral"), cat(5, 4, null),
            cat(6, 2, null), cat(7, 6, null), cat(8, 5, "blue"),
        ]);

        it("names the whole path", () => {
            expect(categoryPath(deep, 7)).toBe("C1 › C2 › C6 › C7");
        });

        it("takes the colour of the nearest ancestor that has one", () => {
            expect(categoryColor(deep, 7)).toBe("amber");
            expect(categoryColor(deep, 8)).toBe("blue");
        });

        it("collects the whole subtree and knows what lies inside it", () => {
            expect(categorySubtree(deep, 1).sort()).toEqual([1, 2, 3, 6, 7]);
            expect(isInSubtree(deep, 2, 7)).toBe(true);
            expect(isInSubtree(deep, 2, 2)).toBe(true);
            expect(isInSubtree(deep, 2, 3)).toBe(false);
        });
    });
});

describe("dropPosition", () => {
    it("drops into the middle of a row that takes children, before or after at its edges", () => {
        expect(dropPosition(2, 30, true)).toBe("before");
        expect(dropPosition(15, 30, true)).toBe("into");
        expect(dropPosition(28, 30, true)).toBe("after");
        expect(dropPosition(15, 30, false)).toBe("after");
    });
});

describe("Ohne Kategorie in the tree", () => {
    const cat = (id: number, parentId: number | null, position: number): Category => ({
        id, parentId, name: `C${id}`, icon: "tag", color: "green", position, flow: null, effectiveFlow: "sign", count: 0, info: NO_INFO,
    });
    // 1 › (2, 3), 4 › 5
    const items = [cat(1, null, 0), cat(2, 1, 0), cat(3, 1, 2), cat(4, null, 1), cat(5, 4, 0)];
    const ids = (rows: ReturnType<typeof childRows>) => rows.map((r) => (r === "none" ? r : r.id));

    it("sits last on the top level by default", () => {
        const idx = indexCategories(items);
        expect(ids(childRows(idx, null))).toEqual([1, 4, "none"]);
        expect(ids(childRows(idx, 1))).toEqual([2, 3]);
    });

    it("sits at its position below a parent and belongs to its ancestors", () => {
        const idx = indexCategories(items, { parentId: 1, position: 1 });
        expect(ids(childRows(idx, null))).toEqual([1, 4]);
        expect(ids(childRows(idx, 1))).toEqual([2, "none", 3]);
        expect(ids(childRows(indexCategories(items, { parentId: 1, position: 0 }), 1))).toEqual(["none", 2, 3]);
        expect(ids(childRows(indexCategories(items, { parentId: 1, position: null }), 1))).toEqual([2, 3, "none"]);
        expect(subtreeHasNone(idx, 1)).toBe(true);
        expect(subtreeHasNone(idx, 2)).toBe(false);
        expect(subtreeHasNone(idx, 4)).toBe(false);
    });

    it("falls back to the top level when its parent is unknown", () => {
        expect(ids(childRows(indexCategories(items, { parentId: 99, position: 0 }), null))).toEqual([1, 4, "none"]);
    });
});
