import { Fragment, useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Search, Wand2, X } from "lucide-react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { routes, type Account, type RuleChangeField, type RuleChangeKind, type RuleCounts, type RuleFieldChange, type RulePreview, type RuleRunItem, type RuleRunKept, type RuleRunMode, type RuleTopic } from "@mbm/shared";
import { ApiFailure, call, errorText } from "../lib/api";
import { dateText, fmtSigned, plural } from "../lib/format";
import { useAction, useAccounts, useCategoryIndex, useRuleCounts, useRules, useRuleTopics } from "../lib/queries";
import { canChoose, carryChoice, deviationsOf, inRunFilter, isChosen, itemKind, rowCheck, runCounts, runOutcome, setChosen, shownState, toggleRow, toggleShown, type RunChoice, type RunFilter } from "../lib/ruleRun";
import { actingRules, TOPIC_MODE_TEXT } from "../lib/ruleTopics";
import { ui } from "../lib/ui";
import { categoryPath, type CategoryIndex } from "../lib/tree";
import { Button, Hint, ModalFooter } from "../components/common";
import { Ic } from "../components/icons";
import { Steps } from "../components/Steps";
import { RuleSummary } from "../components/RuleSummary";
import { Tip } from "../components/Tip";
import { Status } from "../components/Status";
import { PageHead } from "../components/PageHead";

const route = getRouteApi("/rules/run");

const STEPS = ["Auswahl", "Änderungen prüfen"] as const;
const NO_CHOICE: RunChoice = new Map();
const MODE_TEXT: Record<RuleRunMode, string> = { empty: "Nur leere Felder füllen", all: "Alles neu berechnen" };

/** What the rules of a topic reach among the stored bookings; `active`: the rules in it that act. */
function topicText(topic: RuleTopic, active: number): string {
    if (active === 0) return "In diesem Thema ist keine Regel aktiv.";
    const rules = active === 1 ? "Die einzige aktive Regel läuft" : `${active.toLocaleString("de-DE")} aktive Regeln laufen in ihrer Reihenfolge`;
    return `${rules}. ${TOPIC_MODE_TEXT[topic.mode]}. Es ändern sich nur Felder, die dieses Thema mitbestimmt; der Wert ist immer der nach allen Themen.`;
}

/** What a rule reaches among the stored bookings. */
function ruleText({ hits: all, wins }: RuleCounts): string {
    if (all === 0) return "Passt aktuell auf keinen Umsatz.";
    const taken = all - wins;
    const hits = `Passt auf ${plural(all, "Umsatz", "Umsätze")}.`;
    if (taken === 0) return hits;
    return `${hits} ${taken.toLocaleString("de-DE")} davon erfasst eine Regel weiter oben. ${taken === 1 ? "Er bleibt" : "Diese bleiben"} hier unverändert.`;
}

const FILTERS: { filter: RunFilter; label: string; tone: string }[] = [
    { filter: "all", label: "Änderungen", tone: "" },
    { filter: "fill", label: "Ergänzen", tone: "pos" },
    { filter: "change", label: "Ändern", tone: "iris" },
    { filter: "replace", label: "Ersetzen", tone: "warn" },
    { filter: "reset", label: "Zurücksetzen", tone: "" },
    { filter: "create", label: "Gegenbuchung anlegen", tone: "pos" },
    { filter: "ambiguous", label: "Mehrere Treffer", tone: "" },
];

/** What the list shows: changes of a kind, or the bookings that stay as they are. */
type View = RunFilter | "kept";

const KIND_TEXT: Record<RuleChangeKind, string> = { fill: "Ergänzen", change: "Ändern", replace: "Ersetzen", reset: "Zurücksetzen", create: "Anlegen", ambiguous: "Nicht eindeutig" };
const FIELD_TEXT: Record<RuleChangeField, string> = { counterparty: "Gegenseite", remittance: "Verwendungszweck", category: "Kategorie", counter: "Gegenbuchung" };
const KIND_TONE = { fill: "ok", change: "info", replace: "warn", reset: "off", create: "ok", ambiguous: "off" } as const satisfies Record<RuleChangeKind, string>;

