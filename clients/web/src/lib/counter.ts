// Pairs of bookings, on two own accounts or on one: which can be linked, which can have an origin
// set, and what separating or deleting does.

import { isAutoLinked, isAutoSettled, madeInMbm, settlementOf, type Account, type Transaction, type TxSource } from "@mbm/shared";
import { fmtSigned } from "./format";
import { can } from "./rights";

/** A booking that can be linked to another one (the server checks it again). */
export const isLinkable = (tx: Transaction): boolean =>
    tx.counter === null && tx.status === "booked" && tx.deletedAt === null && tx.amount !== 0 && tx.returnOfId === null && tx.returnedById === null;

/**
 * The accounts a counter booking of `tx` can go to (the rule action "Gegenbuchung anlegen" takes the
 * same): another account that accepts counter bookings, not closed on the booking's day. Nothing for
 * a booking that cannot be linked (the server checks it again).
 */
export const counterTargets = (tx: Transaction, accounts: Account[]): Account[] =>
    isLinkable(tx) ? accounts.filter((a) => a.acceptsCounters && can(a, "edit") && a.id !== tx.accountId && (a.closedOn === null || tx.bookingDate < a.closedOn)) : [];

/** Two bookings that can be linked to each other. */
export const canLinkPair = (a: Transaction, b: Transaction): boolean => a.id !== b.id && isLinkable(a) && isLinkable(b) && a.amount === -b.amount;

/**
 * A payment whose origin can be set ("Herkunft festlegen"): booked,
 * from the bank or a file, money out, no transfer or refund, linked to nothing but a booking of the
 * matcher, on an account the matcher works on (the server checks it again).
 */
export const canSetSource = (tx: Transaction, account: Account | undefined): boolean =>
    !!account?.fundingActive &&
    can(account, "edit") &&
    tx.accountId === account.id &&
    tx.status === "booked" &&
    tx.deletedAt === null &&
    !madeInMbm(tx.source) &&
    tx.amount < 0 &&
    tx.marks.transfer === null &&
    !tx.marks.refund &&
    (tx.counter === null || tx.counter.origin === "matcher");

/**
 * Of chosen bookings, the payments whose origin can be set, and how many cannot. A payment a counter
 * booking pays keeps that proof: only its own details change it.
 */
export function sourceChoice(txs: Transaction[], accounts: Account[]): { ok: Transaction[]; skipped: number } {
    const ok = txs.filter((t) => t.paidById === null && canSetSource(t, accounts.find((a) => a.id === t.accountId)));
    return { ok, skipped: txs.length - ok.length };
}

/** What the link symbol of a booking says; `account` is the name of the other side's account. */
export function linkTitle(tx: Transaction, account: string | undefined): string {
    const counter = counterTitle(tx, account);
    const paid = tx.paidById !== null ? "bezahlt mit einer Abbuchung" : tx.paidId !== null ? "bezahlt eine Zahlung" : "";
    if (!paid) return counter;
    return counter ? `${counter}; ${paid}` : paid.charAt(0).toUpperCase() + paid.slice(1);
}

/** Has a link the list marks with the link symbol: a counter booking or "Bezahlt mit" / "Bezahlt". */
export const hasLinkSymbol = (tx: Transaction): boolean => tx.counter !== null || tx.paidById !== null || tx.paidId !== null;

function counterTitle(tx: Transaction, account: string | undefined): string {
    const settlement = settlementOf(tx);
    if (settlement === "settled") return isAutoSettled(tx) ? "Von MBM im Saldo ausgeglichen" : "Von dir im Saldo ausgeglichen";
    if (settlement === "entry") return isAutoSettled(tx) ? "Von MBM ausgeglichen" : "Von dir ausgeglichen";
    const counter = tx.counter;
    if (!counter) return "";
    const name = account ?? "einem anderen Konto";
    if (counter.made === "other") return `Gegenbuchung in ${name}`;
    if (counter.made === "self") return `Gegenbuchung zu ${name}`;
    const how = counter.rule ? `Durch Regel „${counter.rule.name}“ verknüpft` : isAutoLinked(counter) ? "Automatisch verknüpft" : "Verknüpft";
    return counter.accountId === tx.accountId ? `${how} im selben Konto` : `${how} mit ${name}`;
}

