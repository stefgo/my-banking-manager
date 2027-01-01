import { useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, GripVertical, MoveRight, Pencil, Plus, RotateCcw, Search, Trash2, Wand2 } from "lucide-react";
import { routes, SUPPLIED_RULES, type Rule, type RuleCounts, type RuleTopic } from "@mbm/shared";
import { call } from "../lib/api";
import { useAction, useRuleCounts, useRules, useRuleTopics } from "../lib/queries";
import { plural } from "../lib/format";
import { openRunRules, takeRuleIntent, type RuleIntent } from "../lib/rules";
import { givenText, movedTo, orderWith, rulesByTopic, TOPIC_MODE_TEXT } from "../lib/ruleTopics";
import { ui } from "../lib/ui";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { Empty, Switch } from "../components/common";
import { Ic } from "../components/icons";
import { Loaded } from "../components/Loaded";
import { RuleSummary } from "../components/RuleSummary";
import type { MenuEntry } from "../lib/menus";
import { MenuButton } from "../components/menu";
import { RuleForm, type RuleValues } from "./RuleForm";

const route = getRouteApi("/settings");

export function RulesTab() {
    const rulesQuery = useRules();
    const rules = rulesQuery.data ?? [];
    const topicsQuery = useRuleTopics();
    const topics = topicsQuery.data ?? [];
    const action = useAction();
    // Opened from a booking: one rule to edit, or a form filled in from it
    const [intent] = useState<RuleIntent | null>(() => takeRuleIntent());
    const [editing, setEditing] = useState<number | null>(intent?.kind === "edit" ? intent.ruleId : null);
    const [draft, setDraft] = useState(intent?.kind === "draft" ? intent.draft : undefined);
    // Changes to a stored rule the user still checks (e.g. "Zahlung suchen ergänzen"); only for the first edit
    const [patch, setPatch] = useState(intent?.kind === "edit" ? intent.patch : undefined);
    const stopEditing = () => {
        setEditing(null);
        setPatch(undefined);
    };
    const { new: adding } = route.useSearch();
    const navigate = useNavigate();
    const formOpen = adding === true || draft !== undefined;
    const closeForm = () => {
        setDraft(undefined);
        if (adding) void navigate({ to: "/settings", search: { tab: "rules" }, replace: true });
    };
    // Dragging a rule: where it comes from and where it would land
    const [dragged, setDragged] = useState<number | null>(null);
    const [dropAt, setDropAt] = useState<{ topicId: number; rule: { id: number; pos: "before" | "after" } | null } | null>(null);
    // Topics start closed; one whose rule was just added or edited opens, so the rule stays in sight
    const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
    // Counting takes the server a while: the rules show at once, the numbers follow where rules are in sight
    const counts = useRuleCounts(rules.some((r) => opened.has(r.topicId) || r.id === editing)).data;
    const openTopic = (id: number) => setOpened((prev) => new Set(prev).add(id));

    const create = async (values: RuleValues, run: boolean) => {
        const r = await action.run(() => call(routes.createRule, { body: values }), { topics: ["rules"], ok: "Regel angelegt" });
        if (!r) return;
        openTopic(r.topicId);
        if (run) openRunRules({ rule: r.id });
        else closeForm();
    };

    const update = async (rule: Rule, values: RuleValues, run: boolean) => {
        const r = await action.run(() => call(routes.updateRule, { params: { id: rule.id }, body: values }), { topics: ["rules"], ok: "Regel gespeichert" });
        if (!r) return;
        stopEditing();
        openTopic(r.topicId);
        if (run && r.active) openRunRules({ rule: r.id });
    };

    const order = (topicId: number, ids: number[]) => void action.run(() => call(routes.orderRules, { body: { topicId, ids } }), { topics: ["rules"] });
    const orderTopics = (from: number, to: number) => void action.run(() => call(routes.orderRuleTopics, { body: { ids: movedTo(topics.map((t) => t.id), from, to) } }), { topics: ["rules"] });
    const endDrag = () => {
        setDragged(null);
        setDropAt(null);
    };
    const drop = (topicId: number, ids: number[]) => {
        const next = dragged !== null && dropAt?.topicId === topicId ? orderWith(ids, dragged, dropAt.rule) : null;
        if (next) order(topicId, next);
        endDrag();
    };
    const missing = SUPPLIED_RULES.filter((k) => !rules.some((r) => r.supplied === k)).length;
    const restore = () => void action.run(() => call(routes.restoreRules), { topics: ["rules"], ok: missing === 1 ? "Regel wiederhergestellt" : "Regeln wiederhergestellt" });
    const toggle = (id: number) => {
        const next = new Set(opened);
        if (!next.delete(id)) next.add(id);
        setOpened(next);
    };

    return (
        <>
            {formOpen && (
                <section className="panel">
                    <div className="panel-head">
                        <h3>Neue Regel</h3>
                    </div>
                    <RuleForm key={draft?.topicId} initial={draft} canRun onSubmit={create} onCancel={closeForm} autoFocus placeFirst={draft?.placeFirst} gap={draft?.gap} note={draft?.note} />
                </section>
            )}
            {rules.length > 0 && (
                <p className="muted small rules-note">
                    Regeln wirken einmal auf neue Umsätze von der Bank und aus CSV-Dateien. Alle Themen laufen von oben nach unten; bei Kategorie und Gegenbuchung gilt die oberste Regel, die eine liefert. Vorhandene
                    Umsätze ändern sich erst, wenn du Regeln ausführst.
                </p>
            )}
            <Loaded of={[rulesQuery, topicsQuery]} what="Regeln" plain />
            {rulesQuery.data?.length === 0 && (
                <section className="panel">
                    <Empty icon={Wand2} title="Noch keine Regeln" text="Lege über „Regel hinzufügen“ eine an, speichere eine Suche in den Umsätzen als Regel oder ordne einen Umsatz zu und lass MBM die Zuordnung merken." />
                </section>
            )}
            {rulesQuery.isSuccess &&
                (rules.length > 0 || topics.length > 1) &&
                rulesByTopic(topics, rules).map(({ topic, rules: own }, at) => {
                    const ids = own.map((r) => r.id);
                    // A rule being edited stays in sight
                    const open = opened.has(topic.id) || ids.includes(editing ?? -1);
                    const toEnd = dropAt?.topicId === topic.id && dropAt.rule === null;
                    return (
                        <section
                            key={topic.id}
                            className={`panel list-panel topic ${topic.active ? "" : "off"} ${toEnd ? "drop-into" : ""}`}
                            aria-label={`Thema ${topic.name}`}
                            // Beside its rules, also when empty or closed: to the end
                            onDragOver={(e) => {
                                if (dragged === null) return;
                                e.preventDefault();
                                setDropAt({ topicId: topic.id, rule: null });
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                drop(topic.id, ids);
                            }}
                        >
                            <TopicHead
                                topic={topic}
                                count={own.length}
                                index={at}
                                topics={topics.length}
                                open={open}
                                onToggle={() => toggle(topic.id)}
                                onMove={(to) => orderTopics(at, to)}
                                onAdd={() => {
                                    setDraft({ query: "", categoryId: null, edits: [], topicId: topic.id });
                                    window.scrollTo({ top: 0 });
                                }}
                            />
                            {open && own.length === 0 && <p className="muted small topic-empty">Noch keine Regeln in diesem Thema.</p>}
                            {open &&
                                own.map((r, i) =>
                                    editing === r.id ? (
                                        <div key={r.id} className="rule-edit">
                                            <RuleForm
                                                initial={patch ? { ...r, ...(patch.extracts ? { extracts: patch.extracts } : {}), ...(patch.create !== undefined ? { create: patch.create } : {}) } : r}
                                                ruleId={r.id}
                                                canRun={r.active && topic.active}
                                                onSubmit={(values, run) => update(r, values, run)}
                                                onCancel={() => {
                                                    stopEditing();
                                                    openTopic(topic.id);
                                                }}
                                                note={patch?.note}
                                                autoFocus
                                            />
                                        </div>
                                    ) : (
                                        <RuleRow
                                            key={r.id}
                                            r={r}
                                            counts={counts?.get(r.id)}
                                            topic={topic}
                                            others={topics.filter((t) => t.id !== topic.id)}
                                            index={i}
                                            count={own.length}
                                            onEdit={() => {
                                                setPatch(undefined);
                                                setEditing(r.id);
                                            }}
                                            onMove={(to) => order(topic.id, movedTo(ids, i, to))}
                                            drop={dropAt?.rule?.id === r.id ? dropAt.rule.pos : null}
                                            drag={{
                                                onDragStart: (e) => {
                                                    setDragged(r.id);
                                                    e.dataTransfer.setData("mbm/rule", String(r.id));
                                                    e.dataTransfer.effectAllowed = "move";
                                                },
                                                onDragOver: (e) => {
                                                    if (dragged === null) return;
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    const box = e.currentTarget.getBoundingClientRect();
                                                    setDropAt({ topicId: topic.id, rule: { id: r.id, pos: e.clientY - box.top < box.height / 2 ? "before" : "after" } });
                                                },
                                                onDragLeave: () => setDropAt(null),
                                                onDragEnd: endDrag,
                                            }}
                                        />
                                    ),
                                )}
                        </section>
                    );
                })}
            {rulesQuery.isSuccess && missing > 0 && (
                <p className="muted small rules-note">
                    {missing === 1 ? "Eine mitgelieferte Regel" : "Die mitgelieferten Regeln"} für Umbuchungen zwischen deinen Konten {missing === 1 ? "fehlt" : "fehlen"}.{" "}
                    <button type="button" className="link" onClick={restore}>
                        <Ic icon={RotateCcw} size={13} /> Wiederherstellen
                    </button>
                </p>
            )}
        </>
    );
}

