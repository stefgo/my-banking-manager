import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Send, ShieldCheck, Trash2 } from "lucide-react";
import { completeAmountInput, cleanIban, groupIban, joinRemittance, needsBic, parseAmount, routes, SEPA_NAME_MAX, addDaysIso, todayIso } from "@mbm/shared";
import { call } from "../../lib/api";
import { fieldProps, focusFirstError, hasErrors, type FieldErrors } from "../../lib/fields";
import { dateText, fmt } from "../../lib/format";
import { useAccounts, useTransferPayees } from "../../lib/queries";
import { bicToSend, checkTransfer, choiceOf, EXECUTION_LABEL, EXECUTION_TEXT, executionChoicesOf, executionOf, executionText, kindLabel, recurrenceOfForm, remittanceLeft, type TransferForm } from "../../lib/transfer";
import { changeableOf, changedFields, defaultRhythm, executionFor, FIELD_ID, formOf, initials, type PayeePick, type TransferAccount } from "../../lib/transferForm";
import { ui, type OrderRef, type TransferDraft } from "../../lib/ui";
import { Button, ModalFooter } from "../../components/common";
import { Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { useSend } from "./useSend";
import { Row, TransferSteps } from "./parts";
import { BankName, FromAccount, IbanField, Locked, PayeeField } from "./fields";
import { ExecutionFields } from "./ExecutionFields";
import { RemittanceLines } from "./RemittanceLines";

type ComposerProps = { draft: TransferDraft | null; accounts: TransferAccount[]; onSent: (id: number) => void; onCancel: () => void };

/**
 * A new transfer or order, or the change of one: entering it, then checking it before it goes to
 * the bank. A draft marked for review that passes the checks starts at the check.
 */
export function Composer({ draft, accounts, onSent, onCancel }: ComposerProps) {
    const [form, setForm] = useState<TransferForm>(() => formOf(draft, accounts));
    const account = accounts.find((a) => String(a.id) === form.accountId);
    const change = draft?.change;
    const check = (f: TransferForm) =>
        checkTransfer(f, !!account?.pinRequired, account?.orderRules, todayIso(), { change: !!change, firstDateFixed: !!change?.previous.recurrence && f.firstDate === change.previous.recurrence.firstDate });
    const [step, setStep] = useState<"edit" | "review">(() => (draft?.review && !hasErrors(check(formOf(draft, accounts))) ? "review" : "edit"));
    const [errors, setErrors] = useState<FieldErrors>({});
    const { send: sendWith, sending } = useSend(onSent);
    const accountName = useAccounts().data?.find((a) => String(a.id) === form.accountId)?.name ?? "";

    const review = (e: React.FormEvent) => {
        e.preventDefault();
        const next = check(form);
        setErrors(next);
        if (focusFirstError(next)) return;
        if (change && changedFields(form, change.previous).length === 0) {
            ui.toast("Es ist nichts geändert.", "info");
            return;
        }
        setForm((f) => ({ ...f, payeeIban: groupIban(f.payeeIban), payeeName: f.payeeName.trim(), payeeBic: f.payeeBic.trim().toUpperCase(), remittance: f.remittance.map((l) => l.trim()) }));
        setStep("review");
    };

    const send = () => {
        const fields = { payeeName: form.payeeName.trim(), payeeIban: cleanIban(form.payeeIban), payeeBic: bicToSend(form), amount: parseAmount(form.amount)!, remittance: joinRemittance(form.remittance), ...(account?.pinRequired ? { pin: form.pin } : {}) };
        if (change) {
            const execution = executionOf(form);
            if (execution.kind === "now") return;
            return sendWith((requestId) => call(routes.changeOrder, { params: { kind: change.kind, id: change.orderId }, body: { requestId, ...fields, execution } }), "der Änderung");
        }
        return sendWith((requestId) => call(routes.createTransfer, { body: { requestId, accountId: Number(form.accountId), ...fields, instant: form.instant, execution: executionOf(form) } }), form.execution === "now" ? "der Überweisung" : "dem Auftrag");
    };

    if (step === "review") {
        return <ReviewStep form={form} account={account} accountName={accountName} change={change} sending={sending} onBack={() => setStep("edit")} onSend={() => void send()} />;
    }
    return <EditStep form={form} setForm={setForm} errors={errors} setErrors={setErrors} accounts={accounts} account={account} accountName={accountName} change={change} onSubmit={review} onCancel={onCancel} />;
}

/** The check before sending: what goes to the bank, and for a change what it touches. */
function ReviewStep({
    form,
    account,
    accountName,
    change,
    sending,
    onBack,
    onSend,
}: {
    form: TransferForm;
    account: TransferAccount | undefined;
    accountName: string;
    change: OrderRef | undefined;
    sending: boolean;
    onBack: () => void;
    onSend: () => void;
}) {
    const remittance = joinRemittance(form.remittance);
    const bic = bicToSend(form);
    return (
        <section className="panel tf-main" aria-label="Überweisung prüfen">
            <TransferSteps at={1} />
            <div>
                <span className="label">{change ? kindLabel({ execution: form.execution, action: "change", instant: false }) : kindLabel({ execution: form.execution, action: "create", instant: form.instant })} an</span>
                <h2 className="tf-payee">{form.payeeName}</h2>
            </div>
            <div className="r-amount review-amount amt">{fmt(parseAmount(form.amount)!)}</div>
            {change && (
                <dl className="d-list tf-diff" aria-label="Änderungen">
                    {changedFields(form, change.previous).map((c) => (
                        <Row
                            key={c.label}
                            k={c.label}
                            v={
                                <>
                                    <s className="faint">{c.before || "—"}</s> → <b>{c.after || "—"}</b>
                                </>
                            }
                        />
                    ))}
                </dl>
            )}
            <dl className="d-list">
                <Row k="IBAN" v={<span className="mono iban">{groupIban(form.payeeIban)}</span>} />
                {bic && <Row k="BIC" v={<span className="mono">{bic}</span>} />}
                <Row k="Bank" v={<BankName iban={form.payeeIban} />} />
                <Row k="Von Konto" v={account?.name ?? accountName} />
                <Row k="Verwendungszweck" v={remittance || <span className="faint">ohne</span>} />
                <Row k="Ausführung" v={executionText({ execution: form.execution, instant: form.instant, executionDate: form.date || null, recurrence: form.execution === "standing" ? recurrenceOfForm(form) : null })} />
            </dl>
            {change && <p className="muted small">Die Bank bekommt den vollständigen Auftrag mit den Änderungen. Sie gelten ab der nächsten Ausführung.</p>}
            <div className="note">
                <Ic icon={ShieldCheck} size={16} />
                <span>
                    {account?.payeeVerification
                        ? `Die Bank prüft zuerst, ob der Name zur IBAN passt. Danach gibst du ${form.execution === "now" ? "die Überweisung" : "den Auftrag"} in deiner App frei.`
                        : `Danach gibst du ${form.execution === "now" ? "die Überweisung" : "den Auftrag"} in deiner App frei. Diese Bank meldet keine Empfängerüberprüfung.`}
                </span>
            </div>
            <ModalFooter
                aside={
                    <Button icon={ArrowLeft} className="btn-ghost" onClick={onBack} disabled={sending}>
                        Ändern
                    </Button>
                }
            >
                <Button icon={Send} className="btn-primary" busy={sending} onClick={onSend} autoFocus>
                    An die Bank senden
                </Button>
            </ModalFooter>
        </section>
    );
}

/** Entering the transfer: from which account, to whom, how much, what for and when. */
function EditStep({
    form,
    setForm,
    errors,
    setErrors,
    accounts,
    account,
    accountName,
    change,
    onSubmit,
    onCancel,
}: {
    form: TransferForm;
    setForm: React.Dispatch<React.SetStateAction<TransferForm>>;
    errors: FieldErrors;
    setErrors: React.Dispatch<React.SetStateAction<FieldErrors>>;
    accounts: TransferAccount[];
    account: TransferAccount | undefined;
    accountName: string;
    change: OrderRef | undefined;
    onSubmit: (e: React.FormEvent) => void;
    onCancel: () => void;
}) {
    const can = changeableOf(change, account);
    const payees = useTransferPayees().data?.payees;
    const recent = change ? [] : (payees ?? []).slice(0, 5);
    const amountRef = useRef<HTMLInputElement>(null);
    const remittance = joinRemittance(form.remittance);
    const set = <K extends keyof TransferForm>(k: K, v: TransferForm[K]) => {
        setForm((f) => ({ ...f, [k]: v }));
        if (errors[FIELD_ID[k]]) setErrors((e) => ({ ...e, [FIELD_ID[k]]: undefined }));
    };
    const takePayee = (p: PayeePick) => {
        setForm((f) => ({ ...f, payeeName: p.name.slice(0, SEPA_NAME_MAX), payeeIban: groupIban(p.iban), payeeBic: p.bic ?? "" }));
        setErrors((e) => ({ ...e, "tr-name": undefined, "tr-iban": undefined, "tr-bic": undefined }));
        requestAnimationFrame(() => amountRef.current?.focus());
    };
    const remLeft = remittanceLeft(form.remittance);
    const pickAccount = (a: TransferAccount) =>
        setForm((f) => {
            const execution = executionFor(a, f.execution);
            // Another bank may allow other rhythms: start from its first one
            const rhythm = a.orderRules?.standing === account?.orderRules?.standing ? {} : defaultRhythm(a);
            return { ...f, ...rhythm, accountId: String(a.id), execution, instant: execution === "now" && a.instant && (f.instant || !a.transfer), pin: "" };
        });
    return (
        <form className="panel tf-main tf-edit" aria-label={change ? "Auftrag ändern" : "Überweisung erfassen"} onSubmit={onSubmit} noValidate>
            <TransferSteps at={0} />
            {change ? (
                <div className="tf-change-head">
                    <span className="label">{kindLabel({ execution: form.execution, action: "change", instant: false })}</span>
                    <b>von {account?.name ?? accountName}</b>
                </div>
            ) : (
                <FromAccount accounts={accounts} value={form.accountId} error={errors["tr-acc"]} onPick={pickAccount} />
            )}
            {recent.length > 0 && (
                <div className="recent" aria-label="Zuletzt genutzte Empfänger">
                    <span className="label">Zuletzt</span>
                    {recent.map((p) => (
                        <button key={p.id} type="button" className="pchip" onClick={() => takePayee(p)}>
                            <span className="av" aria-hidden="true">
                                {initials(p.name)}
                            </span>
                            {p.name}
                        </button>
                    ))}
                </div>
            )}
            {can && !can.payeeName ? (
                <Locked label="Empfänger" value={form.payeeName} />
            ) : (
                <PayeeField name={form.payeeName} error={errors["tr-name"]} onName={(v) => set("payeeName", v)} onPick={takePayee} />
            )}
            {can && !can.payeeAccount ? <Locked label="IBAN" value={groupIban(form.payeeIban)} mono /> : <IbanField value={form.payeeIban} error={errors["tr-iban"]} onChange={(v) => set("payeeIban", v)} />}
            {needsBic(cleanIban(form.payeeIban)) && (
                <Field id="tr-bic" label="BIC (optional)" error={errors["tr-bic"]} hint="Für Überweisungen in dieses Land verlangen manche Banken die BIC.">
                    <input
                        className="inp mono tf-bic"
                        placeholder="z. B. UBSWCHZH80A"
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={11}
                        value={form.payeeBic}
                        onChange={(e) => set("payeeBic", e.target.value.toUpperCase().replace(/\s/g, ""))}
                        {...fieldProps("tr-bic", errors["tr-bic"], true)}
                    />
                </Field>
            )}
            {can && !can.amount ? (
                <Locked label="Betrag" value={fmt(parseAmount(form.amount) ?? 0)} />
            ) : (
                <Field id="tr-amount" label="Betrag" error={errors["tr-amount"]}>
                    <div className="amount-wrap tf-amount">
                        <input ref={amountRef} className="inp" inputMode="decimal" placeholder="0,00" autoComplete="off" value={form.amount} onChange={(e) => set("amount", e.target.value)} onBlur={(e) => {
                                const v = completeAmountInput(e.target.value);
                                if (v !== form.amount) set("amount", v);
                            }} {...fieldProps("tr-amount", errors["tr-amount"])} />
                        <span className="cur">€</span>
                    </div>
                </Field>
            )}
            {can && !can.remittance ? (
                <Locked label="Verwendungszweck" value={remittance || "ohne"} />
            ) : (
                <Field id="tr-purpose" label="Verwendungszweck" error={errors["tr-purpose"]} hint={remLeft < 30 ? `Noch ${Math.max(remLeft, 0)} Zeichen` : undefined}>
                    <RemittanceLines lines={form.remittance} error={errors["tr-purpose"]} hasHint={remLeft < 30} onChange={(v) => set("remittance", v)} />
                </Field>
            )}
            {(account?.pinRequired || executionChoicesOf(account).length > 1 || change) && (
                <div className="exec">
                    {!change && executionChoicesOf(account).length > 1 && (
                        <div className="field">
                            <span className="flabel" id="tr-exec-label">
                                Ausführung
                            </span>
                            <div className="seg tf-exec" role="group" aria-labelledby="tr-exec-label" aria-describedby="tr-exec-hint" id="tr-exec">
                                {executionChoicesOf(account).map((x) => (
                                    <button
                                        key={x}
                                        type="button"
                                        aria-pressed={choiceOf(form) === x}
                                        onClick={() => setForm((f) => ({ ...f, execution: x === "instant" ? "now" : x, instant: x === "instant" }))}
                                    >
                                        {EXECUTION_LABEL[x]}
                                    </button>
                                ))}
                            </div>
                            <p className="hint" id="tr-exec-hint">
                                {EXECUTION_TEXT[choiceOf(form)]}
                            </p>
                        </div>
                    )}
                    {form.execution !== "now" && account?.orderRules && (
                        <ExecutionFields
                            form={form}
                            setForm={setForm}
                            errors={errors}
                            onClear={(...ids) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))))}
                            account={account}
                            change={change}
                            can={can}
                        />
                    )}
                    {account?.pinRequired && (
                        <Field id="tr-pin" label="PIN" error={errors["tr-pin"]} hint={`Die PIN ist nicht gespeichert und gilt nur für ${form.execution === "now" ? "diese Überweisung" : "diesen Auftrag"}.`}>
                            <input className="inp" type="password" autoComplete="off" value={form.pin} onChange={(e) => set("pin", e.target.value)} {...fieldProps("tr-pin", errors["tr-pin"], true)} />
                        </Field>
                    )}
                </div>
            )}
            <ModalFooter>
                <Button className="btn-ghost" onClick={onCancel}>
                    Abbrechen
                </Button>
                <Button className="btn-primary" type="submit">
                    Weiter zur Prüfung
                </Button>
            </ModalFooter>
        </form>
    );
}