/** A change as text: a category by its path, a link by the other side, a counter booking to make by its account. */
function changeValue(item: RuleRunItem, c: RuleFieldChange, side: "before" | "after", index: CategoryIndex, accounts: readonly Account[]): string | null {
    if (c.field === "counter") {
        if (side === "before") return null;
        if (c.kind === "create") return [`Neu in ${accounts.find((a) => a.id === Number(c.after))?.name ?? "einem anderen Konto"}`, fmtSigned(-item.amount)].join(" · ");
        const other = item.counter?.other;
        if (!other) return `${plural(item.counter?.matches ?? 0, "Treffer", "Treffer")}, MBM verknüpft keinen`;
        const account = other.accountId === item.accountId ? "im selben Konto" : (accounts.find((a) => a.id === other.accountId)?.name ?? "anderes Konto");
        return [account, dateText(other.bookingDate), fmtSigned(other.amount), other.counterparty].filter(Boolean).join(" · ");
    }
    const v = c[side];
    if (v === null) return null;
    return c.field === "category" ? categoryPath(index, Number(v)) : v;
}

function RunDetails({ item, index, accounts, choice, onChoice }: { item: RuleRunItem; index: CategoryIndex; accounts: readonly Account[]; choice: RunChoice; onChoice: (next: RunChoice) => void }) {
    return (
        <div className="rv-details">
            <section className="rv-compare" aria-label="Änderungen durch die Regeln">
                <div className="rv-change head" aria-hidden="true">
                    <span />
                    <span>Aktuell in MBM</span>
                    <span />
                    <span>Nach den Regeln</span>
                </div>
                {item.changes.map((c) => {
                    const on = isChosen(item, c, choice);
                    const before = changeValue(item, c, "before", index, accounts);
                    return (
                        <Fragment key={c.field}>
                            <div className={`rv-change ${c.kind === "replace" ? "replace" : "fill"} ${on ? "on" : ""}`}>
                                <b>{FIELD_TEXT[c.field]}</b>
                                <div className={`rv-side old ${before === null ? "rv-blank" : ""}`} data-label="Aktuell in MBM"><span>{before ?? "Leer"}</span></div>
                                <Ic icon={ArrowRight} size={15} />
                                <div className="rv-side new" data-label="Nach den Regeln"><span>{changeValue(item, c, "after", index, accounts)}</span></div>
                                {c.kind === "replace" && <p>Wird nur ersetzt, wenn du dieses Feld wählst. Das lässt sich nicht rückgängig machen.</p>}
                                {c.kind === "ambiguous" && (
                                    <p>
                                        Die Suche der Regel findet mehr als einen Umsatz. Verknüpfe ihn{" "}
                                        <button type="button" className="link" onClick={() => ui.openTx(item.transactionId)}>
                                            in den Details
                                        </button>{" "}
                                        von Hand oder fasse die Suche enger.
                                    </p>
                                )}
                            </div>
                            {c.kind !== "ambiguous" && (
                                <label className="check-row rv-part">
                                    <input type="checkbox" checked={on} onChange={(e) => onChoice(setChosen([item], e.target.checked, choice, c.field))} />
                                    <span>{c.field === "counter" ? (c.kind === "create" ? "Gegenbuchung anlegen" : "Mit Gegenbuchung verknüpfen") : `${FIELD_TEXT[c.field]} ${KIND_TEXT[c.kind]}`}</span>
                                </label>
                            )}
                        </Fragment>
                    );
                })}
                {item.split && <p>Aufgeteilte Buchung: Ihre Kategorien bleiben unverändert.</p>}
                {item.manual && <p>Von Hand erfasst: Diese Buchung ändert sich nur, wenn du sie wählst.</p>}
            </section>
        </div>
    );
}

/** The rows of a long list that scrolls with the page. */
function useRows(count: number, keyOf: (i: number) => string | number) {
    const ref = useRef<HTMLDivElement>(null);
    const [margin, setMargin] = useState(0);
    useLayoutEffect(() => {
        setMargin(ref.current ? ref.current.getBoundingClientRect().top + window.scrollY : 0);
    }, []);
    const v = useWindowVirtualizer({ count, estimateSize: () => 54, overscan: 12, scrollMargin: margin, getItemKey: keyOf });
    return { ref, margin, v };
}