/** The head of a topic: what acts in it, its switch, and its actions in "…". */
function TopicHead({ topic, count, index, topics, open, onToggle, onMove, onAdd }: { topic: RuleTopic; count: number; index: number; topics: number; open: boolean; onToggle: () => void; onMove: (to: number) => void; onAdd: () => void }) {
    const action = useAction();
    const menu: MenuEntry[] = [
        { label: "Regel hinzufügen", icon: Plus, run: onAdd },
        { label: "Bearbeiten …", icon: Pencil, run: () => ui.open({ kind: "ruleTopic", topicId: topic.id }) },
        { label: "Thema ausführen", icon: Wand2, disabled: !topic.active || count === 0, run: () => openRunRules({ topic: topic.id }) },
        { separator: true },
        { label: "Nach oben", icon: ArrowUp, disabled: index === 0, run: () => onMove(index - 1) },
        { label: "Nach unten", icon: ArrowDown, disabled: index === topics - 1, run: () => onMove(index + 1) },
        { separator: true },
        { label: "Löschen …", icon: Trash2, danger: true, disabled: topics === 1, run: () => ui.open({ kind: "deleteRuleTopic", topicId: topic.id }) },
    ];
    return (
        <div className="topic-head">
            <button type="button" className="topic-name" aria-expanded={open} onClick={onToggle}>
                <Ic icon={open ? ChevronDown : ChevronRight} size={15} />
                <b>{topic.name}</b>
                <span className="muted small">
                    {plural(count, "Regel", "Regeln")} · {TOPIC_MODE_TEXT[topic.mode]}
                </span>
            </button>
            <Switch checked={topic.active} label={`Thema ${topic.name} aktiv`} onChange={(active) => void action.run(() => call(routes.updateRuleTopic, { params: { id: topic.id }, body: { active } }), { topics: ["rules"] })} />
            <MenuButton items={menu} label={`Weitere Aktionen für das Thema ${topic.name}`} />
        </div>
    );
}

