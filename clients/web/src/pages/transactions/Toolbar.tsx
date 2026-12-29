// The bar above the transaction list: the search field and the filters of the view.

import { useRef, useState } from "react";
import { ArrowDownUp, CalendarDays, ChartPie, Check, Folder, Pin, Search, Tag, X } from "lucide-react";
import { addDaysIso, isValidIsoDate, todayIso, TxRange, type AccountScope, type TxDateBounds } from "@mbm/shared";
import { dateText } from "../../lib/format";
import { withDateRange, withoutDate } from "../../lib/dateQuery";
import { fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { catList, catParam, RANGE_LABELS, type TxSearch, type TxViewKind } from "../../lib/search";
import { useSuggest } from "../../lib/useSuggest";
import { Button, Kbd, Modal, ModalFooter } from "../../components/common";
import { Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { Choice, Picker, PickerButton } from "../../components/pickers";
import { useCategoryItems } from "../../components/pickItems";
import { ScopePicker } from "../../components/ScopePicker";
import { QueryHelp } from "../../components/QueryHelp";
import { SuggestList } from "../../components/SuggestList";
import { Tip } from "../../components/Tip";

const DIR_OPTIONS: { value: TxSearch["dir"]; label: string }[] = [
    { value: "all", label: "Eingänge und Ausgaben" },
    { value: "in", label: "Eingänge" },
    { value: "out", label: "Ausgaben" },
];

const STATS_OPTIONS: { value: TxSearch["stats"]; label: string }[] = [
    { value: "all", label: "Alle Umsätze" },
    { value: "reportable", label: "Auswertbar" },
    { value: "internal", label: "Intern" },
];

const RANGE_CHOICES: { value: TxRange | "custom"; label: string }[] = [
    ...TxRange.options.map((value) => ({ value, label: RANGE_LABELS[value] })),
    { value: "custom", label: "Benutzerdefiniert …" },
];

/**
 * The search of the list: the text typed (`q`), its suggestions and the help to its syntax.
 * `error`: why the stored search is invalid; the list then shows the last valid one.
 */
export function SearchField({ q, onType, onReplace, error }: { q: string; onType: (q: string) => void; onReplace: (q: string) => void; error: string | null }) {
    const qRef = useRef<HTMLInputElement>(null);
    const hints = useSuggest({ value: q, onChange: onType, inputRef: qRef });
    return (
        <>
            <label className="search">
                <Ic icon={Search} />
                {/* Hover only: on focus the tip would cover the suggestions while typing */}
                <Tip label="Nur in dieser Liste" keys="search" side="bottom" onFocus={(e) => e.preventDefault()}>
                    <input
                        id="q"
                        type="search"
                        placeholder="Gegenseite, Verwendungszweck, IBAN, Betrag oder Kategorie"
                        value={q}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="Umsätze durchsuchen"
                        aria-invalid={error !== null}
                        aria-describedby={error === null ? undefined : "q-error"}
                        ref={qRef}
                        {...hints.inputProps}
                        onChange={(e) => {
                            onType(e.target.value);
                            hints.onInput();
                        }}
                        onKeyDown={(e) => {
                            if (hints.onKeyDown(e)) return;
                            // Esc: the suggestions close first, then the field is cleared, then left
                            if (e.key !== "Escape") return;
                            if (q) onReplace("");
                            else e.currentTarget.blur();
                        }}
                    />
                </Tip>
                {q && (
                    <Tip label="Suche leeren" keys={["Esc"]}>
                        <button
                            type="button"
                            className="search-clear"
                            aria-label="Suche leeren"
                            onClick={() => {
                                onReplace("");
                                qRef.current?.focus();
                            }}
                        >
                            <Ic icon={X} size={15} strokeWidth={2.2} />
                        </button>
                    </Tip>
                )}
                <QueryHelp />
                <Kbd>/</Kbd>
                <SuggestList list={hints.list} />
            </label>
            {error !== null && (
                <p id="q-error" className="hint bad" role="status">
                    {error} – die Liste zeigt das letzte gültige Ergebnis.
                </p>
            )}
        </>
    );
}

/**
 * The filters of the view. In the view of a category the accounts are a filter, in that of an
 * account the categories, in the free list both. A period of own choice is a date condition in the search (`q`), so it replaces the
 * range and shows in the same menu.
 */
export function FilterBar({
    search,
    kind,
    range,
    rangeSet,
    span,
    dateInSearch,
    q,
    pinned,
    setFilters,
    replaceSearch,
    onTogglePin,
}: {
    search: TxSearch;
    kind: TxViewKind;
    range: TxRange;
    rangeSet: boolean;
    span?: TxDateBounds;
    dateInSearch: boolean;
    q: string;
    pinned: boolean;
    setFilters: (patch: Partial<TxSearch>) => void;
    replaceSearch: (q: string) => void;
    onTogglePin: () => void;
}) {
    const [customRange, setCustomRange] = useState(false);
    const pickRange = (v: TxRange | "custom") => {
        if (v === "custom") return setCustomRange(true);
        // A preset replaces a period of own choice
        if (dateInSearch) replaceSearch(withoutDate(q));
        setFilters({ range: v });
    };
    return (
        <>
            <div className="filters" role="group" aria-label="Filter">
                {kind !== "account" && (
                    <Removable label="Kontofilter" onClear={search.scope !== "all" ? () => setFilters({ scope: undefined }) : undefined}>
                        <AccountFilter value={search.scope} onPick={(v) => setFilters({ scope: v === "all" ? undefined : v })} />
                    </Removable>
                )}
                {kind !== "category" && (
                    <Removable label="Kategoriefilter" onClear={search.cat !== "all" ? () => setFilters({ cat: undefined }) : undefined}>
                        <CategoryFilter value={search.cat} onChange={(cat) => setFilters({ cat, ctx: undefined })} />
                    </Removable>
                )}
                <Removable label="Auswertungsfilter" onClear={search.stats !== "all" ? () => setFilters({ stats: undefined }) : undefined}>
                    <Choice
                        icon={ChartPie}
                        label="Auswertung"
                        options={STATS_OPTIONS}
                        value={search.stats}
                        set={search.stats !== "all"}
                        onPick={(v) => setFilters({ stats: v === "all" ? undefined : v })}
                    />
                </Removable>
                <Removable label="Richtungsfilter" onClear={search.dir !== "all" ? () => setFilters({ dir: undefined }) : undefined}>
                    <Choice
                        icon={ArrowDownUp}
                        label="Richtung"
                        options={DIR_OPTIONS}
                        value={search.dir}
                        set={search.dir !== "all"}
                        onPick={(v) => setFilters({ dir: v === "all" ? undefined : v })}
                    />
                </Removable>
                <Removable
                    label="Zeitraumfilter"
                    onClear={dateInSearch ? () => replaceSearch(withoutDate(q)) : rangeSet ? () => setFilters({ range: undefined }) : undefined}
                >
                    <Choice
                        icon={CalendarDays}
                        label="Zeitraum"
                        options={RANGE_CHOICES}
                        value={dateInSearch ? "custom" : range}
                        display={dateInSearch ? (span?.from && span.to ? `${dateText(span.from)} – ${dateText(span.to)}` : "Zeitraum aus der Suche") : undefined}
                        set={dateInSearch || rangeSet}
                        onPick={pickRange}
                    />
                </Removable>
                <Tip label={pinned ? "Angepinnt: Suche und Filter gelten in jeder Ansicht. Klicken zum Lösen" : "Suche und Filter anpinnen: Sie gelten dann in jeder Ansicht"}>
                    <button type="button" className="pin-btn" aria-label="Suche und Filter anpinnen" aria-pressed={pinned} onClick={onTogglePin}>
                        <Ic icon={Pin} size={16} />
                    </button>
                </Tip>
            </div>
            {customRange && (
                <CustomRangeDialog
                    initial={span?.from && span.to ? { from: span.from, to: span.to } : undefined}
                    onApply={(from, to) => replaceSearch(withDateRange(q, from, to))}
                    onClose={() => setCustomRange(false)}
                />
            )}
        </>
    );
}

/** Several accounts and groups at once; the view stays. */
function AccountFilter({ value, onPick }: { value: AccountScope; onPick: (v: AccountScope) => void }) {
    return <ScopePicker value={value} onChange={onPick} icon={<Ic icon={Folder} size={15} />} />;
}

/** Names of the picked categories, or their number when there are more than `max`. */
function catNames(list: string[], nameOf: (v: string) => string, max: number): string {
    return list.length > max ? `${list.length} Kategorien` : list.map(nameOf).join(", ");
}

/** Several categories at once; "Alle Kategorien" clears the choice (the trigger then reads "Kategorie: alle"), any other item toggles. */
function CategoryFilter({ value, onChange }: { value: string; onChange: (cat: string | undefined) => void }) {
    const items = useCategoryItems({ all: true, none: true });
    const list = catList(value);
    const label = list.length ? catNames(list, (v) => items.find((x) => x.value === v)?.label ?? "?", 1) : "Kategorie: alle";
    const toggle = (v: string) => onChange(v === "all" ? undefined : catParam(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]));
    return (
        <Picker
            items={items}
            selected={list.length ? list : ["all"]}
            onPick={toggle}
            placeholder="Kategorie suchen …"
            trigger={
                <PickerButton set={list.length > 0} icon={<Ic icon={Tag} size={15} />}>
                    {label}
                </PickerButton>
            }
        />
    );
}

/** A set filter with × to remove it; unset filters show the picker alone. */
function Removable({ label, onClear, children }: { label: string; onClear?: () => void; children: React.ReactNode }) {
    if (!onClear) return <>{children}</>;
    return (
        <span className="fchip">
            {children}
            <Tip label={`${label} entfernen`}>
                <button type="button" className="fchip-x" aria-label={`${label} entfernen`} onClick={onClear}>
                    <Ic icon={X} size={13} strokeWidth={2.2} />
                </button>
            </Tip>
        </span>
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
