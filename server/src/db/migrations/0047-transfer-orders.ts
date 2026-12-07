import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Step 6 of plans/objektmodell-bereinigung.md: the order a transfer created, changed or deleted.
// transfers.order_id named a row of standing_orders or of scheduled_transfers, by the kind of the
// transfer, without a foreign key; when a fetch no longer finds an order, its row goes and the id
// pointed nowhere. Two columns, each with a foreign key ON DELETE SET NULL, take its place:
// standing_order_id for a standing order, scheduled_transfer_id for a scheduled transfer. An id
// that points nowhere becomes NULL; everything else of the table stays, ids included.
const CHECKS = `
    (execution <> 'now' OR (action = 'create' AND execution_date IS NULL AND first_date IS NULL AND unit IS NULL
        AND every IS NULL AND execution_day IS NULL AND last_date IS NULL AND previous IS NULL))
    AND (execution <> 'date' OR (execution_date IS NOT NULL AND first_date IS NULL AND unit IS NULL
        AND every IS NULL AND execution_day IS NULL AND last_date IS NULL))
    AND (execution <> 'standing' OR (execution_date IS NULL AND first_date IS NOT NULL AND unit IS NOT NULL
        AND every IS NOT NULL AND execution_day IS NOT NULL))
    AND (action = 'create' OR (bank_order_id IS NOT NULL AND previous IS NOT NULL))
    AND instant IN (0, 1) AND vop_structured IN (0, 1) AND unconfirmed IN (0, 1)
    AND (standing_order_id IS NULL OR execution = 'standing')
    AND (scheduled_transfer_id IS NULL OR execution = 'date')`;

const COLUMNS = `id, request_id, account_id, login_id, created_by, created_by_name, payee_name, payee_iban, payee_bic, amount, remittance, end_to_end_id,
    instant, execution, status, vop_result, vop_name, vop_reason, vop_text, vop_structured, bank_message, bank_reference, unconfirmed, transaction_id,
    created_at, updated_at, finished_at, action, execution_date, first_date, unit, every, execution_day, last_date`;

export const transferOrders: Migration = {
    name: "0047-transfer-orders",
    foreignKeysOff: true,
    up: (db) => {
        const count = (sql: string) => (db.prepare(`SELECT count(*) AS n FROM (${sql})`).get() as { n: number }).n;
        const rows = count("SELECT 1 FROM transfers");
        const seq = sequence(db, "transfers");
        db.exec(`
            CREATE TABLE transfers_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id TEXT NOT NULL UNIQUE,         -- from the client: a second request with it is the same transfer
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                login_id INTEGER REFERENCES bank_logins(id) ON DELETE SET NULL,
                created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                created_by_name TEXT NOT NULL,
                payee_name TEXT NOT NULL,
                payee_iban TEXT NOT NULL,
                payee_bic TEXT,
                amount INTEGER NOT NULL,                  -- cents, more than 0
                remittance TEXT NOT NULL,
                end_to_end_id TEXT NOT NULL UNIQUE,
                instant INTEGER NOT NULL DEFAULT 0,
                execution TEXT NOT NULL DEFAULT 'now' CHECK (execution IN ('now', 'date', 'standing')),
                status TEXT NOT NULL CHECK (status IN ('submitting', 'awaiting_vop_confirm', 'awaiting_tan', 'executed', 'rejected', 'failed', 'cancelled', 'unknown')),
                vop_result TEXT,
                vop_name TEXT,                            -- the name the payee's bank holds (close match)
                vop_reason TEXT,
                vop_text TEXT,                            -- the bank's explanation
                vop_structured INTEGER NOT NULL DEFAULT 0,
                bank_message TEXT,
                bank_reference TEXT,
                unconfirmed INTEGER NOT NULL DEFAULT 0,   -- instant: arrival not confirmed yet
                transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                finished_at TEXT,
                action TEXT NOT NULL DEFAULT 'create' CHECK (action IN ('create', 'change', 'delete')),
                execution_date TEXT,                      -- execution 'date': the day of execution
                first_date TEXT,                          -- execution 'standing': the rhythm, as in standing_orders
                unit TEXT CHECK (unit IS NULL OR unit IN ('month', 'week')),
                every INTEGER,
                execution_day INTEGER,
                last_date TEXT,
                standing_order_id INTEGER REFERENCES standing_orders(id) ON DELETE SET NULL,         -- execution 'standing': the order, while the bank reports it
                scheduled_transfer_id INTEGER REFERENCES scheduled_transfers(id) ON DELETE SET NULL, -- execution 'date': the order, while the bank reports it
                bank_order_id TEXT,                       -- the bank's identification: given for change/delete, reported for create
                previous TEXT,                            -- JSON: the order before a change or deletion
                CHECK (${CHECKS})
            );
            INSERT INTO transfers_new (${COLUMNS}, standing_order_id, scheduled_transfer_id, bank_order_id, previous)
                SELECT ${COLUMNS},
                       CASE WHEN execution = 'standing' AND order_id IN (SELECT id FROM standing_orders) THEN order_id END,
                       CASE WHEN execution = 'date' AND order_id IN (SELECT id FROM scheduled_transfers) THEN order_id END,
                       bank_order_id, previous
                FROM transfers ORDER BY id;
            DROP TABLE transfers;
            ALTER TABLE transfers_new RENAME TO transfers;
            CREATE INDEX transfers_account ON transfers(account_id);
            CREATE INDEX transfers_created ON transfers(created_at);
            CREATE INDEX transfers_transaction ON transfers (transaction_id);
            CREATE INDEX transfers_standing_order ON transfers (standing_order_id);
            CREATE INDEX transfers_scheduled_transfer ON transfers (scheduled_transfer_id);
        `);
        keepSequence(db, "transfers", seq);
        if (count("SELECT 1 FROM transfers") !== rows) throw new Error("Migration 0047-transfer-orders would lose transfers.");
    },
};
