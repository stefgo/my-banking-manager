import { useNavigate } from "@tanstack/react-router";
import { parseTxSearch, viewKeyOf } from "./search";
import { txJump, type TxTarget } from "./txJump";
import { releasePin } from "./txPin";
import { getUi, ui } from "./ui";

/**
 * Shows a booking with its details, selected in the transaction list: in the shown list when it
 * holds the booking, otherwise in its account's whole list (see `txJump`). Without an id nothing
 * happens.
 */
export function useShowTx() {
    const navigate = useNavigate();
    return ({ id, accountId }: Omit<TxTarget, "id"> & { id: number | null }): void => {
        if (id === null) return;
        const target: TxTarget = { id, accountId };
        const listed = getUi().listedTx;
        const search = txJump(target, listed);
        if (!search) {
            ui.openTx(target.id);
            return;
        }
        // The booking shows in its account's whole list; pinned search and filters would hide it
        releasePin();
        ui.setSearch(viewKeyOf(parseTxSearch(search as Record<string, unknown>)), "");
        // On the list already the booking opens first: the new list then holds it and keeps it open.
        // From another page a new path closes the details, so it opens once the list is there.
        if (listed) {
            ui.openTx(target.id);
            void navigate({ to: "/transactions", search });
        } else void navigate({ to: "/transactions", search }).then(() => ui.openTx(target.id));
    };
}
