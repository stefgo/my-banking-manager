import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Folder, Link2 } from "lucide-react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { groupIban, matchTxQueryAny, routes, type AccountScope, type CounterLinkFeature, type CounterLinkPair, type CounterLinkPreview, type CounterLinkSide } from "@mbm/shared";
import { ApiFailure, call, errorText } from "../lib/api";
import { fieldProps, focusFirstError } from "../lib/fields";
import { dateText, fmtSigned, plural } from "../lib/format";
import { carryChoice, choosePair, chosenCount, daysBetween, deviationsOf, gapText, isChosen, linkCounts, matchesFilter, pairTargets, rivalsByKey, shownState, toggleShown, type LinkChoice, type LinkFilter, type LinkRival } from "../lib/linkRun";
import { categoryPath } from "../lib/tree";
import { useAccounts, useAction, useCategoryIndex, useGroups } from "../lib/queries";
import { useQueryField } from "../lib/useQueryField";
import { useLeaveGuard } from "../lib/useLeaveGuard";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { Button, Hint } from "../components/common";
import { Field } from "../components/form";
import { Ic } from "../components/icons";
import { StepList } from "../components/import/StepList";
import { Picker, PickerButton } from "../components/pickers";
import { QueryField } from "../components/QueryField";
import { useScopeItems } from "../components/pickItems";

const STEPS = ["Auswahl", "Prüfen"] as const;
const NO_CHOICE: LinkChoice = new Map();

const FILTERS: { filter: LinkFilter; label: string; tone: string }[] = [
    { filter: "all", label: "Alle", tone: "" },
    { filter: "sure", label: "Eindeutig", tone: "pos" },
    { filter: "open", label: "Mehrdeutig", tone: "warn" },
];

const FEATURE: Record<CounterLinkFeature, { short: string; text: string }> = {
    reference: { short: "Referenz und IBAN", text: "Beide tragen dieselbe Referenz, und einer nennt die IBAN des anderen Kontos." },
    iban: { short: "IBAN", text: "Einer nennt die IBAN des anderen Kontos." },
    paypal: { short: "PayPal", text: "Eine ergänzte Abbuchung oder eine Auszahlung bei PayPal, und der andere Umsatz nennt PayPal." },
};

const nameOf = (s: CounterLinkSide): string => s.counterparty || s.remittance || "Umsatz";
const roleOf = (s: CounterLinkSide): string => (s.amount < 0 ? "Abbuchung" : "Gutschrift");

function Side({ side, account }: { side: CounterLinkSide; account: string }) {
    return (
        <span className="rv-main">
            <b>{nameOf(side)}</b>
            <small>
                {account} · {dateText(side.bookingDate)}
            </small>
        </span>
    );
}

interface ListProps {
    choice: LinkChoice;
    rivals: ReadonlyMap<string, LinkRival[]>;
    accountName: (id: number) => string;
    categoryName: (id: number | null) => string;
    onToggle: (p: CounterLinkPair) => void;
}

/** What a booking says beyond name and purpose: kind of booking, IBAN of the counterparty and own category. */
function SideFacts({ side, categoryName }: { side: CounterLinkSide; categoryName: (id: number | null) => string }) {
    const facts = [side.bookingText, side.iban ? groupIban(side.iban) : "", categoryName(side.categoryId)].filter(Boolean);
    return facts.length ? <small className="lr-facts">{facts.join(" · ")}</small> : null;
}

