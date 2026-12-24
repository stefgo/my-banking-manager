import { useState } from "react";
import { Link2 } from "lucide-react";
import { routes, type Transaction } from "@mbm/shared";
import { call } from "../lib/api";
import { COUNTER_DAYS, useLocalSetting, writeLocalSetting, type CounterDays } from "../lib/localSettings";
import { useAccounts, useAction, useCounterCandidates, useTxById, useTxLookup } from "../lib/queries";
import { dateText, fmtSigned, shownParty, shownPurpose } from "../lib/format";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../components/common";
import { LoadFailed } from "../components/Loaded";
import { SkeletonRows } from "../components/Skeleton";
import { ChoiceItem, ChoiceList } from "../components/Choice";

/** Links a booking to an existing one, of another account or the same. `otherId`: both were picked in the list. */
export function LinkCounterDialog({ txId, otherId }: { txId: number; otherId?: number }) {
    const { tx, gone } = useTxLookup(txId);
    useCloseDialogWhenGone(gone, GONE.tx);
    const given = useTxById(otherId);
    const days = useLocalSetting("counterDays");
    const candidates = useCounterCandidates(txId, days === "all" ? undefined : days, otherId === undefined);
    const accounts = useAccounts().data ?? [];
    const action = useAction();
    const [chosenId, setChosenId] = useState<number | null>(null);
    if (!tx) return null;

    const list = otherId === undefined ? (candidates.data ?? []) : given ? [given] : [];
    const chosen = list.find((t) => t.id === chosenId) ?? (list.length === 1 ? list[0] : undefined);
    const accountName = (t: Transaction) => accounts.find((a) => a.id === t.accountId)?.name ?? "Konto";
    // A candidate of the booking's own account says so
    const whereName = (t: Transaction) => (t.accountId === tx?.accountId && t.id !== tx.id ? "dieses Konto" : accountName(t));
    const name = (t: Transaction) => shownParty(t) || shownPurpose(t) || "Umsatz";
    const setDays = (d: CounterDays) => writeLocalSetting("counterDays", d);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chosen) return;
        const r = await action.run(() => call(routes.linkCounterBooking, { params: { id: tx.id }, body: { transactionId: chosen.id } }), {
            topics: ["transactions"],
            ok: "Umsätze verknüpft",
        });
        if (!r) return;
        if (otherId !== undefined) ui.clearPick();
        ui.close();
    };

    return (
        <Modal title="Mit Umsatz verknüpfen" onClose={() => ui.close()}>
            <form className="form-grid wide roomy" onSubmit={submit} noValidate>
                <p className="muted">
                    {name(tx)} · {accountName(tx)} · {dateText(tx.bookingDate)} · <b className="amt">{fmtSigned(tx.amount)}</b>
                </p>
                {otherId === undefined && (
                    <div className="seg justify-self-start" role="group" aria-label="Zeitraum um das Datum">
                        {COUNTER_DAYS.map((d) => (
                            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
                                {daysLabel(d)}
                            </button>
                        ))}
                    </div>
                )}
                {otherId === undefined && candidates.isPending ? (
                    <SkeletonRows rows={3} />
                ) : candidates.isError ? (
                    <LoadFailed what="Umsätze" of={[candidates]} />
                ) : list.length === 0 ? (
                    <div className="grid gap-2.5 justify-items-start">
                        <p className="muted">
                            Kein passender Umsatz gefunden. Gesucht wird auf allen deinen Konten ein gebuchter Umsatz über genau <b className="amt">{fmtSigned(-tx.amount)}</b>
                            {otherId === undefined && days !== "all" && <> bis {days} Tage vor oder nach dem {dateText(tx.original?.bookingDate ?? tx.bookingDate)}{tx.original && tx.original.bookingDate !== tx.bookingDate && " (Tag der Bank)"}</>}, der noch keine Gegenbuchung hat und zu keiner
                            Rückbuchung gehört.
                        </p>
                        {otherId === undefined && days !== "all" && (
                            <button type="button" className="btn btn-ghost" onClick={() => setDays("all")}>
                                Alle anzeigen
                            </button>
                        )}
                    </div>
                ) : (
                    <ChoiceList label="Umsatz, mit dem verknüpft wird" className="bank-results" value={chosen ? String(chosen.id) : null} onChange={(v) => setChosenId(Number(v))}>
                        {list.map((t) => (
                            <ChoiceItem
                                key={t.id}
                                value={String(t.id)}
                                title={name(t)}
                                text={[whereName(t), dateText(t.bookingDate), shownParty(t) && shownPurpose(t)].filter(Boolean).join(" · ")}
                                end={<span className="amt">{fmtSigned(t.amount)}</span>}
                            />
                        ))}
                    </ChoiceList>
                )}
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} disabled={!chosen} icon={Link2}>
                        Verknüpfen
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

const daysLabel = (d: CounterDays) => (d === "all" ? "Alle" : `${d} Tage`);
