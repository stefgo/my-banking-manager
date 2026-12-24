import type { Migration } from "./index.js";

// Permissions: a role per user and, for members, a level per account. Whoever is there already keeps
// every right as administrator, so the update changes nothing for anybody; new users start as members.
export const permissions: Migration = {
    name: "0059-permissions",
    up: (db) => {
        db.exec(`
            ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member'));
            UPDATE users SET role = 'admin';
            CREATE TABLE account_access (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                level TEXT NOT NULL CHECK (level IN ('read', 'edit', 'manage')),
                granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                granted_at TEXT NOT NULL,
                PRIMARY KEY (user_id, account_id)
            );
            CREATE INDEX account_access_account ON account_access (account_id);
            CREATE INDEX account_access_granted_by ON account_access (granted_by);
        `);
    },
};
