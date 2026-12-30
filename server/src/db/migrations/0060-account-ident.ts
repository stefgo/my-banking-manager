import type { Migration } from "./index.js";
import { rebuildWithout } from "./rebuild.js";

type Tag = { ident: string | null; name: string };
type Change = { field: string; before: unknown; after: unknown };

// Every account gets an ident: ten random digits, the first one never 0, given by the default of the
// column. The log names accounts by it instead of by a name: whose record it was no longer depends on
// what an account is called. A booking or import that still exists says which account it was; a name
// alone is no proof, so the ident of the others stays unknown and only administrators see them.
// Rules find an account by its ident or its number at the bank. An account without an IBAN gets that
// number in a column of its own: external_id goes when the account leaves its bank access.
export const accountIdent: Migration = {
    name: "0060-account-ident",
    foreignKeysOff: true,
    up: (db) => {
        // Views name the table that is made again
        const views = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'view'").all() as { name: string; sql: string }[];
        for (const v of views) db.exec(`DROP VIEW "${v.name}"`);
        rebuildWithout(db, "accounts", [], [], ["ident TEXT NOT NULL DEFAULT (CAST(1000000000 + abs(random() % 9000000000) AS TEXT))", "bank_number TEXT"]);
        db.exec("UPDATE accounts SET bank_number = external_id WHERE iban IS NULL");
        db.exec("CREATE UNIQUE INDEX accounts_ident ON accounts (ident)");
        for (const v of views) db.exec(v.sql);

        // The account an entry is about
        db.exec("ALTER TABLE activity_log ADD COLUMN account_ident TEXT");

        const refs = db
            .prepare(
                `SELECT r.rowid AS row, r.activity_id AS entry, r.snapshot, r.changes, a.ident
                 FROM activity_refs r
                 LEFT JOIN transactions t ON r.kind = 'transaction' AND t.id = r.ref_id
                 LEFT JOIN imports i ON r.kind = 'import' AND i.id = r.ref_id
                 LEFT JOIN accounts a ON a.id = COALESCE(t.account_id, i.account_id)`,
            )
            .all() as { row: number; entry: number; snapshot: string; changes: string; ident: string | null }[];
        const parsed = refs.map((r) => ({ ...r, snapshot: JSON.parse(r.snapshot) as Record<string, unknown>, changes: JSON.parse(r.changes) as Change[] }));

        // The accounts an entry names by its records; a counter booking is mostly among them
        const named = new Map<number, Map<string, Set<string>>>();
        for (const { entry, snapshot, ident } of parsed) {
            if (typeof snapshot.account !== "string" || ident === null) continue;
            const names = named.get(entry) ?? new Map<string, Set<string>>();
            named.set(entry, names.set(snapshot.account, (names.get(snapshot.account) ?? new Set()).add(ident)));
        }
        const store = db.prepare("UPDATE activity_refs SET snapshot = ?, changes = ? WHERE rowid = ?");
        for (const { row, entry, snapshot, changes, ident } of parsed) {
            const counter = (v: unknown): Tag | null => {
                if (typeof v !== "string" || v === "") return null;
                const idents = [...(named.get(entry)?.get(v) ?? [])];
                return { ident: idents.length === 1 ? idents[0]! : null, name: v };
            };
            if (typeof snapshot.account === "string") snapshot.account = { ident, name: snapshot.account } satisfies Tag;
            store.run(JSON.stringify(snapshot), JSON.stringify(changes.map((c) => (c.field === "counter" ? { ...c, before: counter(c.before), after: counter(c.after) } : c))), row);
        }
    },
};
