// The head of the transaction list: the account, group or category shown, its figure, actions,
// chart and notes.

import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, BarChart3, ChartColumn, ChartLine, ChartNoAxesCombined, ChevronDown, Folder, Plus, RefreshCw, Route, Scale, Send, Sigma, Wand2 } from "lucide-react";
import { groupCardNumber, groupIban, isClosed, isOffline, isScopeList, routes, singleAccount, singleGroup, type AccountScope, type Transaction, type TxDateBounds, type TxRange } from "@mbm/shared";
import { can, useIsAdmin } from "../../lib/rights";
import { changeAccountView } from "../../lib/accountView";
import { call } from "../../lib/api";
import { copyText } from "../../lib/clipboard";
import { canFetch, isActive, startSync, useConnections, useSyncRuns } from "../../lib/bank";
import { useAccounts, useAction, useCategoryIndex, useFundingSummary, useGroups, useRules, useTransferAccounts } from "../../lib/queries";
import { fundingHint } from "../../lib/funding";
import { staleBalance, staleBalanceLabel, staleBalanceText } from "../../lib/staleBalance";
import { useStartTransfer } from "../../lib/transfer";
import { accountsInScope, categoryColor, categoryPath, categorySubtree, hasBalance, scopeName, sumBooked } from "../../lib/tree";
import { dateText, dateTime, fmt, plural } from "../../lib/format";
import { isCategoryView, viewKeyOf, type TxSearch } from "../../lib/search";
import type { TxFigure } from "../../lib/txFigure";
import { useTxHead } from "../../lib/useTxHead";
import type { TxHead } from "../../lib/txHead";
import { listFlows } from "../../lib/listFlows";
import { currentBalance } from "../../lib/info";
import { ui } from "../../lib/ui";
import { CHART_STYLE_IDS, CHART_STYLES, SERIES_GROUP_IDS, SERIES_GROUPS, type ChartStyle } from "../../lib/seriesGroups";
import { usePeekHead } from "../../lib/usePeekHead";
import { accountMenu, groupMenu, type MenuEntry } from "../../lib/menus";
import { COMPACT_QUERY, useMedia } from "../../lib/media";
import { useUnreadByAccount } from "../../lib/unread";
import { Amt, BigAmount, Kbd, Parts } from "../../components/common";
import { ContextHead } from "../../components/ContextHead";
import { Ic, Sym } from "../../components/icons";
import { StylePicker } from "../../components/pickers";
import { BalanceChart, type ChartPeriod } from "../../components/BalanceChart";
import { InfoPanel, InfoToggle } from "../../components/InfoPanel";
import type { AnyInfo } from "../../lib/info";
import { MenuButton, RenameInput } from "../../components/menu";
import { openBooking } from "../../shell/shortcuts";
import { Tip } from "../../components/Tip";
import { flowButtonText, flowMenuEntry, flowMenuItems } from "../../lib/categoryFlow";

/** The bookings the chart shows instead of the balance, and the days it covers. */
export type Listed = { items: readonly Transaction[]; from?: string; to?: string };

