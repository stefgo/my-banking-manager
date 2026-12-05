import type { Migration } from "./index.js";

// The refund of a rejected payment becomes a hint (plans/paypal-e9.md, E9). The connector used to mark
// such a credit as a move between own pockets ("refund" in raw) and to replace PayPal's booking text
// with "Erstattung zu abgelehnter Zahlung", although it found the pair by a time window only.
// - The mark becomes the hint `voided` without day and status: older connectors did not keep them.
//   A later fetch that sees the payment again fills them in.
// - The booking text goes back to PayPal's "Erstattung", in the column and in raw. Categories stay.
// - No fetch from the start: it would reach into the time of CSV imports, where a fetched booking
//   takes over an imported one only on the same day, and PayPal sends the UTC day.
export const voidedHint: Migration = {
    name: "0030-voided-hint",
    up: (db) => {
        db.exec(`
            UPDATE transactions
            SET booking_text = CASE WHEN booking_text = 'Erstattung zu abgelehnter Zahlung' THEN 'Erstattung' ELSE booking_text END,
                raw = json_set(
                    json_remove(raw, '$.transfer'),
                    '$.voided', json('{"date":null,"status":null}'),
                    '$.bookingText', CASE WHEN json_extract(raw, '$.bookingText') = 'Erstattung zu abgelehnter Zahlung' THEN 'Erstattung' ELSE json_extract(raw, '$.bookingText') END
                )
            WHERE json_valid(raw) AND json_extract(raw, '$.transfer') = 'refund';
        `);
    },
};
