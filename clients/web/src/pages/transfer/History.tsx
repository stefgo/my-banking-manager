import type { Transfer } from "@mbm/shared";
import { dateText, dayLabel } from "../../lib/format";
import { useAccounts } from "../../lib/queries";
import { kindLabel, STATUS_LABEL } from "../../lib/transfer";
import { localDate, statusToneOf } from "../../lib/transferForm";
import { ui, useUi } from "../../lib/ui";
import { Amt, Button } from "../../components/common";
import { Status } from "../../components/Status";

/** Transfers by the local day they were made on, newest first (as the list comes). */
function byDay(transfers: Transfer[]): { day: string; items: Transfer[] }[] {
    const out: { day: string; items: Transfer[] }[] = [];
    for (const t of transfers) {
        const day = localDate(t.createdAt);
        const last = out.at(-1);
        if (last?.day === day) last.items.push(t);
        else out.push({ day, items: [t] });
    }
    return out;
}

/** What was sent, in day groups like the transactions; the date tile is kept for dates to come (orders, "Demnächst"). */
export function History({ transfers, hasMore, loadingMore, loadMore }: { transfers: Transfer[]; hasMore: boolean; loadingMore: boolean; loadMore: () => void }) {
    const open = useUi((s) => s.drawerTransfer);
    const accounts = useAccounts().data ?? [];
    const several = new Set(transfers.map((t) => t.createdByName)).size > 1;
    return (
        <section className="panel list-panel" aria-label="Verlauf">
            {byDay(transfers).map((g) => (
                <section key={g.day} aria-label={dayLabel(g.day)}>
                    <div className="day">
                        <span>{dayLabel(g.day)}</span>
                    </div>
                    <div className="up-list flat no-tile">
                        {g.items.map((t) => {
                            const kind = t.execution === "now" ? "" : t.action === "create" && t.executionDate ? `${kindLabel(t)} für ${dateText(t.executionDate)}` : kindLabel(t);
                            const detail = [kind, accounts.find((a) => a.id === t.accountId)?.name, several ? `von ${t.createdByName}` : "", t.remittance].filter(Boolean).join(" · ");
                            return (
                                <button key={t.id} type="button" className={`up ${open === t.id ? "sel" : ""}`} aria-pressed={open === t.id || undefined} onClick={() => ui.openTransfer(open === t.id ? null : t.id)}>
                                    <span className="up-main">
                                        <b>{t.payeeName}</b>
                                        <small>
                                            <Status tone={statusToneOf(t)}>{STATUS_LABEL[t.status]}</Status>
                                            {detail && <span>· {detail}</span>}
                                        </small>
                                    </span>
                                    <Amt cents={-t.amount} className={`up-amt ${t.action === "delete" ? "faint" : ""}`} />
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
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
