import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, Plus, Wallet, X } from "lucide-react";
import { completeAmountInput, INFO_LIMITS, routes } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useAction, useCategoryIndex, useGroups } from "../lib/queries";
import { categoryPath } from "../lib/tree";
import {
    dateLabelSuggestions,
    dateRowsOf,
    datesFromRows,
    infoFromRows,
    labelSuggestions,
    moveRow,
    newDateRow,
    newRow,
    rowsOf,
    type AnyInfo,
    type DateRow,
    type DateRowError,
    type InfoRow,
    type InfoTarget,
} from "../lib/info";
import { hintId } from "../lib/fields";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../components/common";
import { Field } from "../components/form";
import { Ic } from "../components/icons";
import { Tip } from "../components/Tip";

const KIND_NAMES: Record<InfoTarget, string> = { account: "Konto", group: "Kontogruppe", category: "Kategorie" };

/** Edits the label/value pairs, the note and (not for categories) the dates of an account, a group or a category. */
export function InfoDialog({ target, id }: { target: InfoTarget; id: number }) {
    const accounts = useAccounts().data;
    const groups = useGroups().data;
    const { index, isSuccess: categoriesLoaded } = useCategoryIndex();
    const node =
        target === "account" ? accounts?.find((a) => a.id === id) : target === "group" ? groups?.find((g) => g.id === id) : index.byId.get(id);
    // Gone for sure once the list of its kind has loaded without it
    const loaded = target === "account" ? !!accounts : target === "group" ? !!groups : categoriesLoaded;
    useCloseDialogWhenGone(loaded && !node, GONE[target]);
    if (!node) return null;
    const name = target === "category" ? categoryPath(index, id) : node.name;
    // Accounts and groups share their labels; categories have their own
    const others: AnyInfo[] =
        target === "category"
            ? [...index.byId.values()].filter((c) => c.id !== id).map((c) => c.info)
            : [...(accounts ?? []).filter((a) => target !== "account" || a.id !== id), ...(groups ?? []).filter((g) => target !== "group" || g.id !== id)].map((n) => n.info);
    return <InfoForm key={`${target}:${id}`} target={target} id={id} name={name} info={node.info} others={others} />;
}

