// An invented bank for the test server of the apps: the fake connector of the server tests with a
// current account and a savings account. Nothing leaves this computer. The payee's name says how a
// transfer goes, so that every way of it can be tried in the simulator and in the Swift tests:
//
//   Passt fast    the bank knows another spelling: confirm, then approve
//   Passt nicht   the bank knows another name: tick the box, then approve
//   TAN           a TAN to type (123456) instead of the approval in the app
//   Wartet        the approval never comes: cancel it
//   Abgelehnt     the bank refuses after the approval
//   Unbekannt     the answer of the bank gets lost
//
// Any other name matches and is approved after `approvalPolls` queries.

import { randomUUID } from "node:crypto";
import { startFakeConnector, type FakeConnector } from "../server/src/testing/fakeConnector.js";

/** Invented accounts of a bank code that does not exist. */
export const GIRO_IBAN = "DE09123456780001234567";
export const SAVINGS_IBAN = "DE25123456780007654321";

const MONTH_DAYS = [...Array.from({ length: 30 }, (_, i) => i + 1), 99];
const RHYTHM = { minDays: 1, maxDays: 9999, months: [1, 2, 3, 6, 12], monthDays: MONTH_DAYS, weeks: [], weekDays: [] };
const LEAD = { minDays: 1, maxDays: 360 };
const RULES = {
    scheduled: LEAD,
    scheduledChange: LEAD,
    standing: RHYTHM,
    standingChange: { ...RHYTHM, changeable: { payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true } },
};
const capabilities = {
    balance: true, transactions: true, cardTransactions: false, transfer: true, instantTransfer: true, standingOrders: true, scheduledTransfers: true, standingOrdersTan: false, scheduledTransfersTan: false,
    payeeVerification: true, createScheduledTransfer: true, changeScheduledTransfer: true, deleteScheduledTransfer: true, createStandingOrder: true, changeStandingOrder: true, deleteStandingOrder: true, orderRules: RULES,
};
const account = (iban: string, name: string, kind: string, caps: object) => ({ accountNumber: iban.slice(-7), subAccount: "", iban, bic: null, externalId: iban, name, owner: "Anna Muster", currency: "EUR", kind, capabilities: caps });
const ACCOUNTS = [
    account(GIRO_IBAN, "Girokonto", "giro", capabilities),
    account(SAVINGS_IBAN, "Tagesgeld", "savings", { ...capabilities, transfer: false, instantTransfer: false, createScheduledTransfer: false, createStandingOrder: false, orderRules: null }),
];

type Payment = { payeeName: string; instant?: boolean };
type Operation = { payment: Payment; polls: number; data: () => object };

const vop = (result: string, payeeName: string | null = null, explanation = "") => ({ result, payeeName, reason: null, explanation, structured: explanation !== "" });
const vopOf = (p: Payment) =>
    p.payeeName === "Passt fast"
        ? vop("close_match", "Passt genau", "<p>Der Name weicht vom Namen des Kontoinhabers <b>leicht</b> ab.</p>")
        : p.payeeName === "Passt nicht"
          ? vop("no_match", null, "<p>Der Name stimmt nicht mit dem Kontoinhaber überein.</p><ul><li>Bitte prüfe Name und IBAN.</li></ul>")
          : vop("match");
const challengeOf = (p: Payment) => ({
    decoupled: p.payeeName !== "TAN",
    text: p.payeeName === "TAN" ? "Bitte gib die TAN ein, die dein Generator zeigt." : "Bitte gib den Auftrag in deiner App frei.",
    medium: "Testgerät",
    validUntil: "",
    methodName: p.payeeName === "TAN" ? "chipTAN" : "pushTAN",
});

export async function startFakeBank({ approvalPolls }: { approvalPolls: number }): Promise<FakeConnector> {
    const fc = await startFakeConnector();
    const operations = new Map<string, Operation>();
    const standing: object[] = [];
    const scheduled: object[] = [];
    let orders = 0;

    const today = () => new Date().toISOString().slice(0, 10);
    const done = (data: object) => ({ status: "done", data, state: "S" });
    const approval = (id: string, op: Operation) => ({ status: "approval", operationId: id, challenge: challengeOf(op.payment), vop: vopOf(op.payment) });
    const lost = { status: 502, json: { error: "operation_unknown", message: "Unbekannter Vorgang." } };
    const submit = (payment: Payment, data: () => object) => {
        const id = randomUUID();
        const op: Operation = { payment, polls: 0, data };
        operations.set(id, op);
        const check = vopOf(payment);
        return check.result === "match" ? approval(id, op) : { status: "confirm", operationId: id, vop: check };
    };
    const finish = (id: string, op: Operation) => {
        operations.delete(id);
        if (op.payment.payeeName === "Abgelehnt") return { status: 422, json: { error: "bank_error", message: "Auftrag abgelehnt.", bankCodes: [{ code: "9210", text: "Auftrag abgelehnt: Limit überschritten." }] } };
        if (op.payment.payeeName === "Unbekannt") return { status: 502, json: { error: "outcome_unknown", message: "lost" } };
        return done(op.data());
    };

    fc.on("checkBank", () => ({ bankName: "Testbank", bpdVersion: 1, pinTan: true, jobs: [] }));
    fc.on("tanMethods", () => done({ methods: [{ id: "923", name: "pushTAN", decoupled: true, needsMedium: false }] }));
    fc.on("accounts", () => done({ accounts: ACCOUNTS }));
    fc.on("balances", (b: { accounts: { iban: string }[] }) =>
        done({ balances: b.accounts.map((a) => ({ externalId: a.iban, booked: a.iban === GIRO_IBAN ? 248_350 : 750_000, currency: "EUR", date: today(), pending: null, available: null, creditLine: null })) }),
    );
    fc.on("transactions", () => done({ transactions: [] }));
    fc.on("standingOrders", () => done({ orders: standing }));
    fc.on("scheduledTransfers", () => done({ orders: scheduled }));

    fc.on("transfer", (b: { transfer: Payment }) =>
        submit(b.transfer, () => ({ bankMessage: "Auftrag ausgeführt.", reference: "TEST-1", vop: vopOf(b.transfer), unconfirmed: false, converted: false })),
    );
    const create = (list: object[]) => (b: { order: Payment }) =>
        submit(b.order, () => {
            const bankOrderId = `T-${++orders}`;
            list.push({ canChange: true, canDelete: true, currency: "EUR", payeeBic: null, ...b.order, bankOrderId });
            return { bankMessage: "Auftrag vorgemerkt.", reference: null, bankOrderId, vop: vopOf(b.order) };
        });
    fc.on("createStandingOrder", create(standing));
    fc.on("createScheduledTransfer", create(scheduled));

    fc.on("operation", (_, id) => {
        const op = operations.get(id!);
        if (!op) return lost;
        const waits = op.payment.payeeName === "Wartet" || op.payment.payeeName === "TAN" || ++op.polls < approvalPolls;
        return waits ? approval(id!, op) : finish(id!, op);
    });
    fc.on("confirmOperation", (_, id) => {
        const op = operations.get(id!);
        return op ? approval(id!, op) : lost;
    });
    fc.on("operationTan", (b: { tan: string }, id) => {
        const op = operations.get(id!);
        if (!op) return lost;
        if (b.tan === "123456") return finish(id!, op);
        operations.delete(id!);
        return { status: 422, json: { error: "bank_error", message: "TAN ungültig.", bankCodes: [{ code: "9941", text: "TAN ungültig." }] } };
    });
    fc.on("cancelOperation", (_, id) => {
        operations.delete(id!);
        return { ok: true };
    });
    return fc;
}
