import { useTransfers } from "./queries";
import { transferWaits } from "./transfer";

/** A transfer of this user waits for the confirmation or the approval: "Überweisen" shows a dot. */
export const useTransferWaits = (): boolean => transferWaits(useTransfers().data ?? []);
