import { Repeat } from "lucide-react";
import { orderDateRange, todayIso, type StandingOrderChangeable } from "@mbm/shared";
import { fieldProps, type FieldErrors } from "../../lib/fields";
import { dateText } from "../../lib/format";
import { dateWithBankingDay, dayOptions, earliestFirstRun, EXEC_FIELD, nextRuns, recurrenceOfForm, rhythmOptions, type TransferForm } from "../../lib/transfer";
import type { TransferAccount } from "../../lib/transferForm";
import type { OrderRef } from "../../lib/ui";
import { Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { Select } from "../../components/Select";

/**
 * The date of a scheduled transfer, or the rhythm of a standing order: only what the bank allows
 * for the account, with the first run after its lead time and a preview of the next runs.
 */
export function ExecutionFields({
    form,
    setForm,
    errors,
    onClear,
    account,
    change,
    can,
}: {
    form: TransferForm;
    setForm: React.Dispatch<React.SetStateAction<TransferForm>>;
    errors: FieldErrors;
    onClear: (...ids: string[]) => void;
    account: TransferAccount;
    change?: OrderRef;
    can: StandingOrderChangeable | null;
}) {
    const rules = account.orderRules;
    const today = todayIso();
    const clear = onClear;
    if (form.execution === "date") {
        const r = change ? rules?.scheduledChange : rules?.scheduled;
        const range = r ? orderDateRange(r, today) : null;
        const err = errors[EXEC_FIELD.date];
        return (
            <Field id={EXEC_FIELD.date} label="Ausführen am" error={err} hint={form.date && !err ? dateWithBankingDay(form.date) : range ? `Frühestens ${dateText(range.earliest)}, höchstens bis ${dateText(range.latest)}` : undefined}>
                <input
                    className="inp tf-date"
                    type="date"
                    min={range?.earliest}
                    max={range?.latest}
                    value={form.date}
                    onChange={(e) => {
                        clear(EXEC_FIELD.date);
                        setForm((f) => ({ ...f, date: e.target.value }));
                    }}
                    {...fieldProps(EXEC_FIELD.date, err, !!form.date)}
                />
            </Field>
        );
    }
    const r = change ? rules?.standingChange : rules?.standing;
    const fixedUnit = !!can && !can.unit;
    // A change keeps the order's own rhythm and day on offer, even where the bank no longer lists them
    const rhythms = rhythmOptions(r, change ? { unit: form.unit, every: form.every } : undefined).filter((o) => !fixedUnit || o.unit === form.unit);
    const days = dayOptions(form.unit, r, change ? form.executionDay : undefined);
    const range = r ? orderDateRange(r, today) : null;
    // A new order's first run follows the rhythm; a change keeps the first date unless asked to
    const setRhythm = (unit: "month" | "week", every: number, executionDay: number) =>
        setForm((f) => {
            const next = { ...f, unit, every, executionDay };
            if (!change && r) {
                const earliest = earliestFirstRun(r, { unit, executionDay });
                next.firstDate = earliest;
            }
            return next;
        });
    const runs = nextRuns(recurrenceOfForm(form));
    const first = errors[EXEC_FIELD.first];
    const last = errors[EXEC_FIELD.last];
    return (
        <>
            <div className="exec-grid">
                <Field id={EXEC_FIELD.rhythm} label="Turnus" error={errors[EXEC_FIELD.rhythm]}>
                    <Select
                        value={`${form.unit}:${form.every}`}
                        options={rhythms.map((o) => ({ value: `${o.unit}:${o.every}`, label: o.label }))}
                        disabled={!!can && !can.every}
                        onChange={(v) => {
                            const [unit, every] = v.split(":") as ["month" | "week", string];
                            clear(EXEC_FIELD.rhythm, EXEC_FIELD.first);
                            const day = unit === form.unit ? form.executionDay : (dayOptions(unit, r)[0]?.value ?? 1);
                            setRhythm(unit, Number(every), day);
                        }}
                        {...fieldProps(EXEC_FIELD.rhythm, errors[EXEC_FIELD.rhythm])}
                    />
                </Field>
                <Field id="tr-day" label="Ausführungstag">
                    <Select
                        id="tr-day"
                        value={String(form.executionDay)}
                        options={days.map((d) => ({ value: String(d.value), label: d.label }))}
                        disabled={!!can && !can.executionDay}
                        onChange={(v) => {
                            clear(EXEC_FIELD.rhythm, EXEC_FIELD.first);
                            setRhythm(form.unit, form.every, Number(v));
                        }}
                    />
                </Field>
                <Field id={EXEC_FIELD.first} label="Erste Ausführung" error={first}>
                    <input
                        className="inp"
                        type="date"
                        min={change ? undefined : range?.earliest}
                        max={range?.latest}
                        value={form.firstDate}
                        disabled={!!can && !can.firstDate}
                        onChange={(e) => {
                            clear(EXEC_FIELD.first);
                            setForm((f) => ({ ...f, firstDate: e.target.value }));
                        }}
                        {...fieldProps(EXEC_FIELD.first, first)}
                    />
                </Field>
                <Field id={EXEC_FIELD.last} label="Letzte Ausführung (optional)" error={last} hint={!last && !form.lastDate ? "Leer: unbefristet" : undefined}>
                    <input
                        className="inp"
                        type="date"
                        min={form.firstDate || range?.earliest}
                        value={form.lastDate}
                        disabled={!!can && !can.lastDate}
                        onChange={(e) => {
                            clear(EXEC_FIELD.last);
                            setForm((f) => ({ ...f, lastDate: e.target.value }));
                        }}
                        {...fieldProps(EXEC_FIELD.last, last, !last && !form.lastDate)}
                    />
                </Field>
            </div>
            {runs.length > 0 && (
                <p className="muted small tf-runs">
                    <Ic icon={Repeat} size={13} /> Nächste Termine: {runs.map(dateText).join(", ")}
                </p>
            )}
        </>
    );
}
