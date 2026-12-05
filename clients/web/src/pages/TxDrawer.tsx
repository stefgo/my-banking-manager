import { useEffect, useRef, useState } from "react";
import { Dialog as RDialog } from "radix-ui";
import { ArrowLeftRight, CheckCheck, CircleDot, CircleHelp, Copy, Link2, Pencil, RotateCcw, Scale, Send, Tag, Trash2, Undo2, Unlink, Wand2, X } from "lucide-react";
import { groupIban, isOffline, quoteTxQueryValue, returnReasonText, routes, type RuleEdit } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useAction, useCategoryIndex, useGroups, useRules, useTransferAccounts, useTxById } from "../lib/queries";
import { useStartTransfer } from "../lib/transfer";
import { canSettle, deleteText, isLinkable } from "../lib/counter";
import { firstRuleFor } from "../lib/querytarget";
import { categoryAncestors, categoryColor, categoryPath } from "../lib/tree";
import { dateText, fmtSigned, partyName, shownParty, shownPurpose } from "../lib/format";
import { openRuleForm, openRunRules } from "../lib/rules";
import { copyText } from "../lib/clipboard";
import { markTxs } from "../lib/unread";
import { canPurge, confirmPurge, restoreTx } from "../lib/purge";
import { ui, useUi } from "../lib/ui";
import { useShowTx } from "../lib/useShowTx";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { useConnections } from "../lib/bank";
import { voidedSearch, voidedText } from "../lib/voided";
import { INSPECTOR_QUERY, useMedia } from "../lib/media";
import { Button } from "../components/common";
import { CatTile, Ic, Sym } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { useCategoryItems } from "../components/pickItems";
import { TxOriginal } from "./TxOriginal";

/**
 * Details of a booking. On wide screens a panel beside the list: the list stays usable and J/K
 * switch the booking. Narrower, an overlay (from below on phones).
 */
export function TxDrawer() {
    const id = useUi((s) => s.drawerTx);
    const panel = useMedia(INSPECTOR_QUERY);
    if (id === null) return null;
    // The panel stays mounted while the booking changes; the overlay opens anew for each
    return <Drawer key={panel ? "panel" : id} id={id} panel={panel} />;
}

/** A shown text as a template: its braces stay plain text. */
const escapeTemplate = (s: string): string => s.replace(/[\\{}]/g, "\\$&");

