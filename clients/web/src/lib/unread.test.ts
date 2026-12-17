import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transaction, TransactionList } from "@mbm/shared";
import { transaction } from "../testing/fixtures";
import { queryClient } from "./queries";
import { badgeText, markTxs, unreadLabel } from "./unread";

vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), call: vi.fn(async () => ({})) }));

describe("count badges", () => {
    it("show up to 99 and then 99+", () => {
        expect(badgeText(1)).toBe("1");
        expect(badgeText(99)).toBe("99");
        expect(badgeText(100)).toBe("99+");
    });

    it("read as a sentence", () => {
        expect(unreadLabel(1)).toBe("1 neuer Umsatz");
        expect(unreadLabel(3)).toBe("3 neue Umsätze");
    });
});

describe("marking as read", () => {
    afterEach(() => queryClient.clear());

    it("changes the cached lists and the bookings loaded one by one, and nothing else", async () => {
        const a = transaction({ id: 1, accountId: 1, amount: -500, unread: true });
        const b = transaction({ id: 2, accountId: 1, amount: -700, unread: true });
        const listKey = ["transactions", { accountId: 1 }];
        queryClient.setQueryData(listKey, { items: [a, b] } as unknown as TransactionList);
        queryClient.setQueryData(["transactions", "one", 1], a);
        queryClient.setQueryData(["transactions", "one", 2], b);

        await markTxs([a], false, true);

        const list = queryClient.getQueryData<TransactionList>(listKey)!;
        expect(list.items.map((t) => t.unread)).toEqual([false, true]);
        expect(queryClient.getQueryData<Transaction>(["transactions", "one", 1])?.unread).toBe(false);
        expect(queryClient.getQueryData<Transaction>(["transactions", "one", 2])).toBe(b);
        expect(queryClient.getQueryCache().findAll({ queryKey: ["transactions"] })).toHaveLength(3);
    });
});
