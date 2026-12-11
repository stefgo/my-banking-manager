import type { Transfer } from "@mbm/shared";
import { dateText } from "../../lib/format";
import { chipDate } from "../../lib/orders";
import { useAccounts } from "../../lib/queries";
import { kindLabel, STATUS_LABEL } from "../../lib/transfer";
import { localDate, statusToneOf } from "../../lib/transferForm";
import { ui, useUi } from "../../lib/ui";
import { Amt, Button } from "../../components/common";
import { Status } from "../../components/Status";

export function History({ transfers, hasMore, loadingMore, loadMore }: { transfers: Transfer[]; hasMore: boolean; loadingMore: boolean; loadMore: () => void }) {
    const open = useUi((s) => s.drawerTransfer);
    const accounts = useAccounts().data ?? [];
    const several = new Set(transfers.map((t) => t.createdByName)).size > 1;
    return (
        <section className="panel list-panel" aria-label="Verlauf">
            <div className="day">
                <span>Verlauf</span>
                <span>{hasMore ? `${transfers.length}+` : transfers.length}</span>
            </div>
            <div className="up-list flat">
                {transfers.map((t) => {
                    const [d, m] = chipDate(localDate(t.createdAt));
                    const kind = t.execution === "now" ? "" : t.action === "create" && t.executionDate ? `${kindLabel(t)} für ${dateText(t.executionDate)}` : kindLabel(t);
                    const detail = [kind, accounts.find((a) => a.id === t.accountId)?.name, several ? `von ${t.createdByName}` : "", t.remittance].filter(Boolean).join(" · ");
                    return (
                        <button key={t.id} type="button" className={`up ${open === t.id ? "sel" : ""}`} aria-pressed={open === t.id || undefined} onClick={() => ui.openTransfer(open === t.id ? null : t.id)}>
                            <span className="datechip">
                                <b>{d}</b>
                                <span>{m}</span>
                            </span>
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