/** The booking that "Gegenbuchung löschen" deletes: the one MBM made, or of linked ones the other. */
export const counterToDelete = (tx: Transaction, partner: Transaction): Transaction => (tx.counter?.made === "self" ? tx : partner);

/** What "Gegenbuchung löschen" means for the booking `gone`, whose other side `stays`. */
export function counterDeleteText(gone: Transaction, stays: Transaction): string {
    const parts = [madeInMbm(gone.source) ? "Sie ist danach endgültig weg." : "Du kannst sie unter Einstellungen → Gelöschte wiederherstellen, dann ohne Verknüpfung."];
    // The server takes it back only while both still carry the one the counter booking gave them
    if (gone.counter?.made === "self" && gone.categorySource === "auto" && stays.categorySource === "auto" && gone.categoryId === stays.categoryId)
        parts.push("Der andere Umsatz verliert die Kategorie, die er mit ihr bekommen hat.");
    return parts.join(" ");
}

/** What deleting a booking does, for the question before it. */
export function deleteText(tx: Transaction): string {
    const amount = fmtSigned(tx.amount);
    const settlement = settlementOf(tx);
    const counter =
        settlement === "settled"
            ? "Der Ausgleich dazu wird mit gelöscht."
            : settlement === "entry"
              ? "Der andere Umsatz gilt danach nicht mehr als ausgeglichen."
              : tx.counter?.made === "other"
                ? "Die Gegenbuchung, die MBM dazu angelegt hat, wird mit gelöscht."
                : tx.counter !== null
                  ? "Die Verknüpfung wird gelöst, der andere Umsatz bleibt."
                  : "";
    const text = (...parts: string[]) => parts.filter(Boolean).join(" ");
    if (madeInMbm(tx.source)) return text(`Die Buchung über ${amount} wird gelöscht.`, counter, "Das lässt sich nicht rückgängig machen.");
    return text(
        `Der Umsatz über ${amount} verschwindet aus Liste und Auswertungen und kommt auch beim nächsten Abruf nicht wieder.`,
        counter,
        "Unter Einstellungen → Gelöschte kannst du ihn wiederherstellen.",
    );
}

/** Who delivered a booking, in words. */
export const SOURCE_TEXT: Record<TxSource, string> = {
    bank: "Abruf von der Bank",
    import: "CSV-Import",
    manual: "von Hand erfasst",
    counter: "als Gegenbuchung angelegt",
    matcher: "vom Zuordner gebucht",
    adjustment: "Saldo-Abgleich",
};

/** Where a booking comes from, for the row "Quelle" in the details. */
export function originText(tx: Transaction): string {
    if (settlementOf(tx) === "entry") return isAutoSettled(tx) ? "von MBM ausgeglichen" : "von dir ausgeglichen";
    return SOURCE_TEXT[tx.source];
}

/** What "Ausgleich entfernen" does; `entry` is the settling booking, if loaded. */
export function removeSettlementText(tx: Transaction, entry: Transaction | undefined): string {
    const amount = entry ? ` über ${fmtSigned(entry.amount)}` : "";
    if (isAutoSettled(tx)) return `Der Ausgleich${amount} wird gelöscht und kommt auch beim nächsten Abruf nicht wieder. Der Umsatz zählt danach wieder im Saldo; der Kontostand bleibt der der Bank.`;
    return `Die Buchung „Unbekannt“${amount} wird gelöscht. Der Umsatz gilt danach wieder als nicht ausgeglichen; der Saldo bleibt der der Bank.`;
}
