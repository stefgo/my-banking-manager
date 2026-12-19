import type { Migration } from "./index.js";
import { keepSequence } from "./rebuild.js";

// plans/protokoll-umsatzaenderungen.md: an entry of the activity log names the records it changed,
// with their state at the time and each changed field before and after; the log keeps its entries for
// a time the installation sets. Entries now go, so activity_log gets AUTOINCREMENT: the id of an
// entry a client still shows never names another one.
export const activityRefs: Migration = {
    name: "0054-activity-refs",
    up: (db) => {
        const seq = (db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM activity_log").get() as { id: number }).id;
        db.exec(`
            CREATE TABLE activity_log_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                user_name TEXT,                 -- kept when the user is removed
                device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL,
                action TEXT NOT NULL,
                target TEXT,
                details TEXT
            );
            INSERT INTO activity_log_new (id, created_at, user_id, user_name, device_id, action, target, details)
                SELECT id, created_at, user_id, user_name, device_id, action, target, details FROM activity_log;
            DROP TABLE activity_log;
            ALTER TABLE activity_log_new RENAME TO activity_log;
            CREATE INDEX activity_log_device ON activity_log (device_id);
            CREATE INDEX activity_log_created ON activity_log (created_at);

            -- The records an entry names; ref_id without a foreign key: it stays when the record goes
            CREATE TABLE activity_refs (
                activity_id INTEGER NOT NULL REFERENCES activity_log(id) ON DELETE CASCADE,
                kind TEXT NOT NULL,
                ref_id INTEGER NOT NULL,
                snapshot TEXT NOT NULL,
                changes TEXT NOT NULL DEFAULT '[]',
                PRIMARY KEY (activity_id, kind, ref_id)
            );
            CREATE INDEX activity_refs_ref ON activity_refs (kind, ref_id);

            CREATE TABLE instance_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
        `);
        keepSequence(db, "activity_log", seq);
    },
};
