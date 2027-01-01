import { useEffect, useEffectEvent, useMemo } from "react";
import { matchTxQuery, type Transfer } from "@mbm/shared";
import { dateText, dayLabel, marginDay, monthYearLong } from "../../lib/format";
import { useAccounts, useGroups } from "../../lib/queries";
import { kindLabel, STATUS_LABEL } from "../../lib/transfer";
import { localDate, statusToneOf, transferTarget } from "../../lib/transferForm";
import { ui, useUi } from "../../lib/ui";
import { useQueryField } from "../../lib/useQueryField";
import { Amt, Button, Empty, Parts } from "../../components/common";
import { QueryField } from "../../components/QueryField";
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

/** What was sent, by month with the day in the margin like the transactions; the calendar leaf is kept for dates to come (orders, "Demnächst"). The search filters here, so it first loads the whole history. */
export function History({ transfers, hasMore, loadingMore, failed, loadMore }: { transfers: Transfer[]; hasMore: boolean; loadingMore: boolean; /** The last load failed. */ failed: boolean; loadMore: () => void }) {
    const open = useUi((s) => s.drawerTransfer);
    const accountData = useAccounts().data;
    const groups = useGroups().data;
    const accounts = accountData ?? [];
    const search = useQueryField("transfers");
    const { query, active } = search;
    const targets = useMemo(() => new Map(transfers.map((t) => [t.id, transferTarget(t, accountData ?? [], groups ?? [])])), [transfers, accountData, groups]);
    const shown = useMemo(() => transfers.filter((t) => matchTxQuery(query, targets.get(t.id)!)), [transfers, query, targets]);
    // After a failed load "Mehr laden" tries again
    const loadRest = active && hasMore && !loadingMore && !failed;
    const load = useEffectEvent(loadMore);
    useEffect(() => {
        if (loadRest) load();
    }, [loadRest]);
    const several = new Set(transfers.map((t) => t.createdByName)).size > 1;
    return (
        <>
            <div>
                <QueryField field={search} label="Überweisungen durchsuchen" placeholder="Empfänger, Verwendungszweck, IBAN oder Betrag" errorId="tf-q-error" />
            </div>
            <section className="panel list-panel" aria-label="Verlauf">
                {shown.length === 0 && !hasMore && <Empty title="Keine Treffer" text="Keine Überweisung passt zur Suche." />}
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
