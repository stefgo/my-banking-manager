// Several accounts and groups at once, for cards and the list of bookings.

import type { ReactNode } from "react";
import { Folder } from "lucide-react";
import type { AccountScope } from "@mbm/shared";
import { useAccounts, useGroups } from "../lib/queries";
import { coveredValues, fromAccountScope, scopeValues, toggleAccountScope } from "../lib/accountScope";
import { scopeName } from "../lib/tree";
import { Ic } from "./icons";
import { useScopeItems } from "./pickItems";
import { Picker, PickerButton } from "./pickers";

/** "Alle Konten" clears the choice, any other item adds or takes out an account or group. Without `icon` the
 *  button shows the symbol of a single choice. */
export function ScopePicker({ id, value, onChange, icon, label }: { id?: string; value: AccountScope; onChange: (v: AccountScope) => void; icon?: ReactNode; label?: string }) {
    const items = useScopeItems();
    const groups = useGroups().data ?? [];
    const accounts = useAccounts().data ?? [];
    const scope = fromAccountScope(value);
    const covered = coveredValues(scope, groups, accounts);
    const shown = items.map((x) => (covered.has(x.value) ? { ...x, hint: x.hint ? <>{x.hint} · über Gruppe</> : "über Gruppe" } : x));
    const single: ReactNode = items.find((x) => x.value === value)?.icon;
    const text = scopeName(value, groups, accounts);
    return (
        <Picker
            items={shown}
            selected={scopeValues(scope)}
            onPick={(v) => onChange(toggleAccountScope(value, v, groups, accounts))}
            placeholder="Konto oder Gruppe suchen …"
            trigger={
                <PickerButton id={id} aria-label={label} set={value !== "all"} icon={icon ?? single ?? <Ic icon={Folder} size={14} />}>
                    <span className="picker-text" title={text}>{text}</span>
                </PickerButton>
            }
        />
    );
}
