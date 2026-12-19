import { ConnectorAccount, ConnectorBalance, ConnectorTransaction } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { berlinDay, berlinMidnight } from "./berlin.js";
import { VwBankError } from "./http.js";
import { connectorAccount, connectorBalance, connectorTransaction, connectorTransactions, decimalToCents, futureBookings, NO_FUTURE, noteText, ownerNames } from "./mapping.js";
import type { VwCashflow } from "./schemas.js";
import { callMoneyAccount, fakeBooking, savingAccount } from "./testing/index.js";

describe("days in Berlin", () => {
    it.each([
        ["2026-01-14T23:00:00Z", "2026-01-15"],
        ["2026-07-14T22:00:00Z", "2026-07-15"],
        ["2026-07-14T22:00:00.000Z", "2026-07-15"],
        ["2026-07-14T22:00:00.0000000Z", "2026-07-15"], // as the bank sends it (probe 2026-12-16)
        ["2026-03-28T23:00:00Z", "2026-03-29"], // the day summer time begins
        ["2026-10-24T22:00:00Z", "2026-10-25"], // the day summer time ends
        ["2026-07-15T00:00:00+02:00", "2026-07-15"],
        ["2026-07-15T00:00:00", "2026-07-15"],
        ["2026-07-15", "2026-07-15"],
    ])("%s is %s", (value, day) => {
        expect(berlinDay(value)).toBe(day);
    });

    it.each(["", "15.07.2026", "2026-13-45T00:00:00Z", "heute"])("%s is no day", (value) => {
        expect(berlinDay(value)).toBeNull();
    });

    it("turns a day into the instant of its midnight", () => {
        expect(berlinMidnight("2026-01-15")).toBe("2026-01-14T23:00:00.000Z");
        expect(berlinMidnight("2026-07-15")).toBe("2026-07-14T22:00:00.000Z");
        expect(berlinMidnight("2026-03-29")).toBe("2026-03-28T23:00:00.000Z");
        expect(berlinMidnight("2026-10-25")).toBe("2026-10-24T22:00:00.000Z");
        for (const d of ["2026-03-29", "2026-03-30", "2026-10-25", "2026-10-26", "2026-12-31"]) expect(berlinDay(berlinMidnight(d))).toBe(d);
    });
});

describe("amounts", () => {
    it.each([
        ["1234.56", 123456],
        ["0.5", 50],
        ["7", 700],
        ["0.07", 7],
        ["-3.10", -310],
        [1234.56, 123456],
        [0.1, 10],
    ] as const)("%s is %i cents", (value, cents) => {
        expect(decimalToCents(value)).toBe(cents);
    });

    it.each(["1,50", "1.234", "", "abc", "1e3", null])("%s is no amount", (value) => {
        expect(decimalToCents(value)).toBeNull();
    });
});

describe("accounts", () => {
    it("are savings that only read", () => {
        const a = ConnectorAccount.parse(connectorAccount(callMoneyAccount().account));
        expect(a).toMatchObject({ accountNumber: "0001234567", iban: "DE02120300000000202051", bic: "VOWADE2BXXX", externalId: "DE02120300000000202051", name: "Tagesgeld Plus", owner: "Alex Beispiel", currency: "EUR", kind: "savings" });
        const { balance, transactions, orderRules, ...rest } = a.capabilities;
        expect(balance && transactions).toBe(true);
        expect(orderRules).toBeNull();
        expect(Object.values(rest).every((v) => v === false)).toBe(true);
    });

    it("name a Festgeld without product name after its category", () => {
        expect(connectorAccount(savingAccount().account)).toMatchObject({ name: "Festgeld", owner: "Kim Beispiel" });
    });

    it("fall back to the account number without IBAN", () => {
        expect(connectorAccount({ ...savingAccount().account, Iban: null, Currency: null }).externalId).toBe("0007654321");
    });

    it("read holders by complete name, else first and last name", () => {
        expect(ownerNames([{ CompleteName: "", FirstName: "Alex", LastName: "Beispiel", Title: "" }, { CompleteName: "Kim Beispiel", FirstName: "Kim" }, { FirstName: "Alex", LastName: "Beispiel" }, "x", 7, null])).toBe("Alex Beispiel, Kim Beispiel");
        expect(ownerNames(null)).toBe("");
    });

    it("have the balance of the list, dated in Berlin", () => {
        const b = ConnectorBalance.parse(connectorBalance(callMoneyAccount().account, "2026-12-16"));
        expect(b).toEqual({ externalId: "DE02120300000000202051", booked: 501234, currency: "EUR", date: "2026-12-15", pending: null, available: null, creditLine: null });
        expect(connectorBalance({ ...callMoneyAccount().account, DateOfAccountBalance: null }, "2026-12-16")!.date).toBe("2026-12-16");
        expect(connectorBalance({ ...callMoneyAccount().account, Balance: null }, "2026-12-16")).toBeNull();
    });
});

