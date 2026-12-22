// Throttling of failed sign-ins per key (client address and name, or the address alone), and the
// gate that bounds how many tries derive a key at the same time. Lives in memory only.

import { AppError } from "../errors.js";

/** Failures before waiting starts, per address and name. */
export const MAX_FAILURES = 5;
/** Failures of one address, whatever the names, before it waits. */
export const MAX_ADDRESS_FAILURES = 20;
/** Wrong codes after the right password of one user, whatever the addresses, before codes wait. */
export const MAX_CODE_FAILURES = 10;
/** Tries of one address that derive a key at the same time. */
export const MAX_TRIES_PER_ADDRESS = 2;
/** Tries that derive a key at the same time, of all addresses together. */
export const MAX_TRIES = 8;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
/** An entry is forgotten this long after its last failure, once its wait is over. */
const FORGET_AFTER_MS = 15 * 60_000;
const SWEEP_INTERVAL_MS = 60_000;

interface Entry {
    count: number;
    /** Tries under way: they count as failures until they are done. */
    pending: number;
    until: number;
    last: number;
}

export class Throttle {
    private readonly entries = new Map<string, Entry>();
    private lastSweep = 0;

    constructor(
        private readonly clock: () => number = Date.now,
        private readonly maxEntries = 10_000,
        /** Failures of a key before it waits. */
        private readonly maxFailures = MAX_FAILURES,
    ) {}

    get size(): number {
        return this.entries.size;
    }

    /**
     * Reserves a try for `key` or throws 429. Returns the release, called once the try is done
     * (after `fail` or `succeed`). Tries sent at the same time can thus never get more than the
     * allowed number of guesses: below the limit, as many as are left; while waiting, none; after
     * the wait, one at a time.
     */
    begin(key: string): () => void {
        const now = this.clock();
        this.sweep(now);
        let e = this.entries.get(key);
        if (e && e.until > now) {
            const seconds = Math.ceil((e.until - now) / 1000);
            throw new AppError("too_many", "throttled", `Zu viele Fehlversuche. Bitte in ${seconds} Sekunden noch einmal.`);
        }
        const allowed = e && e.count >= this.maxFailures ? 1 : this.maxFailures - (e?.count ?? 0);
        if (e && e.pending >= allowed) throw new AppError("too_many", "throttled", "Zu viele Anmeldeversuche auf einmal. Bitte gleich noch einmal.");
        if (!e) {
            e = { count: 0, pending: 0, until: 0, last: now };
            this.entries.set(key, e);
        }
        const entry = e;
        entry.pending++;
        let released = false;
        return () => {
            if (released) return;
            released = true;
            entry.pending--;
            if (this.entries.get(key) === entry && entry.pending === 0 && entry.count === 0) this.entries.delete(key);
        };
    }

    fail(key: string): void {
        const now = this.clock();
        const e = this.entries.get(key) ?? { count: 0, pending: 0, until: 0, last: now };
        e.count++;
        e.last = now;
        // From the last allowed failure on (the fifth by default), wait 30 s, then twice as long each
        // time, at most 15 minutes
        if (e.count >= this.maxFailures) e.until = now + Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (e.count - this.maxFailures));
        this.entries.set(key, e);
    }

    succeed(key: string): void {
        this.entries.delete(key);
    }

    /** Forgets old entries and, beyond the limit, the oldest ones; at most once a minute. */
    private sweep(now: number): void {
        if (now - this.lastSweep < SWEEP_INTERVAL_MS && this.entries.size <= this.maxEntries) return;
        this.lastSweep = now;
        for (const [k, e] of this.entries) {
            if (e.pending === 0 && e.until <= now && now - e.last > FORGET_AFTER_MS) this.entries.delete(k);
        }
        // Map order is insertion order: the first entries are the oldest. Entries that make a
        // client wait go last, so flooding the map does not end a wait.
        for (const waiting of [false, true]) {
            for (const [k, e] of this.entries) {
                if (this.entries.size <= this.maxEntries) return;
                if (e.pending === 0 && e.until > now === waiting) this.entries.delete(k);
            }
        }
    }
}

/**
 * Bounds the tries that derive a key (scrypt, about half a second each) at the same time. They run
 * one after another in the vault, so without a bound a client sending new names over and over
 * would keep everybody else waiting. Above either bound a try is refused at once, before any key
 * is derived.
 */
export class AttemptGate {
    private total = 0;
    private readonly perAddress = new Map<string, number>();

    constructor(
        private readonly maxPerAddress = MAX_TRIES_PER_ADDRESS,
        private readonly maxTotal = MAX_TRIES,
    ) {}

    /** Tries under way, of one address or of all. */
    size(address?: string): number {
        return address === undefined ? this.total : (this.perAddress.get(address) ?? 0);
    }

    /** Reserves a try for `address` or throws 429; returns the release, called once the try is done. */
    enter(address: string): () => void {
        const own = this.perAddress.get(address) ?? 0;
        if (own >= this.maxPerAddress || this.total >= this.maxTotal) {
            throw new AppError("too_many", "throttled", "Gerade laufen zu viele Anmeldeversuche. Bitte gleich noch einmal.");
        }
        this.perAddress.set(address, own + 1);
        this.total++;
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.total--;
            const left = (this.perAddress.get(address) ?? 1) - 1;
            if (left > 0) this.perAddress.set(address, left);
            else this.perAddress.delete(address);
        };
    }
}
