import { describe, expect, it } from "vitest";
import type { Account, AccountGroup, InfoDate } from "@mbm/shared";
import { comingDates, currentBalance, dateLabelSuggestions, dateRowsOf, datesFromRows, hasInfo, infoFromRows, labelSuggestions, moveRow, newDateRow, newRow } from "./info";

describe("info rows", () => {
    it("drops empty rows, trims, and keeps the order", () => {
        const rows = [newRow(" Kundennummer ", " 4711 "), newRow("", "  "), newRow("Ansprechpartner", "")];
        const { info, errors } = infoFromRows(rows, "Zeile 1\nZeile 2\n\n  ");
        expect(errors).toEqual({});
        expect(info).toEqual({
            attributes: [
                { key: "Kundennummer", value: "4711" },
                { key: "Ansprechpartner", value: "" },
            ],
            notes: "Zeile 1\nZeile 2",
        });
    });

    it("flags a value without a label and a label used twice", () => {
        const noLabel = newRow(" ", "4711");
        const first = newRow("IBAN", "1");
        const twice = newRow("iban", "2");
        const { errors } = infoFromRows([noLabel, first, twice], "");
        expect(Object.keys(errors).map(Number)).toEqual([noLabel.id, twice.id]);
        expect(errors[twice.id]).toContain("gibt es schon");
    });

    it("moves rows and ignores moves past the ends", () => {
        expect(moveRow(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
        expect(moveRow(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
        expect(moveRow(["a", "b"], 1, 2)).toEqual(["a", "b"]);
    });

    it("suggests labels used elsewhere, once each and without the taken ones", () => {
        const infos = [
            { attributes: [{ key: "Vertragsende", value: "" }, { key: "Kundennummer", value: "" }], notes: "" },
            { attributes: [{ key: "kundennummer", value: "" }, { key: "Ansprechpartner", value: "" }], notes: "" },
        ];
        expect(labelSuggestions(infos, ["  ansprechpartner"])).toEqual(["Kundennummer", "Vertragsende"]);
    });

    it("counts a note of blanks as empty", () => {
        expect(hasInfo({ attributes: [], notes: " \n " })).toBe(false);
        expect(hasInfo({ attributes: [], notes: "x" })).toBe(true);
    });
});

describe("date rows", () => {
    it("drops empty rows, trims, reads amounts and sorts by date", () => {
        const rows = [newDateRow(" Zinsbindung ", "2027-06-30", ""), newDateRow("", "", " "), newDateRow("Rate", "2027-01-15", "-1.250,5"), newDateRow("Bonus", "2027-01-15", "10")];
        const { dates, errors } = datesFromRows(rows);
        expect(errors).toEqual({});
        expect(dates).toEqual([
            { key: "Rate", date: "2027-01-15", amount: -125050, balance: false },
            { key: "Bonus", date: "2027-01-15", amount: 1000, balance: false },
            { key: "Zinsbindung", date: "2027-06-30", amount: null, balance: false },
        ]);
    });

    it("keeps a row with the balance, without the amount typed before", () => {
        const { dates, errors } = datesFromRows([newDateRow("Zinsbindung", "2027-06-30", "zehn", true), newDateRow("", "", "", true)]);
        expect(dates).toEqual([{ key: "Zinsbindung", date: "2027-06-30", amount: null, balance: true }]);
        // A row with the balance alone still wants a label and a date
        expect(Object.values(errors).map((e) => e.field)).toEqual(["key"]);
    });

    it("flags a missing label, a missing date and an amount that is none", () => {
        const noLabel = newDateRow("", "2027-01-01", "");
        const noDate = newDateRow("Ende", "", "");
        const badAmount = newDateRow("Ende", "2027-01-01", "zehn");
        const { dates, errors } = datesFromRows([noLabel, noDate, badAmount]);
        expect(dates).toEqual([]);
        expect(Object.fromEntries(Object.entries(errors).map(([k, e]) => [k, e.field]))).toEqual({ [noLabel.id]: "key", [noDate.id]: "date", [badAmount.id]: "amount" });
    });

    it("turns stored dates into rows and back", () => {
        const dates: InfoDate[] = [
            { key: "Rate", date: "2027-01-15", amount: -125050, balance: false },
            { key: "Ende", date: "2027-06-30", amount: null, balance: false },
            { key: "Saldo", date: "2027-07-01", amount: null, balance: true },
        ];
        const rows = dateRowsOf(dates);
        expect(rows.map((r) => [r.amount, r.balance])).toEqual([["-1.250,50", false], ["", false], ["", true]]);
        expect(datesFromRows(rows).dates).toEqual(dates);
    });

    it("counts dates as information and suggests their labels once each", () => {
        expect(hasInfo({ attributes: [], notes: "", dates: [{ key: "Ende", date: "2027-01-01", amount: null, balance: false }] })).toBe(true);
        const infos = [
            { attributes: [], notes: "", dates: [{ key: "Zinszahlung", date: "2027-01-01", amount: null, balance: false }] },
            {
                attributes: [],
                notes: "",
                dates: [
                    { key: "zinszahlung", date: "2027-02-01", amount: null, balance: false },
                    { key: "Ablauf", date: "2027-03-01", amount: null, balance: true },
                ],
            },
            { attributes: [], notes: "" },
        ];
        expect(dateLabelSuggestions(infos)).toEqual(["Ablauf", "Zinszahlung"]);
    });
});

describe("coming dates", () => {
    const d = (key: string, date: string, balance = false): InfoDate => ({ key, date, amount: null, balance });
    const group = (id: number, parentId: number | null, dates: InfoDate[]): AccountGroup => ({ id, parentId, name: `G${id}`, icon: "folder", color: "neutral", position: id, info: { attributes: [], notes: "", dates } });
    const account = (id: number, groupId: number | null, dates: InfoDate[], closedOn: string | null = null, balance = 0) =>
        ({ id, groupId, name: `A${id}`, closedOn, balance: balance - 700, bookedBalance: balance, info: { attributes: [], notes: "", dates } }) as unknown as Account;
    const groups = [group(1, null, [d("G1", "2026-12-10")]), group(2, 1, [d("G2", "2026-12-05")]), group(3, null, [d("G3", "2026-12-06")])];
    const accounts = [
        account(10, 2, [d("A10 vorbei", "2026-12-03"), d("A10", "2026-12-05"), d("A10 später", "2027-03-01")]),
        account(11, null, [d("A11", "2026-12-04")]),
        account(12, 1, [d("A12 aufgelöst", "2026-12-04")], "2026-11-01"),
    ];
    const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

    it("takes all accounts and groups from today within the days, sorted, without closed accounts", () => {
        expect(keys(comingDates("all", groups, accounts, "2026-12-04", 30, 10))).toEqual(["A11", "G2", "A10", "G3", "G1"]);
        expect(keys(comingDates("all", groups, accounts, "2026-12-04", 30, 2))).toEqual(["A11", "G2"]);
        expect(keys(comingDates("all", groups, accounts, "2026-12-04", 90, 10))).toContain("A10 später");
    });

    it("takes a group with its subgroups and their accounts, or one account", () => {
        expect(keys(comingDates("group:1", groups, accounts, "2026-12-04", 30, 10))).toEqual(["G2", "A10", "G1"]);
        expect(keys(comingDates("group:2", groups, accounts, "2026-12-04", 30, 10))).toEqual(["G2", "A10"]);
        expect(comingDates("account:11", groups, accounts, "2026-12-04", 30, 10)).toEqual([{ key: "A11", date: "2026-12-04", amount: null, balance: false, owner: { kind: "account", id: 11, name: "A11" }, value: null }]);
        expect(comingDates("account:12", groups, accounts, "2026-12-04", 30, 10)).toEqual([]);
    });

    it("takes several groups and accounts", () => {
        expect(keys(comingDates("group:2,account:11", groups, accounts, "2026-12-04", 30, 10))).toEqual(["A11", "G2", "A10"]);
    });

    it("shows the balance of today, without pending bookings, in place of an amount: of the account, or of the open accounts of the group and its subgroups", () => {
        const fixed: InfoDate = { key: "Rate", date: "2026-12-05", amount: -5000, balance: false };
        const gs = [group(1, null, [d("G1", "2026-12-05", true)]), group(2, 1, []), group(3, null, [d("G3", "2026-12-05", true)])];
        const as = [
            account(10, 1, [d("A10", "2026-12-05", true), fixed], null, 100000),
            account(11, 2, [], null, 25000),
            account(12, 2, [d("A12", "2026-12-05", true)], "2026-11-01", 999),
        ];
        const values = Object.fromEntries(comingDates("all", gs, as, "2026-12-04", 30, 10).map((x) => [x.key, x.value]));
        expect(values).toEqual({ G1: 125000, G3: null, A10: 100000, Rate: -5000 });
        expect(currentBalance({ kind: "account", id: 12 }, gs, as)).toBeNull();
        expect(currentBalance({ kind: "group", id: 2 }, gs, as)).toBe(25000);
    });
});
