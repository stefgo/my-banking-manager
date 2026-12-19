// What the connector reads once the session is open: the account list and the bookings of an
// account. Both only read; every answer is checked against its schema (schemas.ts).

import { berlinMidnight } from "./berlin.js";
import { VwBankError, type AllowedCall, type BankHttp, type BankResponse } from "./http.js";
import { AccountListAnswer, CashflowAnswer, parseAnswer, type VwAccount } from "./schemas.js";

const ACCOUNTS = "GET /AccountListService/accountlist" satisfies AllowedCall;
const CASHFLOW = "POST /CashFlowService/cashflow/list/get" satisfies AllowedCall;

function checked(call: AllowedCall, res: BankResponse): unknown {
    if (res.status === 401 || res.status === 403) throw new VwBankError("session_ended", "The bank has ended the session.", res.status);
    if (res.status < 200 || res.status >= 300) throw new VwBankError("site_changed", `${call}: unexpected HTTP ${res.status}.`, res.status);
    return res.json;
}

export async function fetchAccounts(http: BankHttp): Promise<VwAccount[]> {
    return parseAnswer(AccountListAnswer, checked(ACCOUNTS, await http.request(ACCOUNTS)), ACCOUNTS).Accounts;
}

/**
 * How far ahead the connector asks for bookings the bank dated after today: an instant credit on a
 * weekend counts in the balance at once but is dated the next working day (probe 2026-12-19;
 * plans/vwbank-kuenftige-buchungen.md, D1).
 */
export const LOOKAHEAD_DAYS = 30;

/**
 * The bookings of one account from `from` to `to` (days JJJJ-MM-TT, both included). The days go as
 * the UTC instant of their midnight in Berlin, as the bank sends its own. It takes up to 365 days
 * back; 730 it refuses at DateFrom (probe 2026-12-16). Days ahead it takes as well, up to 365 (probe
 * 2026-12-19). For a period without bookings it sends no readable start and end balance.
 */
export async function fetchCashflow(http: BankHttp, accountNumber: string, from: string, to: string): Promise<CashflowAnswer> {
    const res = await http.request(CASHFLOW, { body: { accountNumber, dateFrom: berlinMidnight(from), dateTo: berlinMidnight(to) } });
    return parseAnswer(CashflowAnswer, checked(CASHFLOW, res), CASHFLOW);
}