export function ContextHeader({
    search,
    range,
    span,
    rangeLabel,
    figure,
    listed,
    onPickPeriod,
}: {
    search: TxSearch;
    range: TxRange;
    span?: TxDateBounds;
    rangeLabel: string;
    figure: TxFigure;
    listed?: Listed;
    onPickPeriod: (period: ChartPeriod) => void;
}) {
    const groups = useGroups().data ?? [];
    const accountsQuery = useAccounts();
    const accounts = accountsQuery.data ?? [];
    const { index } = useCategoryIndex();
    const rules = useRules().data ?? [];
    const admin = useIsAdmin();
    const action = useAction();
    const navigate = useNavigate();
    const [head, setHead] = useTxHead(viewKeyOf(search));
    const { chart, info: infoOpen } = head;
    const setChart = (on: boolean) => setHead({ chart: on });
    const toggleInfo = () => setHead({ info: !infoOpen });
    const [styleOpen, setStyleOpen] = useState(false);
    // The account or group being renamed in the head ("account:3"), where the menu was opened: on the
    // phone the tree of the sidebar is out of sight
    const [renaming, setRenaming] = useState<string | null>(null);
    const syncRuns = useSyncRuns().data;
    const connections = useConnections().data;
    const transferAccounts = useTransferAccounts().data;
    const startTransfer = useStartTransfer();
    const unreadOf = useUnreadByAccount();
    const fundingSummary = useFundingSummary().data;
    const peekHead = usePeekHead();
    // Phone: only the main actions stay visible, "Verlauf" and "Infos" lead the "…" menu
    const compact = useMedia(COMPACT_QUERY);
    const viewEntries = (withChart: boolean, info?: AnyInfo): MenuEntry[] => {
        if (!compact) return [];
        const n = info ? info.attributes.length + (info.dates?.length ?? 0) : 0;
        return [
            ...(withChart ? [{ label: "Verlauf", checked: chart, run: () => setChart(!chart) }] : []),
            ...(info ? [{ label: n ? `Infos · ${n}` : "Infos", checked: infoOpen, run: toggleInfo }] : []),
        ];
    };
    const withSep = (first: MenuEntry[], rest: MenuEntry[]): MenuEntry[] => (first.length && rest.length ? [...first, { separator: true }, ...rest] : [...first, ...rest]);

    // The view of one category; the filter of several always shows the account view
    if (isCategoryView(search)) {
        const none = search.cat === "none";
        const c = none ? undefined : index.byId.get(Number(search.cat));
        const top = !c || c.parentId === null;
        const ids = c ? categorySubtree(index, c.id) : [];
        const ruleN = rules.filter((r) => r.categoryId !== null && ids.includes(r.categoryId)).length;
        const kids = c ? (index.children.get(c.id) ?? []) : [];
        const color = c ? categoryColor(index, c.id) : "neutral";
        const kindName = top ? "Kategorie" : `Unterkategorie von ${categoryPath(index, c!.parentId)}`;
        return (
            <section className="hero ctx peek" ref={peekHead}>
                <HeadPeek
                    icon={c ? <Sym name={c.icon} size={13} /> : "?"}
                    color={c ? color : undefined}
                    name={none ? "Ohne Kategorie" : (c?.name ?? "")}
                >
                    {figure.kind === "sum" && <Amt cents={figure.cents} signed />}
                </HeadPeek>
                <ContextHead
                    icon={
                        c && !admin ? (
                            <span className={`ctx-ic tone k-${color}`}>
                                <Sym name={c.icon} size={22} />
                            </span>
                        ) : c ? (
                            <StylePicker
                                trigger={
                                    <Tip label="Symbol und Farbe ändern">
                                        <button className={`ctx-ic tone k-${color}`} aria-label="Symbol und Farbe ändern">
                                            <Sym name={c.icon} size={22} />
                                        </button>
                                    </Tip>
                                }
                                name={c.name}
                                kindName={kindName}
                                icon={c.icon}
                                color={c.color}
                                inheritColor={c.parentId !== null ? categoryColor(index, c.parentId) : undefined}
                                onChange={(patch) => void action.run(() => call(routes.updateCategory, { params: { id: c.id }, body: patch }), { topics: ["categories"] })}
                            />
                        ) : (
                            <span className="ctx-ic sym-none" aria-hidden="true">?</span>
                        )
                    }
                    kind={none ? undefined : top ? "Kategorie" : undefined}
                    name={none ? "Ohne Kategorie" : c?.name}
                    lines={
                        <Parts className="ctx-lines">
                            {!top && <span className="part">{kindName}</span>}
                            <span className="part">{rangeLabel}</span>
                            <span className="part">{scopeName(search.scope, groups, accounts)}</span>
                            {kids.length > 0 && <span className="part">{plural(kids.length, "Unterkategorie", "Unterkategorien")}</span>}
                        </Parts>
                    }
                    figure={figure.kind === "sum" ? <SumFigure cents={figure.cents} /> : <><span className="label">Summe</span><b className="big-amt">&nbsp;</b></>}
                    notes={figure.kind === "sum" && <SumNotes {...figure} />}
                    actions={
                        <>
                            {none ? (
                                <span className="muted small">
                                    Umsätze mit <Kbd>X</Kbd> auswählen und mit <Kbd>C</Kbd> zuordnen.
                                </span>
                            ) : (
                                admin && (
                                    <button className="btn btn-sm" onClick={() => void navigate({ to: "/settings", search: { tab: "rules" } })}>
                                        <Ic icon={Wand2} size={14} />
                                        Regeln<span className="muted">{ruleN}</span>
                                    </button>
                                )
                            )}
                            {/* How it counts in income and expenses; on the phone in the "…" menu */}
                            {c && admin && !compact && (
                                <MenuButton items={flowMenuItems(c, index, action)} className="btn btn-sm">
                                    <Ic icon={Sigma} size={14} />
                                    {flowButtonText(c.effectiveFlow)}
                                    <Ic icon={ChevronDown} size={14} />
                                </MenuButton>
                            )}
                            {compact ? (
                                <MenuButton items={withSep(viewEntries(true, c?.info), c && admin ? [flowMenuEntry(c, index, action)] : [])} label="Weitere Ansichten" className="btn btn-sm btn-more" />
                            ) : (
                                <>
                                    <ChartToggle on={chart} onToggle={setChart} />
                                    {c && <InfoToggle info={c.info} open={infoOpen} onToggle={toggleInfo} />}
                                </>
                            )}
                        </>
                    }
                    chart={chart && <ChartRow head={head} onHead={setHead} scope={search.scope} range={range} span={span} listed={listed} onPick={onPickPeriod} />}
                >
                    {c && infoOpen && <InfoPanel info={c.info} onEdit={admin ? () => ui.open({ kind: "info", target: "category", id: c.id }) : undefined} />}
                </ContextHead>
            </section>
        );
    }

    const scope = search.scope;
    const ids = accountsInScope(scope, groups, accounts);
    const account = accounts.find((a) => a.id === singleAccount(scope));
    const group = groups.find((g) => g.id === singleGroup(scope));
    // Several accounts and groups: like all accounts, but fetched like a group
    const list = isScopeList(scope);
    // Closed accounts have no balance and are not fetched
    const openIds = ids.filter((a) => !isClosed(a));
    const pendingN = openIds.reduce((s, a) => s + a.pendingCount, 0);
    const pendingSum = openIds.reduce((s, a) => s + a.pendingSum, 0);
    const closedNote = ids.length === 0 || openIds.length > 0 ? null : account ? `Aufgelöst am ${dateText(account.closedOn!)}` : "Alle Konten aufgelöst";
    const node = account ?? group;
    // Name, symbol and the groups are the user's own; the infos and the opening balance of an account take rights
    const ownNode = !account || can(account, "manage");
    const offline = !!account && isOffline(account);
    const connection = account?.connectionId != null ? connections?.find((c) => c.id === account.connectionId) : undefined;
    const bankName = connection?.bankName;
    const ident = account && (
        <span key="ident" className="part">
            <button className="link" title="Ident kopieren: die feste Nummer dieses Kontos in MBM" onClick={() => copyText(account.ident)}>
                Ident&nbsp;<span className="mono">{account.ident}</span>
            </button>
        </span>
    );
    // Only an own login that can fetch reaches an account: without one there is no "Abrufen"
    const fetchable = (a: { connectionId: number | null }) => {
        const c = a.connectionId === null ? undefined : connections?.find((x) => x.id === a.connectionId);
        return !!c && canFetch(c);
    };
    // A group or a list is fetched when it holds at least one such bank account, in it or in a subgroup
    const bankIds = account ? (offline || isClosed(account) || !fetchable(account) ? [] : [account.id]) : group || list ? openIds.filter((a) => !isOffline(a) && fetchable(a)).map((a) => a.id) : [];
    const syncing = (syncRuns ?? []).some((r) => isActive(r) && r.accountIds.some((id) => bankIds.includes(id)));
    // The origin of payments: shown where the matcher decided something new or left something open
    const funding = account ? fundingSummary?.find((s) => s.accountId === account.id) : undefined;
    const fundingNote = fundingHint(funding);
    // A fetch without a balance brought booked bookings the balance leaves out
    const stale = account ? staleBalance(account) : null;

    return (
        <section className="hero ctx peek" ref={peekHead}>
            <HeadPeek icon={node ? <Sym name={node.icon} size={13} /> : <Ic icon={Folder} size={13} />} color={node?.color} name={scopeName(scope, groups, accounts)}>
                {figure.kind === "sum" ? (
                    <Amt cents={figure.cents} signed />
                ) : figure.kind === "balanceOn" && (figure.cents !== undefined || !closedNote) ? (
                    figure.cents !== undefined && <Amt cents={figure.cents} />
                ) : (
                    figure.kind !== "none" && (closedNote ?? (hasBalance(ids) && <Amt cents={sumBooked(ids)} />))
                )}
            </HeadPeek>
            <ContextHead
                icon={
                    node ? (
                        <StylePicker
                            open={styleOpen}
                            onOpenChange={setStyleOpen}
                            trigger={
                                <Tip label="Symbol und Farbe ändern">
                                    <button className={`ctx-ic tone k-${node.color}`} aria-label="Symbol und Farbe ändern" onClick={() => setStyleOpen(true)}>
                                        <Sym name={node.icon} size={22} />
                                    </button>
                                </Tip>
                            }
                            name={node.name}
                            kindName={account ? (offline ? "Offline-Konto" : "Konto") : "Kontogruppe"}
                            icon={node.icon}
                            color={node.color}
                            onChange={(patch) =>
                                account
                                    ? changeAccountView(action, account.id, patch)
                                    : void action.run(() => call(routes.updateGroup, { params: { id: group!.id }, body: { icon: patch.icon, color: patch.color ?? undefined } }), { topics: ["groups"] })
                            }
                        />
                    ) : (
                        <span className="ctx-ic">
                            <Ic icon={Folder} size={22} />
                        </span>
                    )
                }
                kind={account ? (offline ? undefined : "Konto") : undefined}
                name={
                    node && renaming === scope ? (
                            <RenameInput
                                value={node.name}
                                onDone={() => setRenaming(null)}
                                onSave={(name) =>
                                    account ? changeAccountView(action, account.id, { name }) : void action.run(() => call(routes.updateGroup, { params: { id: group!.id }, body: { name } }), { topics: ["groups"] })
                                }
                            />
                        ) : (
                            scopeName(scope, groups, accounts)
                        )
                }
                lines={
                    <Parts className="ctx-lines">
                        {account && !offline ? (
                            [
                                <span key="number" className="part mono">{account.kind === "credit_card" ? (account.cardNumber ? groupCardNumber(account.cardNumber) : "Kreditkarte") : account.iban ? groupIban(account.iban) : connection?.kind === "psd2" ? "PSD2 über Enable Banking" : (account.bankId ?? "Ohne IBAN")}</span>,
                                // PayPal: the id rules find the account by, to copy
                                !account.iban && account.kind !== "credit_card" && connection?.kind === "psd2" && account.bankId && <span key="id" className="part mono">{account.bankId}</span>,
                                bankName && <span key="bank" className="part">{bankName}</span>,
                                ident,
                            ]
                        ) : account ? (
                            [
                                <span key="kind" className="part">Offline-Konto</span>,
                                ident,
                                !!account.openingBalance && !isClosed(account) && (
                                    <span key="opening" className="part">
                                        {ownNode ? (
                                            <button className="link" title="Anfangssaldo ändern" onClick={() => ui.open({ kind: "openingBalance", accountId: account.id })}>
                                                Anfangssaldo&nbsp;<Amt cents={account.openingBalance} />
                                            </button>
                                        ) : (
                                            <>Anfangssaldo&nbsp;<Amt cents={account.openingBalance} /></>
                                        )}
                                    </span>
                                ),
                            ]
                        ) : (
                            [
                                (group || list) && <span key="kind" className="part">{group ? "Kontogruppe" : "Auswahl"}</span>,
                                accountsQuery.data && <span key="count" className="part">{plural(ids.length, "Konto", "Konten")}</span>,
                            ]
                        )}
                    </Parts>
                }
                figure={
                    figure.kind === "sum" ? (
                        <SumFigure cents={figure.cents} />
                    ) : figure.kind === "balanceOn" && (figure.cents !== undefined || !closedNote) ? (
                        <>
                            <span className="label lead">Saldo zum {dateText(figure.date)}</span>
                            {figure.cents === undefined ? <b className="big-amt">&nbsp;</b> : <BigAmount cents={figure.cents} as="b" />}
                        </>
                    ) : (
                        figure.kind !== "none" && (
                            <>
                                {(closedNote ?? hasBalance(ids)) && <span className={closedNote ? "label lead" : "label"}>{closedNote ?? (account ? "Kontostand" : "Saldo")}</span>}
                                {hasBalance(ids) && <BigAmount cents={sumBooked(ids)} as="b" />}
                            </>
                        )
                    )
                }
                notes={
                    <>
                        {figure.kind === "sum" ? (
                            <SumNotes {...figure} nowLabel={account ? "Kontostand" : "Saldo"} />
                        ) : (
                            figure.kind !== "none" && !(figure.kind === "balanceOn" && (figure.cents !== undefined || !closedNote)) && pendingN > 0 && (
                                <small>
                                    vorgemerkt <Amt cents={pendingSum} signed /> · {plural(pendingN, "Buchung", "Buchungen")}
                                </small>
                            )
                        )}
                        {account && !offline && account.fetchedAt && <small className="fetched">zuletzt abgerufen {dateTime(account.fetchedAt)}</small>}
                    </>
                }
                actions={
                    <>
                        {account && offline && !isClosed(account) && can(account, "edit") && (
                            <button className="btn btn-sm btn-primary" onClick={() => openBooking(account.id)}>
                                <Ic icon={Plus} size={14} />
                                Buchung erfassen
                                <Kbd>B</Kbd>
                            </button>
                        )}
                        {account && transferAccounts?.some((a) => a.id === account.id) && (
                            <button className="btn btn-sm btn-primary" onClick={() => startTransfer({ accountId: account.id })}>
                                <Ic icon={Send} size={14} />
                                Überweisen
                            </button>
                        )}
                        {bankIds.length > 0 && (
                            <button className="btn btn-sm" aria-busy={syncing || undefined} onClick={() => !syncing && void startSync(account ? { accountId: account.id } : group ? { groupId: group.id } : { accountIds: bankIds })}>
                                <Ic icon={RefreshCw} size={14} className={syncing ? "spin" : undefined} />
                                Abrufen
                            </button>
                        )}
                        {account && fundingNote && (
                            <button className="btn btn-sm" title="Herkunft von Zahlungen: was der Zuordner entschieden hat und was offen ist" onClick={() => ui.open({ kind: "funding", accountId: account.id })}>
                                <Ic icon={Route} size={14} />
                                {fundingNote}
                            </button>
                        )}
                        {account && stale && (
                            <button className="btn btn-sm stale-balance" title={staleBalanceText(account, stale, account.bookedBalance)} onClick={() => ui.open({ kind: "bankBalance", accountId: account.id })}>
                                <Ic icon={AlertTriangle} size={14} />
                                {staleBalanceLabel(stale)}
                            </button>
                        )}
                        {account && account.unproven > 0 && (
                            <button className="btn btn-sm" title="Abgleich mit dem Saldo der Bank: Umsätze, die die Änderung des Saldos nicht erklären" onClick={() => ui.open({ kind: "bankBalance", accountId: account.id })}>
                                <Ic icon={Scale} size={14} />
                                {fmt(account.unproven)} nicht belegt
                            </button>
                        )}
                        {!compact && ids.length > 0 && <ChartToggle on={chart} onToggle={setChart} />}
                        {!compact && node && <InfoToggle info={node.info} open={infoOpen} onToggle={toggleInfo} />}
                        {node ? (
                            <MenuButton
                                items={withSep(viewEntries(ids.length > 0, node.info), account ? accountMenu(account, action, () => setStyleOpen(true), undefined, unreadOf.get(account.id) ?? 0, () => setRenaming(scope), !!funding) : groupMenu(group!, action, () => setStyleOpen(true), ids.map((a) => a.id), unreadOf, undefined, () => setRenaming(scope)))}
                                label={account ? "Weitere Aktionen für das Konto" : "Weitere Aktionen für die Gruppe"}
                                className="btn btn-sm btn-more"
                            />
                        ) : (
                            compact && ids.length > 0 && <MenuButton items={viewEntries(true)} label="Weitere Ansichten" className="btn btn-sm btn-more" />
                        )}
                    </>
                }
                chart={chart && ids.length > 0 && <ChartRow head={head} onHead={setHead} scope={scope} range={range} span={span} listed={listed} onPick={onPickPeriod} />}
            >
                {node && infoOpen && <InfoPanel info={node.info} balance={currentBalance({ kind: account ? "account" : "group", id: node.id }, groups, accounts)} onEdit={ownNode ? () => ui.open({ kind: "info", target: account ? "account" : "group", id: node.id }) : undefined} />}
            </ContextHead>
        </section>
    );
}