/** The pairs an ambiguous one shares a booking with; each can be chosen here instead. */
function Rivals({ pair, list, choice, accountName, onToggle }: { pair: CounterLinkPair; list: LinkRival[] } & Omit<ListProps, "rivals" | "categoryName">) {
    return (
        <div className="lr-rivals">
            <p>
                <b>Passt auch zu</b> · Einer der beiden passt auch zu den Umsätzen unten, wähle das richtige Paar. Bei diesem kommt die Gutschrift{" "}
                {gapText(daysBetween(pair.out.bookingDate, pair.in.bookingDate))}; unten zählt der Abstand ab dem gemeinsamen Umsatz.
            </p>
            <ul>
                {list.map((r) => {
                    const on = isChosen(r.pair, choice);
                    const shared = r.shared === "out" ? r.pair.out : r.pair.in;
                    return (
                        <li key={r.pair.key} className={on ? "on" : ""}>
                            <label>
                                <input
                                    type="checkbox"
                                    className="rv-check"
                                    aria-label={`Stattdessen ${nameOf(r.pair.out)} (${accountName(r.pair.out.accountId)}) mit ${nameOf(r.pair.in)} (${accountName(r.pair.in.accountId)}) verknüpfen`}
                                    checked={on}
                                    onChange={() => onToggle(r.pair)}
                                />
                                <span className="rv-main">
                                    <b>{nameOf(r.other)}</b>
                                    <small>
                                        {roleOf(r.other)} {gapText(r.days)} · {accountName(r.other.accountId)} · {dateText(r.other.bookingDate)} · zur selben {roleOf(shared)}
                                    </small>
                                    {r.other.remittance && r.other.remittance !== nameOf(r.other) && <small className="lr-purpose">{r.other.remittance}</small>}
                                </span>
                                <span className="rv-kind">{FEATURE[r.pair.feature].short}</span>
                                <span className={`rv-state ${on ? "iris" : ""}`}>{on ? "gewählt" : ""}</span>
                            </label>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function PairList({ pairs, choice, rivals, accountName, categoryName, onToggle }: { pairs: CounterLinkPair[] } & ListProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [margin, setMargin] = useState(0);
    const [open, setOpen] = useState<string | null>(null);
    useLayoutEffect(() => {
        setMargin(ref.current ? ref.current.getBoundingClientRect().top + window.scrollY : 0);
    }, []);
    const v = useWindowVirtualizer({ count: pairs.length, estimateSize: () => 54, overscan: 12, scrollMargin: margin, getItemKey: (i) => pairs[i]!.key });
    return (
        <div ref={ref} className="vlist rv-list" style={{ height: v.getTotalSize() }}>
            {v.getVirtualItems().map((it) => {
                const p = pairs[it.index]!;
                const expanded = open === p.key;
                const others = rivals.get(p.key) ?? [];
                return (
                    <div key={it.key} className="vrow" data-index={it.index} ref={(el) => v.measureElement(el)} style={{ transform: `translateY(${it.start - margin}px)` }}>
                        <div className="rv-line">
                            <input
                                type="checkbox"
                                className="rv-check"
                                aria-label={`${nameOf(p.out)} (${accountName(p.out.accountId)}) mit ${nameOf(p.in)} (${accountName(p.in.accountId)}) verknüpfen`}
                                checked={isChosen(p, choice)}
                                onChange={() => onToggle(p)}
                            />
                            <button type="button" className="rv-row lr-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : p.key)}>
                                <Side side={p.out} account={accountName(p.out.accountId)} />
                                <Ic icon={ArrowRight} size={15} />
                                <Side side={p.in} account={accountName(p.in.accountId)} />
                                <span className="rv-kind">{FEATURE[p.feature].short}</span>
                                <span className="amt">{fmtSigned(p.in.amount)}</span>
                                <span className={`rv-state ${p.sure ? "pos" : "warn"}`} title={others.length ? `Passt auch zu ${plural(others.length, "anderem Paar", "anderen Paaren")}` : undefined}>
                                    {p.sure ? "eindeutig" : `mehrdeutig · ${others.length}`}
                                </span>
                            </button>
                        </div>
                        {expanded && (
                            <div className="rv-details">
                                <dl className="rv-fields">
                                    {[p.out, p.in].map((s) => (
                                        <div key={s.transactionId}>
                                            <dt>
                                                {roleOf(s)} · {accountName(s.accountId)} · {dateText(s.bookingDate)} · <span className="amt">{fmtSigned(s.amount)}</span>
                                            </dt>
                                            <dd>
                                                {[s.counterparty, s.remittance].filter(Boolean).join(" · ") || "—"}
                                                <SideFacts side={s} categoryName={categoryName} />
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                                <p>{FEATURE[p.feature].text}</p>
                                {others.length > 0 && <Rivals pair={p} list={others} choice={choice} accountName={accountName} onToggle={onToggle} />}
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
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [linked, setLinked] = useState<number | null>(null);
    const guard = useLeaveGuard(linked === null && choice.size > 0, "Verknüpfen verlassen?", "Deine Auswahl geht verloren, verknüpft wird nichts.");

    const names = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a.name])), [accounts]);
    const accountName = (id: number) => names.get(id) ?? "Konto";
    const pairs = useMemo(() => preview?.pairs ?? [], [preview]);
    const counts = useMemo(() => linkCounts(pairs), [pairs]);
    const rivals = useMemo(() => rivalsByKey(pairs), [pairs]);
    const categoryName = (id: number | null) => (id !== null && index.byId.has(id) ? categoryPath(index, id) : "");
    const targets = useMemo(() => pairTargets(pairs, { index, accounts: accounts ?? [], groups: groups ?? [] }), [pairs, index, accounts, groups]);
    const { query } = search;
    const shown = useMemo(() => pairs.filter((p) => matchesFilter(p, filter) && matchTxQueryAny(query, targets.get(p.key)!)), [pairs, filter, query, targets]);
    const chosen = useMemo(() => chosenCount(pairs, choice), [pairs, choice]);
    const selection = useMemo(() => shownState(shown, choice), [shown, choice]);
    const scopeName = scopeItems.find((x) => x.value === scope)?.label ?? "Alle Konten";
    const span = { scope, ...(from ? { from } : {}), ...(to ? { to } : {}) };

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
                if (err instanceof ApiFailure && err.code === "link_plan_stale") stale = true;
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
            <div className="page-head">
                <div>
                    <h1>Umsätze verknüpfen</h1>
                    <p className="muted">{preview ? "Wähle, welche Paare verknüpft werden." : "Findet unter den vorhandenen Umsätzen die zwei Seiten von Umbuchungen zwischen deinen Konten."}</p>
                </div>
            </div>
            <div className={`imp-page ${preview ? "wide" : ""}`}>
                <StepList steps={STEPS} at={preview ? 1 : 0} onPick={restart} />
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
                            <p className="muted small">
                                Ohne Datum prüft MBM alle Umsätze. Gesucht wird wie beim Abruf: genau entgegengesetzter Betrag, dazu die IBAN eines eigenen Kontos oder der Hinweis auf
                                PayPal. Kategorien ändert das nicht.
                            </p>
                            {error && <Hint tone="bad">{error}</Hint>}
                        </section>
                        <div className="imp-bar narrow">
                            <Button className="btn-ghost" icon={ArrowLeft} onClick={toSettings}>Zurück</Button>
                            <Button className="btn-primary" icon={Link2} busy={busy} disabled={!accounts?.length} onClick={() => void check()}>Paare suchen</Button>
                        </div>
                    </>
                )}
                {preview && (
                    <div className="rv">
                        <div className="rv-head">
                            <span>
                                <span><b>{scopeName}</b>{from || to ? ` · ${from ? `ab ${dateText(from)}` : ""}${from && to ? " " : ""}${to ? `bis ${dateText(to)}` : ""}` : ""}</span>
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
                                        onChange={() => apply(toggleShown(pairs, shown, choice))}
                                    />
                                    <span>Alle angezeigten</span>
                                </label>
                                <span className="faint small">
                                    {plural(shown.length, "Paar", "Paare")} · {selection.chosen.toLocaleString("de-DE")} gewählt
                                    {selection.blocked > 0 && ` · ${selection.blocked.toLocaleString("de-DE")} mehrdeutig, einzeln wählen`}
                                </span>
                            </div>
                            {shown.length ? (
                                <PairList key={`${filter}`} pairs={shown} choice={choice} rivals={rivals} accountName={accountName} categoryName={categoryName} onToggle={toggle} />
                            ) : (
                                <p className="muted rv-empty">{pairs.length ? "Kein Paar passt zur Suche." : "Keine Paare gefunden."}</p>
                            )}
                        </section>
                        {error && <Hint tone="bad">{error}</Hint>}
                        <div className="imp-bar">
                            <span className="muted rv-summary">{chosen ? `${plural(chosen, "Paar", "Paare")} gewählt` : pairs.length ? "Nichts gewählt" : "Nichts zu verknüpfen"}</span>
                            <Button className="btn-ghost" icon={ArrowLeft} onClick={restart}>Zurück</Button>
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
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}
