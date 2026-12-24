import { useState, type ReactNode } from "react";
import { isClosed, isOffline, routes, type Account } from "@mbm/shared";
import { can } from "../lib/rights";
import { call } from "../lib/api";
import { dateText } from "../lib/format";
import { accountMenu, tidyMenu, type MenuEntry } from "../lib/menus";
import { useAction } from "../lib/queries";
import { useUnreadByAccount } from "../lib/unread";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { MenuButton, RenameInput, WithContextMenu } from "./menu";
import { Amt } from "./common";
import { Tile } from "./icons";
import { StylePicker } from "./pickers";
import { Tip } from "./Tip";

/**
 * An account in Einstellungen → Konten: the symbol opens symbol and colour, the name the
 * transactions, „…“ and right click the menu of the sidebar (renaming happens in the row).
 * `detail` is the line below the name, `actions` the buttons before the menu. `menuFirst` and
 * `menuLast` add what only this place offers (fetching, detaching) at the start and the end of it.
 */
export function AccountRow({ account: a, detail, actions, menuFirst = [], menuLast = [] }: { account: Account; detail: ReactNode; actions?: ReactNode; menuFirst?: MenuEntry[]; menuLast?: MenuEntry[] }) {
    const action = useAction();
    const open = useOpenTransactions();
    const unread = useUnreadByAccount().get(a.id) ?? 0;
    const [styleOpen, setStyleOpen] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const update = (body: { name?: string; icon?: string; color?: string }) => void action.run(() => call(routes.updateAccount, { params: { id: a.id }, body }), { topics: ["accounts"] });
    const manage = can(a, "manage");
    const items = tidyMenu([...menuFirst, ...(menuFirst.length ? [{ separator: true }] : []), ...accountMenu(a, action, () => setStyleOpen(true), undefined, unread, () => setRenaming(true)), ...menuLast]);
    return (
        <WithContextMenu items={items}>
            <div className="cc-acc">
                {!manage ? <span className="cc-ic"><Tile icon={a.icon} color={a.color} size={15} /></span> : <StylePicker
                    open={styleOpen}
                    onOpenChange={setStyleOpen}
                    trigger={
                        <Tip label="Symbol und Farbe ändern">
                            <button type="button" className="cc-ic" aria-label={`Symbol und Farbe von „${a.name}“ ändern`} onClick={() => setStyleOpen(true)}>
                                <Tile icon={a.icon} color={a.color} size={15} />
                            </button>
                        </Tip>
                    }
                    name={a.name}
                    kindName={isOffline(a) ? "Offline-Konto" : "Konto"}
                    icon={a.icon}
                    color={a.color}
                    onChange={(patch) => update({ icon: patch.icon, color: patch.color ?? undefined })}
                />}
                {renaming ? (
                    <span className="cc-acc-main">
                        <RenameInput value={a.name} onSave={(name) => update({ name })} onDone={() => setRenaming(false)} />
                        {detail}
                    </span>
                ) : (
                    <button className="cc-link" onClick={() => void open({ kind: "show", search: { scope: `account:${a.id}` } })}>
                        <b>{a.name}</b>
                        {detail}
                    </button>
                )}
                {isClosed(a) ? <small className="cc-closed" title={`Aufgelöst am ${dateText(a.closedOn!)}`}>aufgelöst</small> : <Amt cents={a.balance} />}
                <span className="cc-acc-actions">
                    {actions}
                    <MenuButton items={items} label={`Aktionen für „${a.name}“`} />
                </span>
            </div>
        </WithContextMenu>
    );
}
