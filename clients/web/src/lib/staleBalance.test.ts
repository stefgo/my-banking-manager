import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Account } from "@mbm/shared";
import { staleBalance, staleBalanceLabel, staleBalanceText } from "./staleBalance";

const account = (patch: Partial<Account> = {}): Account => ({
    id: 1, ident: "1000000001", kind: "giro", connectionId: 1, name: "Giro", accountName: "Giro", bankId: null, icon: "landmark", color: "blue", groupId: null, position: 0, hidden: false, access: "manage", closedOn: null, iban: null, cardNumber: null, owner: null,
    currency: "EUR", openingBalance: null, balance: 597846, bookedBalance: 599346, pendingSum: -1500, pendingCount: 1, transactionCount: 8, createdAt: "", info: { attributes: [], notes: "", dates: [] },
    acceptsCounters: false, unproven: 0, fundingActive: false, fetchedAt: null, bankBalance: { day: "2026-12-05", fetchedAt: "2026-12-05T08:00:00.000Z", laterCount: 1, laterSum: -1200 }, ...patch,
});
const plain = (s: string) => s.replace(/\s/g, " ");

// The bank balance is from this year, so its date shows without the year
beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00"));
});
afterAll(() => vi.useRealTimers());

describe("staleBalance", () => {
    it("is there while the bank booked something since its balance", () => {
        expect(staleBalance(account())).toMatchObject({ laterCount: 1 });
    });

    it("is not there without bookings since, nor without a balance of the bank", () => {
        expect(staleBalance(account({ bankBalance: { day: "2026-12-05", fetchedAt: "2026-12-05T08:00:00.000Z", laterCount: 0, laterSum: 0 } }))).toBeNull();
        expect(staleBalance(account({ bankBalance: null }))).toBeNull();
    });

    it("names the day of the balance and what came since, with the balance it would roughly be", () => {
        const a = account();
        const b = staleBalance(a)!;
        expect(staleBalanceLabel(b)).toBe("Saldo der Bank vom 05.12. · seitdem 1 Umsatz");
        expect(plain(staleBalanceText(a, b))).toBe(
            "Beim letzten Abruf hat die Bank keinen Saldo geliefert. Der Kontostand beruht auf ihrem Saldo vom 05.12., seitdem kam 1 Umsatz über −12,00 €. Mit ihm wären es etwa 5.966,46 €; die Tagessalden davor liegen um denselben Betrag daneben. Der nächste Abruf mit Saldo gleicht das aus.",
        );
    });

    it("sums several bookings", () => {
        const a = account({ bankBalance: { day: "2026-12-05", fetchedAt: "2026-12-05T08:00:00.000Z", laterCount: 2, laterSum: -2700 } });
        expect(plain(staleBalanceText(a, staleBalance(a)!))).toContain("seitdem kamen 2 Umsätze über zusammen −27,00 €. Mit ihnen wären es etwa 5.951,46 €");
    });
});
