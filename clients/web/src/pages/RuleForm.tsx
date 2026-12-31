import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, FileText, Link2, Plus, Scissors, Tag, UserRound, Wallet, X } from "lucide-react";
import {
    defaultTopic,
    extractPieces,
    parseTemplate,
    parseTxQuery,
    routes,
    RULE_BUILTIN_VALUES,
    RULE_MAX_EDITS,
    RULE_MAX_EXTRACTS,
    ruleIssues,
    type RuleCounterMatch,
    type RuleCreate,
    type RuleCreateMatch,
    type RuleEdit,
    type RuleExtract,
    type RuleLink,
    type RuleLinkSeveral,
    type RuleSourceField,
    type RuleTestResult,
    type TxEditField,
    TEXT_LIMITS,
} from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useCategoryIndex, useGroups, useRules, useRuleTopics } from "../lib/queries";
import { dateText, shortDay, fmtSigned, plural } from "../lib/format";
import { ruleAccountsText, ruleAccountValues, toggleRuleAccounts, type RuleAccounts } from "../lib/ruleAccounts";
import { categoryPath } from "../lib/tree";
import { useSuggest } from "../lib/useSuggest";
import { Button, Hint, Switch } from "../components/common";
import { CatTile, Ic, Tile } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { accountPickItems, useCategoryItems, useScopeItems } from "../components/pickItems";
import { QueryHelp } from "../components/QueryHelp";
import { StoredQueryHint } from "../components/StoredQueryHint";
import { SuggestList } from "../components/SuggestList";
import { MenuButton } from "../components/menu";
import { Tip } from "../components/Tip";
import { Select } from "../components/Select";
import { SKIP_TEXT, TOPIC_MODE_TEXT } from "../lib/ruleTopics";
import { RulePathList } from "../components/RulePathList";

export interface RuleValues {
    name: string;
    accountIds: RuleAccounts;
    query: string;
    categoryId: number | null;
    extracts: RuleExtract[];
    edits: RuleEdit[];
    link: RuleLink | null;
    create: RuleCreate | null;
    topicId?: number;
    /** A new rule only: the rule of its topic it goes in front of; null or missing: after all others. */
    before?: number | null;
}

const SOURCES: { value: RuleSourceField; label: string }[] = [
    { value: "remittance", label: "Verwendungszweck" },
    { value: "party", label: "Gegenseite" },
    { value: "ultimateParty", label: "Händler" },
    { value: "counterpartyName", label: "Kontoinhaber" },
    { value: "bookingText", label: "Umsatzart" },
    { value: "reference", label: "Referenz" },
    { value: "mandateId", label: "Mandat" },
    { value: "creditorId", label: "Gläubiger-ID" },
];

/** The kinds of action after "Dann", in the order the form lists them and the rule applies them. */
const EXTRACT_KIND = { label: "Ausschnitte bilden", icon: Scissors };
const EDIT_KINDS: Record<TxEditField, { label: string; icon: typeof Tag }> = {
    counterparty: { label: "Gegenseite ändern", icon: UserRound },
    remittance: { label: "Zweck ändern", icon: FileText },
};
const CATEGORY_KIND = { label: "Kategorie setzen", icon: Tag };
const LINK_KIND = { label: "Mit Gegenbuchung verknüpfen", icon: Link2 };
/** The same action in its row, where the label column is narrow. */
const LINK_ROW = { label: "Gegenbuchung", icon: Link2 };
const CREATE_KIND = { label: "Gegenbuchung anlegen", icon: ArrowLeftRight };
const CREATE_ROW = { label: "Anlegen in", icon: ArrowLeftRight };
/** What a new link searches at first: shown in the field, changed at will. */
const LINK_START = "betrag:gegen abstand:3";

const inputKey = (input: RuleExtract["input"]): string => ("field" in input ? `field:${input.field}` : `step:${input.step}:${input.part}`);

function inputFrom(key: string): RuleExtract["input"] {
    const [kind, a, b] = key.split(":");
    return kind === "field" ? { field: a as RuleSourceField } : { step: a!, part: b! };
}

function nextStepId(extracts: RuleExtract[]): string {
    for (let n = 1; ; n++) if (!extracts.some((e) => e.id === `s${n}`)) return `s${n}`;
}

