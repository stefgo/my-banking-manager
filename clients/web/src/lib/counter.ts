// Pairs of bookings on two own accounts: which can be linked, and what separating or deleting does.

import type { Category, Transaction } from "@mbm/shared";
import { fmtSigned } from "./format";

/** A booking that can be linked to one of another account (the server checks it again). */
export const isLinkable = (tx: Transaction): boolean =>
    tx.counterTransactionId === null && tx.status === "booked" && tx.deletedAt === null && tx.amount !== 0 && tx.returnOfId === null && tx.returnedById === null;

/** Two bookings that can be linked to each other. */
export const canLinkPair = (a: Transaction, b: Transaction): boolean => isLinkable(a) && isLinkable(b) && a.accountId !== b.accountId && a.amount === -b.amount;

/**
 * The category the link dialog starts with: none (both keep theirs) when both are in one that does
 * not count in figures already, otherwise the preset of counter bookings, if there is one.
 */
export function linkPreset(a: Transaction, b: Transaction | undefined, categories: ReadonlyMap<number, Category>): number | null {
    const internal = (tx: Transaction | undefined) => !!tx && tx.categoryId !== null && !!categories.get(tx.categoryId)?.excludedFromStats;
    if (internal(a) && internal(b)) return null;
    return [...categories.values()].find((c) => c.counterDefault)?.id ?? null;
}

/** The booking that "Gegenbuchung löschen" deletes: the one MBM made, or of linked ones the other. */
export const counterToDelete = (tx: Transaction, partner: Transaction): Transaction => (tx.counterRole === "created" ? tx : partner);

/** What "Gegenbuchung löschen" means for the booking `gone`, whose other side `stays`. */
export function counterDeleteText(gone: Transaction, stays: Transaction): string {
    const parts = [gone.source === "manual" ? "Sie ist danach endgültig weg." : "Du kannst sie unter Einstellungen → Gelöschte wiederherstellen, dann ohne Verknüpfung."];
    if (gone.fundedById !== null) parts.push("Die von MBM ergänzte Buchung dazu wird mit gelöscht.");
    // The server takes it back only while both still carry the one the counter booking gave them
    if (gone.counterRole === "created" && gone.categorySource === "auto" && stays.categorySource === "auto" && gone.categoryId === stays.categoryId)
        parts.push("Der andere Umsatz verliert die Kategorie, die er mit ihr bekommen hat.");
    return parts.join(" ");
}

/** What deleting a booking does, for the question before it. */
export function deleteText(tx: Transaction): string {
    const amount = fmtSigned(tx.amount);
    const counter =
        tx.counterRole === "origin"
            ? "Die Gegenbuchung, die MBM dazu angelegt hat, wird mit gelöscht."
            : tx.counterRole !== null
              ? "Die Verknüpfung wird gelöst, der andere Umsatz bleibt."
              : "";
    const text = (...parts: string[]) => parts.filter(Boolean).join(" ");
    if (tx.source === "manual") return text(`Die Buchung über ${amount} wird gelöscht.`, counter, "Das lässt sich nicht rückgängig machen.");
    return text(
        `Der Umsatz über ${amount} verschwindet aus Liste und Auswertungen und kommt auch beim nächsten Abruf nicht wieder.`,
        tx.fundedById !== null ? "Die von MBM ergänzte Buchung dazu wird mit gelöscht." : "",
        counter,
        "Unter Einstellungen → Gelöschte kannst du ihn wiederherstellen.",
    );
}
