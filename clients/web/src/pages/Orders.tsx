import { CalendarDays, Landmark, Plus, RefreshCw } from "lucide-react";
import { scopeParts, singleAccount, type AccountScope, type Order } from "@mbm/shared";
import { isActive, startSync, useConnections, useSyncRuns } from "../lib/bank";
import { dateTime, plural } from "../lib/format";
import { useLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { orderFetchTarget, orderKey, orderRhythm } from "../lib/orders";
import { useAccounts, useGroups, useOrders, useTransferAccounts, useTransfers } from "../lib/queries";
import { accountTree, prunedTree, scopeName, treeMembers } from "../lib/tree";
import { ui, useUi } from "../lib/ui";
import { Button, Empty, NoBankAccess } from "../components/common";
import { OrderRow } from "../components/OrderRow";
import { Picker, PickerButton } from "../components/pickers";
import { useScopeItems } from "../components/pickItems";
import { Loaded } from "../components/Loaded";
import { TransferDialog } from "./Transfer";
import { OrderHead } from "./orders/OrderHead";
import { OrderTree } from "./orders/OrderTree";

/**
 * Standing orders and scheduled transfers as last fetched from the banks; the bank is the source. On
 * the left the account tree to pick an account or group, on the right its orders; narrow, a picker in
 * place of the tree. With nothing picked the list asks for a pick, as "Umsätze" does.
 */
export function OrdersPage() {
    const saved = useLocalSetting("ordersScope");
    const groups = useGroups().data ?? [];
    const accounts = useAccounts().data ?? [];
    // The accounts whose orders can be fetched, whatever is picked, and the groups above them
    const all = useOrders("all").data;
    const eligible = new Set((all?.accounts ?? []).filter((a) => a.standingOrders || a.scheduledTransfers).map((a) => a.accountId));
    const tree = prunedTree(accountTree(groups, accounts), (a) => eligible.has(a.id));
    const shown = treeMembers(tree);
    const keys = new Set([...shown.groups.map((g) => `group:${g.id}`), ...shown.accounts.map((a) => `account:${a.id}`)]);
    // A saved pick no longer in the tree falls back to none (once the tree is known)
    const scope: AccountScope = !all || saved === "all" || scopeParts(saved).every((p) => keys.has(`${p.kind}:${p.id}`)) ? saved : "all";
    const pick = (v: AccountScope) => {
        ui.openOrder(null);
        writeLocalSetting("ordersScope", v);
    };
    const scopeItems = useScopeItems(false).filter((i) => keys.has(i.value));
    const list = useOrders(scope);
    const data = list.data;
    const open = useUi((s) => s.drawerOrder);
    const connections = useConnections();
    const hasLogin = (connections.data ?? []).some((c) => c.myLogin !== null);
    const fetching = (useSyncRuns().data ?? []).some((r) => r.ordersOnly && isActive(r));
    // New, changed and deleted orders go through the transfer dialog, shown here as well
    const formOpen = useUi((s) => s.transferForm);
    const transferAccounts = useTransferAccounts().data ?? [];
    const transfers = useTransfers().data ?? [];

    const orders = data?.orders ?? [];
    const standing = orders.filter((o) => o.kind === "standing");
    const scheduled = orders.filter((o) => o.kind === "scheduled");
    const reachable = data?.accounts ?? [];
    const fetched = reachable.map((a) => a.fetchedAt).filter((f): f is string => f !== null).sort();
    const accountName = (id: number) => accounts.find((a) => a.id === id)?.name ?? "";
    const several = new Set(orders.map((o) => o.accountId)).size > 1;

    const fetch = () => {
        if (fetching) return;
        void startSync(orderFetchTarget(scope, reachable.map((a) => a.accountId)), undefined, true);
    };
    const fetchButton = (primary = false) => (
        <Button icon={RefreshCw} iconSize={primary ? 15 : 14} className={primary ? "btn-primary" : "btn-sm"} busy={fetching} onClick={fetch}>
            Abrufen
        </Button>
    );

    // A new order: from the one account picked if it takes new orders, else from the first that does; the form offers the others
    const creatable = (data?.accounts ?? []).filter((a) => a.createScheduled || a.createStanding);
    const one = creatable.find((a) => a.accountId === singleAccount(scope));
    const newOrder = () => {
        const a = one ?? creatable.find((x) => x.createStanding) ?? creatable[0];
        ui.newTransfer({ accountId: a?.accountId, execution: a?.createStanding ? "standing" : "date" });
    };

    const picked = scope !== "all";
    // Before the first fetch the empty list offers "Abrufen" as the main action
    const toFetch = picked && reachable.length > 0 && fetched.length === 0;
    const actions = (
        <>
            {creatable.length > 0 && (
                <Button icon={Plus} iconSize={14} className={`btn-sm ${toFetch ? "" : "btn-primary"}`} onClick={newOrder}>
                    Neuer Auftrag
                </Button>
            )}
            {fetchButton()}
        </>
    );

    // Oldest fetch of the accounts in scope, so the stamp never claims more than is true
    const never = reachable.length - fetched.length;
    const status =
        reachable.length === 0 ? null : fetched.length === 0 ? "Noch nicht abgerufen" : `Stand ${dateTime(fetched[0]!)}${never > 0 ? ` · ${plural(never, "Konto", "Konten")} offen` : ""}`;

    // Standing orders first, then scheduled transfers; without heads, each row says which it is
    const section = (title: string, items: Order[]) =>
        items.length > 0 && (
            <section className="orders-section" aria-label={title}>
                <div className="rows">
                    {items.map((o) => (
                        <OrderRow
                            key={orderKey(o)}
                            date={o.nextDate}
                            name={o.payeeName}
                            details={[orderRhythm(o), o.remittance, several ? accountName(o.accountId) : ""]}
                            amount={o.amount}
                            ownPayee={o.payeeAccountId !== null ? accountName(o.payeeAccountId) : undefined}
                            selected={open === orderKey(o)}
                            onClick={() => ui.openOrder(open === orderKey(o) ? null : orderKey(o))}
                        />
                    ))}
                </div>
            </section>
        );

    return (
        <div className="split-wrap">
            <div className="split">
                <div className="split-side">
                    {!picked && <h1 className="sr-only">Aufträge</h1>}
                    {tree.length > 0 && <OrderTree nodes={tree} scope={scope} onPick={pick} />}
                </div>
                <div className="split-main">
                    {/* Narrow, in place of the tree */}
                    {tree.length > 0 && (
                        <div className="filters split-pick" role="group" aria-label="Filter">
                            <Picker
                                items={scopeItems}
                                value={scope}
                                onPick={pick}
                                placeholder="Konto oder Gruppe suchen …"
                                trigger={
                                    <PickerButton set={scope !== "all"} aria-label="Konten wählen">
                                        {scope === "all" ? "Konto wählen" : scopeName(scope, groups, accounts)}
                                    </PickerButton>
                                }
                            />
                        </div>
                    )}
                    {reachable.length > 0 && !picked && (
                        <header className="split-head">
                            <div className="split-head-text">
                                <p>{status}</p>
                            </div>
                            <div className="split-head-actions">{actions}</div>
                        </header>
                    )}
                    {reachable.length > 0 && picked && (
                        <OrderHead scope={scope} accountCount={reachable.length} orderCount={orders.length} oldestFetch={fetched[0] ?? null} neverFetched={never}>
                            {actions}
                        </OrderHead>
                    )}
                    {reachable.some((a) => a.needsApproval) && (
                        <p className="muted small page-note">Deine Bank verlangt für Aufträge jedes Mal eine Freigabe. Sie kommen deshalb nicht mit dem Abruf der Umsätze, sondern nur über „Abrufen“.</p>
                    )}
                    <section className="panel list-panel" aria-label="Aufträge">
                        {!data || !connections.data ? (
                            <Loaded of={[list, connections]} what="Aufträge" rows={5} />
                        ) : !picked && reachable.length > 0 ? (
                            <Empty
                                icon={Landmark}
                                title="Keine Ansicht gewählt"
                                text={
                                    <>
                                        Wähle <span className="split-at-side">links</span>
                                        <span className="split-at-top">oben</span> ein Konto oder eine Kontogruppe, um die Aufträge zu sehen.
                                    </>
                                }
                            />
                        ) : orders.length === 0 ? (
                            reachable.length === 0 ? (
                                !hasLogin ? (
                                    <NoBankAccess reason="Aufträge liest MBM bei deiner Bank." />
                                ) : (
                                    <Empty
                                        icon={CalendarDays}
                                        title="Keine Aufträge"
                                        text={scope === "all" ? "Deine Bank bietet Daueraufträge und Terminüberweisungen nicht über FinTS an." : "Für diese Auswahl bietet keine Bank Aufträge an, oder es fehlt die eigene Anmeldung."}
                                    />
                                )
                            ) : fetched.length === 0 ? (
                                <Empty icon={CalendarDays} title="Noch nicht abgerufen" text="MBM holt deine Dauer- und Terminaufträge bei der Bank ab und zeigt, was wann abgeht." action={fetchButton(true)} />
                            ) : (
                                <Empty icon={CalendarDays} title="Keine Aufträge bei der Bank" text="Bei der Bank sind weder Daueraufträge noch Terminüberweisungen hinterlegt." />
                            )
                        ) : (
                            <>
                                {section("Daueraufträge", standing)}
                                {section("Terminüberweisungen", scheduled)}
                            </>
                        )}
                    </section>
                </div>
            </div>
            {formOpen && transferAccounts.length > 0 && <TransferDialog accounts={transferAccounts} transfers={transfers} />}
        </div>
    );
}