/** Turns an extract into another kind, keeping its id and input. */
function retype(e: RuleExtract, type: RuleExtract["type"]): RuleExtract {
    const base = { id: e.id, input: e.input };
    if (type === "pattern") return { ...base, type, pattern: "" };
    if (type === "separator") return { ...base, type, separator: "//", parts: [] };
    return { ...base, type, prefix: "", suffix: ":", keywords: [] };
}

/** Turns a text change into another kind, keeping its field and as much of its text as fits. */
function retypeEdit(e: RuleEdit, op: RuleEdit["op"]): RuleEdit {
    if (op === "set") return { op, field: e.field, value: e.op === "set" ? e.value : e.op === "replace" ? e.with : "" };
    if (op === "remove") return { op, field: e.field, text: e.op === "set" ? "" : e.text };
    return { op, field: e.field, text: e.op === "set" ? "" : e.text, with: e.op === "set" ? e.value : e.op === "replace" ? e.with : "" };
}

/** What keeps the extracts and actions from being evaluated yet; null when they can be tried. */
function draftProblem(v: RuleValues, hasCat: boolean): string | null {
    if (v.accountIds?.length === 0) return "Bitte mindestens ein Konto wählen.";
    for (const e of v.extracts) {
        if (e.type === "pattern" && !e.pattern.trim()) return "Bitte ein Muster eingeben.";
        if (e.type === "separator" && (!e.separator || !e.parts.length)) return "Bitte Trennzeichen und Namen der Teile eingeben.";
        if (e.type === "keywords" && !e.keywords.length) return "Bitte Trennwörter eingeben, z. B. Referenz=ref.";
    }
    for (const e of v.edits) {
        if (e.op === "set" && !e.value.trim()) return "Bitte den neuen Text eingeben.";
        if (e.op !== "set" && !e.text) return "Bitte den gesuchten Text eingeben.";
    }
    // The missing action is told apart: what a condition hits shows before there is one
    return ruleIssues({ categoryId: v.categoryId ?? 0, extracts: v.extracts, edits: v.edits, link: v.link, create: v.create }, hasCat)[0] ?? null;
}

