// What the steps of setting up a bank access keep between two requests, in memory only: operations
// waiting for an approval, the account list the bank reported last, the names of the TAN methods
// and PSD2 approvals under way. All of it has a time limit and goes when the server locks.

import type { ConnectorAccount } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { systemClock, type Clock } from "../clock.js";

/** An operation the connector paused for an approval; only its user may follow it. */
export interface PendingOperation {
    userId: number;
    loginId: number;
    connector: string;
    /** Turns the connector's result into the answer for the client. */
    finish: (db: Db, data: unknown) => unknown;
}

/** An approval at the bank the user started; the redirect brings its state back. */
export interface PendingConsent {
    userId: number;
    loginId: number;
    connectionId: number;
}

export interface OfferedList {
    accounts: ConnectorAccount[];
    fetchedAt: string;
}

/** The connector drops an operation after five minutes; this is only the cleanup behind it. */
export const OPERATION_MS = 10 * 60_000;
/** How long the user has for the approval at the bank. */
export const CONSENT_MS = 15 * 60_000;
/** How long the account list of the last fetch stays for taking over accounts. */
export const OFFERED_MS = 60 * 60_000;

interface Held<T> {
    value: T;
    userId: number;
    expires: number;
}

export class BankSessions {
    private readonly operations = new Map<string, Held<PendingOperation>>();
    private readonly offeredLists = new Map<number, Held<OfferedList>>();
    private readonly methodNames = new Map<number, Held<Map<string, string>>>();
    private readonly consents = new Map<string, Held<PendingConsent>>();

    constructor(private readonly clock: Clock = systemClock) {}

    // ---------- Operations waiting for an approval ----------

    addOperation(id: string, op: PendingOperation): void {
        this.prune();
        this.operations.set(id, { value: op, userId: op.userId, expires: this.clock.now() + OPERATION_MS });
    }

    /** The operation of this user; null when it is unknown, ran out or belongs to somebody else. */
    operation(id: string, userId: number): PendingOperation | null {
        this.prune();
        const held = this.operations.get(id);
        return held && held.userId === userId ? held.value : null;
    }

    dropOperation(id: string): void {
        this.operations.delete(id);
    }

    // ---------- The account list of the last fetch ----------

    setOffered(loginId: number, userId: number, list: OfferedList): void {
        this.prune();
        this.offeredLists.set(loginId, { value: list, userId, expires: this.clock.now() + OFFERED_MS });
    }

    offered(loginId: number): OfferedList | null {
        this.prune();
        return this.offeredLists.get(loginId)?.value ?? null;
    }

    dropOffered(loginId: number): void {
        this.offeredLists.delete(loginId);
    }

    // ---------- Names of the TAN methods from the last login set-up ----------

    setMethodNames(loginId: number, userId: number, names: Map<string, string>): void {
        this.prune();
        this.methodNames.set(loginId, { value: names, userId, expires: this.clock.now() + OFFERED_MS });
    }

    methodName(loginId: number, methodId: string): string | undefined {
        this.prune();
        return this.methodNames.get(loginId)?.value.get(methodId);
    }

    // ---------- PSD2 approvals under way ----------

    /** A new approval of a login replaces the one it started before. */
    addConsent(state: string, consent: PendingConsent): void {
        this.prune();
        for (const [k, c] of this.consents) if (c.userId === consent.userId && c.value.loginId === consent.loginId) this.consents.delete(k);
        this.consents.set(state, { value: consent, userId: consent.userId, expires: this.clock.now() + CONSENT_MS });
    }

    /** Takes the approval once, only for the user who started it; null when unknown or ran out. */
    takeConsent(state: string, userId: number): PendingConsent | null {
        this.prune();
        const held = this.consents.get(state);
        if (!held || held.userId !== userId) return null;
        this.consents.delete(state);
        return held.value;
    }

    // ---------- Cleaning up ----------

    /** A user was removed: what they started goes. */
    dropUser(userId: number): void {
        for (const map of this.maps()) for (const [k, held] of map) if (held.userId === userId) map.delete(k);
    }

    /** The server locked: nothing stays. */
    clear(): void {
        for (const map of this.maps()) map.clear();
    }

    /** Entries held, for tests. */
    get size(): number {
        return this.maps().reduce((n, m) => n + m.size, 0);
    }

    private prune(): void {
        const now = this.clock.now();
        for (const map of this.maps()) for (const [k, held] of map) if (held.expires <= now) map.delete(k);
    }

    private maps(): Map<string | number, Held<unknown>>[] {
        return [this.operations, this.offeredLists, this.methodNames, this.consents] as Map<string | number, Held<unknown>>[];
    }
}