/**
 * The slim bar the head leaves at the top once it has scrolled away (usePeekHead): small symbol,
 * name and figure. Hovering or tapping it brings the whole head in.
 */
function HeadPeek({ icon, color, name, children }: { icon: React.ReactNode; color?: string; name: string; children: React.ReactNode }) {
    return (
        <button type="button" className="ctx-peek" title="Kopf einblenden">
            <span className="ctx-peek-bar">
                <span className={color ? `ctx-peek-ic tone k-${color}` : "ctx-peek-ic"} aria-hidden="true">
                    {icon}
                </span>
                <span className="ctx-peek-name">{name}</span>
                <span className="ctx-peek-fig">{children}</span>
                <Ic icon={ChevronDown} size={14} />
            </span>
        </button>
    );
}

/** The sum found. */
function SumFigure({ cents }: { cents: number }) {
    return (
        <>
            <span className="label">Summe</span>
            <BigAmount cents={cents} signed as="b" />
        </>
    );
}

/** How many bookings the sum counts, and the balance at the end of the period, or the balance now (`nowLabel`) when the period ends now. */
function SumNotes({ count, balance, nowLabel = "Saldo" }: Extract<TxFigure, { kind: "sum" }> & { nowLabel?: string }) {
    return (
        <>
            <small>{plural(count, "Umsatz", "Umsätze")}</small>
            {balance?.cents !== undefined && (
                <small>
                    {balance.open ? nowLabel : `Saldo zum ${dateText(balance.date)}`} <Amt cents={balance.cents} />
                </small>
            )}
        </>
    );
}