const keptCategory = (item: RuleRunKept, index: CategoryIndex): string => item.categoryIds.map((id) => categoryPath(index, id)).join(", ") || "Ohne Kategorie";

/** The bookings a run leaves as they are, with the category they have; nothing to choose. */
function KeptList({ items, index }: { items: RuleRunKept[]; index: CategoryIndex }) {
    const { ref, margin, v } = useRows(items.length, (i) => items[i]!.transactionId);
    return (
        <div ref={ref} className="vlist rv-list" style={{ height: v.getTotalSize() }}>
            {v.getVirtualItems().map((it) => {
                const item = items[it.index]!;
                const category = keptCategory(item, index);
                return (
                    <div key={it.key} className="vrow" data-index={it.index} ref={(el) => v.measureElement(el)} style={{ transform: `translateY(${it.start - margin}px)` }}>
                        <button type="button" className="rv-row kept" onClick={() => ui.openTx(item.transactionId)}>
                            <span>{dateText(item.bookingDate)}</span>
                            <span className="rv-main">
                                <b>{item.counterparty || "—"}</b>
                                <small>{item.remittance}</small>
                            </span>
                            <span className="rv-kind" title={category}>{category}</span>
                            <span className="amt">{fmtSigned(item.amount)}</span>
                        </button>
                    </div>
                );
            })}
        </div>
    );
}

function RunList({ items, index, accounts, choice, onChoice }: { items: RuleRunItem[]; index: CategoryIndex; accounts: readonly Account[]; choice: RunChoice; onChoice: (next: RunChoice) => void }) {
    const [open, setOpen] = useState<string | null>(null);
    const { ref, margin, v } = useRows(items.length, (i) => items[i]!.key);
    return (
        <div ref={ref} className="vlist rv-list" style={{ height: v.getTotalSize() }}>
            {v.getVirtualItems().map((it) => {
                const item = items[it.index]!;
                const expanded = open === item.key;
                const check = rowCheck(item, choice);
                const kind = itemKind(item);
                return (
                    <div key={it.key} className="vrow" data-index={it.index} ref={(el) => v.measureElement(el)} style={{ transform: `translateY(${it.start - margin}px)` }}>
                        <div className="rv-line">
                            <input
                                type="checkbox"
                                className="rv-check"
                                aria-label={`${item.counterparty || item.remittance || "Umsatz"} übernehmen`}
                                checked={check === "on"}
                                disabled={!canChoose(item)}
                                ref={(el) => {
                                    if (el) el.indeterminate = check === "partial";
                                }}
                                onChange={() => onChoice(toggleRow(item, choice))}
                            />
                            <button type="button" className="rv-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : item.key)}>
                                <span>{dateText(item.bookingDate)}</span>
                                <span className="rv-main">
                                    <b>{item.counterparty || "—"}</b>
                                    <small>{item.remittance}</small>
                                </span>
                                <span className="rv-kind">{item.changes.map((c) => FIELD_TEXT[c.field]).join(", ")}</span>
                                <span className="amt">{fmtSigned(item.amount)}</span>
                                <Status tone={KIND_TONE[kind]} className="rv-state">{KIND_TEXT[kind]}</Status>
                            </button>
                        </div>
                        {expanded && <RunDetails item={item} index={index} accounts={accounts} choice={choice} onChoice={onChoice} />}
                    </div>
                );
            })}
        </div>
    );
}

const hasText = (texts: readonly (string | null)[], needle: string): boolean => {
    const q = needle.trim().toLowerCase();
    return !q || texts.some((t) => t?.toLowerCase().includes(q));
};

const matches = (item: RuleRunItem, needle: string, index: CategoryIndex, accounts: readonly Account[]): boolean =>
    hasText([item.counterparty, item.remittance, ...item.changes.flatMap((c) => [changeValue(item, c, "before", index, accounts), changeValue(item, c, "after", index, accounts)])], needle);

