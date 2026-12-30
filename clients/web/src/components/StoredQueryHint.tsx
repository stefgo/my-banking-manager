import type { QueryMode } from "../lib/queryMode";
import { useAccounts, useGroups } from "../lib/queries";
import { storedAccountHint, storedAccountText } from "../lib/storedQuery";
import { Hint } from "./common";

/** Below a search stored for all users: which accounts its "konto:" means, and what to write where a name or a group was typed. */
export function StoredQueryHint({ query, mode = "search" }: { query: string; mode?: QueryMode }) {
    const accounts = useAccounts().data;
    const groups = useGroups().data;
    if (!accounts || !groups) return null;
    const problem = storedAccountHint(query, mode, accounts, groups);
    const meant = storedAccountText(query, mode, accounts);
    return (
        <>
            {problem && <Hint>{problem}</Hint>}
            {meant && <p className="muted small">{meant}</p>}
        </>
    );
}
