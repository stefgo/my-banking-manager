// Menus of accounts and groups: the same entries in the sidebar tree (right click, "…") and in
// the header of the transaction list. And the further actions of a booking, for its details and any
// other place that offers them.

import { Archive, ArchiveRestore, ArrowDown, ArrowLeftRight, ArrowUp, CheckCheck, CircleDot, Coins, Copy, FileUp, FolderPlus, Link2, MoveRight, NotebookPen, Palette, Pencil, Plus, Route, Scale, Send, Trash2, Undo2, Ungroup, Users, Wand2 } from "lucide-react";
import { isClosed, isOffline, routes, type Account, type AccountGroup } from "@mbm/shared";
import { call } from "./api";
import { invalidate, type useAction } from "./queries";
import { plural } from "./format";
import { openImport } from "./importNav";
import { createGroupAndRename } from "./treeCreate";
import { changeAccountView, hasOwnName } from "./accountView";
import { can, isAdmin } from "./rights";
import { ui } from "./ui";
import { markAccountsRead } from "./unread";

export interface MenuEntry {
    label?: string;
    /** Shows a tick in front of the entry: a switch that is on. */
    checked?: boolean;
    icon?: typeof Pencil;
    danger?: boolean;
    disabled?: boolean;
    separator?: boolean;
    run?: () => void;
    /** Makes the entry a submenu with these entries; `run` and `checked` are then not used. */
    items?: MenuEntry[];
}

type Action = ReturnType<typeof useAction>;

/** Moving a row in its tree; `up`/`down` are missing at the ends. Only the tree passes it. */
export interface TreeOrder {
    up?: () => void;
    down?: () => void;
    moveTo: () => void;
}

/** "Nach oben", "Nach unten", "Verschieben nach …": the same in every tree and list. */
export function orderEntries(order: TreeOrder | undefined): MenuEntry[] {
    if (!order) return [];
    return [
        { separator: true },
        { label: "Nach oben", icon: ArrowUp, disabled: !order.up, run: order.up },
        { label: "Nach unten", icon: ArrowDown, disabled: !order.down, run: order.down },
        { label: "Verschieben nach …", icon: MoveRight, run: order.moveTo },
    ];
}

/**
 * `unread`: new bookings of the account, for "Alle als gelesen markieren". `rename` renames where
 * the menu is; by default in the sidebar tree. `funding`: the matcher of the origin of payments
 * decided about bookings of the account.
 */
const NOTHING: MenuEntry[] = [];

/** Without separators at the ends and next to each other, which entries left out for lack of rights leave behind. */
export const tidyMenu = (items: MenuEntry[]): MenuEntry[] => items.filter((e, i) => !e.separator || (i > 0 && !items[i - 1]!.separator && items.slice(i).some((x) => !x.separator)));

export function accountMenu(a: Account, action: Action, openStyle: () => void, order?: TreeOrder, unread = 0, rename?: () => void, funding = false): MenuEntry[] {
    const key = `account:${a.id}`;
    const offline = isOffline(a);
    const closed = isClosed(a);
    const close: MenuEntry = closed
        ? { label: "Konto wieder öffnen", icon: ArchiveRestore, run: () => confirmReopenAccount(a, action) }
        : { label: "Konto auflösen …", icon: Archive, run: () => ui.open({ kind: "closeAccount", accountId: a.id }) };
    const edit = can(a, "edit");
    const manage = can(a, "manage");
    const only = (allowed: boolean, ...entries: MenuEntry[]): MenuEntry[] => (allowed ? entries : NOTHING);
    return tidyMenu([
        { label: "Alle als gelesen markieren", icon: CheckCheck, disabled: unread === 0, run: () => void markAccountsRead(`account:${a.id}`, [a.id]) },
        { separator: true },
        // Name, symbol, colour and the place in the tree are the user's own
        { label: "Anzeigename ändern", icon: Pencil, run: rename ?? (() => { ui.setEditing("acc", true); ui.setRenaming(key); }) },
        ...only(hasOwnName(a), { label: "Ursprünglichen Namen anzeigen", icon: Undo2, run: () => changeAccountView(action, a.id, { name: null }) }),
        { label: "Symbol und Farbe …", icon: Palette, run: openStyle },
        ...only(manage, { label: "Infos bearbeiten …", icon: NotebookPen, run: () => ui.open({ kind: "info", target: "account", id: a.id }) }),
        ...only(isAdmin(), { label: "Zugriff …", icon: Users, run: () => ui.open({ kind: "accountAccess", accountId: a.id }) }),
        ...(funding ? [{ label: "Herkunft von Zahlungen …", icon: Route, run: () => ui.open({ kind: "funding", accountId: a.id }) }] : []),
        ...orderEntries(order),
        ...(offline
            ? [
                  ...(order ? [{ separator: true }] : []),
                  ...only(edit, { label: "Buchung erfassen", icon: Plus, run: () => ui.open({ kind: "booking", accountId: a.id }) }),
                  ...only(manage && !closed, { label: "Saldo abgleichen", icon: Scale, run: () => ui.open({ kind: "reconcile", accountId: a.id }) }),
                  ...only(manage, { label: "Anfangssaldo ändern …", icon: Coins, run: () => ui.open({ kind: "openingBalance", accountId: a.id }) }),
                  ...only(edit, { label: "Importieren …", icon: FileUp, run: () => openImport(a.id) }),
                  { separator: true },
                  ...only(manage, close, {
                      label: "Konto löschen",
                      icon: Trash2,
                      danger: true,
                      run: () => confirmDeleteAccount(a),
                  }),
              ]
            : [
                  ...(order ? [{ separator: true }] : []),
                  ...only(edit, { label: "Buchung erfassen", icon: Plus, run: () => ui.open({ kind: "booking", accountId: a.id }) }),
                  ...(closed ? [] : [{ label: "Abgleich mit dem Saldo der Bank …", icon: Scale, run: () => ui.open({ kind: "bankBalance", accountId: a.id }) }]),
                  { separator: true },
                  ...only(manage, close),
              ]),
    ]);
}

