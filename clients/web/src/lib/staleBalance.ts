// A bank account whose balance rests on an older balance of the bank: a fetch without a balance
// brought booked bookings the balance leaves out until a fetch brings one again.

import type { Account, AccountBankBalance } from "@mbm/shared";
import { shortDay, fmt, fmtSigned, plural } from "./format";

/** The bank's balance of an account with bookings booked since; null where the balance is current. */
export function staleBalance(account: Account): AccountBankBalance | null {
    const b = account.bankBalance;
    return b && b.laterCount > 0 ? b : null;
}

/** Short, for the button in the account's head: "Saldo der Bank vom 05.12. · seitdem 1 Umsatz". */
export function staleBalanceLabel(b: AccountBankBalance): string {
    return `Saldo der Bank vom ${shortDay(b.day)} · seitdem ${plural(b.laterCount, "Umsatz", "Umsätze")}`;
}

/** What happened, what the balance would roughly be, and what sets it right; `balance` is the one shown beside it. */
export function staleBalanceText(account: Account, b: AccountBankBalance, balance = account.balance): string {
    const came = b.laterCount === 1 ? `kam 1 Umsatz über ${fmtSigned(b.laterSum)}` : `kamen ${b.laterCount} Umsätze über zusammen ${fmtSigned(b.laterSum)}`;
    const roughly = b.laterSum === 0 ? "Am Kontostand ändern sie zusammen nichts." : `Mit ${b.laterCount === 1 ? "ihm" : "ihnen"} wären es etwa ${fmt(balance + b.laterSum)}; die Tagessalden davor liegen um denselben Betrag daneben.`;
    return `Beim letzten Abruf hat die Bank keinen Saldo geliefert. Der Kontostand beruht auf ihrem Saldo vom ${shortDay(b.day)}, seitdem ${came}. ${roughly} Der nächste Abruf mit Saldo gleicht das aus.`;
}
