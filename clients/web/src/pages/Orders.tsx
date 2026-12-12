import { CalendarDays, Plus, RefreshCw } from "lucide-react";
import { scopeParts, singleAccount, type AccountScope, type Order } from "@mbm/shared";
import { isActive, startSync, useConnections, useSyncRuns } from "../lib/bank";
import { dateTime, plural } from "../lib/format";
import { useLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { orderKey, orderRhythm } from "../lib/orders";
import { useAccounts, useGroups, useOrders, useTransferAccounts, useTransfers } from "../lib/queries";
import { accountTree, prunedTree, scopeName, treeMembers } from "../lib/tree";
import { ui, useUi } from "../lib/ui";
import { Button, Empty, NoBankAccess } from "../components/common";
import { OrderRow } from "../components/OrderRow";
import { Picker, PickerButton } from "../components/pickers";
import { useScopeItems } from "../components/pickItems";
import { SkeletonRows } from "../components/Skeleton";
import { TransferDialog } from "./Transfer";
import { OrderTree } from "./orders/OrderTree";

/**
 * Standing orders and scheduled transfers as last fetched from the banks; the bank is the source. On
 * the left the account tree to filter them, on the right the orders; narrow, a picker in place of the tree.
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
    // A saved pick no longer in the tree falls back to all accounts (once the tree is known)
    const scope: AccountScope = !all || saved === "all" || scopeParts(saved).every((p) => keys.has(`${p.kind}:${p.id}`)) ? saved : "all";
    const pick = (v: AccountScope) => {
        ui.openOrder(null);
        writeLocalSetting("ordersScope", v);
    };
    const scopeItems = useScopeItems().filter((i) => i.value === "all" || keys.has(i.value));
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
        const one = singleAccount(scope);
        void startSync(one !== null ? { accountId: one } : {}, undefined, true);
    };
    const fetchButton = (primary = false) => (
        <Button icon={RefreshCw} iconSize={primary ? 15 : 14} className={primary ? "btn-primary" : "btn-sm"} busy={fetching} onClick={fetch}>
            Abrufen
        </Button>
    );

    // A new order: from the one account picked if it takes new orders, else from the first that does, to choose in the form
    const creatable = (data?.accounts ?? []).filter((a) => a.createScheduled || a.createStanding);
    const one = creatable.find((a) => a.accountId === singleAccount(scope));
    const newOrder = () => {
        const a = one ?? creatable.find((x) => x.createStanding) ?? creatable[0];
        ui.newTransfer({ accountId: a?.accountId, fixedAccount: !!one, execution: a?.createStanding ? "standing" : "date" });
    };

    // Oldest fetch of the accounts in scope, so the stamp never claims more than is true
    const never = reachable.length - fetched.length;
    const status =
        reachable.length === 0 ? null : fetched.length === 0 ? "Noch nicht abgerufen" : `Stand ${dateTime(fetched[0]!)}${never > 0 ? ` · ${plural(never, "Konto", "Konten")} offen` : ""}`;

    const section = (title: string, items: Order[]) =>
        items.length > 0 && (
            <section className="orders-section" aria-label={title}>
                <div className="day">
                    <span>{title}</span>
                    <span>{items.length}</span>
                </div>
                <div className="up-list flat">
                    {items.map((o) => (
                        <OrderRow
                            key={orderKey(o)}
                            date={o.nextDate}
                            name={o.payeeName}
                            detail={[orderRhythm(o), o.remittance, several ? accountName(o.accountId) : ""].filter(Boolean).join(" · ")}
                            amount={o.amount}
                            internal={o.payeeAccountId !== null}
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
                    <h1 className="split-title">Aufträge</h1>
                    {tree.length > 0 && <OrderTree nodes={tree} scope={scope} onPick={pick} />}
                </div>
                <div className="split-main">
                    <header className="split-head">
                        <div className="split-head-text">
                            <h2 className="split-h">Daueraufträge und Terminüberweisungen</h2>
                            {status && <p>{status}</p>}
                        </div>
                        {reachable.length > 0 && (
                            <div className="split-head-actions">
                                {fetchButton()}
                                {creatable.length > 0 && (
                                    <Button icon={Plus} iconSize={14} className="btn-primary btn-sm" onClick={newOrder}>
                                        Neuer Auftrag
                                    </Button>
                                )}
                            </div>
                        )}
                    </header>
                    {reachable.some((a) => a.needsApproval) && (
                        <p className="muted small page-note">Deine Bank verlangt für Aufträge jedes Mal eine Freigabe. Sie kommen deshalb nicht mit dem Abruf der Umsätze, sondern nur über „Abrufen“.</p>
                    )}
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
                                        {scopeName(scope, groups, accounts)}
                                    </PickerButton>
                                }
                            />
                        </div>
                    )}
                    <section className="panel list-panel" aria-label="Aufträge">
                        {!data || connections.isPending ? (
                            <SkeletonRows rows={5} />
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
