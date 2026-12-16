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
 * How the days of the period go to the bank: as the UTC instant of midnight in Berlin, as the bank
 * sends its own dates ("instant"), or as plain days ("day"). The probe finds out which one it takes.
 */
export type PeriodFormat = "instant" | "day";

/** The bookings of one account from `from` to `to` (days JJJJ-MM-TT, both included). */
export async function fetchCashflow(http: BankHttp, accountNumber: string, from: string, to: string, format: PeriodFormat = "instant"): Promise<CashflowAnswer> {
    const day = (d: string) => (format === "instant" ? berlinMidnight(d) : d);
    const res = await http.request(CASHFLOW, { body: { accountNumber, dateFrom: day(from), dateTo: day(to) } });
    return parseAnswer(CashflowAnswer, checked(CASHFLOW, res), CASHFLOW);
}