/** A text input for a list; it keeps what is being typed and reports the parsed list. */
function ListInput({ value, parse, show, ...rest }: { value: string[]; parse: (s: string) => string[]; show: (v: string[]) => string; onList: (v: string[]) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
    const { onList, ...input } = rest;
    const [text, setText] = useState(() => show(value));
    return (
        <input
            {...input}
            className="inp inp-sm"
            value={text}
            onChange={(e) => {
                setText(e.target.value);
                onList(parse(e.target.value));
            }}
        />
    );
}

const splitList = (s: string): string[] => s.split(",").map((x) => x.trim()).filter(Boolean);

/** One action after "Dann": its number, its kind and what it needs. */
function ActionRow({ n, kind, onRemove, children }: { n: number; kind: { label: string; icon: typeof Tag }; onRemove: () => void; children: React.ReactNode }) {
    return (
        <div className="rf-act">
            <span className="rf-act-n" aria-hidden="true">{n}</span>
            <span className="rf-act-kind">
                <Ic icon={kind.icon} size={14} />
                {kind.label}
            </span>
            <span className="rf-act-body">{children}</span>
            <Tip label="Entfernen">
                <button type="button" className="mini" aria-label={`Aktion ${n} entfernen`} onClick={onRemove}>
                    <Ic icon={X} size={14} />
                </button>
            </Tip>
        </div>
    );
}

function ExtractFields({ step, n, earlier, onChange }: { step: RuleExtract; n: number; earlier: RuleExtract[]; onChange: (e: RuleExtract) => void }) {
    return (
        <>
            <Select
                small
                ariaLabel={`Quelle von Aktion ${n}`}
                value={inputKey(step.input)}
                options={[
                    { group: "Text der Buchung", options: SOURCES.map((s) => ({ value: `field:${s.value}`, label: s.label })) },
                    ...earlier.map((e, i) => ({
                        group: `Aus Aktion ${i + 1}`,
                        options: [...extractPieces(e).map((p) => ({ value: `step:${e.id}:${p}`, label: p })), { value: `step:${e.id}:rest`, label: "Rest" }],
                    })),
                ]}
                onChange={(v) => onChange({ ...step, input: inputFrom(v) })}
            />
            <Select<RuleExtract["type"]>
                small
                ariaLabel={`Art von Aktion ${n}`}
                value={step.type}
                options={[
                    { value: "pattern", label: "Muster" },
                    { value: "separator", label: "Trennzeichen" },
                    { value: "keywords", label: "Trennwörter" },
                ]}
                onChange={(v) => onChange(retype(step, v))}
            />
            <span className="rf-grow">
                {step.type === "pattern" && (
                    <input className="inp inp-sm mono" aria-label="Muster" placeholder="VISA Debit {haendler}//{ort}/" spellCheck={false} maxLength={TEXT_LIMITS.pattern} value={step.pattern} onChange={(e) => onChange({ ...step, pattern: e.target.value })} />
                )}
                {step.type === "separator" && (
                    <>
                        <input className="inp inp-sm rf-short mono" aria-label="Trennzeichen" maxLength={TEXT_LIMITS.separator} value={step.separator} onChange={(e) => onChange({ ...step, separator: e.target.value })} />
                        <ListInput aria-label="Namen der Teile" placeholder="haendler, ort" spellCheck={false} value={step.parts} parse={splitList} show={(v) => v.join(", ")} onList={(parts) => onChange({ ...step, parts })} />
                    </>
                )}
                {step.type === "keywords" && (
                    <ListInput
                        aria-label="Trennwörter"
                        placeholder="Referenz=ref, Kunde=kunde"
                        spellCheck={false}
                        value={step.keywords.map((k) => `${k.text}=${k.part}`)}
                        parse={splitList}
                        show={(v) => v.join(", ")}
                        onList={(list) =>
                            onChange({
                                ...step,
                                keywords: list.flatMap((x) => {
                                    const at = x.indexOf("=");
                                    return at > 0 && at < x.length - 1 ? [{ text: x.slice(0, at).trim(), part: x.slice(at + 1).trim() }] : [];
                                }),
                            })
                        }
                    />
                )}
            </span>
        </>
    );
}

function EditFields({ edit, n, onChange }: { edit: RuleEdit; n: number; onChange: (e: RuleEdit) => void }) {
    return (
        <>
            <Select<RuleEdit["op"]>
                small
                ariaLabel={`Art von Aktion ${n}`}
                value={edit.op}
                options={[
                    { value: "set", label: "Setzen" },
                    { value: "remove", label: "Entfernen" },
                    { value: "replace", label: "Ersetzen" },
                ]}
                onChange={(v) => onChange(retypeEdit(edit, v))}
            />
            <span className="rf-grow">
                {edit.op === "set" && <input className="inp inp-sm" aria-label="Neuer Text" placeholder="{haendler:titel}" spellCheck={false} maxLength={TEXT_LIMITS.editValue} value={edit.value} onChange={(e) => onChange({ ...edit, value: e.target.value })} />}
                {edit.op !== "set" && <input className="inp inp-sm" aria-label="Gesuchter Text" placeholder="Kartenzahlung girocard" spellCheck={false} maxLength={TEXT_LIMITS.editText} value={edit.text} onChange={(e) => onChange({ ...edit, text: e.target.value })} />}
                {edit.op === "replace" && <input className="inp inp-sm" aria-label="Ersetzen durch" placeholder="durch …" spellCheck={false} maxLength={TEXT_LIMITS.editValue} value={edit.with} onChange={(e) => onChange({ ...edit, with: e.target.value })} />}
            </span>
        </>
    );
}

/** The search for the other side of a pair (or for the payment a counter booking paid), with suggestions for the values of the rule. */
function LinkFields({ query, parts, onChange, label = "Suche der Gegenseite", placeholder = LINK_START }: { query: string; parts: readonly string[]; onChange: (query: string) => void; label?: string; placeholder?: string }) {
    const ref = useRef<HTMLInputElement>(null);
    const hints = useSuggest({ value: query, onChange, inputRef: ref, mode: "counter", parts });
    return (
        <span className="rf-grow q-field">
            <input
                ref={ref}
                aria-label={label}
                placeholder={placeholder}
                spellCheck={false}
                autoComplete="off"
                maxLength={TEXT_LIMITS.query}
                value={query}
                {...hints.inputProps}
                onChange={(e) => {
                    onChange(e.target.value);
                    hints.onInput();
                }}
                onKeyDown={(e) => void hints.onKeyDown(e)}
            />
            <QueryHelp mode="counter" />
            <SuggestList list={hints.list} />
        </span>
    );
}

/** What the link of a draft finds for one booking. */
function CounterProbe({ counter, accountName }: { counter: RuleCounterMatch; accountName: (id: number) => string }) {
    if (counter.other)
        return (
            <span className="rf-new">
                <Ic icon={Link2} size={13} /> {accountName(counter.other.accountId)} · {shortDay(counter.other.bookingDate)} · <span className="amt">{fmtSigned(counter.other.amount)}</span>
                {counter.other.counterparty && <> · {counter.other.counterparty}</>}
            </span>
        );
    return <small>{counter.matches === 0 ? "Keine Gegenbuchung gefunden" : `${plural(counter.matches, "Treffer", "Treffer")} für die Gegenbuchung, MBM verknüpft keinen`}</small>;
}

/** What "Gegenbuchung anlegen" of a draft does with one booking, and which payment "Zahlung suchen" finds. */
function CreateProbe({ create, amount, accountName }: { create: RuleCreateMatch; amount: number; accountName: (id: number) => string }) {
    if (create.skip !== null) return <small>Keine Gegenbuchung: {SKIP_TEXT[create.skip]}</small>;
    const paid = create.paid;
    return (
        <>
            <span className="rf-new">
                <Ic icon={ArrowLeftRight} size={13} /> {accountName(create.accountId)} · <span className="amt">{fmtSigned(-amount)}</span>
            </span>
            {paid &&
                (paid.other ? (
                    <span className="rf-new">
                        <Ic icon={Link2} size={13} /> bezahlt {paid.other.counterparty || "Zahlung"} · {shortDay(paid.other.bookingDate)} · <span className="amt">{fmtSigned(paid.other.amount)}</span>
                    </span>
                ) : (
                    <small>{paid.matches === 0 ? "Keine Zahlung gefunden, die Gegenbuchung bleibt am Tag der Bank" : `${plural(paid.matches, "Zahlung", "Zahlungen")} gefunden, MBM ordnet keine zu`}</small>
                ))}
        </>
    );
}

function Probe({ result, ruleName, accountName }: { result: RuleTestResult; ruleName: (id: number) => string; accountName: (id: number) => string }) {
    const taken = result.hits - result.wins;
    const first = result.takenBy[0];
    return (
        <div className="rf-probe">
            <Hint>
                {plural(result.hits, "Treffer", "Treffer")}
                {taken > 0 && first && <>, davon {taken} schon durch {result.takenBy.length === 1 ? `„${ruleName(first.ruleId)}“` : `${result.takenBy.length} Regeln`} weiter oben erfasst</>}
                {result.missed > 0 && <>. Bei {plural(result.missed, "Umsatz", "Umsätzen")} fehlt ein Ausschnitt, dort trifft die Regel nicht</>}.
            </Hint>
            {result.samples.slice(0, 5).map((s) => (
                <div key={s.transactionId} className={`rf-sample ${s.hit ? "" : "miss"}`}>
                    <span className="rf-head">
                        <span>{accountName(s.accountId)} · {dateText(s.bookingDate)}</span>
                        <span className="amt">{fmtSigned(s.amount)}</span>
                    </span>
                    <span className="rf-orig">{s.counterparty || "—"} · {s.remittance}</span>
                    {s.hit ? (
                        <>
                            {Object.keys(s.values).length > 0 && <small>{Object.entries(s.values).map(([k, v]) => `${k}: ${v}`).join(" · ")}</small>}
                            {(s.newCounterparty || s.newRemittance) && (
                                <span className="rf-new">
                                    <Ic icon={ArrowRight} size={13} /> {[s.newCounterparty, s.newRemittance].filter(Boolean).join(" · ")}
                                </span>
                            )}
                            {s.counter && <CounterProbe counter={s.counter} accountName={accountName} />}
                            {s.create && <CreateProbe create={s.create} amount={s.amount} accountName={accountName} />}
                            {s.takenBy !== null && <small>Erfasst durch „{ruleName(s.takenBy)}“</small>}
                            {s.path && (
                                <details className="rf-path">
                                    <summary>Weg durch alle Regeln</summary>
                                    <RulePathList path={s.path} />
                                </details>
                            )}
                        </>
                    ) : (
                        <small>Ausschnitt nicht gefunden</small>
                    )}
                </div>
            ))}
        </div>
    );
}

/** A rule: where it applies, its condition ("Wenn") and its actions ("Dann"). */
export function RuleForm({
    initial,
    ruleId,
    canRun = false,
    onSubmit,
    onCancel,
    autoFocus = false,
    placeFirst = false,
    gap = null,
    note,
}: {
    initial?: Partial<RuleValues>;
    ruleId?: number;
    /** Offers to run the rule right after saving it. */
    canRun?: boolean;
    onSubmit: (values: RuleValues, run: boolean) => Promise<void>;
    onCancel?: () => void;
    autoFocus?: boolean;
    /** A new rule: at first in front of the rules further up that would take its hits. */
    placeFirst?: boolean;
    /** What the user fills in first: the value of the field the query ends with, or the accounts. */
    gap?: "mandate" | "accounts" | null;
    /** A line above the form, e.g. what a draft leaves to fill in. */
    note?: string;
}) {
    const { index } = useCategoryIndex();
    const accounts = useAccounts().data ?? [];
    const groups = useGroups().data ?? [];
    const rules = useRules().data ?? [];
    const topics = useRuleTopics().data ?? [];
    const [pickedTopic, setTopic] = useState(initial?.topicId);
    // Where a new rule goes until another topic is chosen
    const topicId = topics.find((t) => t.id === pickedTopic)?.id ?? defaultTopic(topics)?.id;
    const topic = topics.find((t) => t.id === topicId);
    const scopeItems = useScopeItems(true, true);
    const catItems = useCategoryItems();
    const [name, setName] = useState(initial?.name ?? "");
    const [query, setQuery] = useState(initial?.query ?? "");
    const [cat, setCat] = useState<number | null>(initial?.categoryId ?? null);
    // Setting the category is an action of its own, added like any other
    const [hasCat, setHasCat] = useState(initial?.categoryId != null);
    const [catOpen, setCatOpen] = useState(false);
    const [accountIds, setAccountIds] = useState<RuleAccounts>(initial?.accountIds ?? null);
    const [extracts, setExtracts] = useState<RuleExtract[]>(initial?.extracts ?? []);
    const [edits, setEdits] = useState<RuleEdit[]>(initial?.edits ?? []);
    // The search for the other side; null: the rule links nothing
    const [link, setLink] = useState<string | null>(initial?.link?.query ?? null);
    const [several, setSeveral] = useState<RuleLinkSeveral>(initial?.link?.several ?? "none");
    // "Gegenbuchung anlegen": added like the category, the account chosen afterwards
    const [hasCreate, setHasCreate] = useState(initial?.create != null);
    const [createIn, setCreateIn] = useState<number | null>(initial?.create?.accountId ?? null);
    const [createOpen, setCreateOpen] = useState(false);
    // "Zahlung suchen" of "Gegenbuchung anlegen": optional, "" for none
    const [createMatch, setCreateMatch] = useState(initial?.create?.matchQuery ?? "");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState<"save" | "run" | null>(null);
    const [probe, setProbe] = useState<RuleTestResult | null>(null);
    const [first, setFirst] = useState(placeFirst);
    const [scopeOpen, setScopeOpen] = useState(gap === "accounts");
    const queryRef = useRef<HTMLInputElement>(null);
    const hints = useSuggest({ value: query, onChange: setQuery, inputRef: queryRef, mode: "rule" });
    const ids = useId();

    const values: RuleValues = {
        name: name.trim(),
        query: query.trim(),
        categoryId: hasCat ? cat : null,
        accountIds,
        extracts,
        edits,
        link: link === null ? null : { query: link.trim(), several },
        create: hasCreate && createIn !== null ? { accountId: createIn, matchQuery: createMatch.trim() || null } : null,
        ...(topicId === undefined ? {} : { topicId }),
    };
    const check = parseTxQuery(values.query, { mode: "rule" });
    const structural = draftProblem(values, hasCat);
    const linkParts = [...extracts.flatMap(extractPieces), ...RULE_BUILTIN_VALUES];
    const canTry = !!values.query && check.ok && !structural;
    const draftKey = JSON.stringify(values);

    // The sample starts a moment after the last change and writes nothing
    useEffect(() => {
        if (!canTry) return;
        let stale = false;
        const t = setTimeout(() => {
            void call(routes.testRule, { body: { ...(JSON.parse(draftKey) as RuleValues), ...(ruleId === undefined ? {} : { ruleId }) } })
                .then((r) => !stale && setProbe(r))
                .catch(() => !stale && setProbe(null));
        }, 350);
        return () => {
            stale = true;
            clearTimeout(t);
        };
    }, [canTry, draftKey, ruleId]);

    // A gap at the end of the query: the caret goes there, and the suggestions for its field open
    useEffect(() => {
        if (gap !== "mandate") return;
        const el = queryRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
    }, [gap]);

    // In front of the first rule further up in the topic that takes hits of this one (a new rule only)
    const takers = ruleId === undefined && probe ? rules.filter((r) => r.topicId === topicId && probe.takenBy.some((x) => x.ruleId === r.id)) : [];
    const before = first && takers.length ? takers[0]!.id : null;

    const ruleName = (id: number) => {
        const r = rules.find((x) => x.id === id);
        return r ? r.name || r.query : "Regel";
    };
    const accountName = (id: number) => accounts.find((a) => a.id === id)?.name ?? "Konto";
    // Where a counter booking can go: open accounts that accept counter bookings, and the one chosen before
    const targets = accounts.filter((a) => (a.acceptsCounters && a.closedOn === null) || a.id === createIn);
    const createTarget = accounts.find((a) => a.id === createIn);

    const accountText = ruleAccountsText(accountIds, accounts) || "Alle Konten";

    const save = async (run: boolean) => {
        if (busy) return;
        setError("");
        const problem = !values.query
            ? "Bitte eine Abfrage eingeben, z. B. gegenseite:rewe."
            : !check.ok
              ? check.error
              : (structural ??
                (hasCat && cat === null ? "Bitte eine Kategorie wählen." : hasCreate && createIn === null ? "Bitte das Konto für die Gegenbuchung wählen." : (ruleIssues(values, hasCat)[0] ?? null)));
        if (problem) return setError(problem);
        for (const edit of edits) {
            const t = edit.op === "set" ? parseTemplate(edit.value) : edit.op === "replace" ? parseTemplate(edit.with) : null;
            if (t && !t.ok) return setError(t.error);
        }
        setBusy(run ? "run" : "save");
        await onSubmit(ruleId === undefined ? { ...values, before } : values, run);
        setBusy(null);
    };

    return (
        <form
            className="rf"
            noValidate
            onSubmit={(e) => {
                e.preventDefault();
                void save(false);
            }}
        >
            {note && <Hint>{note}</Hint>}
            <div className="rf-row">
                <label htmlFor={`${ids}-name`}>Name</label>
                <input id={`${ids}-name`} className="inp inp-sm" placeholder="optional" maxLength={TEXT_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="rf-row">
                <span>Thema</span>
                <span className="rf-topic">
                    <Select small ariaLabel="Thema der Regel" value={topicId === undefined ? "" : String(topicId)} options={topics.map((t) => ({ value: String(t.id), label: t.name }))} onChange={(v) => setTopic(Number(v))} />
                    {topic && <span className="muted small">{topic.active ? TOPIC_MODE_TEXT[topic.mode] : "Abgeschaltet: Keine Regel des Themas wirkt."}</span>}
                </span>
            </div>
            <div className="rf-row">
                <span>Gilt für</span>
                <Picker
                    items={scopeItems}
                    selected={ruleAccountValues(accountIds, groups, accounts)}
                    onPick={(v) => setAccountIds(toggleRuleAccounts(accountIds, v, groups, accounts))}
                    placeholder="Konto oder Gruppe suchen …"
                    open={scopeOpen}
                    onOpenChange={setScopeOpen}
                    trigger={
                        <PickerButton aria-label="Konten der Regel" set={accountIds !== null} icon={<Ic icon={Wallet} size={14} />}>
                            <span className="picker-text" title={accountText}>{accountText}</span>
                        </PickerButton>
                    }
                />
            </div>
            <div className="rf-row">
                <label htmlFor={`${ids}-q`}>Wenn</label>
                <span className="q-field">
                    <input
                        id={`${ids}-q`}
                        placeholder='z. B. gegenseite:rewe ODER zweck:"edeka markt"'
                        aria-label="Abfrage der Regel"
                        value={query}
                        autoComplete="off"
                        spellCheck={false}
                        autoFocus={autoFocus && gap === null}
                        aria-invalid={!!values.query && !check.ok ? true : undefined}
                        ref={queryRef}
                        {...hints.inputProps}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            hints.onInput();
                        }}
                        onKeyDown={(e) => {
                            if (hints.onKeyDown(e)) return;
                            if (e.key === "Escape") onCancel?.();
                        }}
                    />
                    <QueryHelp mode="rule" />
                    <SuggestList list={hints.list} />
                </span>
            </div>
            <div className="rf-row top">
                <span>Dann</span>
                <div className="rf-stack">
                    {extracts.map((step, i) => (
                        <ActionRow key={step.id} n={i + 1} kind={EXTRACT_KIND} onRemove={() => setExtracts(extracts.filter((x) => x.id !== step.id))}>
                            <ExtractFields step={step} n={i + 1} earlier={extracts.slice(0, i)} onChange={(next) => setExtracts(extracts.map((x) => (x.id === step.id ? next : x)))} />
                        </ActionRow>
                    ))}
                    {edits.map((edit, i) => (
                        <ActionRow key={`e${i}`} n={extracts.length + i + 1} kind={EDIT_KINDS[edit.field]} onRemove={() => setEdits(edits.filter((_, j) => j !== i))}>
                            <EditFields edit={edit} n={extracts.length + i + 1} onChange={(next) => setEdits(edits.map((x, j) => (j === i ? next : x)))} />
                        </ActionRow>
                    ))}
                    {hasCat && (
                        <ActionRow n={extracts.length + edits.length + 1} kind={CATEGORY_KIND} onRemove={() => setHasCat(false)}>
                            <Picker
                                items={catItems}
                                value={cat ? String(cat) : undefined}
                                onPick={(v) => setCat(Number(v))}
                                placeholder="Kategorie suchen …"
                                open={catOpen}
                                onOpenChange={setCatOpen}
                                trigger={
                                    <PickerButton aria-label="Kategorie der Regel" set={!!cat} icon={cat ? <CatTile idx={index} id={cat} size={12} className="ti-s" /> : <Ic icon={Tag} size={15} />}>
                                        <span className="picker-text" title={cat ? categoryPath(index, cat) : undefined}>{cat ? categoryPath(index, cat) : "Kategorie wählen …"}</span>
                                    </PickerButton>
                                }
                            />
                        </ActionRow>
                    )}
                    {link !== null && (
                        <ActionRow n={extracts.length + edits.length + (hasCat ? 1 : 0) + 1} kind={LINK_ROW} onRemove={() => setLink(null)}>
                            <LinkFields query={link} parts={linkParts} onChange={setLink} />
                        </ActionRow>
                    )}
                    {link !== null && (
                        <div className="rf-act rf-sub">
                            <span />
                            <span className="rf-act-kind">Bei mehreren</span>
                            <span className="rf-act-body">
                                <Select<RuleLinkSeveral>
                                    small
                                    ariaLabel="Bei mehreren Treffern"
                                    value={several}
                                    options={[
                                        { value: "none", label: "Nicht verknüpfen" },
                                        { value: "nearest", label: "Nächster Tag" },
                                    ]}
                                    onChange={setSeveral}
                                />
                            </span>
                            <span />
                        </div>
                    )}
                    {link !== null && (
                        <p className="muted small rf-link-note">
                            Gegenbuchungen haben immer genau den entgegengesetzten Betrag. {several === "nearest" ? "Liegen mehrere Treffer gleich nah, verknüpft MBM keinen." : "Findet die Suche mehr als einen Umsatz, verknüpft MBM keinen."}
                        </p>
                    )}
                    {hasCreate && (
                        <ActionRow n={extracts.length + edits.length + (hasCat ? 1 : 0) + 1} kind={CREATE_ROW} onRemove={() => setHasCreate(false)}>
                            <Picker
                                items={accountPickItems(targets, true)}
                                value={createIn === null ? undefined : String(createIn)}
                                onPick={(v) => setCreateIn(Number(v))}
                                placeholder="Konto suchen …"
                                open={createOpen}
                                onOpenChange={setCreateOpen}
                                trigger={
                                    <PickerButton aria-label="Konto der Gegenbuchung" set={!!createTarget} icon={createTarget ? <Tile icon={createTarget.icon} color={createTarget.color} size={12} className="ti-s" /> : <Ic icon={Wallet} size={14} />}>
                                        <span className="picker-text">{createTarget ? createTarget.name : "Konto wählen …"}</span>
                                    </PickerButton>
                                }
                            />
                        </ActionRow>
                    )}
                    {hasCreate && (
                        <div className="rf-act rf-sub">
                            <span />
                            <span className="rf-act-kind">Zahlung suchen</span>
                            <span className="rf-act-body">
                                <LinkFields query={createMatch} parts={linkParts} onChange={setCreateMatch} label="Zahlung suchen" placeholder="optional, z. B. gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1" />
                            </span>
                            <span />
                        </div>
                    )}
                    {hasCreate && (
                        <p className="muted small rf-link-note">
                            MBM bucht beim Abruf den entgegengesetzten Betrag in diesem Konto und verknüpft beide. Die Kategorie der Regel bekommen beide Seiten. Mit „Zahlung suchen“ sucht MBM im Konto die Zahlung, die
                            die Gegenbuchung bezahlt hat; findet die Suche genau eine, steht die Gegenbuchung an ihrem Tag.
                        </p>
                    )}
                    <MenuButton
                        className="link rf-add"
                        items={[
                            { label: EXTRACT_KIND.label, icon: EXTRACT_KIND.icon, disabled: extracts.length >= RULE_MAX_EXTRACTS, run: () => setExtracts([...extracts, { id: nextStepId(extracts), input: { field: "remittance" }, type: "pattern", pattern: "" }]) },
                            ...(["counterparty", "remittance"] as const).map((field) => ({
                                label: EDIT_KINDS[field].label,
                                icon: EDIT_KINDS[field].icon,
                                disabled: edits.length >= RULE_MAX_EDITS,
                                run: () => setEdits([...edits, { op: "set" as const, field, value: "" }]),
                            })),
                            ...(hasCat
                                ? []
                                : [
                                      {
                                          label: CATEGORY_KIND.label,
                                          icon: CATEGORY_KIND.icon,
                                          run: () => {
                                              setHasCat(true);
                                              setCatOpen(true);
                                          },
                                      },
                                  ]),
                            // A rule makes the counter booking or links it, never both
                            ...(link === null && !hasCreate
                                ? [
                                      { label: LINK_KIND.label, icon: LINK_KIND.icon, run: () => setLink(LINK_START) },
                                      {
                                          label: CREATE_KIND.label,
                                          icon: CREATE_KIND.icon,
                                          run: () => {
                                              setHasCreate(true);
                                              setCreateOpen(true);
                                          },
                                      },
                                  ]
                                : []),
                        ]}
                    >
                        <Ic icon={Plus} size={13} /> Aktion hinzufügen
                    </MenuButton>
                </div>
            </div>
            <div>
                <StoredQueryHint query={query} mode="rule" />
                {link !== null && <StoredQueryHint query={link} mode="counter" />}
                {hasCreate && <StoredQueryHint query={createMatch} mode="counter" />}
                {error ? <Hint tone="bad">{error}</Hint> : values.query && !check.ok ? <Hint tone="bad">{check.error}</Hint> : structural && values.query ? <Hint tone="bad">{structural}</Hint> : canTry && probe ? <Probe result={probe} ruleName={ruleName} accountName={accountName} /> : null}
                {takers.length > 0 && (
                    <label className="rf-first">
                        <Switch checked={first} onChange={setFirst} label="Vor diese Regeln setzen" />
                        <span>{takers.length === 1 ? `Vor „${ruleName(takers[0]!.id)}“ setzen, damit diese Regel ihre Treffer bekommt` : `Vor diese ${takers.length} Regeln setzen, damit diese Regel ihre Treffer bekommt`}</span>
                    </label>
                )}
            </div>
            <p className="muted small rf-note">Speichern ändert nur die Regel. Vorhandene Umsätze bleiben unverändert, bis du sie ausführst.</p>
            <div className="row rf-actions">
                {onCancel && (
                    <button className="btn btn-sm btn-ghost" type="button" onClick={onCancel}>
                        Abbrechen
                    </button>
                )}
                {canRun && (
                    <Button className="btn-sm" busy={busy === "run"} disabled={busy === "save"} onClick={() => void save(true)}>
                        Speichern & ausführen
                    </Button>
                )}
                <Button className="btn-primary btn-sm" type="submit" busy={busy === "save"} disabled={busy === "run"}>
                    Speichern
                </Button>
            </div>
        </form>
    );
}
