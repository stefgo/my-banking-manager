import { useState } from "react";
import { Trash2 } from "lucide-react";
import { routes, TEXT_LIMITS, type RuleTopic, type RuleTopicMode } from "@mbm/shared";
import { call } from "../lib/api";
import { fieldProps } from "../lib/fields";
import { plural } from "../lib/format";
import { useAction, useRules, useRuleTopics } from "../lib/queries";
import { TOPIC_MODE_TEXT } from "../lib/ruleTopics";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../components/common";
import { ChoiceItem, ChoiceList } from "../components/Choice";
import { Field } from "../components/form";
import { Select } from "../components/Select";

/** The topic a dialog is about; the dialog closes when it is gone. */
function useTopic(topicId: number | undefined): RuleTopic | undefined {
    const topics = useRuleTopics();
    const topic = topics.data?.find((t) => t.id === topicId);
    useCloseDialogWhenGone(topics.isSuccess && topicId !== undefined && !topic, GONE.ruleTopic);
    return topic;
}

/** Adds a topic of rules, or changes the name and the mode of one. */
export function RuleTopicDialog({ topicId }: { topicId?: number }) {
    const topic = useTopic(topicId);
    if (topicId !== undefined && !topic) return null;
    return <TopicForm topic={topic} />;
}

function TopicForm({ topic }: { topic: RuleTopic | undefined }) {
    const [name, setName] = useState(topic?.name ?? "");
    const [mode, setMode] = useState<RuleTopicMode>(topic?.mode ?? "first");
    const [error, setError] = useState<string | undefined>();
    const action = useAction();
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return setError("Bitte einen Namen eingeben.");
        const body = { name: name.trim(), mode };
        const ok = await action.succeeds(() => (topic ? call(routes.updateRuleTopic, { params: { id: topic.id }, body }) : call(routes.createRuleTopic, { body })), {
            topics: ["rules"],
            ok: topic ? "Thema gespeichert" : "Thema angelegt",
        });
        if (ok) ui.close();
    };
    return (
        <Modal title={topic ? "Thema bearbeiten" : "Thema hinzufügen"} onClose={() => ui.close()} narrow>
            <form className="form-grid" onSubmit={submit} noValidate>
                <Field id="rt-name" label="Name" error={error}>
                    <input className="inp" autoComplete="off" autoFocus maxLength={TEXT_LIMITS.ruleTopic} placeholder="z. B. Kategorien" value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("rt-name", error)} />
                </Field>
                <ChoiceList label="Welche Regeln wirken" value={mode} onChange={setMode}>
                    <ChoiceItem value="first" title={TOPIC_MODE_TEXT.first} text="Von oben nach unten; danach ist das Thema fertig. Gut für Kategorien und für Ausnahmen vor allgemeinen Regeln." />
                    <ChoiceItem value="all" title={TOPIC_MODE_TEXT.all} text="Jede ergänzt, was noch fehlt; Textänderungen bauen aufeinander auf. Gut zum Bereinigen von Texten." />
                </ChoiceList>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending}>{topic ? "Speichern" : "Hinzufügen"}</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

/** Deletes a topic; its rules move to another one. */
export function DeleteRuleTopicDialog({ topicId }: { topicId: number }) {
    const topic = useTopic(topicId);
    const others = (useRuleTopics().data ?? []).filter((t) => t.id !== topicId);
    const n = (useRules().data ?? []).filter((r) => r.topicId === topicId).length;
    const [picked, setPicked] = useState<number | null>(null);
    const action = useAction();
    if (!topic) return null;
    const moveTo = others.find((t) => t.id === picked)?.id ?? others[0]?.id;
    const submit = async () => {
        const ok = await action.succeeds(() => call(routes.deleteRuleTopic, { params: { id: topicId }, query: n ? { moveTo } : {} }), { topics: ["rules"], ok: "Thema gelöscht" });
        if (ok) ui.close();
    };
    return (
        <Modal title={`Thema „${topic.name}“ löschen?`} onClose={() => ui.close()} narrow>
            <div className="form-grid wide roomy">
                {n === 0 ? (
                    <p className="muted">Das Thema hat keine Regeln.</p>
                ) : (
                    <>
                        <p className="muted">{plural(n, "Regel bleibt", "Regeln bleiben")} erhalten und {n === 1 ? "kommt" : "kommen"} an das Ende des gewählten Themas. Dort {n === 1 ? "kann sie" : "können sie"} anders wirken als bisher.</p>
                        <label className="run-field">
                            <span className="flabel">Regeln verschieben nach</span>
                            <Select ariaLabel="Regeln verschieben nach" value={String(moveTo)} options={others.map((t) => ({ value: String(t.id), label: t.name }))} onChange={(v) => setPicked(Number(v))} />
                        </label>
                    </>
                )}
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-danger" icon={Trash2} busy={action.pending} onClick={() => void submit()}>Löschen</Button>
                </ModalFooter>
            </div>
        </Modal>
    );
}