describe("bookings", () => {
    const [interest, saving, outgoing] = callMoneyAccount().cashflow as [VwCashflow, VwCashflow, VwCashflow];

    it("map a credit with purpose, end-to-end ID and counterparty", () => {
        const t = ConnectorTransaction.parse(connectorTransaction(saving, "EUR"));
        expect(t).toMatchObject({
            bookingDate: "2026-07-15",
            valueDate: "2026-07-15",
            amount: 100000,
            currency: "EUR",
            status: "booked",
            counterpartyName: "Alex Beispiel",
            counterpartyIban: "DE89370400440532013000",
            counterpartyBic: "COBADEFFXXX",
            remittance: "Sparen",
            endToEndId: "E2E-SPAREN-07",
            mandateId: null,
            creditorId: null,
            bookingText: "Gutschrift Echtzeit",
            bankReference: null,
            raw: { format: "vwbank", data: saving },
        });
    });

    it("map a debit as negative, with the national account", () => {
        const t = connectorTransaction(outgoing, "EUR");
        expect(t).toMatchObject({ bookingDate: "2026-12-02", amount: -25050, counterpartyIban: "DE89370400440532013000", counterpartyAccount: "532013000", counterpartyBankCode: "37040044" });
    });

    it("map interest without counterparty", () => {
        expect(connectorTransaction(interest, "EUR")).toMatchObject({ bookingDate: "2026-12-01", amount: 1234, counterpartyName: "", counterpartyIban: null, remittance: "Zinsen November", endToEndId: null });
    });

    it("join several purpose notes and keep the mandate", () => {
        const t = connectorTransaction(
            {
                ...outgoing,
                PaymentNotes: [{ Type: "Standard", Text: "Teil 1" }, { Type: "standard", Text: "Teil 2" }, { Type: "EndToEndReference", Text: "E2E" }, { Type: "Other", Text: "x" }],
                MandateId: "M-1",
                UniqueCreditorId: "DE98ZZZ09999999999",
            },
            "EUR",
        );
        expect(t).toMatchObject({ remittance: "Teil 1 Teil 2", endToEndId: "E2E", mandateId: "M-1", creditorId: "DE98ZZZ09999999999" });
    });

    it("read only the text of a note, not its id or description", () => {
        expect(noteText({ Type: "Standard", Text: " a " })).toBe("a");
        expect(noteText({ Type: "EndToEndReference", Text: "E2E", Id: "3", TypeDescription: "End-to-End-Referenz" })).toBe("E2E");
        expect(noteText({ Type: "Standard" })).toBe("");
    });

    it("take an empty other side as zero", () => {
        expect(connectorTransaction({ ...interest, DebitAmount: "" }, "EUR").amount).toBe(1234);
        expect(connectorTransaction({ ...interest, DebitAmount: "0.00" }, "EUR").amount).toBe(1234);
        expect(connectorTransaction({ ...interest, CreditAmount: "0.00", DebitAmount: null }, "EUR").amount).toBe(0);
    });

    it.each([
        [{ CreditAmount: "1.00", DebitAmount: "2.00" }, "both"],
        [{ CreditAmount: "1,00" }, "CreditAmount"],
        [{ PostingDate: "gestern" }, "PostingDate"],
    ])("refuse a booking that does not fit (%o)", (change, hint) => {
        const err = (() => {
            try {
                connectorTransaction({ ...interest, ...change }, "EUR");
            } catch (e) {
                return e;
            }
        })() as VwBankError;
        expect(err).toBeInstanceOf(VwBankError);
        expect(err.code).toBe("site_changed");
        expect(err.message).toContain(hint);
        expect(err.message).not.toContain("1,00");
    });

    it("leave out what lies before the start", () => {
        expect(connectorTransactions(callMoneyAccount().cashflow, "EUR", "2026-12-01").map((t) => t.bookingDate)).toEqual(["2026-12-01", "2026-12-02"]);
    });
});

describe("bookings dated after today", () => {
    // An instant credit on Saturday 2026-12-19, dated Monday: in the balance at once (probe 2026-12-19)
    const account = { ...callMoneyAccount().account, Balance: "5112.34" };
    const credit = fakeBooking({ PostingDate: "2026-12-20T23:00:00.0000000Z", ValueDate: "2026-12-18T23:00:00.0000000Z", CreditAmount: "100.00", TransactionTypeDescription: "Gutschrift Echtzeit" });
    const answer = (list: VwCashflow[], end: string) => ({ StartBalance: "", EndBalance: end, CashflowList: list });

    it("come as pending with their sum where the balance holds them", () => {
        const f = futureBookings(answer([credit], "5112.34"), account, "2026-12-19");
        expect(f.sum).toBe(10000);
        expect(f.transactions.map((t) => [t.bookingDate, t.valueDate, t.amount, t.status])).toEqual([["2026-12-21", "2026-12-19", 10000, "pending"]]);
    });

    it("stay out where the balance does not hold them, or none lies after today", () => {
        expect(futureBookings(answer([credit], "5212.34"), account, "2026-12-19")).toBe(NO_FUTURE);
        expect(futureBookings(answer([credit], ""), account, "2026-12-19")).toBe(NO_FUTURE);
        expect(futureBookings(answer([credit], "5112.34"), account, "2026-12-21")).toBe(NO_FUTURE);
        expect(futureBookings(answer([], ""), account, "2026-12-19")).toBe(NO_FUTURE);
    });

    it("are taken out of the booked balance and named as pending", () => {
        const f = futureBookings(answer([credit], "5112.34"), account, "2026-12-19");
        expect(connectorBalance(account, "2026-12-19", f)).toMatchObject({ booked: 501234, pending: 10000 });
        expect(connectorBalance(account, "2026-12-19")).toMatchObject({ booked: 511234, pending: null });
    });

    it("leave out of a period what lies after its end", () => {
        expect(connectorTransactions([credit], "EUR", "2026-12-01", "2026-12-19")).toEqual([]);
    });
});
