import type { Migration } from "./index.js";

// plans/ios-app.md: the iOS app is a third device class with its own profile values. The CHECK of
// user_settings.scope changes, so the table is rebuilt; it has no id of its own.
export const settingsIos: Migration = {
    name: "0057-settings-ios",
    foreignKeysOff: true,
    up: (db) => {
        const rows = (db.prepare("SELECT count(*) AS n FROM user_settings").get() as { n: number }).n;
        db.exec(`
            CREATE TABLE user_settings_new (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                scope TEXT NOT NULL CHECK (scope IN ('all', 'web', 'macos', 'ios')),
                key TEXT NOT NULL,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (user_id, scope, key)
            );
            INSERT INTO user_settings_new (user_id, scope, key, value, updated_at)
                SELECT user_id, scope, key, value, updated_at FROM user_settings;
            DROP TABLE user_settings;
            ALTER TABLE user_settings_new RENAME TO user_settings;
        `);
        if ((db.prepare("SELECT count(*) AS n FROM user_settings").get() as { n: number }).n !== rows) {
            throw new Error("Migration 0057-settings-ios would lose settings.");
        }
    },
};
