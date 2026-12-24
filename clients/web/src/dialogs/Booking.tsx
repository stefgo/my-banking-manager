import { useMemo, useState } from "react";
import { Check, RotateCcw, Scale, Tag } from "lucide-react";
import { completeAmountInput, isClosed, isOffline, isValidIsoDate, madeInMbm, parseAmount, routes, todayIso, type Topic, type Transaction, type TxEditField } from "@mbm/shared";
import { can } from "../lib/rights";
import { call } from "../lib/api";
import { useAccounts, useAction, useCategoryIndex, useGroups, usePayees, useTxLookup } from "../lib/queries";
import { accountsInTreeOrder, categoryPath } from "../lib/tree";
import { dateText, fmt, fmtSigned, partyName, shownParty, shownPurpose } from "../lib/format";
import { fieldProps, focusFirstError, hasErrors, type FieldErrors } from "../lib/fields";
import { bookingValuesOf, checkBooking, checkTxEdit, emptyBooking, txEditValuesOf, type BookingValues, type TxEditValues } from "../lib/bookingForm";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../components/common";
import { Field } from "../components/form";
import { CatTile, Ic, Tile } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { accountPickItems, useCategoryItems } from "../components/pickItems";

/**
 * Books by hand, or changes a booking: one entered by hand as a whole; one from the bank, an import
 * or added by MBM in amount and date, with own texts shown instead of its counterparty and purpose.
 */
export function BookingDialog({ accountId, txId }: { accountId?: number; txId?: number }) {
    return txId === undefined ? <ManualDialog accountId={accountId} /> : <EditDialog txId={txId} />;
}

/** Shows nothing until the booking has arrived, so that the form fits it from the start. */
function EditDialog({ txId }: { txId: number }) {
    const { tx, gone } = useTxLookup(txId);
    useCloseDialogWhenGone(gone, GONE.tx);
    if (!tx) return null;
    return madeInMbm(tx.source) ? <ManualDialog key={tx.id} editTx={tx} /> : <TxDialog key={tx.id} tx={tx} />;
}

