// One change of the data, as a use case makes it: a single
// transaction, the entries of the activity log in it, the matcher for the accounts whose bookings
// changed, and the topics the clients reload, announced only after the commit.
//
// The log names the bookings a change touched, with each changed field before and after:
// a use case watches them before it changes them, and the
// changes are taken at the end, after the matcher, from what was stored.

import type { ActivityAction, ActivityRefKind, ActivitySnapshot, Topic } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { SYSTEM, viewerOf, type Viewer } from "./access.js";
import { diffStates, readBookingStates, writeRefs, type BookingState, type NewRef } from "./activitylog.js";
import { runAccountFunding } from "./funding.js";
import { logActivity, type AccountTag, type Actor } from "./users.js";

/** What an entry of the log names. */
export interface LogRefs {
    /**
     * Bookings, watched or made in this change, the first one the main one; "watched": all of them. Each
     * brings the bookings linked to it that changed along.
     */
    bookings?: readonly number[] | "watched";
    /** Also bookings without a change; otherwise only the main one stays then. */
    unchanged?: boolean;
    /** Other records, as they are now. */
    others?: readonly { kind: ActivityRefKind; id: number; snapshot: ActivitySnapshot }[];
}

export interface Change {
    readonly db: Db;
    readonly actor: Actor;
    /** What the actor may see, for the bookings a use case answers with; without the read state. MBM itself sees all. */
    readonly viewer: Viewer;
    /** Topics every signed-in client reloads after the commit. */
    touch(...topics: Topic[]): void;
    /** Topics only the other devices of this user reload (read state). */
    touchOwn(...topics: Topic[]): void;
    /** Topics every connection of this user reloads and nobody else: also a second tab, which shares the device of the first. */
    touchUser(...topics: Topic[]): void;
    /** The profile of this user changed: its other devices reload it. */
    touchProfile(): void;
    /** Before changing them: the log compares these bookings, and those linked to them, with what is stored at the end. */
    watch(ids: readonly number[]): void;
    /** Bookings this change made: the log names them with all their values. */
    made(ids: readonly number[]): void;
    /** An entry of the activity log, in the same transaction; touches "activity". */
    log(action: ActivityAction, target?: string | AccountTag | null, details?: string | null, refs?: LogRefs): void;
    /**
     * Bookings or settings of this account changed: the matcher runs once for it at the end, still inside
     * the transaction, and accounts, transactions, categories and funding are touched.
     */
    assessFunding(accountId: number): void;
    /** The connections of this device end after the commit (the session itself is revoked in the database). */
    signOutDevice(deviceId: number): void;
    /** Role or levels of this user changed: their clients load everything anew after the commit. */
    accessChanged(userId: number): void;
}

/** What a change announces once it is committed. */
export interface Changes {
    topics: Topic[];
    own: Topic[];
    user: Topic[];
    profile: boolean;
    signedOut: number[];
    access: number[];
}

/** The bookings a change watches: their state before, and which are linked to which. */
class Watcher {
    /** null: made in this change. */
    readonly before = new Map<number, BookingState | null>();
    readonly partners = new Map<number, number[]>();

    constructor(private readonly db: Db) {}

    watch(ids: readonly number[]): void {
        const fresh = ids.filter((id) => !this.before.has(id));
        const states = readBookingStates(this.db, fresh);
        for (const [id, state] of states) {
            this.before.set(id, state);
            this.partners.set(id, state.partners);
        }
        // The linked bookings of each, one step: a counter booking that follows, the payment it paid
        const linked = [...states.values()].flatMap((s) => s.partners).filter((id) => !this.before.has(id));
        for (const [id, state] of readBookingStates(this.db, linked)) this.before.set(id, state);
    }

    made(ids: readonly number[]): void {
        for (const id of ids) this.before.set(id, null);
    }

    /** The records of each entry, from the state now. */
    refs(entries: readonly { refs: LogRefs }[]): NewRef[][] {
        const named = (r: LogRefs) => (r.bookings === "watched" ? [...this.before.keys()] : (r.bookings ?? []));
        const main = [...new Set(entries.flatMap((e) => named(e.refs)))];
        const after = readBookingStates(this.db, [...new Set([...main, ...main.flatMap((id) => this.partners.get(id) ?? [])])]);
        // Linked before or now: a counter booking made or linked here belongs to the entry too
        const linked = (id: number) => [...new Set([...(this.partners.get(id) ?? []), ...(after.get(id)?.partners ?? [])])];
        for (const [id, state] of readBookingStates(this.db, main.flatMap(linked).filter((id) => !after.has(id)))) after.set(id, state);
        return entries.map(({ refs }) => {
            const own = named(refs);
            const out: NewRef[] = [];
            [...new Set([...own, ...own.flatMap(linked)])].forEach((id, i) => {
                const now = after.get(id) ?? null;
                const was = this.before.has(id) ? this.before.get(id)! : now;
                const state = now ?? was;
                if (!state) return;
                const changes = diffStates(was, now);
                if (changes.length || i === 0 || (refs.unchanged && own.includes(id))) out.push({ kind: "transaction", id, snapshot: state.snapshot, changes });
            });
            for (const o of refs.others ?? []) out.push({ ...o, changes: [] });
            return out;
        });
    }
}

/** Runs `fn` in one transaction and returns its value and what changed. Synchronous only. */
export function runChange<T>(db: Db, actor: Actor, fn: (c: Change) => T): { value: T; changes: Changes } {
    return db.transaction(() => {
        const topics = new Set<Topic>();
        const own = new Set<Topic>();
        const user = new Set<Topic>();
        const fundingDue = new Set<number>();
        const signedOut = new Set<number>();
        const access = new Set<number>();
        const watcher = new Watcher(db);
        const entries: { id: number; refs: LogRefs }[] = [];
        let profile = false;
        const change: Change = {
            db,
            actor,
            viewer: actor.userId === null ? SYSTEM : { ...viewerOf(db, actor.userId), userId: null },
            touch: (...t) => t.forEach((x) => topics.add(x)),
            touchOwn: (...t) => t.forEach((x) => own.add(x)),
            touchUser: (...t) => t.forEach((x) => user.add(x)),
            touchProfile: () => {
                profile = true;
            },
            watch: (ids) => watcher.watch(ids),
            made: (ids) => watcher.made(ids),
            log: (action, target = null, details = null, refs) => {
                const id = logActivity(db, actor, action, target, details);
                if (refs) entries.push({ id, refs });
                topics.add("activity");
            },
            assessFunding: (accountId) => {
                fundingDue.add(accountId);
            },
            signOutDevice: (deviceId) => {
                signedOut.add(deviceId);
            },
            accessChanged: (userId) => {
                access.add(userId);
            },
        };
        const value = fn(change);
        // The case of each changed booking is assessed again
        for (const accountId of fundingDue) runAccountFunding(db, accountId);
        if (fundingDue.size) change.touch("accounts", "transactions", "categories", "funding");
        // What the entries name, as it is stored now
        if (entries.length) watcher.refs(entries).forEach((refs, i) => writeRefs(db, entries[i]!.id, refs));
        return { value, changes: { topics: [...topics], own: [...own], user: [...user], profile, signedOut: [...signedOut], access: [...access] } };
    })();
}