/** Asks before a closed account counts and is fetched again. */
export function confirmReopenAccount(a: Account, action: Action) {
    ui.confirm({
        title: `„${a.name}“ wieder öffnen?`,
        text: `Das Konto hat dann wieder einen Saldo und zählt in den Summen mit.${isOffline(a) ? "" : " Der nächste Abruf holt auch dieses Konto wieder ab, so weit die Bank zurückliefert."}`,
        confirm: "Wieder öffnen",
        onConfirm: () => action.succeeds(() => call(routes.reopenAccount, { params: { id: a.id } }), { topics: ["accounts", "transactions", "orders", "connections"], ok: "Konto wieder geöffnet" }),
    });
}

/** Asks before deleting an offline account with all its bookings. */
export function confirmDeleteAccount(a: Account) {
    ui.confirmSecret({
        secret: "password",
        title: `„${a.name}“ löschen?`,
        text: `Das Offline-Konto und ${a.transactionCount === 1 ? "seine Buchung wird" : `seine ${plural(a.transactionCount, "Buchung", "Buchungen")} werden`} gelöscht. Das lässt sich nicht rückgängig machen.`,
        confirm: "Konto löschen",
        danger: true,
        run: (proof) => call(routes.deleteAccount, { params: { id: a.id }, body: proof }),
        onDone: () => {
            invalidate("accounts", "transactions", "categories");
            ui.toast("Konto gelöscht");
        },
    });
}

/** `accountIds`: accounts of the group and its subgroups; `unreadOf`: new bookings per account. */
export function groupMenu(g: AccountGroup, action: Action, openStyle: () => void, accountIds: number[], unreadOf: ReadonlyMap<number, number>, order?: TreeOrder, rename?: () => void): MenuEntry[] {
    const key = `group:${g.id}` as const;
    return [
        { label: "Alle als gelesen markieren", icon: CheckCheck, disabled: !accountIds.some((id) => unreadOf.get(id)), run: () => void markAccountsRead(key, accountIds) },
        { separator: true },
        { label: "Umbenennen", icon: Pencil, run: rename ?? (() => { ui.setEditing("acc", true); ui.setRenaming(key); }) },
        { label: "Symbol und Farbe …", icon: Palette, run: openStyle },
        { label: "Infos bearbeiten …", icon: NotebookPen, run: () => ui.open({ kind: "info", target: "group", id: g.id }) },
        { label: "Neue Untergruppe", icon: FolderPlus, run: () => void createGroupAndRename(action, g.id) },
        ...orderEntries(order),
        { separator: true },
        {
            label: "Gruppe auflösen",
            icon: Ungroup,
            run: () =>
                ui.confirm({
                    title: `„${g.name}“ auflösen?`,
                    text: "Die Konten und Untergruppen rücken eine Ebene nach oben. Es geht nichts verloren.",
                    confirm: "Auflösen",
                    onConfirm: () => action.succeeds(() => call(routes.deleteGroup, { params: { id: g.id } }), { topics: ["groups", "accounts"], ok: "Gruppe aufgelöst" }),
                }),
        },
    ];
}

/** What a booking offers beyond "Bearbeiten"; a missing action is not offered. */
export interface TxActions {
    rule?: () => void;
    transfer?: () => void;
    counter?: () => void;
    link?: () => void;
    source?: () => void;
    unread: boolean;
    toggleUnread: () => void;
    copy: () => void;
    remove?: () => void;
}

/** "Weitere …" of a booking: the rule first, deleting last, apart and red. */
export function txMoreEntries(a: TxActions): MenuEntry[] {
    return [
        ...(a.rule ? [{ label: "Daraus eine Regel machen", icon: Wand2, run: a.rule }] : []),
        ...(a.transfer ? [{ label: "Überweisen an …", icon: Send, run: a.transfer }] : []),
        ...(a.counter ? [{ label: "Gegenbuchung anlegen …", icon: Link2, run: a.counter }] : []),
        ...(a.link ? [{ label: "Mit Umsatz verknüpfen …", icon: ArrowLeftRight, run: a.link }] : []),
        ...(a.source ? [{ label: "Herkunft festlegen …", icon: Route, run: a.source }] : []),
        { label: a.unread ? "Als gelesen markieren" : "Als neu markieren", icon: a.unread ? CheckCheck : CircleDot, run: a.toggleUnread },
        { label: "Kopieren", icon: Copy, run: a.copy },
        ...(a.remove ? [{ separator: true }, { label: "Löschen", icon: Trash2, danger: true, run: a.remove }] : []),
    ];
}

/** "Weitere …" of a deleted booking: copying, and deleting for good where that is allowed. */
export function deletedTxEntries(a: { copy: () => void; purge?: () => void }): MenuEntry[] {
    return [{ label: "Kopieren", icon: Copy, run: a.copy }, ...(a.purge ? [{ separator: true }, { label: "Endgültig löschen", icon: Trash2, danger: true, run: a.purge }] : [])];
}