/** `editTx`: the booking entered by hand to change; without it a new one. */
function ManualDialog({ accountId, editTx }: { accountId?: number; editTx?: Transaction }) {
    const accountsData = useAccounts().data;
    const groupsData = useGroups().data;
    // Same order as the account tree in the sidebar
    const accounts = useMemo(() => accountsInTreeOrder(groupsData ?? [], (accountsData ?? []).filter((a) => can(a, "edit"))), [groupsData, accountsData]);
    const accountItems = useMemo(() => accountPickItems(accounts), [accounts]);
    const { index } = useCategoryIndex();
    const payees = usePayees().data;
    const catItems = useCategoryItems({ none: true });
    const action = useAction();
    // The category picked here; until then the one of the booking being edited (undefined: none)
    const [picked, setPicked] = useState<{ id: number | null } | null>(null);
    const cat: number | null | undefined = picked ? picked.id : editTx?.categoryId;
    const editing = editTx !== undefined;

    // Without an account given, an offline one first: that is where bookings by hand belong most; a closed one last
    const startAccount = accountId && accounts.some((a) => a.id === accountId) ? accountId : (accounts.find((a) => isOffline(a) && !isClosed(a)) ?? accounts.find((a) => !isClosed(a)) ?? accounts[0])?.id;
    const [typed, setValues] = useState<BookingValues>(() => (editTx ? bookingValuesOf(editTx) : emptyBooking(startAccount)));
    const set = <K extends keyof BookingValues>(key: K, value: BookingValues[K]) => setValues((v) => ({ ...v, [key]: value }));
    // Opened before the accounts arrived: the start account follows them until one is picked
    const values = typed.accountId || startAccount === undefined ? typed : { ...typed, accountId: String(startAccount) };
    // Errors show from the first attempt to save on, and follow every change after it
    const [submitted, setSubmitted] = useState(false);
    const err = submitted ? checkBooking(values, editing) : {};
    const account = accounts.find((a) => String(a.id) === values.accountId);

    const names = useMemo(() => (payees ?? []).map((p) => p.name).slice(0, 60), [payees]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitted(true);
        if (focusFirstError(checkBooking(values, editing))) return;
        const v = values;
        const cents = parseAmount(v.amount)!;
        const amount = v.dir === "out" ? -cents : cents;
        const name = v.name.trim();
        const purpose = v.purpose.trim();
        // The fields show what the booking shows: a text left as it was keeps the booking's own
        const party = editTx && name === shownParty(editTx) ? editTx.counterpartyName : name;
        const remittance = editTx && purpose === shownPurpose(editTx) ? editTx.remittance : purpose;
        const body = {
            bookingDate: v.date,
            amount,
            counterpartyName: party,
            remittance,
            status: v.pending ? ("pending" as const) : ("booked" as const),
            ...(cat !== undefined ? { categoryId: cat } : {}),
        };
        const accountName = accounts.find((a) => a.id === Number(v.accountId))?.name ?? "";
        const r = await action.run<Transaction>(
            async () => {
                if (!editTx) return call(routes.createTransaction, { params: { id: Number(v.accountId) }, body });
                let t = await call(routes.updateTransaction, { params: { id: editTx.id }, body });
                // A text typed as the booking already says it, while another one was shown instead
                for (const [field, typed] of [["counterparty", name], ["remittance", purpose]] as [TxEditField, string][]) {
                    const shown = field === "counterparty" ? shownParty(t) : shownPurpose(t);
                    if (shown !== typed) t = await call(routes.setTransactionEdit, { params: { id: t.id, field }, body: { value: null } });
                }
                return t;
            },
            { topics: ["accounts", "transactions", "categories"], ok: `${editing ? "Buchung geändert" : "Buchung erfasst"} · ${accountName} ${fmtSigned(amount)}` },
        );
        if (r) ui.close();
    };

    return (
        <Modal title={editing ? "Buchung ändern" : "Buchung erfassen"} onClose={() => ui.close()} narrow>
            <form className="form-grid roomy" onSubmit={submit} noValidate>
                <Field id="bk-acc" label="Konto" error={err["bk-acc"]}>
                    <Picker
                        items={accountItems}
                        value={values.accountId}
                        onPick={(v) => set("accountId", v)}
                        placeholder="Konto suchen …"
                        trigger={
                            <PickerButton {...fieldProps("bk-acc", err["bk-acc"])} set={!!account} disabled={editing} icon={account && <Tile icon={account.icon} color={account.color} size={12} className="ti-s" />}>
                                {account ? account.name : "Konto wählen"}
                            </PickerButton>
                        }
                    />
                </Field>
                {account && !isOffline(account) && !editing && (
                    <p className="muted small">Der Kontostand der Bank bleibt; die Buchung ändert nur den Verlauf davor. Liefert die Bank dieselbe Buchung, übernimmt sie diese.</p>
                )}
                <div className="seg justify-self-start" role="group" aria-label="Richtung">
                    <button type="button" aria-pressed={values.dir === "out"} onClick={() => set("dir", "out")}>Ausgabe</button>
                    <button type="button" aria-pressed={values.dir === "in"} onClick={() => set("dir", "in")}>Eingang</button>
                </div>
                <div className="bk-row">
                    <Field id="bk-amount" label="Betrag" error={err["bk-amount"]}>
                        <div className="amount-wrap">
                            <input
                                className="inp"
                                inputMode="decimal"
                                placeholder="0,00"
                                autoComplete="off"
                                autoFocus
                                value={values.amount}
                                onChange={(e) => set("amount", e.target.value)}
                                onBlur={(e) => set("amount", completeAmountInput(e.target.value))}
                                {...fieldProps("bk-amount", err["bk-amount"])}
                            />
                            <span className="cur">€</span>
                        </div>
                    </Field>
                    <Field id="bk-date" label="Datum" error={err["bk-date"]}>
                        <input className="inp" type="date" value={values.date} onChange={(e) => set("date", e.target.value)} {...fieldProps("bk-date", err["bk-date"])} />
                    </Field>
                </div>
                <Field id="bk-name" label="Gegenseite" error={err["bk-name"]}>
                    <input className="inp" list="bk-names" placeholder="z. B. Wochenmarkt" autoComplete="off" value={values.name} onChange={(e) => set("name", e.target.value)} {...fieldProps("bk-name", err["bk-name"])} />
                    <datalist id="bk-names">
                        {names.map((n) => <option key={n} value={n} />)}
                    </datalist>
                </Field>
                <Field id="bk-purpose" label="Verwendungszweck" error={err["bk-purpose"]}>
                    <input className="inp" placeholder="optional" autoComplete="off" value={values.purpose} onChange={(e) => set("purpose", e.target.value)} {...fieldProps("bk-purpose", err["bk-purpose"])} />
                </Field>
                <Field id="bk-cat" label="Kategorie">
                    <Picker
                        items={catItems}
                        value={cat === undefined ? undefined : cat === null ? "none" : String(cat)}
                        onPick={(v) => setPicked({ id: v === "none" ? null : Number(v) })}
                        placeholder="Kategorie suchen …"
                        trigger={
                            <PickerButton {...fieldProps("bk-cat", undefined)} set={!!cat} icon={cat ? <CatTile idx={index} id={cat} size={12} className="ti-s" /> : <Ic icon={Tag} size={14} />}>
                                {cat ? categoryPath(index, cat) : cat === null ? "Ohne Kategorie" : "Kategorie wählen"}
                            </PickerButton>
                        }
                    />
                </Field>
                <label className="check-row">
                    <input type="checkbox" checked={values.pending} onChange={(e) => set("pending", e.target.checked)} />
                    <span>Vorgemerkt (noch nicht gebucht)</span>
                </label>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Check}>
                        {editing ? "Speichern" : "Buchung erfassen"}
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

const TX_TOPICS: Topic[] = ["accounts", "transactions", "categories"];

/** Where the values a booking came with are from. */
const ORIGIN_OF = (tx: Transaction): string => (tx.source === "import" ? "Aus der Datei" : "Von der Bank");

/**
 * Changes a booking from the bank, an import or added by MBM. Amount and date count instead of the
 * ones it came with (booked only); counterparty and purpose are texts shown instead of its own,
 * an emptied field shows its own again. What it came with stays.
 */
function TxDialog({ tx }: { tx: Transaction }) {
    const action = useAction();
    const accounts = useAccounts().data ?? [];
    const original = tx.original ?? { amount: tx.amount, bookingDate: tx.bookingDate };
    const pending = tx.status === "pending";
    const [values, setValues] = useState<TxEditValues>(() => txEditValuesOf(tx));
    const set = <K extends keyof TxEditValues>(key: K, value: TxEditValues[K]) => setValues((v) => ({ ...v, [key]: value }));
    // Errors show from the first attempt to save on, and follow every change after it
    const [submitted, setSubmitted] = useState(false);
    const err = submitted ? checkTxEdit(values) : {};
    const title = shownParty(tx) || shownPurpose(tx) || "Umsatz";
    const account = accounts.find((a) => a.id === tx.accountId);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitted(true);
        if (focusFirstError(checkTxEdit(values))) return;
        const v = values;
        const cents = parseAmount(v.amount)!;
        const amount = v.dir === "out" ? -cents : cents;
        const changed = !pending && (amount !== tx.amount || v.date !== tx.bookingDate);
        const texts = (
            [
                ["counterparty", v.name.trim(), shownParty(tx)],
                ["remittance", v.purpose.trim(), shownPurpose(tx)],
            ] as [TxEditField, string, string][]
        ).filter(([, typed, shown]) => typed !== shown);
        if (!changed && texts.length === 0) return ui.close();
        const r = await action.run(
            async () => {
                if (changed) await call(routes.updateTransaction, { params: { id: tx.id }, body: { amount, bookingDate: v.date } });
                // An emptied field goes back to the booking's own text
                for (const [field, typed] of texts) await call(routes.setTransactionEdit, { params: { id: tx.id, field }, body: { value: typed || null } });
                return true;
            },
            { topics: TX_TOPICS, ok: `Umsatz geändert · ${v.name.trim() || title} ${fmtSigned(changed ? amount : tx.amount)}` },
        );
        if (r) ui.close();
    };
    const restore = async () => {
        const r = await action.run<Transaction>(() => call(routes.updateTransaction, { params: { id: tx.id }, body: { amount: original.amount, bookingDate: original.bookingDate } }), {
            topics: TX_TOPICS,
            ok: "Ursprüngliche Werte wiederhergestellt",
        });
        if (r) ui.close();
    };

    return (
        <Modal title="Umsatz ändern" onClose={() => ui.close()} narrow>
            <form className="form-grid roomy" onSubmit={submit} noValidate>
                <p className="muted">
                    <b>{title}</b>
                    {account ? ` · ${account.name}` : ""}
                </p>
                <div className="seg justify-self-start" role="group" aria-label="Richtung">
                    <button type="button" aria-pressed={values.dir === "out"} disabled={pending} onClick={() => set("dir", "out")}>Ausgabe</button>
                    <button type="button" aria-pressed={values.dir === "in"} disabled={pending} onClick={() => set("dir", "in")}>Eingang</button>
                </div>
                <div className="bk-row">
                    <Field id="tx-amount" label="Betrag" error={err["tx-amount"]}>
                        <div className="amount-wrap">
                            <input
                                className="inp"
                                inputMode="decimal"
                                placeholder="0,00"
                                autoComplete="off"
                                autoFocus={!pending}
                                readOnly={pending}
                                value={values.amount}
                                onChange={(e) => set("amount", e.target.value)}
                                onBlur={(e) => set("amount", completeAmountInput(e.target.value))}
                                {...fieldProps("tx-amount", err["tx-amount"])}
                            />
                            <span className="cur">€</span>
                        </div>
                    </Field>
                    <Field id="tx-date" label="Datum" error={err["tx-date"]}>
                        <input className="inp" type="date" readOnly={pending} value={values.date} onChange={(e) => set("date", e.target.value)} {...fieldProps("tx-date", err["tx-date"])} />
                    </Field>
                </div>
                <p className="muted small">
                    {pending ? (
                        "Datum und Betrag änderst du, sobald der Umsatz gebucht ist."
                    ) : (
                        <>
                            {ORIGIN_OF(tx)}: <span className="amt">{fmtSigned(original.amount)}</span> am {dateText(original.bookingDate)}.
                            {account && !isOffline(account) ? " Der Kontostand der Bank bleibt; eine Änderung verschiebt nur den Verlauf davor." : ""}
                        </>
                    )}
                </p>
                <Field id="tx-name" label="Gegenseite" error={err["tx-name"]}>
                    <input className="inp" placeholder={partyName(tx) || "leer"} autoComplete="off" autoFocus={pending} value={values.name} onChange={(e) => set("name", e.target.value)} {...fieldProps("tx-name", err["tx-name"])} />
                </Field>
                <Field id="tx-purpose" label="Verwendungszweck" error={err["tx-purpose"]}>
                    <input className="inp" placeholder={tx.remittance || "leer"} autoComplete="off" value={values.purpose} onChange={(e) => set("purpose", e.target.value)} {...fieldProps("tx-purpose", err["tx-purpose"])} />
                </Field>
                <p className="muted small">MBM zeigt Gegenseite und Zweck statt der Werte der Bank, ein leeres Feld zeigt wieder ihre.</p>
                <ModalFooter
                    aside={
                        tx.original && (
                            <Button type="button" className="btn-ghost" icon={RotateCcw} busy={action.pending} onClick={() => void restore()}>
                                Ursprüngliche Werte
                            </Button>
                        )
                    }
                >
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Check}>
                        Speichern
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

export function ReconcileDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const [value, setValue] = useState("");
    const [date, setDate] = useState(todayIso());
    const [errors, setErrors] = useState<FieldErrors>({});
    const action = useAction();
    if (!account) return null;
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const counted = parseAmount(value);
        const next: FieldErrors = {
            "rec-amount": counted === null ? "Bitte den gezählten Bestand eingeben." : undefined,
            "rec-date": isValidIsoDate(date) ? undefined : "Bitte ein Datum wählen.",
        };
        setErrors(next);
        if (hasErrors(next)) return void focusFirstError(next);
        const r = await action.run(() => call(routes.reconcile, { params: { id: accountId }, body: { date, balance: counted! } }), {
            topics: ["accounts", "transactions"],
            ok: (res) => (res.difference === 0 ? "Der Bestand stimmt, keine Buchung nötig" : `Saldo abgeglichen · Differenz ${fmtSigned(res.difference)}`),
        });
        if (r) ui.close();
    };
    return (
        <Modal title="Saldo abgleichen" onClose={() => ui.close()} narrow>
            <form className="form-grid roomy" onSubmit={submit} noValidate>
                <p className="muted">
                    Laut MBM liegen in „{account.name}“ <b className="amt">{fmt(account.balance)}</b>. Gib ein, was tatsächlich da ist. Die Differenz wird als Buchung „Saldo-Abgleich“ angelegt.
                </p>
                <div className="bk-row">
                    <Field id="rec-amount" label="Tatsächlicher Bestand" error={errors["rec-amount"]}>
                        <div className="amount-wrap">
                            <input className="inp" inputMode="decimal" placeholder="0,00" autoComplete="off" autoFocus value={value} onChange={(e) => setValue(e.target.value)} onBlur={(e) => setValue(completeAmountInput(e.target.value))} {...fieldProps("rec-amount", errors["rec-amount"])} />
                            <span className="cur">€</span>
                        </div>
                    </Field>
                    <Field id="rec-date" label="Gezählt am" error={errors["rec-date"]}>
                        <input className="inp" type="date" value={date} onChange={(e) => setDate(e.target.value)} {...fieldProps("rec-date", errors["rec-date"])} />
                    </Field>
                </div>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Scale}>
                        Abgleichen
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
