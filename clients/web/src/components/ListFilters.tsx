// Filters below a search field, for the transactions and the history of transfers.

import { useState } from "react";
import { CalendarDays, Check, X } from "lucide-react";
import { addDaysIso, isValidIsoDate, todayIso, TxRange, type TxDateBounds } from "@mbm/shared";
import { withDateRange, withoutDate } from "../lib/dateQuery";
import { fieldProps, focusFirstError, type FieldErrors } from "../lib/fields";
import { dateText } from "../lib/format";
import { RANGE_LABELS } from "../lib/search";
import { Button, Modal, ModalFooter } from "./common";
import { Field } from "./form";
import { Ic } from "./icons";
import { Choice } from "./pickers";
import { Tip } from "./Tip";

const RANGE_CHOICES: { value: TxRange | "custom"; label: string }[] = [
    ...TxRange.options.map((value) => ({ value, label: RANGE_LABELS[value] })),
    { value: "custom", label: "Benutzerdefiniert …" },
];

/**
 * A set filter with × to remove it; unset filters show the picker alone. The picker keeps its place
 * in the tree either way, so an open menu stays open when the first value sets the filter.
 */
export function Removable({ label, onClear, children }: { label: string; onClear?: () => void; children: React.ReactNode }) {
    return (
        <span className={onClear ? "fchip" : "fchip-off"}>
            {children}
            {onClear && (
                <Tip label={`${label} entfernen`}>
                    <button type="button" className="fchip-x" aria-label={`${label} entfernen`} onClick={onClear}>
                        <Ic icon={X} size={13} strokeWidth={2.2} />
                    </button>
                </Tip>
            )}
        </span>
    );
}

/**
 * The period of a list: a preset, or one of own choice, which is a date condition in the search
 * text (`q`), so it replaces the preset and shows in the same menu.
 */
export function RangeFilter({ q, onSearch, range, rangeSet, onRange, dateInSearch, span }: {
    q: string;
    onSearch: (q: string) => void;
    range: TxRange;
    /** Another range than the one the list starts with. */
    rangeSet: boolean;
    /** undefined: back to the one the list starts with. */
    onRange: (range: TxRange | undefined) => void;
    dateInSearch: boolean;
    /** The days the search can match. */
    span?: TxDateBounds;
}) {
    const [customRange, setCustomRange] = useState(false);
    const pick = (v: TxRange | "custom") => {
        if (v === "custom") return setCustomRange(true);
        // A preset replaces a period of own choice
        if (dateInSearch) onSearch(withoutDate(q));
        onRange(v);
    };
    return (
        <>
            <Removable label="Zeitraumfilter" onClear={dateInSearch ? () => onSearch(withoutDate(q)) : rangeSet ? () => onRange(undefined) : undefined}>
                <Choice
                    icon={CalendarDays}
                    label="Zeitraum"
                    options={RANGE_CHOICES}
                    value={dateInSearch ? "custom" : range}
                    display={dateInSearch ? (span?.from && span.to ? `${dateText(span.from)} – ${dateText(span.to)}` : "Zeitraum aus der Suche") : undefined}
                    set={dateInSearch || rangeSet}
                    onPick={pick}
                />
            </Removable>
            {customRange && (
                <CustomRangeDialog
                    initial={span?.from && span.to ? { from: span.from, to: span.to } : undefined}
                    onApply={(from, to) => onSearch(withDateRange(q, from, to))}
                    onClose={() => setCustomRange(false)}
                />
            )}
        </>
    );
}

/** A period of own choice; it becomes a date condition in the search text. */
function CustomRangeDialog({ initial, onApply, onClose }: { initial?: { from: string; to: string }; onApply: (from: string, to: string) => void; onClose: () => void }) {
    const [from, setFrom] = useState(initial?.from ?? addDaysIso(todayIso(), -30));
    const [to, setTo] = useState(initial?.to ?? todayIso());
    const [errors, setErrors] = useState<FieldErrors>({});
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const next: FieldErrors = {
            "cr-from": isValidIsoDate(from) ? undefined : "Bitte ein Datum wählen.",
            "cr-to": !isValidIsoDate(to) ? "Bitte ein Datum wählen." : isValidIsoDate(from) && to < from ? "Das Ende liegt vor dem Anfang." : undefined,
        };
        setErrors(next);
        if (focusFirstError(next)) return;
        onApply(from, to);
        onClose();
    };
    return (
        <Modal title="Zeitraum wählen" onClose={onClose} narrow>
            <form className="form-grid roomy" onSubmit={submit} noValidate>
                <div className="bk-row">
                    <Field id="cr-from" label="Von" error={errors["cr-from"]}>
                        <input className="inp" type="date" autoFocus value={from} onChange={(e) => setFrom(e.target.value)} {...fieldProps("cr-from", errors["cr-from"])} />
                    </Field>
                    <Field id="cr-to" label="Bis" error={errors["cr-to"]}>
                        <input className="inp" type="date" value={to} onChange={(e) => setTo(e.target.value)} {...fieldProps("cr-to", errors["cr-to"])} />
                    </Field>
                </div>
                <p className="hint">Beide Tage zählen mit. Der Zeitraum steht danach als Bedingung im Suchfeld.</p>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" icon={Check}>Übernehmen</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
