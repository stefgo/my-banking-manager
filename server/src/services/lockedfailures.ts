// Failed sign-ins while the server is locked. The activity log lies in the closed database, so they are
// counted in memory and written at the next opening, one entry per kind. No name is kept: whatever
// was typed there could be a password. A restart loses the count; the server log has each one as well.

import type { Clock } from "../clock.js";
import type { Db } from "../db/database.js";
import { logActivity } from "./users.js";

export type FailureKind = "Passwort" | "Passkey" | "Wiederherstellung" | "Kopplungscode";

interface Count {
    n: number;
    first: number;
    last: number;
}

const when = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export class LockedFailures {
    private readonly counts = new Map<FailureKind, Count>();

    constructor(private readonly clock: Clock) {}

    note(kind: FailureKind): void {
        const now = this.clock.now();
        const c = this.counts.get(kind);
        if (c) {
            c.n++;
            c.last = now;
        } else this.counts.set(kind, { n: 1, first: now, last: now });
    }

    /** Writes what was counted into the log of the opened database and starts anew. */
    write(db: Db): void {
        for (const [kind, c] of this.counts) {
            const [first, last] = [when.format(c.first), when.format(c.last)];
            const span = first === last ? `${first} Uhr` : `${first} bis ${last} Uhr`;
            logActivity(db, { userId: null, userName: null, deviceId: null }, "login_failed", kind, `${c.n}-mal am gesperrten Server, ${span}`);
        }
        this.counts.clear();
    }
}