function Drawer({ id, panel }: { id: number; panel: boolean }) {
    const tx = useTxById(id);
    const accounts = useAccounts().data ?? [];
    const groups = useGroups().data ?? [];
    const { index } = useCategoryIndex();
    const rules = useRules().data ?? [];
    const catItems = useCategoryItems({ none: true });
    const action = useAction();
    const partner = useTxById(tx?.counterTransactionId ?? null);
    const returnLink = tx?.returnOfId ?? tx?.returnedById ?? null;
    const returnPartner = useTxById(returnLink);
    const canTransfer = (useTransferAccounts().data ?? []).length > 0;
    const startTransfer = useStartTransfer();
    const showTx = useShowTx();
    const openTransactions = useOpenTransactions();
    const connections = useConnections().data ?? [];
    // The rule offer belongs to the booking it was made for
    const [offerFor, setOfferFor] = useState<{ tx: number; category: number } | null>(null);
    const offer = offerFor?.tx === id ? offerFor.category : null;
    const setOffer = (category: number | null) => setOfferFor(category === null ? null : { tx: id, category });
    // A first rule without a category keeps a new rule from ever winning, so it is named instead
    const [blockedFor, setBlockedFor] = useState<{ tx: number; rule: number; name: string } | null>(null);
    const blocked = blockedFor?.tx === id ? blockedFor : null;

    // Opening a booking reads it, once: marked as new again here, it stays new
    const readFor = useRef<number | null>(null);
    useEffect(() => {
        if (!tx || readFor.current === tx.id) return;
        readFor.current = tx.id;
        if (tx.unread) void markTxs([tx], false, true);
    }, [tx]);

    const close = () => ui.openTx(null);
    if (!tx) return null;
    const account = accounts.find((a) => a.id === tx.accountId);
    // Accounts a counter booking can go to: offline accounts, and bank accounts that allow it
    const offline = accounts.filter((a) => a.acceptsCounters && a.id !== tx.accountId);
    const c = tx.categoryId !== null ? index.byId.get(tx.categoryId) : undefined;
    // Rules and offers read the bank's name; everything shown here is the adjusted one
    const bankParty = partyName(tx);
    const party = shownParty(tx);
    const purpose = shownPurpose(tx);
    const name = party || purpose || "Umsatz";
    const by = tx.categorySource === "auto" ? "automatisch erkannt" : tx.categorySource === "manual" ? "von Hand zugeordnet" : "";
    const makeRule = () => {
        const edits: RuleEdit[] = [];
        if (tx.edits.counterparty?.value) edits.push({ op: "set", field: "counterparty", value: escapeTemplate(tx.edits.counterparty.value) });
        if (tx.edits.remittance?.value) edits.push({ op: "set", field: "remittance", value: escapeTemplate(tx.edits.remittance.value) });
        ui.openTx(null);
        openRuleForm({ kind: "draft", draft: { query: `gegenseite:${quoteTxQueryValue(bankParty)}`.slice(0, 200), categoryId: tx.categoryId, edits } });
    };

    /** Deletes the settling booking; the booking it settled stays as it was. */
    const removeSettlement = () => {
        const entry = tx.settlement === "entry" ? tx : partner;
        ui.confirm({
            title: "Ausgleich entfernen?",
            text: `Die Buchung „Unbekannt“${entry ? ` über ${fmtSigned(entry.amount)}` : ""} wird gelöscht. Der Umsatz gilt danach wieder als nicht ausgeglichen; der Saldo bleibt der der Bank.`,
            confirm: "Entfernen",
            danger: true,
            onConfirm: async () => {
                const ok = await action.succeeds(() => call(routes.deleteCounterBooking, { params: { id: tx.id }, query: { mode: "delete" } }), {
                    topics: ["accounts", "transactions", "categories"],
                    ok: "Ausgleich entfernt",
                });
                if (ok && tx.settlement === "entry") close();
                return ok;
            },
        });
    };

    const assign = async (v: string) => {
        const categoryId = v === "none" ? null : Number(v);
        const r = await action.run(() => call(routes.assignCategory, { body: { ids: [tx.id], categoryId } }), { topics: ["transactions", "categories"] });
        setBlockedFor(null);
        setOffer(null);
        if (!r || categoryId === null || !bankParty) return;
        // Only the first rule that hits counts: a new one at the end would never win behind it
        const first = firstRuleFor(rules, tx, accounts, groups);
        if (!first) setOffer(categoryId);
        else if (first.rule.categoryId === null) setBlockedFor({ tx: tx.id, rule: first.rule.id, name: first.rule.name || first.rule.query });
    };

    const row = (k: string, v: React.ReactNode) => (
        <div>
            <dt>{k}</dt>
            <dd>{v}</dd>
        </div>
    );

    return (
        <RDialog.Root open modal={!panel} onOpenChange={(o) => !o && close()}>
            <RDialog.Portal>
                {!panel && <RDialog.Overlay className="scrim" />}
                <RDialog.Content
                    className={`drawer ${panel ? "panel" : ""}`}
                    aria-describedby={undefined}
                    // As a panel: the focus stays in the list, and clicks beside it do not close it
                    onOpenAutoFocus={panel ? (e) => e.preventDefault() : undefined}
                    onInteractOutside={panel ? (e) => e.preventDefault() : undefined}
                >
                    <div className="d-top">
                        <span className="label">Umsatz</span>
                        <RDialog.Close className="icon-btn" aria-label="Schließen">
                            <Ic icon={X} />
                        </RDialog.Close>
                    </div>
                    <div className="d-hero">
                        <div className="d-head">
                            <Picker
                                items={catItems}
                                value={tx.categoryId === null ? "none" : String(tx.categoryId)}
                                onPick={(v) => void assign(v)}
                                placeholder="Kategorie suchen …"
                                trigger={
                                    <button
                                        className={`av av-l ${c ? `k-${categoryColor(index, c.id)}` : "none"}`}
                                        aria-label="Kategorie wählen"
                                        title="Kategorie wählen"
                                        style={c ? ({ "--c": `var(--p-${categoryColor(index, c.id)})` } as React.CSSProperties) : undefined}
                                    >
                                        {c ? <Sym name={c.icon} size={26} /> : "?"}
                                    </button>
                                }
                            />
                            <RDialog.Title asChild>
                                <h2>
                                    {name}
                                    {tx.status === "pending" && <span className="pill">vorgemerkt</span>}
                                    {tx.deletedAt && <span className="pill">gelöscht</span>}
                                </h2>
                            </RDialog.Title>
                        </div>
                        <div className={`d-amount amt ${tx.amount > 0 ? "pos" : ""}`}>{fmtSigned(tx.amount)}</div>
                    </div>
                    <dl className="d-list">
                        {row(
                            "Kategorie",
                            <>
                                <Picker
                                    items={catItems}
                                    value={tx.categoryId === null ? "none" : String(tx.categoryId)}
                                    onPick={(v) => void assign(v)}
                                    placeholder="Kategorie suchen …"
                                    trigger={
                                        <PickerButton set={!!c} icon={c ? <CatTile idx={index} id={c.id} size={12} className="ti-s" /> : <Ic icon={Tag} size={14} />}>
                                            <span className="picker-path">
                                                {c
                                                    ? [...categoryAncestors(index, c.id).reverse(), c].map((x, n) => (
                                                          <span key={x.id}>
                                                              {n > 0 && " › "}
                                                              <span className="seg-name">{x.name}</span>
                                                          </span>
                                                      ))
                                                    : "Kategorie wählen"}
                                            </span>
                                        </PickerButton>
                                    }
                                />
                                {by && <span className="faint small">{by}</span>}
                            </>,
                        )}
                        {purpose && party && row("Verwendungszweck", purpose)}
                        {tx.bookingText && row("Umsatzart", tx.bookingText)}
                        {tx.returnReason && row("Rückgabegrund", returnReasonText(tx.returnReason))}
                        {returnLink !== null &&
                            row(
                                tx.returnOfId !== null ? "Rückgabe von" : "Zurückgegeben durch",
                                <button className="link" onClick={() => showTx({ id: returnLink, accountId: returnPartner?.accountId })}>
                                    {returnPartner ? (
                                        <>
                                            {dateText(returnPartner.bookingDate)} · <span className="amt">{fmtSigned(returnPartner.amount)}</span>
                                        </>
                                    ) : (
                                        "Umsatz öffnen"
                                    )}
                                </button>,
                            )}
                        {tx.reference && row("Referenz", <span className="mono">{tx.reference}</span>)}
                        {tx.customerReference && row("Kundenreferenz", <span className="mono">{tx.customerReference}</span>)}
                        {tx.bankReference && row("Bankreferenz", <span className="mono">{tx.bankReference}</span>)}
                        {tx.mandateId && row("Mandat", <span className="mono">{tx.mandateId}</span>)}
                        {tx.creditorId && row("Gläubiger-ID", <span className="mono">{tx.creditorId}</span>)}
                        {row("Buchungstag", tx.status === "pending" ? `${dateText(tx.bookingDate)} · noch nicht gebucht` : dateText(tx.bookingDate))}
                        {tx.original &&
                            row(
                                tx.source === "import" ? "Laut Datei" : "Laut Bank",
                                <>
                                    <span className="amt">{fmtSigned(tx.original.amount)}</span> am {dateText(tx.original.bookingDate)}
                                </>,
                            )}
                        {tx.valueDate && tx.valueDate !== tx.bookingDate && row("Wertstellung", dateText(tx.valueDate))}
                        {row("Konto", account?.name ?? "")}
                        {tx.ultimateParty && tx.counterpartyName && row("Kontoinhaber", tx.counterpartyName)}
                        {tx.counterpartyIban &&
                            row(
                                "IBAN",
                                <>
                                    <span className="mono">{groupIban(tx.counterpartyIban)}</span>
                                    <button className="copy" aria-label="IBAN kopieren" onClick={() => copyText(tx.counterpartyIban!)}>
                                        <Ic icon={Copy} size={14} />
                                    </button>
                                </>,
                            )}
                        {tx.counterpartyAccount && row("Kontonummer", <span className="mono">{tx.counterpartyAccount}</span>)}
                        {tx.counterpartyBankCode && row("BLZ", <span className="mono">{tx.counterpartyBankCode}</span>)}
                        {tx.counterpartyBic && row("BIC", <span className="mono">{tx.counterpartyBic}</span>)}
                        {row(
                            "Herkunft",
                            tx.settlement === "entry" ? "von dir ausgeglichen" : tx.source === "manual" ? "von Hand erfasst" : tx.source === "import" ? "CSV-Import" : "Abruf von der Bank",
                        )}
                        {tx.settlement &&
                            row(
                                tx.settlement === "settled" ? "Ausgeglichen" : "Ausgleich für",
                                <>
                                    <button className="link" onClick={() => showTx({ id: tx.counterTransactionId, accountId: tx.accountId })}>
                                        {tx.settlement === "settled" ? "mit unbekannter Buchung" : partner ? shownParty(partner) || shownPurpose(partner) || "Umsatz" : "Umsatz"}
                                        {partner && <> · <span className="amt">{fmtSigned(partner.amount)}</span></>}
                                    </button>
                                    <button className="link" style={{ marginLeft: 10 }} onClick={removeSettlement}>
                                        <Ic icon={Trash2} size={13} />
                                        entfernen
                                    </button>
                                </>,
                            )}
                        {tx.counterTransactionId &&
                            !tx.settlement &&
                            row(
                                "Gegenbuchung",
                                <>
                                    <button className="link" onClick={() => showTx({ id: tx.counterTransactionId, accountId: partner?.accountId })}>
                                        {partner?.accountId === tx.accountId ? "im selben Konto" : (accounts.find((a) => a.id === partner?.accountId)?.name ?? "anderes Konto")}
                                        {partner && <> · <span className="amt">{fmtSigned(partner.amount)}</span></>}
                                    </button>
                                    <button
                                        className="link"
                                        style={{ marginLeft: 10 }}
                                        onClick={() => ui.open({ kind: "unlinkCounter", txId: tx.id })}
                                    >
                                        <Ic icon={Unlink} size={13} />
                                        lösen
                                    </button>
                                    {tx.counterRule ? (
                                        <span className="muted small" style={{ display: "block" }}>
                                            {tx.counterRole === "linked" ? "verknüpft" : "angelegt"} durch Regel{" "}
                                            <button
                                                className="link"
                                                onClick={() => {
                                                    ui.openTx(null);
                                                    openRuleForm({ kind: "edit", ruleId: tx.counterRule!.id });
                                                }}
                                            >
                                                „{tx.counterRule.name}“
                                            </button>
                                        </span>
                                    ) : (
                                        tx.counterAuto && <span className="muted small" style={{ display: "block" }}>automatisch verknüpft</span>
                                    )}
                                    {tx.counterRole === "created" && tx.counterEdited && <span className="muted small" style={{ display: "block" }}>von Hand geändert</span>}
                                </>,
                            )}
                        {!tx.counterTransactionId &&
                            tx.counterDropped &&
                            row("Gegenbuchung", <span className="muted">{tx.counterDropped.accountId !== null ? `in „${accounts.find((a) => a.id === tx.counterDropped!.accountId)?.name ?? "Konto"}“ ` : ""}entfernt wegen Rücklastschrift</span>)}
                    </dl>
                    <TxOriginal key={tx.id} tx={tx} />
                    {tx.voided && (
                        <div className="offer">
                            <span>
                                <Ic icon={CircleHelp} size={15} /> <b>Zu einer abgelehnten Zahlung?</b>{" "}
                                {voidedText(tx.voided, connections.find((c) => c.id === account?.connectionId)?.bankName || "Die Bank")} Gibt es eine gebuchte Zahlung dazu, ist das eine gewöhnliche
                                Erstattung. Sonst zählt sie nicht als Einnahme, wenn du ihr eine Kategorie gibst, die nicht in Auswertungen zählt.
                            </span>
                            <div className="row">
                                <button className="btn btn-sm" onClick={() => void openTransactions({ kind: "query", q: voidedSearch(tx), scope: `account:${tx.accountId}` })}>
                                    Zahlungen über denselben Betrag zeigen
                                </button>
                            </div>
                        </div>
                    )}
                    {tx.returnedById !== null && tx.counterRole === "origin" && partner && (
                        <div className="offer">
                            <span>
                                <Ic icon={Undo2} size={15} /> Rücklastschrift: Die Gegenbuchung in <b>„{accounts.find((a) => a.id === partner.accountId)?.name ?? "Konto"}“</b> ist noch da
                                {partner.counterEdited ? ", weil du sie geändert hast." : "."} Das Geld ist dort nie angekommen.
                            </span>
                            <div className="row">
                                <button
                                    className="btn btn-sm btn-primary"
                                    onClick={() =>
                                        void action.run(() => call(routes.deleteCounterBooking, { params: { id: tx.id }, query: { mode: "delete" } }), {
                                            topics: ["accounts", "transactions", "categories"],
                                            ok: "Gegenbuchung entfernt",
                                        })
                                    }
                                >
                                    Gegenbuchung entfernen
                                </button>
                            </div>
                        </div>
                    )}
                    {blocked && (
                        <div className="offer">
                            <span>
                                <Ic icon={Wand2} size={15} /> Regel <b>„{blocked.name}“</b> erfasst diesen Umsatz, vergibt aber keine Kategorie.
                            </span>
                            <div className="row">
                                <button
                                    className="btn btn-sm btn-primary"
                                    onClick={() => {
                                        ui.openTx(null);
                                        openRuleForm({ kind: "edit", ruleId: blocked.rule });
                                    }}
                                >
                                    Regel bearbeiten
                                </button>
                                <button className="btn btn-sm btn-ghost" onClick={() => setBlockedFor(null)}>Schließen</button>
                            </div>
                        </div>
                    )}
                    {offer !== null && (
                        <div className="offer">
                            <span>
                                <Ic icon={Wand2} size={15} /> Für alle Umsätze von <b>„{bankParty}“</b> merken? Neue Umsätze bekommen dann automatisch <b>{categoryPath(index, offer)}</b>.
                            </span>
                            <div className="row">
                                <button
                                    className="btn btn-sm btn-primary"
                                    onClick={async () => {
                                        const r = await action.run(() => call(routes.createRule, { body: { name: "", query: `gegenseite:${quoteTxQueryValue(bankParty)}`, categoryId: offer, accountIds: null, groupIds: [], extracts: [], edits: [] } }), { topics: ["rules"] });
                                        setOffer(null);
                                        if (r) {
                                            ui.openTx(null);
                                            openRunRules(r.id);
                                        }
                                    }}
                                >
                                    Regel anlegen
                                </button>
                                <button className="btn btn-sm btn-ghost" onClick={() => setOffer(null)}>Nur dieser Umsatz</button>
                            </div>
                        </div>
                    )}
                    <div className="d-actions">
                        {tx.deletedAt ? (
                            <>
                                <Button
                                    icon={RotateCcw}
                                    iconSize={16}
                                    busy={action.pending}
                                    onClick={() => void restoreTx(tx, action)}
                                >
                                    Wiederherstellen
                                </Button>
                                {canPurge(tx) && (
                                    <button className="btn btn-ghost btn-danger" disabled={action.pending} onClick={() => confirmPurge(tx, action)}>
                                        <Ic icon={Trash2} size={16} />
                                        Endgültig löschen
                                    </button>
                                )}
                            </>
                        ) : (
                            <>
                                {canTransfer && tx.counterpartyIban && (
                                    <button
                                        className="btn"
                                        onClick={() => {
                                            ui.openTx(null);
                                            startTransfer({ payeeName: tx.counterpartyName, payeeIban: tx.counterpartyIban!, ...(tx.amount < 0 ? { amount: -tx.amount, remittance: tx.remittance.slice(0, 140) } : {}) });
                                        }}
                                    >
                                        <Ic icon={Send} size={16} />
                                        Überweisen an …
                                    </button>
                                )}
                                <button className="btn" onClick={() => ui.open({ kind: "booking", txId: tx.id })}>
                                    <Ic icon={Pencil} size={16} />
                                    Bearbeiten
                                </button>
                                {!!bankParty && (
                                    <button className="btn" onClick={makeRule}>
                                        <Ic icon={Wand2} size={16} />
                                        Daraus eine Regel machen
                                    </button>
                                )}
                                {!tx.counterTransactionId && offline.length > 0 && tx.status !== "pending" && (
                                    <button className="btn" onClick={() => ui.open({ kind: "counterBooking", txId: tx.id })}>
                                        <Ic icon={Link2} size={16} />
                                        {offline.every(isOffline) ? "Gegenbuchung in Offline-Konto …" : "Gegenbuchung anlegen …"}
                                    </button>
                                )}
                                {canSettle(tx, account) && (
                                    <button className="btn" onClick={() => ui.open({ kind: "settle", txIds: [tx.id] })}>
                                        <Ic icon={Scale} size={16} />
                                        Mit unbekannter Buchung ausgleichen …
                                    </button>
                                )}
                                {isLinkable(tx) && accounts.length > 1 && (
                                    <button className="btn" onClick={() => ui.open({ kind: "linkCounter", txId: tx.id })}>
                                        <Ic icon={ArrowLeftRight} size={16} />
                                        Mit Umsatz verknüpfen …
                                    </button>
                                )}
                                <button
                                    className="btn btn-ghost btn-danger"
                                    onClick={() =>
                                        ui.confirm({
                                            title: `${tx.source === "manual" ? "Buchung" : "Umsatz"} „${name}“ löschen?`,
                                            text: deleteText(tx),
                                            confirm: "Löschen",
                                            danger: true,
                                            onConfirm: async () => {
                                                const ok = await action.succeeds(() => call(routes.deleteTransaction, { params: { id: tx.id } }), {
                                                    topics: ["accounts", "transactions", "categories", "unread"],
                                                    ok: tx.source === "manual" ? "Buchung gelöscht" : "Umsatz gelöscht",
                                                });
                                                if (ok) close();
                                                return ok;
                                            },
                                        })
                                    }
                                >
                                    <Ic icon={Trash2} size={16} />
                                    Löschen
                                </button>
                                <button className="btn" onClick={() => void markTxs([tx], !tx.unread)}>
                                    <Ic icon={tx.unread ? CheckCheck : CircleDot} size={16} />
                                    {tx.unread ? "Als gelesen markieren" : "Als neu markieren"}
                                </button>
                            </>
                        )}
                        <button className="btn" onClick={() => copyText(`${dateText(tx.bookingDate)}; ${name}; ${purpose}; ${fmtSigned(tx.amount)}`)}>
                            <Ic icon={Copy} size={16} />
                            Kopieren
                        </button>
                    </div>
                </RDialog.Content>
            </RDialog.Portal>
        </RDialog.Root>
    );
}