/** Deleting an order: what goes, and the confirmation; the bank then asks for the approval. */
export function DeleteReview({ order, account, onSent, onCancel }: { order: OrderRef; account?: TransferAccount; onSent: (id: number) => void; onCancel: () => void }) {
    const [pin, setPin] = useState("");
    const [error, setError] = useState<string>();
    const { send, sending } = useSend(onSent);
    const accountName = useAccounts().data?.find((a) => a.id === account?.id)?.name ?? account?.name ?? "";
    const p = order.previous;
    const what = order.kind === "standing" ? "Dauerauftrag" : "Terminüberweisung";
    // The bank needs a few days ahead; a run that close may still go out
    const soon = order.nextDate !== null && order.nextDate <= addDaysIso(todayIso(), 3);
    const remove = () => {
        if (account?.pinRequired && !pin) {
            setError("Bitte die PIN eingeben.");
            return;
        }
        void send((requestId) => call(routes.deleteOrder, { params: { kind: order.kind, id: order.orderId }, body: { requestId, ...(account?.pinRequired ? { pin } : {}) } }), "dem Löschen");
    };
    return (
        <section className="panel tf-main" aria-label={`${what} löschen`}>
            <TransferSteps at={1} />
            <div>
                <span className="label">{what} löschen</span>
                <h2 className="tf-payee">{p.payeeName}</h2>
            </div>
            <div className="r-amount review-amount amt">{fmt(p.amount)}</div>
            <dl className="d-list">
                <Row k="IBAN" v={<span className="mono iban">{groupIban(p.payeeIban)}</span>} />
                <Row k="Von Konto" v={accountName} />
                <Row k="Verwendungszweck" v={p.remittance || <span className="faint">ohne</span>} />
                <Row k="Ausführung" v={executionText({ execution: order.kind === "standing" ? "standing" : "date", instant: false, executionDate: p.executionDate, recurrence: p.recurrence })} />
            </dl>
            {soon && (
                <div className="note warn">
                    <Ic icon={AlertTriangle} size={16} />
                    <span>Die nächste Ausführung am {dateText(order.nextDate!)} steht kurz bevor. Die Bank führt sie womöglich noch aus.</span>
                </div>
            )}
            <p className="muted small">Die Bank führt den {what === "Dauerauftrag" ? "Dauerauftrag" : "Auftrag"} danach nicht mehr aus. Rückgängig machen lässt sich das nicht; neu anlegen geht jederzeit.</p>
            {account?.pinRequired && (
                <Field id="tr-pin" label="PIN" error={error} hint="Die PIN ist nicht gespeichert und gilt nur für diesen Auftrag.">
                    <input className="inp" type="password" autoComplete="off" value={pin} onChange={(e) => (setPin(e.target.value), setError(undefined))} {...fieldProps("tr-pin", error, true)} />
                </Field>
            )}
            <ModalFooter>
                <Button className="btn-ghost" onClick={onCancel} disabled={sending}>
                    Abbrechen
                </Button>
                <Button className="btn-danger" icon={Trash2} busy={sending} onClick={remove} autoFocus>
                    Bei der Bank löschen
                </Button>
            </ModalFooter>
        </section>
    );
}
