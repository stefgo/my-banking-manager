import { useNavigate } from "@tanstack/react-router";
import { readLocalSetting } from "./localSettings";
import { liftsPin, parseTxSearch, txEntry, viewKeyOf, type TxEntry } from "./search";
import { releasePin } from "./txPin";
import { ui } from "./ui";

/** Opens the transaction list; search and filters follow the kind of entry (see `txEntry`). */
export function useOpenTransactions() {
    const navigate = useNavigate();
    return (entry: TxEntry): Promise<void> => {
        // An entry with a search or filters of its own shows them; the pin would hide them
        if (liftsPin(entry)) releasePin();
        const { search, q } = txEntry(entry, readLocalSetting("txFilters"), readLocalSetting("txPin"));
        if (q !== undefined) ui.setSearch(viewKeyOf(parseTxSearch(search as Record<string, unknown>)), q);
        return navigate({ to: "/transactions", search });
    };
}
