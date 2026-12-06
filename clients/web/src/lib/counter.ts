// Pairs of bookings, on two own accounts or on one: which can be linked or settled, and what
// separating or deleting does.

import type { Account, Transaction } from "@mbm/shared";
import { fmtSigned } from "./format";

/** A booking that can be linked to another one (the server checks it again). */
export const isLinkable = (tx: Transaction): boolean =>
    tx.counterTransactionId === null && tx.status === "booked" && tx.deletedAt === null && tx.amount !== 0 && tx.returnOfId === null && tx.returnedById === null;

/** Two bookings that can be linked to each other. */
export const canLinkPair = (a: Transaction, b: Transaction): boolean => a.id !== b.id && isLinkable(a) && isLinkable(b) && a.amount === -b.amount;

/**
 * A booking that can be settled with an unknown one: linkable, on an open account with a bank
 * balance (the server checks it again, also that the bank sent a balance).
 */
export const canSettle = (tx: Transaction, account: Account | undefined): boolean => isLinkable(tx) && !!account && account.connectionId !== null && account.closedOn === null;

/** Of chosen bookings, those that can be settled, with their sum, and how many cannot. */
export function settleChoice(txs: Transaction[], accounts: Account[]): { ok: Transaction[]; sum: number; skipped: number } {
    const ok = txs.filter((t) => canSettle(t, accounts.find((a) => a.id === t.accountId)));
    return { ok, sum: ok.reduce((s, t) => s + t.amount, 0), skipped: txs.length - ok.length };
}

/** What the link symbol of a booking says; `account` is the name of the other side's account. */
export function linkTitle(tx: Transaction, account: string | undefined): string {
    if (tx.settlement === "settled") return tx.autoSettled ? "Von MBM im Saldo ausgeglichen" : "Mit unbekannter Buchung ausgeglichen";
    if (tx.settlement === "entry") return tx.autoSettled ? "Von MBM ausgeglichen" : "Von dir ausgeglichen";
    const name = account ?? "einem anderen Konto";
    if (tx.counterRole === "origin") return `Gegenbuchung in ${name}`;
    if (tx.counterRole === "created") return `Gegenbuchung zu ${name}`;
    const how = tx.counterRule ? `Durch Regel „${tx.counterRule.name}“ verknüpft` : tx.counterAuto ? "Automatisch verknüpft" : "Verknüpft";
    return tx.counterAccountId === tx.accountId ? `${how} im selben Konto` : `${how} mit ${name}`;
}

/** The booking that "Gegenbuchung löschen" deletes: the one MBM made, or of linked ones the other. */
export const counterToDelete = (tx: Transaction, partner: Transaction): Transaction => (tx.counterRole === "created" ? tx : partner);

/** What "Gegenbuchung löschen" means for the booking `gone`, whose other side `stays`. */
export function counterDeleteText(gone: Transaction, stays: Transaction): string {
    const parts = [gone.source === "manual" ? "Sie ist danach endgültig weg." : "Du kannst sie unter Einstellungen → Gelöschte wiederherstellen, dann ohne Verknüpfung."];
    // The server takes it back only while both still carry the one the counter booking gave them
    if (gone.counterRole === "created" && gone.categorySource === "auto" && stays.categorySource === "auto" && gone.categoryId === stays.categoryId)
        parts.push("Der andere Umsatz verliert die Kategorie, die er mit ihr bekommen hat.");
    return parts.join(" ");
}

/** What deleting a booking does, for the question before it. */
export function deleteText(tx: Transaction): string {
    const amount = fmtSigned(tx.amount);
    const counter =
        tx.settlement === "settled"
            ? "Der Ausgleich dazu wird mit gelöscht."
            : tx.settlement === "entry"
              ? "Der andere Umsatz gilt danach nicht mehr als ausgeglichen."
              : tx.counterRole === "origin"
                ? "Die Gegenbuchung, die MBM dazu angelegt hat, wird mit gelöscht."
                : tx.counterRole !== null
                  ? "Die Verknüpfung wird gelöst, der andere Umsatz bleibt."
                  : "";
    const text = (...parts: string[]) => parts.filter(Boolean).join(" ");
    if (tx.source === "manual") return text(`Die Buchung über ${amount} wird gelöscht.`, counter, "Das lässt sich nicht rückgängig machen.");
    return text(
        `Der Umsatz über ${amount} verschwindet aus Liste und Auswertungen und kommt auch beim nächsten Abruf nicht wieder.`,
        counter,
        "Unter Einstellungen → Gelöschte kannst du ihn wiederherstellen.",
    );
}

/** Where a booking comes from, for the row "Herkunft" in the details. */
export function originText(tx: Transaction): string {
    if (tx.settlement === "entry") return tx.autoSettled ? "von MBM ausgeglichen" : "von dir ausgeglichen";
    return tx.source === "manual" ? "von Hand erfasst" : tx.source === "import" ? "CSV-Import" : "Abruf von der Bank";
}

/** What "Ausgleich entfernen" does; `entry` is the settling booking, if loaded. */
export function removeSettlementText(tx: Transaction, entry: Transaction | undefined): string {
    const amount = entry ? ` über ${fmtSigned(entry.amount)}` : "";
    if (tx.autoSettled) return `Der Ausgleich${amount} wird gelöscht und kommt auch beim nächsten Abruf nicht wieder. Der Umsatz zählt danach wieder im Saldo; der Kontostand bleibt der der Bank.`;
    return `Die Buchung „Unbekannt“${amount} wird gelöscht. Der Umsatz gilt danach wieder als nicht ausgeglichen; der Saldo bleibt der der Bank.`;
}
