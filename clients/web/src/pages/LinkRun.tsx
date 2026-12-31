import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Folder, Link2 } from "lucide-react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { groupIban, matchTxQueryAny, routes, type AccountScope, type CounterLinkPair, type CounterLinkPreview, type CounterLinkSide } from "@mbm/shared";
import { ApiFailure, call, errorText } from "../lib/api";
import { fieldProps, focusFirstError } from "../lib/fields";
import { dateText, fmtSigned, plural } from "../lib/format";
import { openRuleForm } from "../lib/rules";
import {
    alternativesOf,
    carryChoice,
    choosePair,
    chosenCount,
    deviationsOf,
    gapText,
    gapToShared,
    isChosen,
    isExtended,
    linkCounts,
    matchesFilter,
    namedAccount,
    pairGap,
    pairTargets,
    reasonOf,
    rivalsByKey,
    shownState,
    thisPairGap,
    toggleShown,
    type AccountLookup,
    type LinkChoice,
    type LinkFilter,
    type LinkRival,
} from "../lib/linkRun";
import { LINK_RUN_DAYS, useLocalSetting, writeLocalSetting, type LinkRunDays } from "../lib/localSettings";
import { categoryPath } from "../lib/tree";
import { useAccounts, useAction, useCategoryIndex, useGroups } from "../lib/queries";
import { useQueryField } from "../lib/useQueryField";
import { useLeaveGuard } from "../lib/useLeaveGuard";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { Button, Hint, ModalFooter } from "../components/common";
import { Field } from "../components/form";
import { Ic } from "../components/icons";
import { Steps } from "../components/Steps";
import { Picker, PickerButton } from "../components/pickers";
import { QueryField } from "../components/QueryField";
import { useScopeItems } from "../components/pickItems";
import { Status } from "../components/Status";
import { PageHead } from "../components/PageHead";

const STEPS = ["Auswahl", "Prüfen"] as const;
const NO_CHOICE: LinkChoice = new Map();

const FILTERS: { filter: LinkFilter; label: string; tone: string }[] = [
    { filter: "all", label: "Alle", tone: "" },
    { filter: "sure", label: "Eindeutig", tone: "pos" },
    { filter: "open", label: "Mehrdeutig", tone: "warn" },
    { filter: "extended", label: "Erweitert", tone: "" },
];

/** What finds a pair: a rule by its name, or the extended search. */
const foundBy = (p: CounterLinkPair): string => p.rule?.name ?? "Betrag";

const nameOf = (s: CounterLinkSide): string => s.counterparty || s.remittance || "Umsatz";
/** The purpose, unless it already stands in for the name. */
const purposeOf = (s: CounterLinkSide): string => (s.counterparty ? s.remittance : "");
const roleOf = (s: CounterLinkSide): string => (s.amount < 0 ? "Abbuchung" : "Gutschrift");
/** Places an element of the comparison in its row and column (wide layout only, see app.css). */
const cell = (row: number, col?: number): CSSProperties => ({ "--r": row, ...(col ? { "--c": col } : {}) }) as CSSProperties;

function Side({ side, account }: { side: CounterLinkSide; account: string }) {
    const name = nameOf(side);
    return (
        <span className="rv-main" title={name}>
            <b>{name}</b>
            <small>{[account, dateText(side.bookingDate), purposeOf(side)].filter(Boolean).join(" · ")}</small>
        </span>
    );
}

interface DetailProps {
    lookup: AccountLookup;
    categoryName: (id: number | null) => string;
}

interface ChoiceProps {
    choice: LinkChoice;
    onToggle: (p: CounterLinkPair) => void;
}

const LABELS = ["Konto", "Tag", "Betrag", "Gegenseite", "Zweck", "Buchungstext", "IBAN Gegenseite", "Referenz", "Kategorie"] as const;

