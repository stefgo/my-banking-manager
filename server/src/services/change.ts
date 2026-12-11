// One change of the data, as a use case makes it (plans/server-architektur.md, phase B): a single
// transaction, the entries of the activity log in it, the matcher for the accounts whose bookings
// changed, and the topics the clients reload, announced only after the commit.

import type { ActivityAction, Topic } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { runAccountFunding } from "./funding.js";
import { logActivity, type Actor } from "./users.js";

export interface Change {
    readonly db: Db;
    readonly actor: Actor;
    /** Topics every signed-in client reloads after the commit. */
    touch(...topics: Topic[]): void;
    /** Topics only the other devices of this user reload (read state). */
    touchOwn(...topics: Topic[]): void;
    /** The profile of this user changed: its other devices reload it. */
    touchProfile(): void;
    /** An entry of the activity log, in the same transaction; touches "activity". */
    log(action: ActivityAction, target?: string | null, details?: string | null): void;
    /**
     * Bookings or settings of this account changed: the matcher runs once for it at the end, still inside
     * the transaction, and accounts, transactions, categories and funding are touched.
     */
    assessFunding(accountId: number): void;
    /** The connections of this device end after the commit (the session itself is revoked in the database). */
    signOutDevice(deviceId: number): void;
}

/** What a change announces once it is committed. */
export interface Changes {
    topics: Topic[];
    own: Topic[];
    profile: boolean;
    signedOut: number[];
}

/** Runs `fn` in one transaction and returns its value and what changed. Synchronous only. */
export function runChange<T>(db: Db, actor: Actor, fn: (c: Change) => T): { value: T; changes: Changes } {
    return db.transaction(() => {
        const topics = new Set<Topic>();
        const own = new Set<Topic>();
        const fundingDue = new Set<number>();
        const signedOut = new Set<number>();
        let profile = false;
        const change: Change = {
            db,
            actor,
            touch: (...t) => t.forEach((x) => topics.add(x)),
            touchOwn: (...t) => t.forEach((x) => own.add(x)),
            touchProfile: () => {
                profile = true;
            },
            log: (action, target = null, details = null) => {
                logActivity(db, actor, action, target, details);
                topics.add("activity");
            },
            assessFunding: (accountId) => {
                fundingDue.add(accountId);
            },
            signOutDevice: (deviceId) => {
                signedOut.add(deviceId);
            },
        };
        const value = fn(change);
        // The case of each changed booking is assessed again (plans/herkunft-zuordner.md)
        for (const accountId of fundingDue) runAccountFunding(db, accountId);
        if (fundingDue.size) change.touch("accounts", "transactions", "categories", "funding");
        return { value, changes: { topics: [...topics], own: [...own], profile, signedOut: [...signedOut] } };
    })();
}