/** Symbol of each way to draw the chart in the switch beside it. */
const STYLE_ICON: Record<ChartStyle, typeof ChartLine> = { bar: ChartColumn, line: ChartLine, flow: ChartNoAxesCombined };

/** "Verlauf" in the actions of the head: shows or hides the chart below them. */
function ChartToggle({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
    return (
        <button className="btn btn-sm" aria-pressed={on} onClick={() => onToggle(!on)}>
            <Ic icon={BarChart3} size={14} />
            Verlauf
        </button>
    );
}

/**
 * The chart of the head with its switches for style and grouping: the balance of an account or group and its income
 * and expenses, or with `listed` the sum, income and expenses of these bookings.
 */
function ChartRow({
    head: { chartGroup, chartStyle },
    onHead,
    scope,
    range,
    span,
    listed,
    onPick,
}: {
    head: TxHead;
    onHead: (patch: Partial<TxHead>) => void;
    scope: AccountScope;
    range: TxRange;
    span?: TxDateBounds;
    listed?: Listed;
    onPick: (period: ChartPeriod) => void;
}) {
    // Income and expenses leave out returned debits; in the sum they cancel out
    const returns = chartStyle !== "flow";
    const flows = useMemo(() => listed && listFlows(listed.items, listed, returns), [listed, returns]);
    return (
        <div className="chart-row">
            <div className="chart-head">
                <div className="seg" role="group" aria-label="Verlauf darstellen">
                    {CHART_STYLE_IDS.map((s) => (
                        <Tip key={s} label={CHART_STYLES[s]}>
                            <button className="seg-icon" aria-pressed={chartStyle === s} aria-label={CHART_STYLES[s]} onClick={() => onHead({ chartStyle: s })}>
                                <Ic icon={STYLE_ICON[s]} size={15} />
                            </button>
                        </Tip>
                    ))}
                </div>
                <div className="seg" role="group" aria-label="Verlauf gruppieren">
                    {SERIES_GROUP_IDS.map((g) => (
                        <button key={g} aria-pressed={chartGroup === g} aria-label={SERIES_GROUPS[g].label} title={SERIES_GROUPS[g].label} onClick={() => onHead({ chartGroup: g })}>
                            {SERIES_GROUPS[g].short}
                        </button>
                    ))}
                </div>
            </div>
            <BalanceChart scope={scope} range={range} span={span} flows={flows} group={chartGroup} chartStyle={chartStyle} height={120} onPick={onPick} />
        </div>
    );
}
