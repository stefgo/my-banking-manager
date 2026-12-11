import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Confirming decisions of the matcher (plans/herkunft-bestaetigen.md): what the matcher assigned stays
// "neu" or "geändert" until any user confirms it; that replaces the mark "seen" per user (F9).
// 1. funding_decisions gets who confirmed a decision and when. A decision is confirmed where
//    confirmed_at is set. Only a decision of the matcher that is not open and not at the start
//    knowledge can be; these three never change in a row, so a CHECK holds it. The table is rebuilt
//    for the CHECKs (ALTER TABLE adds none over several columns).
// 2. The marks "seen" go and nothing is taken over: having opened the view is no confirmation, so
//    every decision of the matcher waits for one once.
export const fundingConfirmed: Migration = {
    name: "0050-funding-confirmed",
    // Dropping the old table must not cascade to its members and rejections
    foreignKeysOff: true,
    up: (db) => {
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'funding_decisions'").get() as { sql: string };
        const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'funding_decisions' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
        const columns = (db.pragma("table_info(funding_decisions)") as { name: string }[]).map((c) => c.name).join(", ");
        const seq = sequence(db, "funding_decisions");
        const count = () => (db.prepare("SELECT COUNT(*) AS n FROM funding_decisions").get() as { n: number }).n;
        const rows = count();
        const end = sql.lastIndexOf(")");
        const added = `,
    confirmed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    confirmed_at TEXT,
    CHECK (confirmed_at IS NULL OR (made_by = 'auto' AND open = 0 AND prior_only = 0)),
    CHECK (confirmed_by IS NULL OR confirmed_at IS NOT NULL)
`;
        db.exec(sql.slice(0, end).replace(/^CREATE TABLE\s+("?)funding_decisions\1/, "CREATE TABLE funding_decisions_new") + added + sql.slice(end));
        db.exec(`
            INSERT INTO funding_decisions_new (${columns}) SELECT ${columns} FROM funding_decisions;
            DROP TABLE funding_decisions;
            ALTER TABLE funding_decisions_new RENAME TO funding_decisions;
        `);
        for (const index of indexes) db.exec(index);
        keepSequence(db, "funding_decisions", seq);
        if (count() !== rows) throw new Error("Migration 0050-funding-confirmed would lose decisions.");

        db.exec("DELETE FROM user_settings WHERE scope = 'all' AND key = 'fundingSeen'");
    },
};
