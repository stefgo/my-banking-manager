import { describe, expect, it } from "vitest";
import type { BankMessage } from "../message/read.js";
import type { FintsState } from "../state.js";
import type { SegmentInput } from "../syntax/types.js";
import { fetchStandingOrders, fetchTransactions, MAX_PAGES, type Send } from "./jobs.js";

const BOOKING = Buffer.from(":60F:C261110EUR0,\r\n:61:2611101110C1,NTRFNONREF\r\n-");
const account = { accountNumber: "1234567", subAccount: "", iban: "DE02120300000000202051", bic: null };
const job = (versions: number[], params: unknown[] = []) => versions.map((version) => ({ version, params, maxCount: 1, minSignatures: 1, securityClass: 0 }));
const state = { bpd: { jobs: { HKKAZ: job([7]), HKCDB: job([1]), HKSPA: job([1], [["J", "J", "N", "urn:iso:std:iso:20022:tech:xsd:pain.001.001.09"]]) } } } as unknown as FintsState;

/** A bank that answers each page with one booking and the touchdown `next` gives (null: the last page, "": 3040 without one). */
function bank(next: (page: number) => string | null): { send: Send; sent: SegmentInput[] } {
    const sent: SegmentInput[] = [];
    const send: Send = async (segments) => {
        sent.push(segments[0]!);
        const touchdown = next(sent.length);
        return {
            segmentCodes: () => (touchdown === null ? [] : [{ code: "3040", ref: "", text: "", params: touchdown ? [touchdown] : [] }]),
            findAll: (id: string) => (id === "HIKAZ" ? [{ id, version: 7, number: 1, elements: [[BOOKING]] }] : []),
        } as unknown as BankMessage;
    };
    return { send, sent };
}
const fetched = async (next: (page: number) => string | null) => {
    const b = bank(next);
    const r = await fetchTransactions(b.send, state, "12030000", account);
    return { pages: b.sent.length, bookings: r.transactions.length, incomplete: r.incomplete };
};

describe("pages of an answer", () => {
    it("follows far more than 50 pages", async () => {
        expect(await fetched((page) => (page < 120 ? `P${page}` : null))).toEqual({ pages: 120, bookings: 120, incomplete: false });
    });

    it("says when the bank did not send all: no end, the same touchdown again, or none", async () => {
        expect(await fetched((page) => `P${page}`)).toEqual({ pages: MAX_PAGES, bookings: MAX_PAGES, incomplete: true });
        expect(await fetched(() => "SAME")).toEqual({ pages: 2, bookings: 2, incomplete: true });
        expect(await fetched(() => "")).toEqual({ pages: 1, bookings: 1, incomplete: true });
    });

    it("refuses half a list of orders, which would remove the rest", async () => {
        await expect(fetchStandingOrders(bank(() => "SAME").send, state, "12030000", account)).rejects.toThrow("nicht vollständig");
    });
});
