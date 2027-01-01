import { useEffect, useEffectEvent, useMemo } from "react";
import { CircleCheck, Folder } from "lucide-react";
import { dateBounds, DEFAULT_SETTINGS, matchTxQuery, rangeBounds, todayIso, txQueryHas, type Transfer, type TransferFilter } from "@mbm/shared";
import { dateText, dayLabel, marginDay, monthYearLong } from "../../lib/format";
import { saveSetting, useAccounts, useGroups, useSettings } from "../../lib/queries";
import { cleanFilter } from "../../lib/search";
import { inStates, kindLabel, STATE_OPTIONS, STATUS_LABEL } from "../../lib/transfer";
import { localDate, statusToneOf, transferTarget } from "../../lib/transferForm";
import { accountsInScope } from "../../lib/tree";
import { ui, useUi } from "../../lib/ui";
import { useQueryField } from "../../lib/useQueryField";
import { Amt, Button, Empty, Parts } from "../../components/common";
import { Ic } from "../../components/icons";
import { RangeFilter, Removable } from "../../components/ListFilters";
import { MultiChoice } from "../../components/pickers";
import { QueryField } from "../../components/QueryField";
import { ScopePicker } from "../../components/ScopePicker";
import { Status } from "../../components/Status";

type HistoryRow = { t: Transfer; /** On the first transfer of a day. */ day?: string };

/** Transfers by the month of the local day they were made on, newest first (as the list comes). */
function byMonth(transfers: Transfer[]): { month: string; rows: HistoryRow[] }[] {
    const out: { month: string; rows: HistoryRow[] }[] = [];
    let before = "";
    for (const t of transfers) {
        const day = localDate(t.createdAt);
        const row: HistoryRow = day === before ? { t } : { t, day };
        if (before.slice(0, 7) === day.slice(0, 7)) out.at(-1)!.rows.push(row);
        else out.push({ month: day, rows: [row] });
        before = day;
    }
    return out;
}

