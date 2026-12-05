import type { Migration } from "./index.js";

// Payments the bank reported as rejected or cancelled come as booked with the mark `declined`
// (plans/paypal-abgelehnte-zahlungen.md). Up to now the connector left them out.
// - accounts.refetch_from: the next fetch reaches back once to that day, then it is cleared.
// - Set for every account of a PSD2 access to the day of its oldest booked booking from the bank: the
//   fetch brings the rejected payments of the time fetched before and never reaches into a time only
//   a CSV import covered (a fetched booking takes over an imported one only on the same day, and
//   PayPal sends the UTC day). What it fetched before it knows again by the fingerprint.
// - The hint `voided` (0030) goes: the rejected payment itself stands next to its refund now.
export const declinedPayments: Migration = {
    name: "0031-declined-payments",
    up: (db) => {
        db.exec(`
            ALTER TABLE accounts ADD COLUMN refetch_from TEXT;
            UPDATE accounts SET refetch_from = (
                SELECT MIN(COALESCE(t.original_booking_date, t.booking_date)) FROM transactions t
                WHERE t.account_id = accounts.id AND t.source = 'bank' AND t.status = 'booked'
            )
            WHERE connection_id IN (SELECT id FROM bank_connections WHERE connector = 'enablebanking');
            UPDATE transactions SET raw = json_remove(raw, '$.voided')
            WHERE json_valid(raw) AND json_extract(raw, '$.voided') IS NOT NULL;
        `);
    },
};
