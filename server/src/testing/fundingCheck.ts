// Checks that every write leaves the matcher for the origin of payments up to date
// (plans/vertikale-analyse.md, V1): after each write request that succeeded, one more run of the
// matcher on every account must change nothing. The run happens in a transaction that is rolled back.
// Every test app checks this; what it finds fails the test when the app closes.

import { expect } from "vitest";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db/database.js";
import { runAccountFunding } from "../services/funding.js";
import type { Vault } from "../vault.js";

/** What a run of the matcher may change in an account: its decisions, their bookings and the links. */
export function fundingState(db: Db, accountId: number): string {
    const decisions = db
        .prepare(
            `SELECT d.id, d.source, d.made_by, d.open, d.stale,
                    (SELECT group_concat(m.role || ':' || m.transaction_id, ',') FROM funding_decision_members m WHERE m.decision_id = d.id) AS members
             FROM funding_decisions d WHERE d.account_id = ? AND d.state = 'active' ORDER BY d.id`,
        )
        .all(accountId);
    const bookings = db.prepare("SELECT id, amount, booking_date FROM transactions WHERE account_id = ? AND deleted_at IS NULL ORDER BY id").all(accountId);
    const links = db
        .prepare(
            `SELECT l.kind, l.from_id, l.to_id, l.origin FROM transaction_links l
             WHERE l.from_id IN (SELECT id FROM transactions WHERE account_id = ?) OR l.to_id IN (SELECT id FROM transactions WHERE account_id = ?)
             ORDER BY l.id`,
        )
        .all(accountId, accountId);
    return JSON.stringify({ decisions, bookings, links });
}

class Rollback extends Error {}

/** Accounts where one more run of the matcher would change something, with what it would change. */
export function outdatedFunding(db: Db): { accountId: number; before: string; after: string }[] {
    const out: { accountId: number; before: string; after: string }[] = [];
    for (const { id } of db.prepare("SELECT id FROM accounts ORDER BY id").all() as { id: number }[]) {
        const before = fundingState(db, id);
        let after = before;
        try {
            db.transaction(() => {
                runAccountFunding(db, id);
                after = fundingState(db, id);
                throw new Rollback();
            })();
        } catch (e) {
            if (!(e instanceof Rollback)) throw e;
        }
        if (after !== before) out.push({ accountId: id, before, after });
    }
    return out;
}

/** Watches the write requests of a test app; the returned function throws for what it found. */
export function checkFunding(app: FastifyInstance, vault: Vault): () => void {
    const found: string[] = [];
    app.addHook("onResponse", async (request, reply) => {
        if (request.method === "GET" || reply.statusCode >= 300 || vault.state() !== "ready") return;
        for (const a of outdatedFunding(vault.database)) {
            found.push(`${request.method} ${request.routeOptions.url} (${expect.getState().currentTestName ?? "?"}): account ${a.accountId}\n  before ${a.before}\n  after  ${a.after}`);
        }
    });
    return () => {
        if (found.length) throw new Error(`The matcher is not up to date after these requests (plans/vertikale-analyse.md, V1):\n${found.join("\n")}`);
    };
}
