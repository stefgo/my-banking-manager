// How a use case names things in the activity log.

import { formatIsoDay, formatSignedCents } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { SYSTEM } from "../services/access.js";
import { getAccount } from "../services/accounts.js";
import { getTransaction } from "../services/transactions.js";

/** Account, day and amount of a booking: target and details of a log entry. */
export const bookingLabel = (db: Db, t: { accountId: number; bookingDate: string; amount: number }) =>
    [getAccount(db, t.accountId).name, `${formatIsoDay(t.bookingDate)}, ${formatSignedCents(t.amount)}`] as const;

export const bookingLabelOf = (db: Db, id: number) => bookingLabel(db, getTransaction(db, id, SYSTEM));