function InfoForm({ target, id, name, info, others }: { target: InfoTarget; id: number; name: string; info: AnyInfo; others: AnyInfo[] }) {
    const action = useAction();
    const [rows, setRows] = useState<InfoRow[]>(() => (info.attributes.length ? rowsOf(info) : [newRow()]));
    const [notes, setNotes] = useState(info.notes);
    // Categories have no dates
    const withDates = target !== "category";
    const [dateRows, setDateRows] = useState<DateRow[]>(() => dateRowsOf(info.dates ?? []));
    const [dateErrors, setDateErrors] = useState<Record<number, DateRowError>>({});
    const [errors, setErrors] = useState<Record<number, string>>({});
    const [fresh, setFresh] = useState<number | null>(null);
    const dragFrom = useRef<number | null>(null);
    const suggestions = labelSuggestions(others, rows.map((r) => r.key));

    const change = (rowId: number, patch: Partial<InfoRow>) => {
        setRows((rs) => rs.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
        if (errors[rowId]) setErrors(({ [rowId]: _, ...rest }) => rest);
    };
    const add = () => {
        const r = newRow();
        setRows((rs) => [...rs, r]);
        setFresh(r.id);
    };
    const remove = (rowId: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== rowId) : [newRow()]));
    const move = (from: number, to: number) => setRows((rs) => moveRow(rs, from, to));

    const changeDate = (rowId: number, patch: Partial<DateRow>) => {
        setDateRows((rs) => rs.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
        if (dateErrors[rowId]) setDateErrors(({ [rowId]: _, ...rest }) => rest);
    };
    const addDate = () => {
        const r = newDateRow();
        setDateRows((rs) => [...rs, r]);
        setFresh(r.id);
    };
    const removeDate = (rowId: number) => setDateRows((rs) => rs.filter((r) => r.id !== rowId));

    const submit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const result = infoFromRows(rows, notes);
        const dated = datesFromRows(withDates ? dateRows : []);
        setErrors(result.errors);
        setDateErrors(dated.errors);
        const bad = rows.find((r) => result.errors[r.id]);
        if (bad) {
            setTimeout(() => document.getElementById(`info-key-${bad.id}`)?.focus(), 0);
            return;
        }
        const badDate = dateRows.find((r) => dated.errors[r.id]);
        if (badDate) {
            setTimeout(() => document.getElementById(`info-d${dated.errors[badDate.id]!.field}-${badDate.id}`)?.focus(), 0);
            return;
        }
        const body = { info: withDates ? { ...result.info, dates: dated.dates } : result.info };
        const r = await action.run<unknown>(
            () =>
                target === "account"
                    ? call(routes.updateAccount, { params: { id }, body })
                    : target === "group"
                      ? call(routes.updateGroup, { params: { id }, body })
                      : call(routes.updateCategory, { params: { id }, body }),
            { topics: [target === "account" ? "accounts" : target === "group" ? "groups" : "categories"], ok: "Infos gespeichert" },
        );
        if (r) ui.close();
    };

    const full = rows.length >= INFO_LIMITS.attributes;
    const datesFull = dateRows.length >= INFO_LIMITS.dates;
    const dateSuggestions = withDates ? dateLabelSuggestions([info, ...others]) : [];
    return (
        <Modal title={`Infos zu „${name}“`} onClose={() => ui.close()}>
            <form
                className="info-form"
                onSubmit={submit}
                noValidate
                onKeyDown={(e) => {
                    // ⌘/Ctrl + Enter saves, also from the note
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit(e);
                }}
            >
                <p className="label">{KIND_NAMES[target]}</p>
                <div className="field">
                    <span className="flabel" id="info-attrs">Merkmale</span>
                    <div className="info-edit" role="list" aria-labelledby="info-attrs">
                        {rows.map((r, i) => (
                            <div
                                key={r.id}
                                className="info-erow"
                                role="listitem"
                                onDragOver={(e) => {
                                    if (dragFrom.current === null) return;
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = "move";
                                }}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    if (dragFrom.current !== null) move(dragFrom.current, i);
                                    dragFrom.current = null;
                                }}
                            >
                                <span
                                    className="info-grip"
                                    draggable
                                    title="Ziehen zum Verschieben"
                                    aria-hidden="true"
                                    onDragStart={(e) => {
                                        dragFrom.current = i;
                                        e.dataTransfer.effectAllowed = "move";
                                        e.dataTransfer.setData("text/plain", "");
                                    }}
                                    onDragEnd={() => (dragFrom.current = null)}
                                >
                                    <Ic icon={GripVertical} size={14} />
                                </span>
                                <input
                                    id={`info-key-${r.id}`}
                                    className="inp inp-sm"
                                    placeholder="Bezeichnung"
                                    aria-label={`Bezeichnung ${i + 1}`}
                                    aria-invalid={errors[r.id] ? true : undefined}
                                    aria-describedby={errors[r.id] ? `info-err-${r.id}` : undefined}
                                    list="info-labels"
                                    maxLength={INFO_LIMITS.key}
                                    autoComplete="off"
                                    autoFocus={r.id === fresh}
                                    value={r.key}
                                    onChange={(e) => change(r.id, { key: e.target.value })}
                                />
                                <input
                                    className="inp inp-sm"
                                    placeholder="Wert"
                                    aria-label={`Wert ${i + 1}`}
                                    maxLength={INFO_LIMITS.value}
                                    autoComplete="off"
                                    value={r.value}
                                    onChange={(e) => change(r.id, { value: e.target.value })}
                                />
                                <span className="info-ebtns">
                                    <Tip label="Nach oben">
                                        <button type="button" className="mini" aria-label="Nach oben" disabled={i === 0} onClick={() => move(i, i - 1)}>
                                            <Ic icon={ArrowUp} size={14} />
                                        </button>
                                    </Tip>
                                    <Tip label="Nach unten">
                                        <button type="button" className="mini" aria-label="Nach unten" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>
                                            <Ic icon={ArrowDown} size={14} />
                                        </button>
                                    </Tip>
                                    <Tip label="Merkmal entfernen">
                                        <button type="button" className="mini" aria-label="Merkmal entfernen" onClick={() => remove(r.id)}>
                                            <Ic icon={X} size={14} />
                                        </button>
                                    </Tip>
                                </span>
                                {errors[r.id] && (
                                    <p className="hint bad info-err" id={`info-err-${r.id}`}>
                                        {errors[r.id]}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                    <datalist id="info-labels">
                        {suggestions.map((s) => (
                            <option key={s} value={s} />
                        ))}
                    </datalist>
                    <button type="button" className="link info-add" onClick={add} disabled={full}>
                        <Ic icon={Plus} size={14} />
                        {full ? `Höchstens ${INFO_LIMITS.attributes} Merkmale` : "Merkmal hinzufügen"}
                    </button>
                </div>
                {withDates && (
                    <div className="field">
                        <span className="flabel" id="info-dates">Termine</span>
                        {dateRows.length > 0 && (
                            <div className="info-edit" role="list" aria-labelledby="info-dates">
                                {dateRows.map((r, i) => (
                                    <DateRowEdit
                                        key={r.id}
                                        row={r}
                                        n={i + 1}
                                        error={dateErrors[r.id]}
                                        fresh={r.id === fresh}
                                        onChange={(patch) => changeDate(r.id, patch)}
                                        onRemove={() => removeDate(r.id)}
                                    />
                                ))}
                            </div>
                        )}
                        <datalist id="info-date-labels">
                            {dateSuggestions.map((s) => (
                                <option key={s} value={s} />
                            ))}
                        </datalist>
                        <button type="button" className="link info-add" onClick={addDate} disabled={datesFull}>
                            <Ic icon={Plus} size={14} />
                            {datesFull ? `Höchstens ${INFO_LIMITS.dates} Termine` : "Termin hinzufügen"}
                        </button>
                    </div>
                )}
                <Field id="info-notes" label="Notiz" hint={`${notes.length.toLocaleString("de-DE")} von ${INFO_LIMITS.notes.toLocaleString("de-DE")} Zeichen`}>
                    <textarea
                        id="info-notes"
                        className="inp info-notes"
                        aria-describedby={hintId("info-notes")}
                        rows={6}
                        maxLength={INFO_LIMITS.notes}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </Field>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>
                        Abbrechen
                    </button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Check}>
                        Speichern
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

/** One date in the dialog: label, day, optional amount or the current balance in its place. */
function DateRowEdit({
    row: r,
    n,
    error,
    fresh,
    onChange,
    onRemove,
}: {
    row: DateRow;
    n: number;
    error: DateRowError | undefined;
    fresh: boolean;
    onChange: (patch: Partial<DateRow>) => void;
    onRemove: () => void;
}) {
    const bad = (field: DateRowError["field"]) => (error?.field === field ? { "aria-invalid": true as const, "aria-describedby": `info-derr-${r.id}` } : {});
    return (
        <div className="info-drow" role="listitem">
            <input
                id={`info-dkey-${r.id}`}
                className="inp inp-sm"
                placeholder="Bezeichnung"
                aria-label={`Bezeichnung von Termin ${n}`}
                list="info-date-labels"
                maxLength={INFO_LIMITS.key}
                autoComplete="off"
                autoFocus={fresh}
                value={r.key}
                onChange={(e) => onChange({ key: e.target.value })}
                {...bad("key")}
            />
            <input
                id={`info-ddate-${r.id}`}
                className="inp inp-sm"
                type="date"
                aria-label={`Datum von Termin ${n}`}
                value={r.date}
                onChange={(e) => onChange({ date: e.target.value })}
                {...bad("date")}
            />
            <input
                id={`info-damount-${r.id}`}
                className="inp inp-sm info-damount"
                inputMode="decimal"
                placeholder={r.balance ? "Saldo" : "Betrag"}
                aria-label={r.balance ? `Betrag von Termin ${n}: aktueller Saldo` : `Betrag von Termin ${n}, optional`}
                autoComplete="off"
                disabled={r.balance}
                value={r.balance ? "" : r.amount}
                onChange={(e) => onChange({ amount: e.target.value })}
                onBlur={(e) => {
                    const done = completeAmountInput(e.target.value);
                    if (done !== e.target.value) onChange({ amount: done });
                }}
                {...bad("amount")}
            />
            <span className="info-ebtns">
                <Tip label={r.balance ? "Festen Betrag eingeben" : "Aktuellen Saldo zeigen"}>
                    <button
                        type="button"
                        className="mini"
                        aria-label={`Aktuellen Saldo statt Betrag zeigen, Termin ${n}`}
                        aria-pressed={r.balance}
                        onClick={() => onChange(r.balance ? { balance: false } : { balance: true, amount: "" })}
                    >
                        <Ic icon={Wallet} size={14} />
                    </button>
                </Tip>
                <Tip label="Termin entfernen">
                    <button type="button" className="mini" aria-label="Termin entfernen" onClick={onRemove}>
                        <Ic icon={X} size={14} />
                    </button>
                </Tip>
            </span>
            {error && (
                <p className="hint bad info-err" id={`info-derr-${r.id}`}>
                    {error.message}
                </p>
            )}
        </div>
    );
}
