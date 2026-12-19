import type { Migration } from "./index.js";

// plans/passkeys-prf.md: passkeys of a user. The key store holds what opens the database (credential
// id, public key, the wrapped data key); this table what the user sees and the user key wrapped with
// the passkey's PRF output.
export const passkeys: Migration = {
    name: "0055-passkeys",
    up: (db) => {
        db.exec(`
            CREATE TABLE passkeys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
                credential_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                sealed_user_key TEXT,
                created_at TEXT NOT NULL,
                last_used_at TEXT
            );
            CREATE INDEX passkeys_user ON passkeys (user_id);
        `);
    },
};
