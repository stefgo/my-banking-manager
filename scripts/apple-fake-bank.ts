// An invented bank for the test server of the apps: the fake connector of the server tests with a
// current account and a savings account. Nothing leaves this computer. The payee's name says how a
// transfer goes, so that every way of it can be tried in the simulator and in the Swift tests:
//
//   Passt fast    the bank knows another spelling: confirm, then approve
//   Passt nicht   the bank knows another name: tick the box, then approve
//   TAN           a TAN to type (123456) instead of the approval in the app
//   Wartet        the approval never comes: cancel it
//   Dauert        the approval takes SLOW_APPROVAL_POLLS queries, so that a test surely sees it waiting
//   Abgelehnt     the bank refuses after the approval
//   Unbekannt     the answer of the bank gets lost
//
// Any other name matches and is approved after `approvalPolls` queries.

import { randomUUID } from "node:crypto";
import { startFakeConnector, type FakeConnector } from "../server/src/testing/fakeConnector.js";

/** Invented accounts of a bank code that does not exist. */
export const GIRO_IBAN = "DE09123456780001234567";
export const SAVINGS_IBAN = "DE25123456780007654321";

/** At 50 ms a query (npm run test:apple) two seconds: a slow CI runner misses a shorter wait. */
const SLOW_APPROVAL_POLLS = 40;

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
type Vop = ReturnType<typeof vop>;
type Operation = { payment: Payment; vop: Vop; polls: number; data: () => object };
type Order = Payment & { iban: string; bankOrderId: string };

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

/** Days from today, and the first of a month so many months ago. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const firstOfMonth = (monthsAgo: number) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1)).toISOString().slice(0, 10);
};
const held = { canChange: true, canDelete: true, currency: "EUR", payeeBic: null, endToEndId: null };
/** Orders the bank holds from the start, for the simulator. */
const STANDING = [
    { ...held, iban: GIRO_IBAN, bankOrderId: "S-1", payeeName: "Hausverwaltung Beispiel", payeeIban: "DE89370400440532013000", amount: 85_000, remittance: "Miete Wohnung 7", firstDate: firstOfMonth(8), unit: "month", every: 1, executionDay: 1, lastDate: null },
    { ...held, iban: GIRO_IBAN, bankOrderId: "S-2", payeeName: "Anna Muster", payeeIban: SAVINGS_IBAN, amount: 15_000, remittance: "Sparrate", firstDate: firstOfMonth(5), unit: "month", every: 1, executionDay: 99, lastDate: null },
];
const SCHEDULED = [{ ...held, iban: GIRO_IBAN, bankOrderId: "D-1", payeeName: "Fahrrad Muster", payeeIban: "DE89370400440532013000", amount: 24_900, remittance: "Rechnung 1234", executionDate: inDays(12) }];

/** `orders`: the bank holds orders already. */
export async function startFakeBank({ approvalPolls, orders: withOrders }: { approvalPolls: number; orders: boolean }): Promise<FakeConnector> {
    const fc = await startFakeConnector();
    const operations = new Map<string, Operation>();
    const standing: Order[] = withOrders ? [...STANDING] : [];
    const scheduled: Order[] = withOrders ? [...SCHEDULED] : [];
    let created = 0;

    const today = () => new Date().toISOString().slice(0, 10);
    const done = (data: object) => ({ status: "done", data, state: "S" });
    const approval = (id: string, op: Operation) => ({ status: "approval", operationId: id, challenge: challengeOf(op.payment), vop: op.vop });
    const lost = { status: 502, json: { error: "operation_unknown", message: "Unbekannter Vorgang." } };
    const submit = (payment: Payment, data: () => object, check = vopOf(payment)) => {
        const id = randomUUID();
        const op: Operation = { payment, vop: check, polls: 0, data };
        operations.set(id, op);
        return check.result === "match" || check.result === "none" ? approval(id, op) : { status: "confirm", operationId: id, vop: check };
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
    const listed = (list: Order[]) => (b: { account: { iban: string } }) => done({ orders: list.filter((o) => o.iban === b.account.iban).map(({ iban: _, ...order }) => order) });
    fc.on("standingOrders", listed(standing));
    fc.on("scheduledTransfers", listed(scheduled));

    fc.on("transfer", (b: { transfer: Payment }) =>
        submit(b.transfer, () => ({ bankMessage: "Auftrag ausgeführt.", reference: "TEST-1", vop: vopOf(b.transfer), unconfirmed: false, converted: false })),
    );
    type Write = { account: { iban: string }; order: Payment & { recurrence?: object }; expected: { bankOrderId: string; payeeName: string } };
    const written = (bankMessage: string, bankOrderId: string, check: Vop) => ({ bankMessage, reference: null, bankOrderId, vop: check });
    /** As the bank lists it: the rhythm beside the payment, not inside. */
    const asListed = ({ recurrence, ...payment }: Write["order"]) => ({ ...payment, ...recurrence });
    const create = (list: Order[]) => (b: Write) =>
        submit(b.order, () => {
            const bankOrderId = `T-${++created}`;
            list.push({ ...held, ...asListed(b.order), iban: b.account.iban, bankOrderId });
            return written("Auftrag vorgemerkt.", bankOrderId, vopOf(b.order));
        });
    /** What the user saw is no longer what the bank holds: nothing is written. */
    const gone = { status: 409, json: { error: "order_changed", message: "Der Auftrag ist bei der Bank nicht mehr so vorhanden." } };
    const find = (list: Order[], b: Write) => list.findIndex((o) => o.bankOrderId === b.expected.bankOrderId);
    const change = (list: Order[]) => (b: Write) => {
        if (find(list, b) < 0) return gone;
        return submit(b.order, () => {
            const at = find(list, b);
            list[at] = { ...list[at]!, ...asListed(b.order) };
            return written("Auftrag geändert.", b.expected.bankOrderId, vopOf(b.order));
        });
    };
    const remove = (list: Order[]) => (b: Write) => {
        if (find(list, b) < 0) return gone;
        const none = vop("none");
        return submit(
            b.expected,
            () => {
                list.splice(find(list, b), 1);
                return written("Auftrag gelöscht.", b.expected.bankOrderId, none);
            },
            none,
        );
    };
    fc.on("createStandingOrder", create(standing));
    fc.on("changeStandingOrder", change(standing));
    fc.on("deleteStandingOrder", remove(standing));
    fc.on("createScheduledTransfer", create(scheduled));
    fc.on("changeScheduledTransfer", change(scheduled));
    fc.on("deleteScheduledTransfer", remove(scheduled));

    fc.on("operation", (_, id) => {
        const op = operations.get(id!);
        if (!op) return lost;
        const { payeeName } = op.payment;
        const needed = payeeName === "Dauert" ? SLOW_APPROVAL_POLLS : approvalPolls;
        const waits = payeeName === "Wartet" || payeeName === "TAN" || ++op.polls < needed;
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
