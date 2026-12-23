import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Send, ShieldCheck, Trash2 } from "lucide-react";
import { completeAmountInput, cleanIban, groupIban, needsBic, parseAmount, remittanceText, routes, SEPA_NAME_MAX, addDaysIso, todayIso, type Account } from "@mbm/shared";
import { call } from "../../lib/api";
import { fieldProps, focusFirstError, hasErrors, type FieldErrors } from "../../lib/fields";
import { dateText, fmt } from "../../lib/format";
import { useAccounts, useGroups, useTransferPayees } from "../../lib/queries";
import { accountsInTreeOrder } from "../../lib/tree";
import { bicToSend, checkTransfer, choiceOf, EXEC_FIELD, EXECUTION_LABEL, executionChoicesOf, executionOf, executionText, kindLabel, recurrenceOfForm, remittanceLeft, type TransferForm } from "../../lib/transfer";
import { changeableOf, changedFields, defaultRhythm, executionFor, FIELD_ID, formOf, rebookTo, TO_ANYONE, toAccountOptions, transferToAnyone, type PayeePick, type TransferAccount } from "../../lib/transferForm";
import { ui, type OrderRef, type TransferDraft } from "../../lib/ui";
import { Button, ModalFooter } from "../../components/common";
import { Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { useSend } from "./useSend";
import { Row, TransferSteps } from "./parts";
import { BankName, FromAccount, IbanField, Locked, PayeeField, ToAccount } from "./fields";
import { ExecutionFields } from "./ExecutionFields";
import { RemittanceLines } from "./RemittanceLines";

type ComposerProps = { draft: TransferDraft | null; accounts: TransferAccount[]; onSent: (id: number) => void; onCancel: () => void };

/**
 * A new transfer or order, or the change of one: entering it, then checking it before it goes to
 * the bank, with when it is executed (and the PIN) chosen at the check. A new one goes to anyone (a
 * transfer) or to another own bank account (a rebooking, its IBAN the payee). A draft marked for
 * review that passes the checks starts at the check.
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
    const all = useAccounts().data ?? [];
    const groups = useGroups().data ?? [];
    const payees = useTransferPayees().data?.payees;
    const accountName = all.find((a) => String(a.id) === form.accountId)?.name ?? "";
    // A change keeps its payee; a new one may go to another own bank account, as the sidebar lists them
    const targets = change ? [] : toAccountOptions(accountsInTreeOrder(groups, all), form.accountId);
    const toAccount = form.kind === "rebook" ? all.find((a) => String(a.id) === form.toAccountId) : undefined;

    // The form checks what was entered; the check step its execution and PIN
    const review = (e: React.FormEvent) => {
        e.preventDefault();
        const next = entryErrors(check(form));
        setErrors(next);
        if (focusFirstError(next)) return;
        setForm((f) => ({ ...f, payeeIban: groupIban(f.payeeIban), payeeName: f.payeeName.trim(), payeeBic: f.payeeBic.trim().toUpperCase(), remittance: f.remittance.map((l) => l.trim()) }));
        setStep("review");
    };

    const send = () => {
        const all = check(form);
        if (hasErrors(entryErrors(all))) {
            setErrors(entryErrors(all));
            setStep("edit");
            return;
        }
        setErrors(all);
        if (focusFirstError(all)) return;
        if (change && changedFields(form, change.previous).length === 0) {
            ui.toast("Es ist nichts geändert.", "info");
            return;
        }
        const fields = { payeeName: form.payeeName.trim(), payeeIban: cleanIban(form.payeeIban), payeeBic: bicToSend(form), amount: parseAmount(form.amount)!, remittance: remittanceText(form.remittance, form.storedRemittance), ...(account?.pinRequired ? { pin: form.pin } : {}) };
        if (change) {
            const execution = executionOf(form);
            if (execution.kind === "now") return;
            return sendWith((requestId) => call(routes.changeOrder, { params: { kind: change.kind, id: change.orderId }, body: { requestId, ...fields, execution } }), "der Änderung");
        }
        return sendWith((requestId) => call(routes.createTransfer, { body: { requestId, accountId: Number(form.accountId), ...fields, instant: form.instant, execution: executionOf(form) } }), form.execution === "now" ? "der Überweisung" : "dem Auftrag");
    };

    if (step === "review") {
        return (
            <ReviewStep
                form={form}
                setForm={setForm}
                errors={errors}
                setErrors={setErrors}
                account={account}
                accountName={accountName}
                toAccount={toAccount}
                change={change}
                sending={sending}
                onBack={() => setStep("edit")}
                onSend={() => void send()}
            />
        );
    }
    return (
        <EditStep
            form={form}
            setForm={setForm}
            errors={errors}
            setErrors={setErrors}
            accounts={accounts}
            account={account}
            accountName={accountName}
            targets={targets}
            payees={payees}
            change={change}
            onSubmit={review}
            onCancel={onCancel}
        />
    );
}

/** The check before sending: what goes to the bank, and for a change what it touches. */
function ReviewStep({
    form,
    setForm,
    errors,
    setErrors,
    account,
    accountName,
    toAccount,
    change,
    sending,
    onBack,
    onSend,
}: {
    form: TransferForm;
    setForm: React.Dispatch<React.SetStateAction<TransferForm>>;
    errors: FieldErrors;
    setErrors: React.Dispatch<React.SetStateAction<FieldErrors>>;
    account: TransferAccount | undefined;
    accountName: string;
    /** A rebooking: the account it goes to. */
    toAccount: Account | undefined;
    change: OrderRef | undefined;
    sending: boolean;
    onBack: () => void;
    onSend: () => void;
}) {
    const remittance = remittanceText(form.remittance, form.storedRemittance);
    const bic = bicToSend(form);
    const rebook = form.kind === "rebook";
    const what = change
        ? kindLabel({ execution: form.execution, action: "change", instant: false })
        : rebook && form.execution === "now" && !form.instant
          ? "Umbuchung"
          : kindLabel({ execution: form.execution, action: "create", instant: form.instant });
    const withExecution = hasExecutionBox(account, change);
    return (
        <section className="panel tf-main" aria-label={rebook ? "Umbuchung prüfen" : "Überweisung prüfen"}>
            <TransferSteps at={1} />
            <div>
                <span className="label">{what} an</span>
                <h2 className="tf-payee">{rebook ? (toAccount?.name ?? form.payeeName) : form.payeeName}</h2>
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
                {rebook && <Row k="Empfänger" v={form.payeeName} />}
                <Row k="IBAN" v={<span className="mono iban">{groupIban(form.payeeIban)}</span>} />
                {bic && <Row k="BIC" v={<span className="mono">{bic}</span>} />}
                <Row k="Bank" v={<BankName iban={form.payeeIban} />} />
                <Row k="Von Konto" v={account?.name ?? accountName} />
                <Row k="Verwendungszweck" v={remittance || <span className="faint">ohne</span>} />
                {!withExecution && <Row k="Ausführung" v={executionText({ execution: form.execution, instant: form.instant, executionDate: form.date || null, recurrence: form.execution === "standing" ? recurrenceOfForm(form) : null })} />}
            </dl>
            {withExecution && <ExecutionBox form={form} setForm={setForm} errors={errors} setErrors={setErrors} account={account} change={change} onEnter={onSend} />}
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
                <Button icon={Send} className="btn-primary" busy={sending} onClick={onSend} autoFocus={!account?.pinRequired}>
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
    targets,
    payees,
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
    /** The own bank accounts a new transfer can go to as a rebooking. */
    targets: Account[];
    payees: readonly { name: string; iban: string }[] | undefined;
    change: OrderRef | undefined;
    onSubmit: (e: React.FormEvent) => void;
    onCancel: () => void;
}) {
    const can = changeableOf(change, account);
    const amountRef = useRef<HTMLInputElement>(null);
    const remittance = remittanceText(form.remittance, form.storedRemittance);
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
            // A rebooking cannot go to the account it comes from: it becomes a transfer to anyone
            const to = f.kind === "rebook" && f.toAccountId === String(a.id) ? transferToAnyone(f) : f;
            return { ...to, ...rhythm, accountId: String(a.id), execution, instant: execution === "now" && a.instant && (f.instant || !a.transfer), pin: "" };
        });
    const pickTarget = (a: Account) => {
        setForm((f) => rebookTo(f, a, payees));
        setErrors((e) => ({ ...e, "tr-to": undefined, "tr-name": undefined, "tr-iban": undefined, "tr-bic": undefined }));
        requestAnimationFrame(() => amountRef.current?.focus());
    };
    const pickAnyone = () => {
        setForm(transferToAnyone);
        setErrors((e) => ({ ...e, "tr-to": undefined, "tr-name": undefined }));
    };
    const rebook = form.kind === "rebook";
    const nameLeft = SEPA_NAME_MAX - form.payeeName.length;
    return (
        <form className="panel tf-main tf-edit" aria-label={change ? "Auftrag ändern" : rebook ? "Umbuchung erfassen" : "Überweisung erfassen"} onSubmit={onSubmit} noValidate>
            <TransferSteps at={0} />
            {change ? (
                <div className="tf-change-head">
                    <span className="label">{kindLabel({ execution: form.execution, action: "change", instant: false })}</span>
                    <b>von {account?.name ?? accountName}</b>
                </div>
            ) : (
                <FromAccount accounts={accounts} value={form.accountId} error={errors["tr-acc"]} onPick={pickAccount} />
            )}
            {targets.length > 0 && <ToAccount options={targets} value={rebook ? form.toAccountId : TO_ANYONE} error={errors["tr-to"]} onAnyone={pickAnyone} onPick={pickTarget} />}
            {rebook ? (
                <>
                    <Field id="tr-name" label="Empfänger" error={errors["tr-name"]} hint={nameLeft < 15 ? `Noch ${nameLeft} Zeichen` : undefined}>
                        <input className="inp" placeholder="Kontoinhaber" autoComplete="off" maxLength={SEPA_NAME_MAX} value={form.payeeName} onChange={(e) => set("payeeName", e.target.value)} {...fieldProps("tr-name", errors["tr-name"])} />
                    </Field>
                </>
            ) : (
                <>
                    {can && !can.payeeName ? (
                        <Locked label="Empfänger" value={form.payeeName} />
                    ) : (
                        <PayeeField name={form.payeeName} error={errors["tr-name"]} onName={(v) => set("payeeName", v)} onPick={takePayee} />
                    )}
                    {can && !can.payeeAccount ? <Locked label="IBAN" value={groupIban(form.payeeIban)} mono /> : <IbanField value={form.payeeIban} error={errors["tr-iban"]} onChange={(v) => set("payeeIban", v)} />}
                </>
            )}
            {!rebook && needsBic(cleanIban(form.payeeIban)) && (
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

/** The fields of the execution and the PIN, all chosen at the check. */
const EXECUTION_IDS = new Set<string>(["tr-exec", "tr-pin", ...Object.values(EXEC_FIELD)]);

/** The errors of what the form enters: all but those of the execution and the PIN. */
const entryErrors = (errors: FieldErrors): FieldErrors => Object.fromEntries(Object.entries(errors).filter(([k]) => !EXECUTION_IDS.has(k)));

/** The check shows the execution as fields when there is something to choose or the PIN to enter. */
const hasExecutionBox = (account: TransferAccount | undefined, change: OrderRef | undefined): boolean => !!account?.pinRequired || executionChoicesOf(account).length > 1 || !!change;

/** When the bank executes it (now, on a date, regularly) and the PIN, at the check before sending. */
function ExecutionBox({
    form,
    setForm,
    errors,
    setErrors,
    account,
    change,
    onEnter,
}: {
    form: TransferForm;
    setForm: React.Dispatch<React.SetStateAction<TransferForm>>;
    errors: FieldErrors;
    setErrors: React.Dispatch<React.SetStateAction<FieldErrors>>;
    account: TransferAccount | undefined;
    change: OrderRef | undefined;
    onEnter: () => void;
}) {
    const can = changeableOf(change, account);
    const choices = executionChoicesOf(account);
    const clear = (...ids: string[]) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))));
    return (
        <div className="exec">
            {!change && choices.length > 1 && (
                <div className="field">
                    <span className="flabel" id="tr-exec-label">
                        Ausführung
                    </span>
                    <div className="seg tf-exec" role="group" aria-labelledby="tr-exec-label" id="tr-exec">
                        {choices.map((x) => (
                            <button key={x} type="button" aria-pressed={choiceOf(form) === x} onClick={() => setForm((f) => ({ ...f, execution: x === "instant" ? "now" : x, instant: x === "instant" }))}>
                                {EXECUTION_LABEL[x]}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {form.execution !== "now" && account?.orderRules && <ExecutionFields form={form} setForm={setForm} errors={errors} onClear={clear} account={account} change={change} can={can} />}
            {account?.pinRequired && (
                <Field id="tr-pin" label="PIN" error={errors["tr-pin"]} hint={`Die PIN ist nicht gespeichert und gilt nur für ${form.execution === "now" ? "diese Überweisung" : "diesen Auftrag"}.`}>
                    <input
                        className="inp"
                        type="password"
                        autoComplete="off"
                        autoFocus
                        value={form.pin}
                        onChange={(e) => {
                            setForm((f) => ({ ...f, pin: e.target.value }));
                            clear("tr-pin");
                        }}
                        onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            onEnter();
                        }}
                        {...fieldProps("tr-pin", errors["tr-pin"], true)}
                    />
                </Field>
            )}
        </div>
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
