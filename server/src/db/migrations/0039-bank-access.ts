import type Database from "better-sqlite3-multiple-ciphers";
import type { Migration } from "./index.js";

// Step 2 of plans/datenbank-neuordnung.md: what only one connector has gets a table of its own.
// - fints_connections: bank code, address and BIC of a FinTS access; psd2_connections: the bank as
//   Enable Banking names it and its country. Each access has exactly one row in the table of its
//   connector (createConnection and createPsd2Connection see to it). bank_connections keeps what
//   every access has; blz, bic, fints_url, aspsp and country, their checks and the two partial
//   indexes go, the UNIQUE of the new tables takes their place.
// - bank_consents: one row per approval at the bank and end (PSD2). bank_login_accounts.consent_id
//   names the approval that reaches an account; bank_logins.consent_until goes. When the approvals
//   of a login end is the latest valid_until; without a row the login has no approval.
// Taken over: one approval per login and distinct end of its accounts, plus the end of the login
// itself if no account has it. A login without an end of its own has no valid approval (a new
// application cleared it): its accounts keep no approval either.
export const bankAccess: Migration = {
    name: "0039-bank-access",
    foreignKeysOff: true,
    up: (db) => {
        const count = (sql: string) => (db.prepare(`SELECT count(*) AS n FROM (${sql})`).get() as { n: number }).n;
        const before = {
            connections: count("SELECT 1 FROM bank_connections"),
            logins: count("SELECT 1 FROM bank_logins"),
            reached: count("SELECT 1 FROM bank_login_accounts"),
            consents: count(
                `SELECT DISTINCT a.login_id, a.consent_until FROM bank_login_accounts a JOIN bank_logins l ON l.id = a.login_id
                 WHERE a.consent_until IS NOT NULL AND l.consent_until IS NOT NULL
                 UNION SELECT id, consent_until FROM bank_logins WHERE consent_until IS NOT NULL`,
            ),
        };
        const seq = { bank_connections: sequence(db, "bank_connections"), bank_logins: sequence(db, "bank_logins") };

        db.exec(`
            CREATE TABLE fints_connections (
                connection_id INTEGER PRIMARY KEY REFERENCES bank_connections(id) ON DELETE CASCADE,
                blz TEXT NOT NULL CHECK (blz <> ''),
                fints_url TEXT NOT NULL CHECK (fints_url <> ''),
                bic TEXT,                       -- from the Bundesbank directory, if known
                UNIQUE (blz, fints_url)
            );
            INSERT INTO fints_connections (connection_id, blz, fints_url, bic)
                SELECT id, blz, fints_url, bic FROM bank_connections WHERE connector = 'fints';

            CREATE TABLE psd2_connections (
                connection_id INTEGER PRIMARY KEY REFERENCES bank_connections(id) ON DELETE CASCADE,
                aspsp TEXT NOT NULL CHECK (aspsp <> ''),     -- the bank as Enable Banking names it
                country TEXT NOT NULL CHECK (country <> ''), -- DE, …
                UNIQUE (aspsp, country)
            );
            INSERT INTO psd2_connections (connection_id, aspsp, country)
                SELECT id, aspsp, country FROM bank_connections WHERE connector = 'enablebanking';

            CREATE TABLE bank_consents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                login_id INTEGER NOT NULL REFERENCES bank_logins(id) ON DELETE CASCADE,
                valid_until TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE (login_id, valid_until)
            );
            INSERT INTO bank_consents (login_id, valid_until, created_at)
                SELECT a.login_id, a.consent_until, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM bank_login_accounts a JOIN bank_logins l ON l.id = a.login_id
                WHERE a.consent_until IS NOT NULL AND l.consent_until IS NOT NULL
                UNION SELECT id, consent_until, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM bank_logins WHERE consent_until IS NOT NULL
                ORDER BY 1, 2;

            CREATE TABLE bank_login_accounts_new (
                login_id INTEGER NOT NULL REFERENCES bank_logins(id) ON DELETE CASCADE,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                account_ref TEXT NOT NULL,            -- JSON: how the connector addresses the account
                allowed_operations TEXT NOT NULL,     -- JSON: capabilities the bank reports for this login
                last_seen_at TEXT,
                missing_since TEXT,
                consent_id INTEGER REFERENCES bank_consents(id) ON DELETE SET NULL,  -- PSD2: the approval that reaches the account
                PRIMARY KEY (login_id, account_id)
            );
            INSERT INTO bank_login_accounts_new (login_id, account_id, account_ref, allowed_operations, last_seen_at, missing_since, consent_id)
                SELECT a.login_id, a.account_id, a.account_ref, a.allowed_operations, a.last_seen_at, a.missing_since,
                       (SELECT c.id FROM bank_consents c WHERE c.login_id = a.login_id AND c.valid_until = a.consent_until)
                FROM bank_login_accounts a;
            DROP TABLE bank_login_accounts;
            ALTER TABLE bank_login_accounts_new RENAME TO bank_login_accounts;
            CREATE INDEX bank_login_accounts_account ON bank_login_accounts (account_id);
            CREATE INDEX bank_login_accounts_consent ON bank_login_accounts (consent_id);

            CREATE TABLE bank_logins_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                connection_id INTEGER NOT NULL REFERENCES bank_connections(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                login_hint TEXT NOT NULL,             -- e.g. "••••7731", shown instead of the login name
                sealed_credentials TEXT,              -- FinTS: JSON { loginName, customerId, pin }; PSD2: JSON { applicationId, privateKey }; sealed with the user key
                sealed_connector_state TEXT,          -- connector state, sealed with the user key
                save_pin INTEGER NOT NULL DEFAULT 1,  -- 0: the PIN is asked for at every fetch
                tan_method TEXT,
                tan_method_name TEXT,
                tan_medium TEXT,
                status TEXT NOT NULL DEFAULT 'setup'
                    CHECK (status IN ('setup', 'ready', 'credentials_lost', 'pin_wrong', 'error', 'consent_needed')),
                last_sync_at TEXT,
                last_error TEXT,
                created_at TEXT NOT NULL,
                UNIQUE (connection_id, user_id)
            );
            INSERT INTO bank_logins_new (id, connection_id, user_id, login_hint, sealed_credentials, sealed_connector_state, save_pin, tan_method, tan_method_name,
                                         tan_medium, status, last_sync_at, last_error, created_at)
                SELECT id, connection_id, user_id, login_hint, sealed_credentials, sealed_connector_state, save_pin, tan_method, tan_method_name,
                       tan_medium, status, last_sync_at, last_error, created_at
                FROM bank_logins;
            DROP TABLE bank_logins;
            ALTER TABLE bank_logins_new RENAME TO bank_logins;

            CREATE TABLE bank_connections_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                connector TEXT NOT NULL CHECK (connector IN ('fints', 'enablebanking')),
                bank_name TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            INSERT INTO bank_connections_new (id, name, connector, bank_name, icon, color, created_at)
                SELECT id, name, connector, bank_name, icon, color, created_at FROM bank_connections;
            DROP TABLE bank_connections;
            ALTER TABLE bank_connections_new RENAME TO bank_connections;
        `);
        keepSequence(db, "bank_connections", seq.bank_connections);
        keepSequence(db, "bank_logins", seq.bank_logins);

        const after = {
            connections: count("SELECT 1 FROM bank_connections"),
            logins: count("SELECT 1 FROM bank_logins"),
            reached: count("SELECT 1 FROM bank_login_accounts"),
            consents: count("SELECT 1 FROM bank_consents"),
        };
        const oneEach = count(
            `SELECT 1 FROM bank_connections c
             WHERE (c.connector = 'fints') <> EXISTS (SELECT 1 FROM fints_connections f WHERE f.connection_id = c.id)
                OR (c.connector = 'enablebanking') <> EXISTS (SELECT 1 FROM psd2_connections p WHERE p.connection_id = c.id)`,
        );
        if (JSON.stringify(after) !== JSON.stringify(before) || oneEach > 0) {
            throw new Error("Migration 0039-bank-access would lose bank accesses, logins or approvals.");
        }
    },
};

/** The AUTOINCREMENT counter of a table: dropping the table drops it. */
function sequence(db: Database.Database, table: string): number {
    return (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(table) as { seq: number } | undefined)?.seq ?? 0;
}

/** Sets the counter of a rebuilt table back to at least `seq`: an id of a deleted row never comes back. */
function keepSequence(db: Database.Database, table: string, seq: number): void {
    const now = (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(table) as { seq: number } | undefined)?.seq;
    if (now === undefined && seq > 0) db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)").run(table, seq);
    else if (now !== undefined && now < seq) db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ?").run(seq, table);
}
