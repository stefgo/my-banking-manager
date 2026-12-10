// Building blocks for connector operations that wait for the bank or the user: fetch runs
// (services/sync.ts) and transfers (services/transfers.ts) use them. What an error means stays
// with each of them; only the mechanics are shared here.

import type { ConnectorOutcome } from "@mbm/shared";
import type { ConnectorCallError, ConnectorClient } from "./client.js";

/** The user cancelled while the operation waited. */
export class Cancelled extends Error {}

/** Nobody answered in time while the operation waited for the user. */
export class Expired extends Error {}

/** How long an operation waits for the user; the connector drops the operation after five minutes. */
export const WAIT_MS = 5 * 60_000 + 10_000;

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The return codes the bank sent with an error, as "code text; code text"; "" without any. */
export const bankCodeText = (e: ConnectorCallError): string => e.bankCodes.map((c) => `${c.code} ${c.text}`).join("; ");

/**
 * One step of a decoupled approval (in the bank's app): waits `pollMs`, then asks the connector
 * for the state of the operation. Throws Cancelled when the user cancelled meanwhile.
 */
export async function pollDecoupled(client: ConnectorClient, operationId: string, pollMs: number, cancelled: () => boolean): Promise<ConnectorOutcome> {
    await sleep(pollMs);
    if (cancelled()) throw new Cancelled();
    return (await client.call("operation", { id: operationId })) as ConnectorOutcome;
}

/** Settles one wait for the user. */
export interface Waiter<T> {
    resolve(value: T): void;
    reject(e: unknown): void;
    /** Stops the time limit, e.g. while the user's TAN is on its way to the bank. */
    stop(): void;
}

/**
 * At most one wait for the user at a time (a TAN, a confirmation), with a time limit: after `ms`
 * the wait ends with Expired. Whoever answers takes the waiter first, so that no answer is given
 * twice.
 */
export class UserWait<T, K extends string = string> {
    private current: (Waiter<T> & { kind: K }) | null = null;

    /** What is waited for; null when nothing. */
    get kind(): K | null {
        return this.current?.kind ?? null;
    }

    wait(kind: K, ms: number): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.current = null;
                reject(new Expired());
            }, ms);
            const stop = () => clearTimeout(timer);
            const done =
                <V>(f: (v: V) => void) =>
                (v: V) => {
                    stop();
                    f(v);
                };
            this.current = { kind, resolve: done(resolve), reject: done(reject), stop };
        });
    }

    /** Takes the waiter, of any kind or only of `kind`; null when there is none (of that kind). */
    take(kind?: K): Waiter<T> | null {
        const w = this.current;
        if (!w || (kind !== undefined && w.kind !== kind)) return null;
        this.current = null;
        return w;
    }
}
