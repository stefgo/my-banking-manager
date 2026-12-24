// The activity log as clients read it, the records its entries name and how long it keeps them.
// Entries are written by `logActivity` (users.ts); the records
// of an entry by `runChange` (change.ts), which compares the bookings before and after the change.

import {
    ACTIVITY_REFS_INLINE,
    type ActivityChange,
    type ActivityEntry,
    type ActivityRef,
    type ActivityRefKind,
    type ActivitySnapshot,
    type ActivityValue,
    type Transaction,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { accountFilter, can, SYSTEM, type Viewer } from "./access.js";
import { getInstanceSetting } from "./instancesettings.js";
import { getTransactions } from "./transactions.js";

// ---------- State of a booking ----------

/** What the log compares of a booking, and the bookings linked to it. */
export interface BookingState {
    snapshot: ActivitySnapshot;
    values: Record<string, ActivityValue>;
    /** Counter booking, paid payment and the bookings of its origin: they may change along. */
    partners: number[];
}

const names = (db: Db, table: "accounts" | "categories") =>
    new Map((db.prepare(`SELECT id, name FROM ${table}`).all() as { id: number; name: string }[]).map((r) => [r.id, r.name]));

/** The own text of a field: null none, false the bank's value on purpose. */
const editValue = (e: Transaction["edits"]["counterparty"]): ActivityValue => (e === null ? null : (e.value ?? false));

function fundingValue(f: Transaction["funding"]): ActivityValue {
    if (!f) return null;
    return `${f.role}:${f.source ?? "none"}${f.open ? ":open" : ""}`;
}

/** The bookings `ids` as the log sees them; those that do not exist are missing. Deleted ones are there. */
export function readBookingStates(db: Db, ids: readonly number[]): Map<number, BookingState> {
    const out = new Map<number, BookingState>();
    if (!ids.length) return out;
    const accounts = names(db, "accounts");
    const categories = names(db, "categories");
    for (const t of getTransactions(db, [...new Set(ids)], SYSTEM)) {
        const account = accounts.get(t.accountId) ?? "";
        const shown = t.edits.counterparty?.value ?? (t.ultimateParty || t.counterpartyName);
        const partners = [t.counter?.transactionId, t.paidId, t.paidById, t.funding?.paymentId, t.funding?.repaymentId, ...(t.funding?.refundIds ?? [])].filter(
            (x): x is number => typeof x === "number" && x !== t.id,
        );
        out.set(t.id, {
            snapshot: { account, bookingDate: t.bookingDate, amount: t.amount, counterparty: shown },
            values: {
                bookingDate: t.bookingDate,
                valueDate: t.valueDate,
                amount: t.amount,
                status: t.status,
                counterparty: t.counterpartyName,
                iban: t.counterpartyIban,
                remittance: t.remittance,
                counterpartyEdit: editValue(t.edits.counterparty),
                remittanceEdit: editValue(t.edits.remittance),
                category: t.categoryId === null ? null : (categories.get(t.categoryId) ?? null),
                counter: t.counter ? (accounts.get(t.counter.accountId) ?? "") : null,
                paid: t.paidId !== null || t.paidById !== null,
                funding: fundingValue(t.funding),
                deleted: t.deletedAt !== null,
            },
            partners,
        });
    }
    return out;
}

/** Values a new booking leaves out of its changes: nothing to say. */
const empty = (v: ActivityValue) => v === null || v === "" || v === false;

/**
 * The changes from `before` to `after`: field by field; a new booking with each value it has, one
 * that went for good with `purged`.
 */
export function diffStates(before: BookingState | null, after: BookingState | null): ActivityChange[] {
    if (!before && !after) return [];
    if (!before) return Object.entries(after!.values).flatMap(([field, value]) => (empty(value) ? [] : [{ field, before: null, after: value }]));
    if (!after) return [{ field: "purged", before: false, after: true }];
    return Object.keys(after.values).flatMap((field) => {
        const a = before.values[field] ?? null;
        const b = after.values[field] ?? null;
        return a === b ? [] : [{ field, before: a, after: b }];
    });
}

// ---------- Records of an entry ----------

export interface NewRef {
    kind: ActivityRefKind;
    id: number;
    snapshot: ActivitySnapshot;
    changes: ActivityChange[];
}

export function writeRefs(db: Db, activityId: number, refs: readonly NewRef[]): void {
    const insert = db.prepare("INSERT OR IGNORE INTO activity_refs (activity_id, kind, ref_id, snapshot, changes) VALUES (?, ?, ?, ?, ?)");
    for (const r of refs) insert.run(activityId, r.kind, r.id, JSON.stringify(r.snapshot), JSON.stringify(r.changes));
}

interface RefRow {
    activityId: number;
    kind: ActivityRefKind;
    id: number;
    snapshot: string;
    changes: string;
    n: number;
    total: number;
    txAccount: number | null;
    txDeleted: string | null;
    txExists: number | null;
    importAccount: number | null;
    importExists: number | null;
}

const REF_SELECT = `
    SELECT r.activity_id AS activityId, r.kind, r.ref_id AS id, r.snapshot, r.changes,
           ROW_NUMBER() OVER (PARTITION BY r.activity_id ORDER BY r.rowid) AS n,
           COUNT(*) OVER (PARTITION BY r.activity_id) AS total,
           t.account_id AS txAccount, t.deleted_at AS txDeleted, t.id AS txExists,
           i.account_id AS importAccount, i.id AS importExists
    FROM activity_refs r
    LEFT JOIN transactions t ON r.kind = 'transaction' AND t.id = r.ref_id
    LEFT JOIN imports i ON r.kind = 'import' AND i.id = r.ref_id`;

function toRef(r: RefRow): ActivityRef {
    const exists = r.kind === "transaction" ? r.txExists !== null : r.importExists !== null;
    return {
        kind: r.kind,
        id: r.id,
        accountId: (r.kind === "transaction" ? r.txAccount : r.importAccount) ?? null,
        state: !exists ? "gone" : r.txDeleted !== null ? "deleted" : "live",
        snapshot: JSON.parse(r.snapshot) as ActivitySnapshot,
        changes: JSON.parse(r.changes) as ActivityChange[],
    };
}

/** Shown in place of the name of an account the viewer does not see. */
const HIDDEN_ACCOUNT = "Konto ohne Zugriff";

/**
 * The records a member sees: those in their accounts, a record that is gone by the name its account had. A change
 * of the counter booking names an account too, which may be hidden.
 */
function visibleRefs(db: Db, viewer: Viewer): (refs: ActivityRef[]) => ActivityRef[] {
    if (viewer.all) return (refs) => refs;
    const own = new Set((db.prepare(`SELECT name FROM accounts WHERE ${accountFilter(viewer, "id")}`).all() as { name: string }[]).map((a) => a.name));
    const name = (v: ActivityValue): ActivityValue => (typeof v === "string" && v !== "" && !own.has(v) ? HIDDEN_ACCOUNT : v);
    return (refs) =>
        refs
            .filter((r) => (r.accountId !== null ? can(viewer, r.accountId, "read") : own.has(String(r.snapshot.account ?? ""))))
            .map((r) => ({ ...r, changes: r.changes.map((c) => (c.field === "counter" ? { ...c, before: name(c.before), after: name(c.after) } : c)) }));
}

const refsOf = (db: Db, id: number): ActivityRef[] => (db.prepare(`${REF_SELECT} WHERE r.activity_id = ? ORDER BY r.rowid`).all(id) as RefRow[]).map(toRef);

/** The records the entry `id` names, in the order they were written, as far as the viewer sees them. */
export const listRefs = (db: Db, id: number, viewer: Viewer): ActivityRef[] => visibleRefs(db, viewer)(refsOf(db, id));

// ---------- The log ----------

type EntryRow = Omit<ActivityEntry, "refCount" | "refs">;

/**
 * The newest entries, each with its first records; with `ref` only the entries that name that record. A member
 * sees their own entries, and of a record in their accounts (the caller checks that) also those of others,
 * without the texts, which may name other accounts.
 */
export function listActivity(db: Db, limit: number, viewer: Viewer, ref?: { kind: ActivityRefKind; id: number }): ActivityEntry[] {
    const where = ref ? "WHERE a.id IN (SELECT activity_id FROM activity_refs WHERE kind = ? AND ref_id = ?)" : viewer.all ? "" : "WHERE a.user_id = ?";
    const rows = db
        .prepare(
            `SELECT a.id, a.created_at AS createdAt, a.user_id AS userId, COALESCE(u.name, a.user_name) AS userName,
                    a.action, a.target, a.details
             FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
             ${where}
             ORDER BY a.id DESC LIMIT ?`,
        )
        .all(...(ref ? [ref.kind, ref.id] : viewer.all ? [] : [viewer.userId]), limit) as EntryRow[];
    if (!rows.length) return [];
    if (!viewer.all) {
        const visible = visibleRefs(db, viewer);
        return rows.map((r) => {
            const refs = visible(refsOf(db, r.id));
            if (ref) refs.sort((a, b) => Number(b.kind === ref.kind && b.id === ref.id) - Number(a.kind === ref.kind && a.id === ref.id));
            return { ...r, ...(r.userId === viewer.userId ? {} : { target: null, details: null }), refCount: refs.length, refs: refs.slice(0, ACTIVITY_REFS_INLINE) };
        });
    }
    // With a record asked for, that one comes first among the records of its entries
    const first = ref ? `CASE WHEN x.kind = ? AND x.id = ? THEN 0 ELSE 1 END, ` : "";
    const refRows = db
        .prepare(
            `SELECT * FROM (
                 SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.activityId ORDER BY ${first}x.n) AS shown FROM (${REF_SELECT}
                     WHERE r.activity_id IN (SELECT value FROM json_each(?))) x
             ) WHERE shown <= ? ORDER BY activityId, shown`,
        )
        .all(...(ref ? [ref.kind, ref.id] : []), JSON.stringify(rows.map((r) => r.id)), ACTIVITY_REFS_INLINE) as RefRow[];
    const byEntry = new Map<number, { total: number; refs: ActivityRef[] }>();
    for (const r of refRows) {
        const e = byEntry.get(r.activityId) ?? { total: r.total, refs: [] };
        e.refs.push(toRef(r));
        byEntry.set(r.activityId, e);
    }
    return rows.map((r) => ({ ...r, refCount: byEntry.get(r.id)?.total ?? 0, refs: byEntry.get(r.id)?.refs ?? [] }));
}

// ---------- Retention ----------

/** The first moment an entry is kept under a retention of `months`, from `now`. */
export function keptSince(months: number, now: Date): string {
    const d = new Date(now);
    d.setUTCMonth(d.getUTCMonth() - months);
    return d.toISOString();
}

/** How many entries a retention of `months` would remove now; none for good. */
export function countOlder(db: Db, months: number | null, now: Date): number {
    if (months === null) return 0;
    return (db.prepare("SELECT count(*) AS n FROM activity_log WHERE created_at < ?").get(keptSince(months, now)) as { n: number }).n;
}

/** Removes the entries older than the retention of the installation, with their records. */
export function pruneActivity(db: Db, now: Date): number {
    const months = getInstanceSetting(db, "activityRetention");
    if (months === null) return 0;
    return db.prepare("DELETE FROM activity_log WHERE created_at < ?").run(keptSince(months, now)).changes;
}
