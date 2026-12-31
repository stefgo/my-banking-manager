import { useEffect, useRef, useState } from "react";
import { Dialog as RDialog } from "radix-ui";
import { Ban, Copy, MoreHorizontal, Pencil, RotateCcw, Tag, Trash2, Undo2, Unlink, Wand2, X } from "lucide-react";
import { groupIban, isAutoLinked, isAutoSettled, madeInMbm, quoteTxQueryValue, returnReasonText, routes, settlementOf, type RuleEdit } from "@mbm/shared";
import { can, HIDDEN_ACCOUNT, useIsAdmin } from "../lib/rights";
import { call } from "../lib/api";
import { useAccounts, useAction, useCategoryIndex, useRules, useRuleTopics, useSettings, useTransferAccounts, useTxById, useTxLookup } from "../lib/queries";
import { useStartTransfer } from "../lib/transfer";
import { canSetSource, counterTargets, deleteText, isLinkable, originText, removeSettlementText } from "../lib/counter";
import { categoryTopic, rememberCategory } from "../lib/querytarget";
import { categoryAncestors, categoryColor, categoryPath } from "../lib/tree";
import { dateText, fmt, fmtSigned, partyName, shownParty, shownPurpose } from "../lib/format";
import { openRuleForm, openRunRules } from "../lib/rules";
import { copyText } from "../lib/clipboard";
import { markTxs } from "../lib/unread";
import { canPurge, confirmPurge, restoreTx } from "../lib/purge";
import { keepOpenForMessages, getUi, ui, useUi } from "../lib/ui";
import { GONE, useCloseWhenGone } from "../lib/useCloseWhenGone";
import { useShowTx } from "../lib/useShowTx";
import { useConnections } from "../lib/bank";
import { declinedText, declinedTitle, REFUND_TITLE, refundText } from "../lib/declined";
import { INSPECTOR_QUERY, useMedia } from "../lib/media";
import { BigAmount, Button } from "../components/common";
import { MenuButton } from "../components/menu";
import { deletedTxEntries, txMoreEntries } from "../lib/menus";
import { CatTile, Ic, Sym } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { useCategoryItems } from "../components/pickItems";
import { TxOriginal } from "./TxOriginal";
import { TxHistory } from "./TxHistory";
import { TxRules } from "./TxRules";
import { TxTechnical } from "./TxTechnical";
import { TxFundingRow } from "./TxFundingRow";
import { Tip } from "../components/Tip";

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
    const { tx, gone } = useTxLookup(id);
    useCloseWhenGone(gone, GONE.tx, () => getUi().drawerTx === id, () => ui.openTx(null));
    const accounts = useAccounts().data ?? [];
    const { index } = useCategoryIndex();
    const rules = useRules().data ?? [];
    const topics = useRuleTopics().data ?? [];
    const catItems = useCategoryItems({ none: true });
    const action = useAction();
    const admin = useIsAdmin();
    // The other side of a pair may lie in an account the user does not see
    const counterAccount = accounts.find((a) => a.id === tx?.counter?.accountId);
    const partner = useTxById(counterAccount ? (tx?.counter?.transactionId ?? null) : null);
    const returnLink = tx?.returnOfId ?? tx?.returnedById ?? null;
    const returnPartner = useTxById(returnLink);
    // The payment a debit's counter booking paid, or that counter booking
    const paidOther = useTxById(tx?.paidById ?? tx?.paidId ?? null);
    const canTransfer = (useTransferAccounts().data ?? []).length > 0;
    const startTransfer = useStartTransfer();
    const showTx = useShowTx();
    const connections = useConnections().data ?? [];
    const showTechnical = useSettings()?.showTechnical ?? false;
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
    const canEdit = can(account, "edit");
    const canEditCounter = canEdit && can(counterAccount, "edit");
    const counter = tx.counter;
    const settlement = settlementOf(tx);
    const bankName = connections.find((c) => c.id === account?.connectionId)?.bankName || "Die Bank";
    // Accounts a counter booking can go to: offline accounts, and bank accounts that allow it
    const targets = counterTargets(tx, accounts);
    const droppedIn = accounts.find((a) => a.id === tx.counterDropped?.accountId);
    const c = tx.categoryId !== null ? index.byId.get(tx.categoryId) : undefined;
    // Rules and offers read the bank's name; everything shown here is the adjusted one
    const bankParty = partyName(tx);
    const party = shownParty(tx);
    const purpose = shownPurpose(tx);
    const name = party || purpose || "Umsatz";
    const by = tx.categorySource === "auto" ? "automatisch erkannt" : tx.categorySource === "manual" ? "von Hand zugeordnet" : "";
    const copy = () => copyText(`${dateText(tx.bookingDate)}; ${name}; ${purpose}; ${fmtSigned(tx.amount)}`);
    const makeRule = () => {
        const edits: RuleEdit[] = [];
        if (tx.edits.counterparty?.value) edits.push({ op: "set", field: "counterparty", value: escapeTemplate(tx.edits.counterparty.value) });
        if (tx.edits.remittance?.value) edits.push({ op: "set", field: "remittance", value: escapeTemplate(tx.edits.remittance.value) });
        ui.openTx(null);
        openRuleForm({ kind: "draft", draft: { query: `gegenseite:${quoteTxQueryValue(bankParty)}`.slice(0, 200), categoryId: tx.categoryId, edits, ...(tx.categoryId === null ? {} : { topicId: categoryTopic(rules, topics)?.id }) } });
    };

    /** Deletes the settling booking; the booking it settled stays as it was. */
    const removeSettlement = () => {
        const entry = settlement === "entry" ? tx : partner;
        ui.confirm({
            title: "Ausgleich entfernen?",
            text: removeSettlementText(tx, entry),
            confirm: "Entfernen",
            danger: true,
            onConfirm: async () => {
                const ok = await action.succeeds(() => call(routes.deleteCounterBooking, { params: { id: tx.id }, query: { mode: "delete" } }), {
                    topics: ["accounts", "transactions", "categories"],
                    ok: "Ausgleich entfernt",
                });
                if (ok && settlement === "entry") close();
                return ok;
            },
        });
    };

    const assign = async (v: string) => {
        const categoryId = v === "none" ? null : Number(v);
        const r = await action.run(() => call(routes.assignCategory, { body: { ids: [tx.id], categoryId } }), { topics: ["transactions", "categories"] });
        setBlockedFor(null);
        setOffer(null);
        if (!r || categoryId === null || !bankParty || !admin) return;
        // Where only the first rule that hits counts, a new one at the end would never act behind it
        const remember = rememberCategory(rules, topics, tx, accounts);
        if (!remember) return;
        if ("blockedBy" in remember) setBlockedFor({ tx: tx.id, rule: remember.blockedBy.id, name: remember.blockedBy.name || remember.blockedBy.query });
        else setOffer(categoryId);
    };

    /** Takes the payment away from the counter booking; the search never links the two again. */
    const releasePaid = () =>
        ui.confirm({
            title: "Zuordnung lösen?",
            text: "Die Gegenbuchung kehrt auf den Tag der Abbuchung zurück, die Zahlung bekommt wieder eine Herkunft vom Zuordner. Die Suche der Regel ordnet die beiden nicht wieder zu.",
            confirm: "Lösen",
            onConfirm: () => action.succeeds(() => call(routes.releasePaid, { params: { id: tx.id } }), { topics: ["accounts", "transactions", "funding", "activity"], ok: "Zuordnung gelöst" }),
        });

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
                    className={`drawer details ${panel ? "panel" : ""}`}
                    aria-describedby={undefined}
                    // As a panel: the focus stays in the list, and clicks beside it do not close it
                    onOpenAutoFocus={panel ? (e) => e.preventDefault() : undefined}
                    onInteractOutside={panel ? (e) => e.preventDefault() : keepOpenForMessages}
                >
                    <div className="d-card">
                        <div className="d-top">
                            <span className="label">Umsatz</span>
                            <RDialog.Close className="icon-btn" aria-label="Schließen">
                                <Ic icon={X} />
                            </RDialog.Close>
                        </div>
                        <div className="d-hero">
                            <div className="d-head">
                                {!canEdit ? (
                                    <span className={`av av-l ${c ? `k-${categoryColor(index, c.id)}` : "none"}`} style={c ? ({ "--c": `var(--p-${categoryColor(index, c.id)})` } as React.CSSProperties) : undefined}>
                                        {c ? <Sym name={c.icon} size={26} /> : "?"}
                                    </span>
                                ) : <Picker
                                    items={catItems}
                                    value={tx.categoryId === null ? "none" : String(tx.categoryId)}
                                    onPick={(v) => void assign(v)}
                                    placeholder="Kategorie suchen …"
                                    trigger={
                                        <Tip label="Kategorie wählen">
                                            <button
                                                className={`av av-l ${c ? `k-${categoryColor(index, c.id)}` : "none"}`}
                                                aria-label="Kategorie wählen"
                                                style={c ? ({ "--c": `var(--p-${categoryColor(index, c.id)})` } as React.CSSProperties) : undefined}
                                            >
                                                {c ? <Sym name={c.icon} size={26} /> : "?"}
                                            </button>
                                        </Tip>
                                    }
                                />}
                                <div>
                                    <RDialog.Title asChild>
                                        <h2>
                                            {name}
                                            {tx.status === "pending" && <span className="pill">vorgemerkt</span>}
                                            {tx.deletedAt && <span className="pill">gelöscht</span>}
                                        </h2>
                                    </RDialog.Title>
                                    <small>{[dateText(tx.bookingDate), tx.status === "pending" && "noch nicht gebucht", account?.name].filter(Boolean).join(" · ")}</small>
                                </div>
                            </div>
                            <BigAmount cents={tx.amount} signed className="d-amount" />
                        </div>
                        <dl className="d-list">
                            {row(
                                "Kategorie",
                                <>
                                    {!canEdit ? <span>{c ? categoryPath(index, c.id) : "Ohne Kategorie"}</span> : <Picker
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
                                    />}
                                    {by && <span className="faint small">{by}</span>}
                                    {tx.funding?.role === "entry" && <span className="faint small">zählt nicht in Auswertungen</span>}
                                </>,
                            )}
                            {purpose && party && row("Verwendungszweck", purpose)}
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
                            {tx.original &&
                                row(
                                    tx.source === "import" ? "Laut Datei" : "Laut Bank",
                                    <>
                                        <span className="amt">{fmtSigned(tx.original.amount)}</span> am {dateText(tx.original.bookingDate)}
                                    </>,
                                )}
                            {tx.funding && <TxFundingRow tx={tx} f={tx.funding} canEdit={canEdit} />}
                            {counter &&
                                settlement &&
                                row(
                                    settlement === "settled" ? "Ausgeglichen" : "Ausgleich für",
                                    <>
                                        <button className="link" onClick={() => showTx({ id: counter.transactionId, accountId: tx.accountId })}>
                                            {settlement === "settled" ? (isAutoSettled(tx) ? "im Saldo" : "im Saldo, von Hand") : partner ? shownParty(partner) || shownPurpose(partner) || "Umsatz" : "Umsatz"}
                                            {partner && <> · <span className="amt">{fmtSigned(partner.amount)}</span></>}
                                        </button>
                                        {canEdit && (
                                            <button className="link ml-2.5" onClick={removeSettlement}>
                                                <Ic icon={Trash2} size={13} />
                                                entfernen
                                            </button>
                                        )}
                                    </>,
                                )}
                            {counter &&
                                !settlement &&
                                row(
                                    "Gegenbuchung",
                                    !counterAccount ? <span className="muted">in {HIDDEN_ACCOUNT}</span> : <>
                                        <button className="link" onClick={() => showTx({ id: counter.transactionId, accountId: counter.accountId })}>
                                            {counter.accountId === tx.accountId ? "im selben Konto" : counterAccount.name}
                                            {partner && <> · <span className="amt">{fmtSigned(partner.amount)}</span></>}
                                        </button>
                                        {canEditCounter && (
                                            <button className="link ml-2.5" onClick={() => ui.open({ kind: "unlinkCounter", txId: tx.id })}>
                                                <Ic icon={Unlink} size={13} />
                                                lösen
                                            </button>
                                        )}
                                        {counter.rule ? (
                                            <span className="muted small block">
                                                {counter.made === null ? "verknüpft" : "angelegt"} durch Regel{" "}
                                                <button
                                                    className="link"
                                                    onClick={() => {
                                                        ui.openTx(null);
                                                        openRuleForm({ kind: "edit", ruleId: counter.rule!.id });
                                                    }}
                                                >
                                                    „{counter.rule.name}“
                                                </button>
                                            </span>
                                        ) : (
                                            isAutoLinked(counter) && <span className="muted small block">automatisch verknüpft</span>
                                        )}
                                        {counter.made === "self" && counter.edited && <span className="muted small block">von Hand geändert</span>}
                                    </>,
                                )}
                            {(tx.paidById !== null || tx.paidId !== null) &&
                                row(
                                    tx.paidById !== null ? "Bezahlt mit" : "Bezahlt",
                                    <>
                                        <button className="link" onClick={() => showTx({ id: tx.paidById ?? tx.paidId, accountId: tx.accountId })}>
                                            {!paidOther
                                                ? "Umsatz öffnen"
                                                : tx.paidById !== null
                                                  ? <>Abbuchung vom {dateText(paidOther.valueDate ?? paidOther.bookingDate)} · <span className="amt">{fmtSigned(paidOther.amount)}</span>{paidOther.amount < -tx.amount && <>, Rest aus dem Guthaben <span className="amt">{fmt(-tx.amount - paidOther.amount)}</span></>}</>
                                                  : <>Zahlung vom {dateText(paidOther.bookingDate)} an {shownParty(paidOther) || "Unbekannt"} · <span className="amt">{fmtSigned(paidOther.amount)}</span>{tx.amount < -paidOther.amount && <>, davon diese Gegenbuchung, der Rest kam aus dem Guthaben</>}</>}
                                        </button>
                                        {canEdit && (
                                            <button className="link ml-2.5" disabled={action.pending} onClick={releasePaid}>
                                                <Ic icon={Unlink} size={13} />
                                                lösen
                                            </button>
                                        )}
                                        <span className="muted small block">
                                            {tx.paidById !== null ? "gefunden durch die Suche der Regel, die die Abbuchung gegenbucht, oder von dir gewählt" : "gefunden durch die Suche der Regel oder von dir gewählt; die Gegenbuchung steht auf dem Tag der Zahlung"}
                                        </span>
                                    </>,
                                )}
                            {!counter &&
                                tx.counterDropped &&
                                row("Gegenbuchung", <span className="muted">{tx.counterDropped.accountId !== null ? `in ${droppedIn ? `„${droppedIn.name}“` : HIDDEN_ACCOUNT} ` : ""}entfernt wegen Rücklastschrift</span>)}
                        </dl>
                        <section className="d-quiet">
                            <h3>{tx.source === "bank" ? "Angaben der Bank" : tx.source === "import" ? "Angaben der Datei" : "Weitere Angaben"}</h3>
                            <dl className="d-list">
                                {tx.bookingText && row("Umsatzart", tx.bookingText)}
                                {tx.reference && row("Referenz", <span className="mono">{tx.reference}</span>)}
                                {tx.customerReference && row("Kundenreferenz", <span className="mono">{tx.customerReference}</span>)}
                                {tx.bankReference && row("Bankreferenz", <span className="mono">{tx.bankReference}</span>)}
                                {tx.mandateId && row("Mandat", <span className="mono">{tx.mandateId}</span>)}
                                {tx.creditorId && row("Gläubiger-ID", <span className="mono">{tx.creditorId}</span>)}
                                {tx.valueDate && tx.valueDate !== tx.bookingDate && row("Wertstellung", dateText(tx.valueDate))}
                                {tx.ultimateParty && tx.counterpartyName && row("Kontoinhaber", tx.counterpartyName)}
                                {tx.counterpartyIban &&
                                    row(
                                        "IBAN",
                                        <>
                                            <span className="mono iban">{groupIban(tx.counterpartyIban)}</span>
                                            <Tip label="Kopieren">
                                                <button className="copy" aria-label="IBAN kopieren" onClick={() => copyText(tx.counterpartyIban!)}>
                                                    <Ic icon={Copy} size={14} />
                                                </button>
                                            </Tip>
                                        </>,
                                    )}
                                {tx.counterpartyAccount && row("Kontonummer", <span className="mono">{tx.counterpartyAccount}</span>)}
                                {tx.counterpartyBankCode && row("BLZ", <span className="mono">{tx.counterpartyBankCode}</span>)}
                                {tx.counterpartyBic && row("BIC", <span className="mono">{tx.counterpartyBic}</span>)}
                                {row("Quelle", originText(tx))}
                            </dl>
                        </section>
                        <TxOriginal key={tx.id} tx={tx} canEdit={canEdit} />
                        {admin && !tx.deletedAt && <TxRules key={`rules-${tx.id}`} id={tx.id} />}
                        <TxHistory key={`history-${tx.id}`} id={tx.id} />
                        {showTechnical && <TxTechnical key={`tech-${tx.id}`} id={tx.id} />}
                        {tx.marks.declined && (
                            <div className="offer">
                                <span>
                                    <Ic icon={Ban} size={15} /> <b>{declinedTitle(tx.marks.declined)}</b> {declinedText(tx.marks.declined, bankName, !!tx.funding)}
                                </span>
                            </div>
                        )}
                        {tx.marks.refund && (
                            <div className="offer">
                                <span>
                                    <Ic icon={Undo2} size={15} /> <b>{REFUND_TITLE}</b> {refundText(bankName, !!tx.funding)}
                                </span>
                            </div>
                        )}
                        {tx.returnedById !== null && counter?.made === "other" && partner && (
                            <div className="offer">
                                <span>
                                    <Ic icon={Undo2} size={15} /> Rücklastschrift: Die Gegenbuchung in <b>„{accounts.find((a) => a.id === partner.accountId)?.name ?? "Konto"}“</b> ist noch da
                                    {counter.edited ? ", weil du sie geändert hast." : "."} Das Geld ist dort nie angekommen.
                                </span>
                                {canEditCounter && <div className="row">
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
                                </div>}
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
                                            const r = await action.run(() => call(routes.createRule, { body: { name: "", query: `gegenseite:${quoteTxQueryValue(bankParty)}`, categoryId: offer, accountIds: null, extracts: [], edits: [], topicId: categoryTopic(rules, topics)?.id } }), { topics: ["rules"] });
                                            setOffer(null);
                                            if (r) {
                                                ui.openTx(null);
                                                openRunRules({ rule: r.id });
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
                                    {canEdit && (
                                        <Button icon={RotateCcw} iconSize={16} busy={action.pending} onClick={() => void restoreTx(tx, action)}>
                                            Wiederherstellen
                                        </Button>
                                    )}
                                    <MenuButton className="btn" items={deletedTxEntries({ copy, ...(canPurge(tx) && can(account, "manage") ? { purge: () => confirmPurge(tx, action) } : {}) })}>
                                        <Ic icon={MoreHorizontal} size={16} />
                                        Weitere
                                    </MenuButton>
                                </>
                            ) : (
                                <>
                                    {canEdit && (
                                        <button className="btn" onClick={() => ui.open({ kind: "booking", txId: tx.id })}>
                                            <Ic icon={Pencil} size={16} />
                                            Bearbeiten
                                        </button>
                                    )}
                                    <MenuButton
                                        className="btn"
                                        items={txMoreEntries({
                                            ...(bankParty && admin ? { rule: makeRule } : {}),
                                            ...(canTransfer && tx.counterpartyIban
                                                ? {
                                                      transfer: () => {
                                                          ui.openTx(null);
                                                          startTransfer({ payeeName: tx.counterpartyName, payeeIban: tx.counterpartyIban!, ...(tx.amount < 0 ? { amount: -tx.amount, remittance: tx.remittance.slice(0, 140) } : {}) });
                                                      },
                                                  }
                                                : {}),
                                            ...(canEdit && targets.length > 0 ? { counter: () => ui.open({ kind: "counterBooking", txId: tx.id }) } : {}),
                                            ...(canEdit && isLinkable(tx) ? { link: () => ui.open({ kind: "linkCounter", txId: tx.id }) } : {}),
                                            ...(!tx.funding && canSetSource(tx, account) ? { source: () => ui.open({ kind: "fundingSource", txIds: [tx.id] }) } : {}),
                                            unread: tx.unread,
                                            toggleUnread: () => void markTxs([tx], !tx.unread),
                                            copy,
                                            // The other side of a pair changes with it
                                            ...(!canEdit || (tx.counter && !canEditCounter) ? {} : { remove: () =>
                                                ui.confirm({
                                                    title: `${madeInMbm(tx.source) ? "Buchung" : "Umsatz"} „${name}“ löschen?`,
                                                    text: deleteText(tx),
                                                    confirm: "Löschen",
                                                    danger: true,
                                                    onConfirm: async () => {
                                                        const ok = await action.succeeds(() => call(routes.deleteTransaction, { params: { id: tx.id } }), {
                                                            topics: ["accounts", "transactions", "categories", "unread"],
                                                            ok: madeInMbm(tx.source) ? "Buchung gelöscht" : "Umsatz gelöscht",
                                                        });
                                                        if (ok) close();
                                                        return ok;
                                                    },
                                                }) }),
                                        })}
                                    >
                                        <Ic icon={MoreHorizontal} size={16} />
                                        Weitere
                                    </MenuButton>
                                </>
                            )}
                        </div>
                    </div>
                </RDialog.Content>
            </RDialog.Portal>
        </RDialog.Root>
    );
}
