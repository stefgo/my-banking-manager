import { describe, expect, it } from "vitest";
import type { ConnectorOrderRules, StandingOrderChangeable } from "@mbm/shared";
import { account, transfer, transferAccount } from "../testing/fixtures";
import { checkTransfer, emptyForm } from "./transfer";
import { changeableOf, changedFields, defaultRhythm, draftOf, executionFor, formOf, rebookPayee, rebookTo, statusTone, toAccountOptions, transferToAnyone } from "./transferForm";
import type { OrderRef } from "./ui";

const TODAY = "2026-12-10";
const IBAN = "DE02120300000000202051";

const standing = { minDays: 1, maxDays: 365, months: [1, 3], monthDays: [1, 15], weeks: [], weekDays: [] };
const rules = (over: Partial<ConnectorOrderRules> = {}): ConnectorOrderRules => ({ scheduled: { minDays: 1, maxDays: 90 }, scheduledChange: null, standing, standingChange: null, ...over });

const giro = transferAccount({ id: 1, name: "Girokonto" });
const orders = transferAccount({ id: 2, name: "Gemeinschaftskonto", scheduled: true, standing: true, orderRules: rules() });
const instantOnly = transferAccount({ id: 3, name: "Echtzeitkonto", transfer: false, instant: true });

const previous: OrderRef["previous"] = {
    bankOrderId: "A1",
    payeeName: "Erika Beispiel",
    payeeIban: IBAN,
    payeeBic: null,
    amount: 5000,
    remittance: "Miete",
    executionDate: null,
    recurrence: { firstDate: "2027-01-01", unit: "month", every: 1, executionDay: 1, lastDate: null },
};
const changeOf = (kind: OrderRef["kind"]): OrderRef => ({ kind, orderId: 7, previous, nextDate: null });

describe("form of a draft", () => {
    it("starts empty, from the first account, to send now", () => {
        const f = formOf(null, [giro, orders], TODAY);
        expect(f).toMatchObject({ accountId: "1", payeeName: "", payeeIban: "", amount: "", execution: "now", instant: false, date: "" });
        expect(f.remittance.every((l) => l === "")).toBe(true);
    });

    it("takes over a prefilled transfer in the form's own notation", () => {
        const f = formOf({ accountId: 2, payeeName: "Erika Beispiel", payeeIban: IBAN, amount: 123456, remittance: "Rechnung 42" }, [giro, orders], TODAY);
        expect(f).toMatchObject({ accountId: "2", payeeName: "Erika Beispiel", payeeIban: "DE02 1203 0000 0000 2020 51", amount: "1.234,56" });
        expect(f.remittance[0]).toBe("Rechnung 42");
    });

    it("sends in real time from an account that offers nothing else", () => {
        expect(formOf({ accountId: 3 }, [instantOnly], TODAY).instant).toBe(true);
        expect(formOf({ accountId: 1, instant: true }, [giro], TODAY).instant).toBe(false);
    });

    it("falls back to an execution the account can do", () => {
        expect(formOf({ accountId: 1, execution: "standing" }, [giro], TODAY).execution).toBe("now");
        expect(formOf({ accountId: 2, execution: "standing" }, [orders], TODAY).execution).toBe("standing");
    });

    it("starts a change from the order as it is", () => {
        const f = formOf({ accountId: 2, change: changeOf("standing") }, [giro, orders], TODAY);
        expect(f).toMatchObject({ accountId: "2", execution: "standing", payeeName: "Erika Beispiel", amount: "50,00", unit: "month", every: 1, executionDay: 1, firstDate: "2027-01-01", lastDate: "" });
        expect(formOf({ accountId: 2, change: { ...changeOf("scheduled"), previous: { ...previous, recurrence: null, executionDate: "2027-02-01" } } }, [orders], TODAY)).toMatchObject({ execution: "date", date: "2027-02-01" });
    });
});

describe("rhythm and execution of an account", () => {
    it("offers the first rhythm and day the bank allows", () => {
        expect(defaultRhythm(orders, TODAY)).toEqual({ unit: "month", every: 1, executionDay: 1, firstDate: "2027-01-01" });
        expect(defaultRhythm(giro, TODAY)).toEqual({ unit: "month", every: 1, executionDay: 1, firstDate: "" });
    });

    it("keeps the wanted execution only where the account offers it", () => {
        expect(executionFor(orders, "date")).toBe("date");
        expect(executionFor(giro, "date")).toBe("now");
        expect(executionFor(undefined, "standing")).toBe("now");
    });
});

