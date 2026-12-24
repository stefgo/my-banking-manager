import type { Transfer } from "@mbm/shared";
import { dateText, dayLabel, marginDay, monthYearLong } from "../../lib/format";
import { useAccounts } from "../../lib/queries";
import { kindLabel, STATUS_LABEL } from "../../lib/transfer";
import { localDate, statusToneOf } from "../../lib/transferForm";
import { ui, useUi } from "../../lib/ui";
import { Amt, Button, Parts } from "../../components/common";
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

/** What was sent, by month with the day in the margin like the transactions; the calendar leaf is kept for dates to come (orders, "Demnächst"). */
export function History({ transfers, hasMore, loadingMore, loadMore }: { transfers: Transfer[]; hasMore: boolean; loadingMore: boolean; loadMore: () => void }) {
    const open = useUi((s) => s.drawerTransfer);
    const accounts = useAccounts().data ?? [];
    const several = new Set(transfers.map((t) => t.createdByName)).size > 1;
    return (
        <section className="panel list-panel" aria-label="Verlauf">
            <div className="rows by-day">
                {byMonth(transfers).map((m, i) => (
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
    );
}
