// Whose browser session a cookie belongs to while the server is locked. The sessions lie in the closed
// database, so their names are taken into memory right before it closes: a window that reloads can still
// say who is signed in. Display only, it opens nothing. Never written or logged; a restart loses it.

import type { Clock } from "../clock.js";
import type { Config } from "../config.js";
import { hashToken } from "../crypto/secrets.js";
import type { Db } from "../db/database.js";

export class LockedNames {
    private names = new Map<string, { name: string; expires: number }>();

    constructor(
        private readonly config: Pick<Config, "sessionDays">,
        private readonly clock: Clock,
    ) {}

    /**
     * Takes the browser sessions that still exist, in place of those of the lock before. Not emptied
     * when the database opens: a sign-in that stops at the code opens it only for a moment.
     */
    remember(db: Db): void {
        this.names = new Map();
        const rows = db
            .prepare("SELECT d.token_hash, d.last_seen_at, u.name FROM devices d JOIN users u ON u.id = d.user_id WHERE d.kind = 'web' AND d.revoked_at IS NULL")
            .all() as { token_hash: string; last_seen_at: string | null; name: string }[];
        for (const r of rows) {
            // As in resolveToken (users.ts)
            const expires = (r.last_seen_at ? Date.parse(r.last_seen_at) : 0) + this.config.sessionDays * 86_400_000;
            if (expires >= this.clock.now()) this.names.set(r.token_hash, { name: r.name, expires });
        }
    }

    /** The user of the session with this token; undefined when unknown or expired. */
    nameOf(token: string): string | undefined {
        const entry = this.names.get(hashToken(token));
        return entry && entry.expires >= this.clock.now() ? entry.name : undefined;
    }
}