/** What was sent, by month with the day in the margin like the transactions; the calendar leaf is kept for dates to come (orders, "Demnächst"). Search and filters work here, so they first load the whole history. */
export function History({ transfers, hasMore, loadingMore, failed, loadMore }: { transfers: Transfer[]; hasMore: boolean; loadingMore: boolean; /** The last load failed. */ failed: boolean; loadMore: () => void }) {
    const open = useUi((s) => s.drawerTransfer);
    const accountData = useAccounts().data;
    const groups = useGroups().data;
    const accounts = accountData ?? [];
    const search = useQueryField("transfers");
    const { query } = search;
    // The filters belong to the user and are kept in the profile; the search text is not
    const saved = useSettings()?.transferFilter ?? DEFAULT_SETTINGS.transferFilter;
    const { range, states } = saved;
    // A saved account or group that is gone filters nothing
    const scope = useMemo(() => {
        if (!accountData || !groups) return saved.scope;
        const known = { accounts: new Set(accountData.map((a) => a.id)), groups: new Set(groups.map((g) => g.id)), categories: new Set<number>() };
        return cleanFilter({ scope: saved.scope }, known).scope ?? "all";
    }, [saved.scope, accountData, groups]);
    const setFilter = (patch: Partial<TransferFilter>) => void saveSetting("transferFilter", { scope, states, range, ...patch });
    // A date condition in the search replaces the range filter, as with the transactions
    const dateInSearch = txQueryHas(query, ["date"]);
    const span = useMemo(() => (dateInSearch ? dateBounds(query) : undefined), [dateInSearch, query]);
    const filtersSet = scope !== "all" || states.length > 0 || range !== "all";
    const searching = search.text.trim() !== "";
    const active = search.active || filtersSet;
    const today = todayIso();
    const targets = useMemo(() => new Map(transfers.map((t) => [t.id, transferTarget(t, accountData ?? [], groups ?? [])])), [transfers, accountData, groups]);
    const shown = useMemo(() => {
        const picked = scope === "all" ? null : new Set(accountsInScope(scope, groups ?? [], accountData ?? []).map((a) => a.id));
        const { from, to } = rangeBounds(dateInSearch ? "all" : range, today);
        return transfers.filter((t) => {
            const target = targets.get(t.id)!;
            const day = target.bookingDate;
            return (!picked || picked.has(t.accountId)) && inStates(t.status, states) && (!from || day >= from) && (!to || day <= to) && matchTxQuery(query, target);
        });
    }, [transfers, query, targets, scope, groups, accountData, dateInSearch, range, states, today]);
    const resetAll = () => {
        search.setText("");
        if (filtersSet) setFilter(DEFAULT_SETTINGS.transferFilter);
    };
    // After a failed load "Mehr laden" tries again
    const loadRest = active && hasMore && !loadingMore && !failed;
    const load = useEffectEvent(loadMore);
    useEffect(() => {
        if (loadRest) load();
    }, [loadRest]);
    const several = new Set(transfers.map((t) => t.createdByName)).size > 1;
    return (
        <>
            <div className="tf-tools">
                <QueryField field={search} label="Überweisungen durchsuchen" placeholder="Empfänger, Verwendungszweck, IBAN oder Betrag" errorId="tf-q-error" />
                <div className="filters" role="group" aria-label="Filter">
                    <Removable label="Kontofilter" onClear={scope !== "all" ? () => setFilter({ scope: "all" }) : undefined}>
                        <ScopePicker value={scope} onChange={(v) => setFilter({ scope: v })} icon={<Ic icon={Folder} size={15} />} />
                    </Removable>
                    <Removable label="Statusfilter" onClear={states.length > 0 ? () => setFilter({ states: [] }) : undefined}>
                        <MultiChoice icon={CircleCheck} label="Status" plural="Status" options={STATE_OPTIONS} values={states} onChange={(v) => setFilter({ states: v })} />
                    </Removable>
                    <RangeFilter q={search.text} onSearch={search.setText} range={range} rangeSet={range !== "all"} onRange={(v) => setFilter({ range: v ?? "all" })} dateInSearch={dateInSearch} span={span} />
                </div>
            </div>
            <section className="panel list-panel" aria-label="Verlauf">
                {shown.length === 0 && !hasMore && accountData && groups && (
                    <Empty
                        title="Keine Treffer"
                        text={`Keine Überweisung passt ${filtersSet && searching ? "zu Suche und Filtern" : filtersSet ? "zu den Filtern" : "zur Suche"}.`}
                        action={
                            <Button className="btn-sm" onClick={resetAll}>
                                {filtersSet && searching ? "Suche und Filter zurücksetzen" : filtersSet ? "Filter zurücksetzen" : "Suche leeren"}
                            </Button>
                        }
                    />
                )}
                <div className="rows by-day">
                    {byMonth(shown).map((m, i) => (
                        <section key={m.month} aria-label={monthYearLong(m.month)}>
                            <div className={`tx-head ${i > 0 ? "next" : ""}`}>
                                <span className="tx-head-t">{monthYearLong(m.month)}</span>
                                {/* Only seen where the list has columns */}
                                {i === 0 && (
                                    <>
                                        <span className="tx-h rest">Stand und Zweck</span>
                                        <span className="tx-h sum">Betrag</span>
                                    </>
                                )}
                            </div>
                            {m.rows.map(({ t, day }, k) => {
                                const kind = t.execution === "now" ? "" : t.action === "create" && t.executionDate ? `${kindLabel(t)} für ${dateText(t.executionDate)}` : kindLabel(t);
                                const details = [kind, accounts.find((a) => a.id === t.accountId)?.name, several ? `von ${t.createdByName}` : "", t.remittance].filter(Boolean);
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        className={`up ${day && k > 0 ? "opens" : ""} ${open === t.id ? "sel" : ""}`}
                                        aria-pressed={open === t.id || undefined}
                                        onClick={() => ui.openTransfer(open === t.id ? null : t.id)}
                                    >
                                        <span className="tx-day">
                                            {day && (
                                                <>
                                                    <span className="sr-only">{dayLabel(day)} </span>
                                                    <b aria-hidden="true">{marginDay(day)[0]}</b>
                                                    <span aria-hidden="true">{marginDay(day, day)[1]}</span>
                                                </>
                                            )}
                                        </span>
                                        <span className="up-main">
                                            <b>{t.payeeName}</b>
                                            <small>
                                                <Parts>
                                                    <span className="part">
                                                        <Status tone={statusToneOf(t)}>{STATUS_LABEL[t.status]}</Status>
                                                    </span>
                                                    {details.map((d, n) => (
                                                        <span key={n} className="part">{d}</span>
                                                    ))}
                                                </Parts>
                                            </small>
                                        </span>
                                        <Amt cents={-t.amount} className={`up-amt ${t.action === "delete" ? "faint" : ""}`} />
                                    </button>
                                );
                            })}
                        </section>
                    ))}
                </div>
                {hasMore && (
                    <div className="list-more">
                        <Button className="btn-ghost" busy={loadingMore} onClick={loadMore}>
                            Mehr laden
                        </Button>
                    </div>
                )}
            </section>
        </>
    );
}