type DragHandlers = Pick<React.HTMLAttributes<HTMLDivElement>, "onDragStart" | "onDragOver" | "onDragLeave" | "onDragEnd">;

/**
 * One rule: its switch and all actions in "…", including moving; the grip drags it. `counts` come later than the rule.
 */
function RuleRow({ r, counts, topic, others, index, count, onEdit, onMove, drop, drag }: { r: Rule; counts: RuleCounts | undefined; topic: RuleTopic; others: RuleTopic[]; index: number; count: number; onEdit: () => void; onMove: (to: number) => void; drop: "before" | "after" | null; drag: DragHandlers }) {
    const action = useAction();
    const open = useOpenTransactions();
    const show = () => void open({ kind: "query", q: r.query });
    const apply = () => openRunRules({ rule: r.id });
    const title = r.name || r.query;
    const given = counts && givenText(counts.given);
    const taken = counts && r.active && topic.active ? counts.hits - counts.wins : 0;
    const remove = () =>
        ui.confirm({
            title: `Regel „${title}“ löschen?`,
            text: "Vorhandene Umsätze bleiben unverändert. Das lässt sich nicht rückgängig machen.",
            confirm: "Löschen",
            danger: true,
            onConfirm: () => action.succeeds(() => call(routes.deleteRule, { params: { id: r.id } }), { topics: ["rules"], ok: "Regel gelöscht" }),
        });
    const menu: MenuEntry[] = [
        { label: "Bearbeiten", icon: Pencil, run: onEdit },
        { label: "In Umsätzen zeigen", icon: Search, run: show },
        { label: "Regel ausführen", icon: Wand2, disabled: !r.active || !topic.active, run: apply },
        { separator: true },
        { label: "Nach oben", icon: ArrowUp, disabled: index === 0, run: () => onMove(index - 1) },
        { label: "Nach unten", icon: ArrowDown, disabled: index === count - 1, run: () => onMove(index + 1) },
        ...(others.length
            ? [
                  {
                      label: "In anderes Thema",
                      icon: MoveRight,
                      items: others.map((t) => ({ label: t.name, run: () => void action.run(() => call(routes.updateRule, { params: { id: r.id }, body: { topicId: t.id } }), { topics: ["rules"], ok: `Nach „${t.name}“ verschoben` }) })),
                  },
              ]
            : []),
        { separator: true },
        { label: "Löschen", icon: Trash2, danger: true, run: remove },
    ];
    return (
        <div className={`rule ${r.active ? "" : "off"} ${drop ? `drop-${drop}` : ""}`} draggable {...drag}>
            <span className="grip" aria-hidden="true" title="Ziehen zum Verschieben">
                <Ic icon={GripVertical} size={14} />
            </span>
            <RuleSummary rule={r} />
            <span className="muted small r-hits" title={taken > 0 ? `${taken} davon erfasst eine Regel weiter oben` : undefined}>
                {counts && plural(counts.hits, "Umsatz", "Umsätze")}
                {taken > 0 && ` · ${taken} oben erfasst`}
                {given && <small className="r-given" title="Steht heute so in den Umsätzen. Welche Regel einen Text geändert hat, speichert MBM nicht.">{given}</small>}
            </span>
            <span className="card-tools">
                <Switch checked={r.active} label="Regel aktiv" onChange={(active) => void action.run(() => call(routes.updateRule, { params: { id: r.id }, body: { active } }), { topics: ["rules"] })} />
            </span>
            <MenuButton items={menu} label="Weitere Aktionen für die Regel" />
        </div>
    );
}
