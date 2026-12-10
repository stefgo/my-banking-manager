// Use cases of transfers that only touch MBM's own data: the history and the stored payees. What goes
// to the bank runs in the TransferManager (services/transfers.ts).

import type { Change } from "../services/change.js";
import * as payees from "../services/payees.js";
import type { TransferManager } from "../services/transfers.js";

/** Removes a finished transfer from the history; the manager refuses a running one. */
export function removeTransfer(c: Change, manager: Pick<TransferManager, "remove">, id: number): void {
    manager.remove(c.db, id);
    c.touch("transfers");
}

export function deletePayee(c: Change, id: number): void {
    payees.deletePayee(c.db, id);
    c.touch("payees");
}
