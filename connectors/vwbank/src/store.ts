// What the connector holds between the calls of one fetch run, in memory only: logins waiting for
// the approval in the app (operations) and open sessions at the bank. Nothing of it is written
// anywhere; a restart loses it and the next run signs in anew. A session is named to the server by
// a random key in the opaque state and is bound to the login it was opened with: another login
// never gets it. Idle sessions are signed out after a short time (plans/vwbank-konnektor.md, D4).

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { WebLogin } from "@mbm/shared";
import type { BankHttp } from "./http.js";
import { logout, type PendingLogin } from "./login.js";
import type { FutureBookings } from "./mapping.js";
import type { VwAccount } from "./schemas.js";

/** An open session at the bank. */
export interface OpenSession {
    key: string;
    login: string;
    http: BankHttp;
    /** The account list of the session, fetched once. */
    accounts: VwAccount[] | null;
    /** The bookings dated after today per account number, fetched once: balances and bookings both need them. */
    future: Map<string, FutureBookings>;
    usedAt: number;
}

/** What a call does once its session is open. */
export type Action = (s: OpenSession) => Promise<unknown>;

/** A login waiting for the approval in the app, with the call to finish afterwards. */
export interface PendingOperation {
    id: string;
    login: string;
    http: BankHttp;
    pending: PendingLogin;
    action: Action;
    expiresAt: number;
    nextPollAt: number;
    /** Serialises the looks at the approval. */
    lock: Promise<unknown>;
}

export interface StoreOptions {
    now: () => number;
    /** How long the user has for the approval. */
    approvalMs: number;
    /** How long an unused session stays open. */
    idleMs: number;
}

/** Which login a session belongs to: a hash of user name and password, never the values. */
export const loginId = (l: Pick<WebLogin, "userName" | "password">): string => createHash("sha256").update(JSON.stringify([l.userName, l.password])).digest("hex");

export class Store {
    private readonly operations = new Map<string, PendingOperation>();
    private readonly sessions = new Map<string, OpenSession>();
    private readonly timer: NodeJS.Timeout;

    constructor(private readonly o: StoreOptions) {
        this.timer = setInterval(() => void this.sweep(), 15_000);
        this.timer.unref();
    }

    addOperation(op: Pick<PendingOperation, "login" | "http" | "pending" | "action" | "nextPollAt">): PendingOperation {
        const full: PendingOperation = { ...op, id: randomUUID(), expiresAt: this.o.now() + this.o.approvalMs, lock: Promise.resolve() };
        this.operations.set(full.id, full);
        return full;
    }

    /** The operation, or undefined if unknown or past its time. */
    operation(id: string): PendingOperation | undefined {
        const op = this.operations.get(id);
        if (op && op.expiresAt <= this.o.now()) {
            this.dropOperation(id);
            return undefined;
        }
        return op;
    }

    holds(op: PendingOperation): boolean {
        return this.operations.get(op.id) === op;
    }

    /** Forgets the operation; its login never opened a session, so there is nothing to sign out. */
    dropOperation(id: string): boolean {
        const op = this.operations.get(id);
        if (!op) return false;
        this.operations.delete(id);
        op.http.clear();
        return true;
    }

    /** Forgets the operation but keeps its login: the approval is given, the session opens with it. */
    detachOperation(id: string): void {
        this.operations.delete(id);
    }

    /** Runs `fn` after every earlier call on the same operation. */
    locked<T>(op: PendingOperation, fn: () => Promise<T>): Promise<T> {
        const run = op.lock.then(fn, fn);
        op.lock = run.catch(() => undefined);
        return run;
    }

    openSession(login: string, http: BankHttp): OpenSession {
        const s: OpenSession = { key: randomBytes(24).toString("base64url"), login, http, accounts: null, future: new Map(), usedAt: this.o.now() };
        this.sessions.set(s.key, s);
        return s;
    }

    /** The open session named by `state`, if it belongs to `login` and has not been idle too long. */
    session(state: string | undefined, login: string): OpenSession | undefined {
        if (!state) return undefined;
        const s = this.sessions.get(state);
        if (!s || s.login !== login) return undefined;
        if (s.usedAt + this.o.idleMs <= this.o.now()) {
            void this.closeSession(s.key);
            return undefined;
        }
        s.usedAt = this.o.now();
        return s;
    }

    /** Signs the session out at the bank and forgets it; false if there was none. */
    async closeSession(key: string | undefined): Promise<boolean> {
        const s = key ? this.sessions.get(key) : undefined;
        if (!s) return false;
        this.sessions.delete(s.key);
        await logout(s.http);
        return true;
    }

    /** Forgets the session without signing out (the bank has ended it already). */
    dropSession(key: string): void {
        this.sessions.get(key)?.http.clear();
        this.sessions.delete(key);
    }

    get sizes(): { operations: number; sessions: number } {
        return { operations: this.operations.size, sessions: this.sessions.size };
    }

    /** Ends what is past its time. */
    async sweep(): Promise<void> {
        const now = this.o.now();
        for (const op of [...this.operations.values()]) if (op.expiresAt <= now) this.dropOperation(op.id);
        await Promise.all([...this.sessions.values()].filter((s) => s.usedAt + this.o.idleMs <= now).map((s) => this.closeSession(s.key)));
    }

    /** Signs out every session and forgets everything (on shutdown). */
    async close(): Promise<void> {
        clearInterval(this.timer);
        for (const id of [...this.operations.keys()]) this.dropOperation(id);
        await Promise.all([...this.sessions.keys()].map((k) => this.closeSession(k)));
    }
}
