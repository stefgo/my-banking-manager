import type { ReturnCode } from "../segments/common.js";
import { FintsSyntaxError } from "../syntax/types.js";
import { FintsTransportError } from "../transport/http.js";

/** The bank rejected a message or a job; `codes` are its error codes with its own text. */
export class FintsBankError extends Error {
    constructor(
        readonly codes: ReturnCode[],
        /** The bank took the job itself (0010, 0020) and reports its errors elsewhere in the answer. */
        readonly jobAccepted = false,
    ) {
        super(codes.map((c) => `${c.code} ${c.text}`).join("; ") || "The bank rejected the message");
        this.name = "FintsBankError";
    }

    has(code: string): boolean {
        return this.codes.some((c) => c.code === code);
    }
}

/** Return codes that mean: wrong PIN or access blocked (PIN/TAN B.6). The PIN must not be retried. */
export const PIN_ERROR_CODES = ["9942", "9931", "9930", "9340"];

export class FintsPinError extends FintsBankError {
    constructor(codes: ReturnCode[]) {
        super(codes);
        this.name = "FintsPinError";
    }
}

/** The connector cannot go on without input: no TAN method chosen, no system ID, … */
export class FintsSetupError extends Error {
    constructor(
        readonly reason: "no_tan_method" | "no_bpd" | "dialog_closed" | "no_pending_approval" | "nothing_to_confirm",
        message: string,
    ) {
        super(message);
        this.name = "FintsSetupError";
    }
}

/** Throws the fitting error for the error codes of a bank message, if there are any. */
export function throwIfErrors(errors: ReturnCode[], jobAccepted = false): void {
    if (errors.length === 0) return;
    if (errors.some((c) => PIN_ERROR_CODES.includes(c.code))) throw new FintsPinError(errors);
    throw new FintsBankError(errors, jobAccepted);
}

/** Errors beside an accepted job: for a payment that says neither "refused" nor "executed". */
export const isMixed = (e: unknown): e is FintsBankError => e instanceof FintsBankError && !(e instanceof FintsPinError) && e.jobAccepted;

/**
 * Where a payment's outcome became unknown, for the log:
 *   send            the answer to the message with the payment was lost
 *   vop_poll        the answer to a VoP poll (HKVPP with polling ID) was lost
 *   after_poll      the last poll answer looks like an accepted payment
 *   confirm_send    the answer to HKVPA with the payment, after the user confirmed, was lost
 *   after_confirm   that answer neither asks for an approval nor accepts the payment
 *   no_vop          without VoP: the answer neither asks for an approval nor accepts the payment
 *   deletion        the answer to a deletion neither asks for an approval nor accepts it
 *   approval        an error while the approval ran (TAN, status query) or after it
 */
export type OutcomeUnknownStep = "send" | "vop_poll" | "after_poll" | "confirm_send" | "after_confirm" | "no_vop" | "deletion" | "approval";

/**
 * A payment was sent, but its answer was lost (connection, timeout, unreadable answer) or does not
 * say what happened: the bank may or may not have executed it. Never retried; the user checks the
 * bookings. `detail` is for the log only: return code numbers and error kinds, never bank data.
 */
export class FintsOutcomeUnknownError extends Error {
    constructor(
        readonly step: OutcomeUnknownStep,
        readonly detail = "",
    ) {
        super("The bank's answer to a payment was lost");
        this.name = "FintsOutcomeUnknownError";
    }
}

/** What went wrong, for the log: the error's class and, for the transport, its kind. Never its message. */
export function errorKind(e: unknown): string {
    if (e instanceof FintsTransportError) return `transport:${e.kind}${e.status ? `:${e.status}` : ""}`;
    return e instanceof Error ? e.name : typeof e;
}

/** For payments: a lost, unreadable or contradictory answer (`isMixed`) becomes "outcome unknown"; anything else stays. */
export function lostAnswer(e: unknown, step: OutcomeUnknownStep = "send"): unknown {
    if (isMixed(e)) return new FintsOutcomeUnknownError(step, `mixed:${e.codes.map((c) => c.code).join(",")}`);
    return e instanceof FintsTransportError || e instanceof FintsSyntaxError ? new FintsOutcomeUnknownError(step, errorKind(e)) : e;
}

/**
 * The order to change or delete is gone at the bank or no longer what the user saw. Found before
 * anything was sent; the user fetches the orders again.
 */
export class FintsOrderChangedError extends Error {
    constructor() {
        super("The order differs from the bank's current list");
        this.name = "FintsOrderChangedError";
    }
}
