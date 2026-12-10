import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog as RDialog } from "radix-ui";
import { Send, X } from "lucide-react";
import type { Transfer } from "@mbm/shared";
import { useConnections } from "../lib/bank";
import { useTransferAccounts, useTransfers } from "../lib/queries";
import { isRunning } from "../lib/transfer";
import type { TransferAccount } from "../lib/transferForm";
import { ui, useUi, type TransferDraft } from "../lib/ui";
import { Button, Empty, NoBankAccess } from "../components/common";
import { Ic } from "../components/icons";
import { SkeletonRows } from "../components/Skeleton";
import { Composer, DeleteReview } from "./transfer/Composer";
import { History } from "./transfer/History";
import { RunView } from "./transfer/RunView";

/**
 * The history of all users' transfers. A new transfer opens in a dialog, in three steps: enter,
 * check, approve. The bank checks the payee's name; a differing name needs a deliberate confirmation.
 */
export function TransferPage() {
    const accounts = useTransferAccounts();
    const history = useTransfers();
    const transfers = history.data ?? [];
    const formOpen = useUi((s) => s.transferForm);
    const list = accounts.data ?? [];
    const connections = useConnections();
    const hasLogin = (connections.data ?? []).some((c) => c.myLogin !== null);
    // A transfer of this user that still waits (e.g. after leaving the page) brings the dialog back,
    // once per transfer and visit, so closing it while the bank works is respected
    const waitingId = transfers.find((t) => t.mine && isRunning(t.status))?.id ?? null;
    const reopened = useRef<number | null>(null);
    useEffect(() => {
        if (waitingId === null || reopened.current === waitingId) return;
        reopened.current = waitingId;
        ui.showTransferForm(true);
    }, [waitingId]);

    return (
        <>
            <section className="hero ctx">
                <div className="ctx-top">
                    <span className="ctx-ic">
                        <Ic icon={Send} size={22} />
                    </span>
                    <div className="ctx-title">
                        <span className="label">SEPA-Überweisungen</span>
                        <h1>Überweisen</h1>
                    </div>
                </div>
                {list.length > 0 && (
                    <div className="ctx-actions">
                        {waitingId !== null ? (
                            <Button className="btn-primary" icon={Send} onClick={() => ui.showTransferForm(true)}>
                                Laufende Überweisung
                            </Button>
                        ) : (
                            <Button className="btn-primary" icon={Send} onClick={() => ui.newTransfer()}>
                                Neue Überweisung
                            </Button>
                        )}
                    </div>
                )}
            </section>
            {!history.data || accounts.isLoading || connections.isPending ? (
                <section className="panel list-panel" aria-label="Verlauf">
                    <SkeletonRows rows={5} />
                </section>
            ) : transfers.length === 0 ? (
                <section className="panel list-panel" aria-label="Verlauf">
                    {list.length === 0 ? (
                        <NoAccounts hasLogin={hasLogin} />
                    ) : (
                        <Empty
                            icon={Send}
                            title="Noch keine Überweisungen"
                            text="Hier erscheinen die Überweisungen, die über MBM an die Bank gehen."
                            action={
                                <Button className="btn-primary" icon={Send} onClick={() => ui.newTransfer()}>
                                    Neue Überweisung
                                </Button>
                            }
                        />
                    )}
                </section>
            ) : (
                <History transfers={transfers} hasMore={history.hasMore} loadingMore={history.loadingMore} loadMore={history.loadMore} />
            )}
            {formOpen && list.length > 0 && <TransferDialog accounts={list} transfers={transfers} />}
        </>
    );
}

/**
 * The transfer form and its way to the bank, also for orders (new, changed, deleted). Clicking
 * beside it does not close it, Esc and ✕ do. The pages for transfers and for orders show it.
 */
export function TransferDialog({ accounts, transfers }: { accounts: TransferAccount[]; transfers: Transfer[] }) {
    const draft = useUi((s) => s.transferDraft);
    const [activeId, setActiveId] = useState<number | null>(() => draft?.runId ?? null);
    const [formKey, setFormKey] = useState(0);
    // A transfer of this user that still waits comes back, and stays shown once it ends, so its
    // outcome is seen (above all "Ausgang unbekannt")
    const waiting = transfers.find((t) => t.mine && isRunning(t.status));
    if (activeId === null && waiting) setActiveId(waiting.id);
    const shownId = activeId ?? waiting?.id ?? null;
    const close = () => ui.showTransferForm(false);

    const startOver = (next: TransferDraft | null) => {
        ui.prefillTransfer(next);
        setActiveId(null);
        setFormKey((k) => k + 1);
    };

    return (
        <RDialog.Root open onOpenChange={(o) => !o && close()}>
            <RDialog.Portal>
                <div className="modal-wrap">
                    <RDialog.Overlay className="scrim" />
                    <RDialog.Content className="modal tf-modal" aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
                        <RDialog.Title className="sr-only">{shownId !== null ? "Überweisung" : draft?.remove ? "Auftrag löschen" : draft?.change ? "Auftrag ändern" : "Neue Überweisung"}</RDialog.Title>
                        <RDialog.Close className="icon-btn tf-close" aria-label="Schließen">
                            <Ic icon={X} />
                        </RDialog.Close>
                        {shownId !== null ? (
                            <RunView key={shownId} id={shownId} onNew={() => startOver(null)} onEdit={startOver} onClose={close} />
                        ) : draft?.remove ? (
                            <DeleteReview key={`${draft.seq ?? 0}-${formKey}`} order={draft.remove} account={accounts.find((a) => a.id === draft.accountId)} onSent={setActiveId} onCancel={close} />
                        ) : (
                            <Composer key={`${draft?.seq ?? 0}-${formKey}`} draft={draft} accounts={accounts} onSent={setActiveId} onCancel={close} />
                        )}
                    </RDialog.Content>
                </div>
            </RDialog.Portal>
        </RDialog.Root>
    );
}

/** No account to transfer from: either no own bank connection yet, or its bank does not offer transfers. */
function NoAccounts({ hasLogin }: { hasLogin: boolean }) {
    const navigate = useNavigate();
    if (!hasLogin) return <NoBankAccess reason="Zum Überweisen brauchst du eine Bankverbindung." />;
    return (
        <Empty
            icon={Send}
            title="Kein Konto für Überweisungen"
            text="Deine Bank bietet für deine Konten keine Überweisungen über FinTS an."
            action={<Button onClick={() => void navigate({ to: "/settings", search: { tab: "accounts" } })}>Zu den Bankzugängen</Button>}
        />
    );
}