describe("changes of an order", () => {
    const unchanged = formOf({ accountId: 2, change: changeOf("standing") }, [orders], TODAY);

    it("lists nothing when nothing changed", () => {
        expect(changedFields(unchanged, previous)).toEqual([]);
    });

    it("leaves a long purpose alone when only the amount changes", () => {
        // 139 characters in five lines: cut inside words, and too long once joined with spaces
        const remittance = "Kundennummer 1234567890123 Rechnungsnummer 20261234567890 Vertragsnummer 98765432101234 Zahlungsreferenz RF18539007547034 Dezember Beitrag1";
        const before = { ...previous, remittance };
        const f = { ...formOf({ accountId: 2, change: { ...changeOf("standing"), previous: before } }, [orders], TODAY), amount: "60,00" };
        expect(changedFields(f, before).map((c) => c.label)).toEqual(["Betrag"]);
        expect(checkTransfer(f, false)["tr-purpose"]).toBeUndefined();
    });

    it("lists each changed field with before and after", () => {
        const f = { ...unchanged, amount: "60,00", remittance: ["Miete und Garage", "", "", ""], every: 3 };
        expect(changedFields(f, previous).map((c) => c.label)).toEqual(["Betrag", "Verwendungszweck", "Turnus"]);
        expect(changedFields(f, previous)[1]).toEqual({ label: "Verwendungszweck", before: "Miete", after: "Miete und Garage" });
    });

    it("lets a change touch what the bank allows", () => {
        const fixed: StandingOrderChangeable = { payeeAccount: false, payeeName: false, amount: true, remittance: true, firstDate: false, unit: false, every: true, executionDay: true, lastDate: true };
        const strict = transferAccount({ id: 4, name: "Strenges Konto", standing: true, orderRules: rules({ standingChange: { ...standing, changeable: fixed } }) });
        expect(changeableOf(undefined, strict)).toBeNull();
        expect(changeableOf(changeOf("standing"), strict)).toEqual(fixed);
        expect(changeableOf(changeOf("scheduled"), strict)?.payeeName).toBe(true);
        expect(changeableOf(changeOf("standing"), orders)?.payeeAccount).toBe(true);
    });
});

describe("transfers in the dialog and the history", () => {
    it("turns a sent transfer back into a draft; a change stays a change", () => {
        const t = transfer({ id: 9, accountId: 2, amount: 4200, remittance: "Beitrag" });
        expect(draftOf(t)).toMatchObject({ accountId: 2, amount: 4200, remittance: "Beitrag", payeeIban: IBAN });
        expect(draftOf(t).change).toBeUndefined();
        const changed = transfer({ id: 10, accountId: 2, action: "change", execution: "standing", orderId: 7, previous, recurrence: previous.recurrence });
        expect(draftOf(changed).change).toEqual({ kind: "standing", orderId: 7, previous, nextDate: null });
    });

    it("colours each state", () => {
        expect(statusTone({ status: "executed" })).toBe("ok");
        expect(statusTone({ status: "failed" })).toBe("bad");
        expect(statusTone({ status: "unknown" })).toBe("warn");
        expect(statusTone({ status: "submitting" })).toBe("neutral");
    });
});

describe("a rebooking", () => {
    const GIRO_IBAN = "DE89370400440532013000";
    const mine = [
        account({ id: 1, name: "Girokonto", connectionId: 1, iban: GIRO_IBAN, owner: "Erika Beispiel" }),
        account({ id: 5, name: "PayPal", connectionId: 2 }),
        account({ id: 2, name: "Tagesgeld", connectionId: 1, iban: IBAN, owner: null }),
        account({ id: 3, name: "Bargeld", iban: IBAN }),
        account({ id: 4, name: "Altes Konto", connectionId: 1, iban: GIRO_IBAN, closedOn: "2026-01-01" }),
    ];
    const options = (fromId: string) => toAccountOptions(mine, fromId).map((a) => a.id);

    it("goes to the open bank accounts with an IBAN in the order given, not the one it comes from", () => {
        expect(options("1")).toEqual([2]);
        expect(options("2")).toEqual([1]);
    });

    it("names the holder as the payee, else the name last used for the IBAN, else none", () => {
        expect(rebookPayee(mine[0]!)).toEqual({ payeeName: "Erika Beispiel", payeeIban: "DE89 3704 0044 0532 0130 00", payeeBic: "" });
        expect(rebookPayee(mine[2]!, [{ name: "Erika Gespeichert", iban: IBAN }]).payeeName).toBe("Erika Gespeichert");
        expect(rebookPayee(mine[2]!).payeeName).toBe("");
        expect(rebookPayee(account({ id: 6, name: "X", iban: IBAN, owner: "y".repeat(80) })).payeeName).toHaveLength(70);
    });

    it("takes the payee from the account, and a transfer to anyone starts it afresh", () => {
        const typed = { ...emptyForm("2"), payeeName: "Erika Beispiel", payeeIban: IBAN, amount: "5" };
        expect(transferToAnyone(typed)).toBe(typed);
        const rebook = rebookTo(typed, mine[0]!);
        expect(rebook).toMatchObject({ kind: "rebook", toAccountId: "1", payeeName: "Erika Beispiel", payeeIban: "DE89 3704 0044 0532 0130 00", amount: "5" });
        expect(transferToAnyone(rebook)).toMatchObject({ kind: "transfer", toAccountId: "", payeeName: "", payeeIban: "", amount: "5" });
    });
});
