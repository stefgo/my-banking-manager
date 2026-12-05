// What tells two SEPA mandates apart in the suggestions after "mandat:": who debits, on which
// account, how often and over which months.

import type { Account, Mandate } from "@mbm/shared";
import { plural } from "./format";

const month = (iso: string): string => `${Number(iso.slice(5, 7))}.${iso.slice(0, 4)}`;

export function mandateHint(m: Mandate, accounts: readonly Pick<Account, "id" | "name">[]): string {
    const span = month(m.first) === month(m.last) ? month(m.first) : `${month(m.first)}–${month(m.last)}`;
    return [m.counterparty, accounts.find((a) => a.id === m.accountId)?.name ?? "", `${plural(m.count, "Umsatz", "Umsätze")}, ${span}`].filter(Boolean).join(" · ");
}