/** The values of one side, in the order of LABELS. */
function valuesOf(side: CounterLinkSide, pair: CounterLinkPair, { lookup, categoryName }: DetailProps): ReactNode[] {
    const other = side === pair.out ? pair.in : pair.out;
    const named = namedAccount(side, lookup.accounts);
    const gap = side === pair.in ? ` (${gapText(pairGap(pair))})` : "";
    const bank = side.bankDate !== side.bookingDate ? `, Bank: ${dateText(side.bankDate)}` : "";
    return [
        lookup.name(side.accountId),
        `${dateText(side.bookingDate)}${bank}${gap}`,
        <span className="amt">{fmtSigned(side.amount)}</span>,
        side.counterparty,
        side.remittance,
        side.bookingText,
        side.iban && (
            <>
                {groupIban(side.iban)}
                {named === other.accountId ? (
                    <span className="lr-own">
                        <Ic icon={Check} size={13} /> {lookup.name(named)}
                    </span>
                ) : named !== null ? (
                    <span className="lr-own other">eigenes Konto {lookup.name(named)}</span>
                ) : null}
            </>
        ),
        side.reference,
        categoryName(side.categoryId),
    ];
}

/** Both bookings side by side, one labelled line per value; below each side the bookings that could take its place. */
function Compare({ pair, alternatives, ...props }: { pair: CounterLinkPair; alternatives?: { out: LinkRival[]; in: LinkRival[] } } & DetailProps & Partial<ChoiceProps>) {
    const altRow = LABELS.length + 2;
    return (
        <div className="lr-cmp">
            {[pair.out, pair.in].map((s, i) => {
                const col = i + 2;
                const values = valuesOf(s, pair, props);
                const others = alternatives && (i === 0 ? alternatives.out : alternatives.in);
                return (
                    <section key={s.transactionId} className={`lr-col ${i ? "in" : "out"}`} aria-label={roleOf(s)}>
                        <h4 style={cell(1, col)}>{roleOf(s)}</h4>
                        <dl>
                            {LABELS.map((label, r) => (
                                <div key={label}>
                                    <dt style={cell(r + 2)}>{label}</dt>
                                    <dd style={cell(r + 2, col)}>{values[r] || <span className="faint">—</span>}</dd>
                                </div>
                            ))}
                        </dl>
                        {others && props.choice && props.onToggle && (
                            <div className="lr-alts" style={cell(altRow, col)}>
                                <p className="lr-alts-head">{i === 0 ? "Statt dieser Abbuchung, zur selben Gutschrift:" : "Statt dieser Gutschrift, zur selben Abbuchung:"}</p>
                                {others.length ? (
                                    <ul>
                                        {others.map((r) => (
                                            <Alternative key={r.pair.key} rival={r} pair={pair} {...props} choice={props.choice!} onToggle={props.onToggle!} />
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="faint">keine</p>
                                )}
                            </div>
                        )}
                    </section>
                );
            })}
            {alternatives && (
                <p className="lr-alts-label" style={cell(altRow)}>
                    Andere Möglichkeiten
                </p>
            )}
        </div>
    );
}

/** Another pair for one of the two bookings; can be chosen instead, and unfolds to its own comparison. */
function Alternative({ rival: r, pair, choice, onToggle, ...props }: { rival: LinkRival; pair: CounterLinkPair } & DetailProps & ChoiceProps) {
    const [open, setOpen] = useState(false);
    const on = isChosen(r.pair, choice);
    const purpose = purposeOf(r.other);
    return (
        <li className={on ? "on" : ""}>
            <div className="lr-alt">
                <input
                    type="checkbox"
                    className="rv-check"
                    aria-label={`Stattdessen ${nameOf(r.pair.out)} (${props.lookup.name(r.pair.out.accountId)}) mit ${nameOf(r.pair.in)} (${props.lookup.name(r.pair.in.accountId)}) verknüpfen`}
                    checked={on}
                    onChange={() => onToggle(r.pair)}
                />
                <button type="button" className="lr-alt-main" aria-expanded={open} onClick={() => setOpen(!open)}>
                    <b>{nameOf(r.other)}</b>
                    {purpose && <small className="lr-purpose">{purpose}</small>}
                    <small>
                        {props.lookup.name(r.other.accountId)} · {dateText(r.other.bookingDate)}
                    </small>
                    <small>
                        {gapToShared(r)} (dieses Paar: {thisPairGap(pair)}) · {foundBy(r.pair)}
                    </small>
                </button>
                {on ? <Status tone="info" className="rv-state">Gewählt</Status> : <span />}
            </div>
            {open && (
                <div className="lr-nested">
                    <Compare pair={r.pair} {...props} />
                    <p className="lr-reason">{reasonOf(r.pair, props.lookup)}</p>
                </div>
            )}
        </li>
    );
}

function stateOf(p: CounterLinkPair, others: number): { tone: "ok" | "warn" | "off"; text: string } {
    if (p.sure) return { tone: "ok", text: "Eindeutig" };
    if (isExtended(p)) return { tone: "off", text: others ? `Erweitert · ${others}` : "Erweitert" };
    return { tone: "warn", text: `Mehrdeutig · ${others}` };
}

function PairList({ pairs, choice, rivals, onToggle, ...props }: { pairs: CounterLinkPair[]; rivals: ReadonlyMap<string, LinkRival[]> } & DetailProps & ChoiceProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [margin, setMargin] = useState(0);
    const [open, setOpen] = useState<string | null>(null);
    useLayoutEffect(() => {
        setMargin(ref.current ? ref.current.getBoundingClientRect().top + window.scrollY : 0);
    }, []);
    const v = useWindowVirtualizer({ count: pairs.length, estimateSize: () => 54, overscan: 12, scrollMargin: margin, getItemKey: (i) => pairs[i]!.key });
    const { name } = props.lookup;
    return (
        <div ref={ref} className="vlist rv-list" style={{ height: v.getTotalSize() }}>
            {v.getVirtualItems().map((it) => {
                const p = pairs[it.index]!;
                const expanded = open === p.key;
                const others = rivals.get(p.key) ?? [];
                const state = stateOf(p, others.length);
                return (
                    <div key={it.key} className="vrow" data-index={it.index} ref={(el) => v.measureElement(el)} style={{ transform: `translateY(${it.start - margin}px)` }}>
                        <div className="rv-line">
                            <input
                                type="checkbox"
                                className="rv-check"
                                aria-label={`${nameOf(p.out)} (${name(p.out.accountId)}) mit ${nameOf(p.in)} (${name(p.in.accountId)}) verknüpfen`}
                                checked={isChosen(p, choice)}
                                onChange={() => onToggle(p)}
                            />
                            <button type="button" className="rv-row lr-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : p.key)}>
                                <Side side={p.out} account={name(p.out.accountId)} />
                                <Ic icon={ArrowRight} size={15} />
                                <Side side={p.in} account={name(p.in.accountId)} />
                                <span className="rv-kind" title={foundBy(p)}>{foundBy(p)}</span>
                                <span className="amt">{fmtSigned(p.in.amount)}</span>
                                <Status tone={state.tone} className="rv-state" title={others.length ? `Passt auch zu ${plural(others.length, "anderem Paar", "anderen Paaren")}` : undefined}>
                                    {state.text}
                                </Status>
                            </button>
                        </div>
                        {expanded && (
                            <div className="lr-details">
                                <Compare pair={p} alternatives={others.length ? alternativesOf(others) : undefined} choice={choice} onToggle={onToggle} {...props} />
                                <p className="lr-reason">
                                    <b>Warum dieses Paar:</b> {reasonOf(p, props.lookup)}
                                    {p.rule && (
                                        <>
                                            {" "}
                                            Gefunden durch Regel{" "}
                                            <button type="button" className="link" onClick={() => openRuleForm({ kind: "edit", ruleId: p.rule!.id })}>
                                                „{p.rule.name}“
                                            </button>
                                        </>
                                    )}
                                </p>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

/** Suggests pairs among the stored bookings and links only what was chosen. */
export function LinkRunPage() {
    const navigate = useNavigate();
    const openTransactions = useOpenTransactions();
    const accounts = useAccounts().data;
    const scopeItems = useScopeItems();
    const action = useAction();
    const [scope, setScope] = useState<AccountScope>("all");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [rangeError, setRangeError] = useState<string | undefined>();
    const [preview, setPreview] = useState<CounterLinkPreview | null>(null);
    const [choice, setChoice] = useState<LinkChoice>(NO_CHOICE);
    const [filter, setFilter] = useState<LinkFilter>("all");
    const search = useQueryField("pairs");
    const groups = useGroups().data;
    const { index } = useCategoryIndex();
    const setting = useLocalSetting("linkRunDays");
    const [ranDays, setRanDays] = useState<LinkRunDays | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [linked, setLinked] = useState<number | null>(null);
    const guard = useLeaveGuard(linked === null && choice.size > 0, "Verknüpfen verlassen?", "Deine Auswahl geht verloren, verknüpft wird nichts.");

    const names = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a.name])), [accounts]);
    const lookup = useMemo((): AccountLookup => ({ name: (id) => names.get(id) ?? "Konto", accounts: accounts ?? [] }), [names, accounts]);
    const pairs = useMemo(() => preview?.pairs ?? [], [preview]);
    const counts = useMemo(() => linkCounts(pairs), [pairs]);
    const rivals = useMemo(() => rivalsByKey(pairs), [pairs]);
    const categoryName = (id: number | null) => (id !== null && index.byId.has(id) ? categoryPath(index, id) : "");
    const targets = useMemo(() => pairTargets(pairs, { index, accounts: accounts ?? [], groups: groups ?? [] }), [pairs, index, accounts, groups]);
    const { query } = search;
    const shown = useMemo(() => pairs.filter((p) => matchesFilter(p, filter) && matchTxQueryAny(query, targets.get(p.key)!)), [pairs, filter, query, targets]);
    const chosen = useMemo(() => chosenCount(pairs, choice), [pairs, choice]);
    const selection = useMemo(() => shownState(shown, choice, filter === "extended"), [shown, choice, filter]);
    const scopeName = scopeItems.find((x) => x.value === scope)?.label ?? "Alle Konten";
    // The days of the check stay until the next one, whatever another tab chooses meanwhile
    const days = preview && ranDays ? ranDays : setting;
    const span = { scope, ...(from ? { from } : {}), ...(to ? { to } : {}), days };

    const check = async (keep?: LinkChoice) => {
        if (from && to && from > to) {
            setRangeError("Das Ende liegt vor dem Anfang.");
            focusFirstError({ "lr-to": "range" });
            return;
        }
        setBusy(true);
        setError("");
        try {
            const next = await call(routes.previewCounterLinks, { query: span });
            setChoice(keep ? carryChoice(next.pairs, keep) : NO_CHOICE);
            setPreview(next);
            setRanDays(days);
            setFilter("all");
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    const apply = ({ choice: next, dropped }: { choice: LinkChoice; dropped: CounterLinkPair[] }) => {
        setChoice(next);
        setNotice(
            dropped.length
                ? `${plural(dropped.length, "anderes Paar", "andere Paare")} abgewählt, weil ein Umsatz nur in einem Paar stehen kann: ${dropped
                      .slice(0, 2)
                      .map((d) => `${nameOf(d.out)} (${dateText(d.out.bookingDate)}) → ${nameOf(d.in)} (${dateText(d.in.bookingDate)})`)
                      .join(", ")}${dropped.length > 2 ? " …" : ""}`
                : "",
        );
    };
    const toggle = (p: CounterLinkPair) => apply(choosePair(pairs, p, !isChosen(p, choice), choice));

    const commit = async () => {
        if (!preview) return;
        setError("");
        setNotice("");
        let stale = false;
        const r = await action.run(() => call(routes.applyCounterLinks, { body: { ...span, planHash: preview.planHash, deviations: deviationsOf(pairs, choice) } }), {
            topics: ["transactions", "activity"],
            onError: (err: unknown) => {
                if (err instanceof ApiFailure && err.is("link_plan_stale")) stale = true;
                else setError(errorText(err));
                return true;
            },
        });
        if (stale) {
            await check(choice);
            setNotice("Seit der Prüfung hat sich etwas geändert. Das ist der neue Stand, gespeichert wurde nichts.");
        } else if (r) setLinked(r.linked);
    };

    const restart = () => {
        setPreview(null);
        setChoice(NO_CHOICE);
        setLinked(null);
        setNotice("");
        setError("");
        search.setText("");
    };
    const toSettings = () => void navigate({ to: "/settings", search: { tab: "links" } });

    if (linked !== null) {
        return (
            <div className="imp-page">
                <section className="panel imp-done">
                    <span className="imp-done-ic"><Ic icon={Check} size={22} /></span>
                    <h2>{plural(linked, "Paar", "Paare")} verknüpft</h2>
                    <div className="actions">
                        <button type="button" className="btn btn-ghost" onClick={restart}>Erneut prüfen</button>
                        <button type="button" className="btn" onClick={toSettings}>Fertig</button>
                        <button type="button" className="btn btn-primary" onClick={() => void openTransactions({ kind: "query", q: "ist:verknüpft" })}>Umsätze anzeigen</button>
                    </div>
                </section>
            </div>
        );
    }

    return (
        <>
            <PageHead icon={Link2} title="Umsätze verknüpfen" sub={preview ? "Wähle, welche Paare verknüpft werden." : "Findet unter den vorhandenen Umsätzen die zwei Seiten von Umbuchungen zwischen deinen Konten."} />
            <div className={`imp-page ${preview ? "wide" : ""}`}>
                <Steps steps={STEPS} at={preview ? 1 : 0} onPick={restart} />
                {!preview && (
                    <>
                        <section className="panel imp-file run-scope">
                            <Field id="lr-scope" label="Konten" hint="Es genügt, wenn eine Seite eines Paars in der Auswahl liegt.">
                                <Picker
                                    items={scopeItems}
                                    value={scope}
                                    onPick={(v) => setScope(v as AccountScope)}
                                    placeholder="Konto suchen …"
                                    trigger={
                                        <PickerButton set={scope !== "all"} icon={<Ic icon={Folder} size={15} />}>
                                            {scopeName}
                                        </PickerButton>
                                    }
                                />
                            </Field>
                            <div className="lr-range">
                                <Field id="lr-from" label="Von">
                                    <input
                                        className="inp"
                                        type="date"
                                        value={from}
                                        onChange={(e) => {
                                            setFrom(e.target.value);
                                            setRangeError(undefined);
                                        }}
                                        {...fieldProps("lr-from")}
                                    />
                                </Field>
                                <Field id="lr-to" label="Bis" error={rangeError}>
                                    <input
                                        className="inp"
                                        type="date"
                                        value={to}
                                        onChange={(e) => {
                                            setTo(e.target.value);
                                            setRangeError(undefined);
                                        }}
                                        {...fieldProps("lr-to", rangeError)}
                                    />
                                </Field>
                            </div>
                            <div className="field">
                                <span className="flabel" id="lr-days-label">
                                    Erweitert: Abstand bis
                                </span>
                                <div className="seg justify-self-start" role="group" aria-labelledby="lr-days-label" aria-describedby="lr-days-hint">
                                    {LINK_RUN_DAYS.map((d) => (
                                        <button key={d} type="button" aria-pressed={setting === d} onClick={() => writeLocalSetting("linkRunDays", d)}>
                                            {d} Tage
                                        </button>
                                    ))}
                                </div>
                                <p className="hint" id="lr-days-hint">
                                    „Erweitert“ zeigt auch Paare, bei denen nur Betrag und Abstand passen, wie bei „Mit Umsatz verknüpfen“. Gezählt wird nach dem Tag der Bank.
                                </p>
                            </div>
                            <p className="muted small">
                                Ohne Datum prüft MBM alle Umsätze. Gesucht wird wie beim Abruf: genau entgegengesetzter Betrag, dazu die IBAN eines eigenen Kontos. Was nur im Betrag
                                passt, steht unter „Erweitert“ und ist nie vorausgewählt. Kategorien ändert das nicht.
                            </p>
                            {error && <Hint tone="bad">{error}</Hint>}
                        </section>
                        <ModalFooter bar="narrow" aside={<Button className="btn-ghost" icon={ArrowLeft} onClick={toSettings}>Zurück</Button>}>
                            <Button className="btn-primary" icon={Link2} busy={busy} disabled={!accounts?.length} onClick={() => void check()}>Paare suchen</Button>
                        </ModalFooter>
                    </>
                )}
                {preview && (
                    <div className="rv">
                        <div className="rv-head">
                            <span>
                                <span><b>{scopeName}</b>{from || to ? ` · ${from ? `ab ${dateText(from)}` : ""}${from && to ? " " : ""}${to ? `bis ${dateText(to)}` : ""}` : ""} · erweitert bis {days} Tage</span>
                                <small>{plural(pairs.length, "Paar", "Paare")} gefunden, noch ist nichts verknüpft</small>
                            </span>
                        </div>
                        {notice && <div role="status"><Hint>{notice}</Hint></div>}
                        <div className="rv-tools">
                            <QueryField field={search} label="Paare durchsuchen" placeholder="Gegenseite, Verwendungszweck, Konto oder Betrag" errorId="lr-q-error" />
                            <div className="seg rv-filter" role="group" aria-label="Paare filtern">
                                {FILTERS.map((f) => (
                                    <button key={f.filter} type="button" className={f.tone} aria-pressed={filter === f.filter} disabled={!counts[f.filter] && f.filter !== "all"} onClick={() => setFilter(f.filter)}>
                                        {f.label} <b>{counts[f.filter].toLocaleString("de-DE")}</b>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <section className="panel rv-panel" aria-label="Paare">
                            <div className="rv-list-head">
                                <label className="check-row">
                                    <input
                                        type="checkbox"
                                        disabled={!selection.selectable}
                                        checked={selection.all}
                                        ref={(el) => {
                                            if (el) el.indeterminate = selection.some;
                                        }}
                                        onChange={() => apply(toggleShown(pairs, shown, choice, filter === "extended"))}
                                    />
                                    <span>Alle angezeigten</span>
                                </label>
                                <span className="faint small">
                                    {plural(shown.length, "Paar", "Paare")} · {selection.chosen.toLocaleString("de-DE")} gewählt
                                    {selection.blocked > 0 && ` · ${selection.blocked.toLocaleString("de-DE")} passen zu mehreren, einzeln wählen`}
                                </span>
                            </div>
                            {shown.length ? (
                                <PairList key={`${filter}`} pairs={shown} choice={choice} rivals={rivals} lookup={lookup} categoryName={categoryName} onToggle={toggle} />
                            ) : (
                                <p className="muted rv-empty">{pairs.length ? "Kein Paar passt zur Suche." : "Keine Paare gefunden."}</p>
                            )}
                        </section>
                        {error && <Hint tone="bad">{error}</Hint>}
                        <ModalFooter
                            bar
                            aside={<Button className="btn-ghost" icon={ArrowLeft} onClick={restart}>Zurück</Button>}
                            info={<span className="muted rv-summary">{chosen ? `${plural(chosen, "Paar", "Paare")} gewählt` : pairs.length ? "Nichts gewählt" : "Nichts zu verknüpfen"}</span>}
                        >
                            {chosen > 0 ? (
                                <Button className="btn-primary" icon={Link2} busy={action.pending || busy} onClick={() => void commit()}>
                                    {plural(chosen, "Paar", "Paare")} verknüpfen
                                </Button>
                            ) : (
                                <Button
                                    className="btn-primary"
                                    icon={Check}
                                    busy={busy}
                                    onClick={() => {
                                        guard.release();
                                        toSettings();
                                    }}
                                >
                                    {pairs.length ? "Ohne Verknüpfen beenden" : "Fertig"}
                                </Button>
                            )}
                        </ModalFooter>
                    </div>
                )}
            </div>
        </>
    );
}