/** Checks what the rule or topic from the address would change and writes only what was chosen. */
export function RunRulesPage() {
    const { rule: ruleId, topic: topicId } = route.useSearch();
    const navigate = useNavigate();
    const ruleList = useRules().data;
    const topicList = useRuleTopics().data;
    const rules = ruleList ?? [];
    const topics = topicList ?? [];
    const accountList = useAccounts().data;
    const accounts = useMemo(() => accountList ?? [], [accountList]);
    const { index } = useCategoryIndex();
    const action = useAction();
    const [mode, setMode] = useState<RuleRunMode>("empty");
    const [preview, setPreview] = useState<RulePreview | null>(null);
    const [choice, setChoice] = useState<RunChoice>(NO_CHOICE);
    const ruleCounts = useRuleCounts(ruleId !== undefined && !preview).data;
    const [filter, setFilter] = useState<View>("all");
    const [search, setSearch] = useState("");
    const needle = useDeferredValue(search);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [written, setWritten] = useState<number | null>(null);

    const items = useMemo(() => preview?.items ?? [], [preview]);
    const counts = useMemo(() => runCounts(items), [items]);
    const shown = useMemo(() => (filter === "kept" ? [] : items.filter((i) => inRunFilter(i, filter) && matches(i, needle, index, accounts))), [items, filter, needle, index, accounts]);
    const kept = useMemo(() => (filter === "kept" && preview ? preview.kept.filter((i) => hasText([i.counterparty, i.remittance, keptCategory(i, index)], needle)) : []), [preview, filter, needle, index]);
    const outcome = useMemo(() => runOutcome(items, choice), [items, choice]);
    const selection = useMemo(() => shownState(shown, choice), [shown, choice]);
    const chosenRule = ruleId === undefined ? undefined : rules.find((r) => r.id === ruleId);
    const chosenTopic = topicId === undefined ? undefined : topics.find((t) => t.id === topicId);
    const chosenCounts = chosenRule && ruleCounts?.get(chosenRule.id);
    const isTopic = topicId !== undefined;
    const scopeName = isTopic ? (chosenTopic?.name ?? "") : chosenRule ? chosenRule.name || chosenRule.query : "";
    const missing = isTopic ? topicList !== undefined && !chosenTopic : ruleList !== undefined && !chosenRule;

    const check = async (keep?: { items: RuleRunItem[]; choice: RunChoice }) => {
        setBusy(true);
        setError("");
        try {
            const next = await call(routes.previewRules, { query: { ruleId, topicId, mode } });
            setChoice(keep ? carryChoice(keep.items, next.items, keep.choice) : NO_CHOICE);
            setPreview(next);
            setFilter("all");
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    const commit = async () => {
        if (!preview) return;
        setError("");
        setNotice("");
        let stale = false;
        const r = await action.run(() => call(routes.applyRules, { body: { ruleId, topicId, mode, planHash: preview.planHash, deviations: deviationsOf(items, choice) } }), {
            topics: ["transactions", "categories", "rules", "activity"],
            onError: (err: unknown) => {
                if (err instanceof ApiFailure && err.is("rule_plan_stale")) {
                    stale = true;
                    return true;
                }
                setError(errorText(err));
                return true;
            },
        });
        if (stale) {
            setNotice("Seit der Prüfung hat sich etwas geändert. Das ist der neue Stand, gespeichert wurde nichts.");
            await check({ items, choice });
        } else if (r) setWritten(r.changed);
    };

    const restart = () => {
        setPreview(null);
        setChoice(NO_CHOICE);
        setWritten(null);
        setNotice("");
        setError("");
    };

    const toRules = () => void navigate({ to: "/settings", search: { tab: "rules" } });

    const step = preview ? 1 : 0;
    const parts = [
        outcome.byKind.fill ? `${outcome.byKind.fill.toLocaleString("de-DE")} ergänzen` : "",
        outcome.byKind.change ? `${outcome.byKind.change.toLocaleString("de-DE")} ändern` : "",
        outcome.byKind.reset ? `${outcome.byKind.reset.toLocaleString("de-DE")} zurücksetzen` : "",
        outcome.byKind.create ? `${outcome.byKind.create.toLocaleString("de-DE")} mit neuer Gegenbuchung` : "",
        outcome.left ? `${outcome.left.toLocaleString("de-DE")} nicht gewählt` : "",
    ].filter(Boolean).join(", ");

    if (written !== null) {
        return (
            <div className="imp-page">
                <section className="panel imp-done">
                    <span className="imp-done-ic"><Ic icon={Check} size={22} /></span>
                    <h2>{plural(written, "Umsatz", "Umsätze")} geändert</h2>
                    <div className="actions">
                        <button type="button" className="btn btn-ghost" onClick={restart}>Erneut prüfen</button>
                        <button type="button" className="btn btn-primary" onClick={toRules}>Zu den Regeln</button>
                    </div>
                </section>
            </div>
        );
    }

    return (
        <>
            <PageHead
                icon={Wand2}
                title={isTopic ? "Thema ausführen" : "Regel ausführen"}
                sub={preview ? "Wähle, welche Änderungen übernommen werden." : `Wendet ${isTopic ? "die Regeln des Themas" : "die Regel"} auf bereits vorhandene Umsätze an.`}
            />
            <div className={`imp-page ${preview ? "wide" : ""}`}>
                <Steps steps={STEPS} at={step} onPick={() => restart()} />
                {!preview && (
                    <>
                        <section className="panel imp-file run-scope">
                            {missing && <Hint tone="bad">{isTopic ? "Dieses Thema gibt es nicht mehr." : "Diese Regel gibt es nicht mehr."}</Hint>}
                            {(chosenRule || chosenTopic) && (
                                <div className="run-field">
                                    <span className="flabel">{isTopic ? "Thema" : "Regel"}</span>
                                    <div className="run-rule">
                                        {chosenTopic && <b>{scopeName}</b>}
                                        {chosenRule && <RuleSummary rule={chosenRule} />}
                                        <p className="muted small">{/* Keeps its line until the numbers are there */ chosenRule ? (chosenCounts ? ruleText(chosenCounts) : "\u00a0") : chosenTopic && topicText(chosenTopic, actingRules(topics, rules).filter((r) => r.topicId === chosenTopic.id).length)}</p>
                                    </div>
                                </div>
                            )}
                            <fieldset className="run-modes">
                                <legend className="flabel">Welche Werte dürfen sich ändern?</legend>
                                <label className="check-row">
                                    <input type="radio" name="run-mode" checked={mode === "empty"} onChange={() => setMode("empty")} />
                                    <span><b>{MODE_TEXT.empty}</b><small>Vorhandene Werte bleiben.</small></span>
                                </label>
                                <label className="check-row">
                                    <input type="radio" name="run-mode" checked={mode === "all"} onChange={() => setMode("all")} />
                                    <span><b>{MODE_TEXT.all}</b><small>Aktualisiert auch frühere Ergebnisse von Regeln. Eigene Werte änderst du nur, wenn du sie wählst.</small></span>
                                </label>
                            </fieldset>
                            {error && <Hint tone="bad">{error}</Hint>}
                        </section>
                        <ModalFooter bar="narrow" aside={<Button className="btn-ghost" icon={ArrowLeft} onClick={toRules}>Zurück</Button>}>
                            <Button className="btn-primary" icon={Wand2} busy={busy} disabled={!chosenRule && !chosenTopic} onClick={() => void check()}>Änderungen anzeigen</Button>
                        </ModalFooter>
                    </>
                )}
                {preview && (
                    <div className="rv">
                        <div className="rv-head">
                            <span>
                                <span><b>{isTopic ? `Thema „${scopeName}“` : scopeName}</b> · {MODE_TEXT[mode]}</span>
                                <small>{plural(items.length, "Umsatz ändert", "Umsätze ändern")} sich, {preview.unchanged.toLocaleString("de-DE")} {preview.unchanged === 1 ? "bleibt" : "bleiben"} gleich</small>
                            </span>
                        </div>
                        {notice && <Hint>{notice}</Hint>}
                        <div className="rv-tools">
                            <label className="search">
                                <Ic icon={Search} />
                                <input type="search" placeholder="Gegenseite, Verwendungszweck oder neuer Wert" aria-label="Änderungen durchsuchen" autoComplete="off" spellCheck={false} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && search && setSearch("")} />
                                {search && (
                                    <Tip label="Suche leeren" keys={["Esc"]}>
                                        <button type="button" className="search-clear" aria-label="Suche leeren" onClick={() => setSearch("")}>
                                            <Ic icon={X} size={15} strokeWidth={2.2} />
                                        </button>
                                    </Tip>
                                )}
                            </label>
                            <div className="seg rv-filter" role="group" aria-label="Änderungen filtern">
                                {FILTERS.map((f) => (
                                    <button key={f.filter} type="button" className={f.tone} aria-pressed={filter === f.filter} disabled={!counts[f.filter] && f.filter !== "all"} onClick={() => setFilter(f.filter)}>
                                        {f.label} <b>{counts[f.filter].toLocaleString("de-DE")}</b>
                                    </button>
                                ))}
                                <button type="button" aria-pressed={filter === "kept"} disabled={!preview.unchanged} onClick={() => setFilter("kept")}>
                                    Unverändert <b>{preview.unchanged.toLocaleString("de-DE")}</b>
                                </button>
                            </div>
                        </div>
                        {filter === "kept" ? (
                            <section className="panel rv-panel" aria-label="Unverändert">
                                <div className="rv-list-head">
                                    <span className="muted small">Bereits zugeordnet oder von diesem Lauf nicht betroffen</span>
                                    <span className="faint small">{plural(kept.length, "Umsatz", "Umsätze")}</span>
                                </div>
                                {kept.length ? <KeptList items={kept} index={index} /> : <p className="muted rv-empty">Kein Umsatz passt zur Suche.</p>}
                            </section>
                        ) : (
                            <section className="panel rv-panel" aria-label="Änderungen">
                                <div className="rv-list-head">
                                    <label className="check-row">
                                        <input
                                            type="checkbox"
                                            disabled={!shown.length}
                                            checked={selection.all}
                                            ref={(el) => {
                                                if (el) el.indeterminate = selection.some;
                                            }}
                                            onChange={() => setChoice(toggleShown(shown, choice))}
                                        />
                                        <span>Alle angezeigten</span>
                                    </label>
                                    <span className="faint small">{shown.length.toLocaleString("de-DE")} Umsätze · {selection.chosen.toLocaleString("de-DE")} gewählt</span>
                                </div>
                                {shown.length ? <RunList key={filter} items={shown} index={index} accounts={accounts} choice={choice} onChoice={setChoice} /> : <p className="muted rv-empty">{items.length ? "Keine Änderung passt zur Suche." : "Nichts zu übernehmen."}</p>}
                            </section>
                        )}
                        {error && <Hint tone="bad">{error}</Hint>}
                        <ModalFooter
                            bar
                            aside={<Button className="btn-ghost" icon={ArrowLeft} onClick={restart}>Zurück</Button>}
                            info={
                                <span className="muted rv-summary">
                                    {parts || (items.length ? "Nichts gewählt" : "Keine Änderungen nötig")}
                                    {outcome.replaces > 0 && <>, <b>{plural(outcome.replaces, "Wert", "Werte")} ersetzen (nicht rückgängig)</b></>}
                                </span>
                            }
                        >
                            {outcome.chosen > 0 ? (
                                <Button className="btn-primary" icon={Check} busy={action.pending || busy} onClick={() => void commit()}>
                                    {plural(outcome.chosen, "Umsatz", "Umsätze")} übernehmen
                                </Button>
                            ) : (
                                <Button className="btn-primary" icon={Check} busy={busy} onClick={toRules}>
                                    {items.length ? "Ohne Änderungen beenden" : "Fertig"}
                                </Button>
                            )}
                        </ModalFooter>
                    </div>
                )}
            </div>
        </>
    );
}
