import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronRight, Folder, Tag } from "lucide-react";
import { CARD_LABELS, CARD_TYPES, routes, type AccountScope, type Card, type CardGroupFilter, type CardType } from "@mbm/shared";
import { call } from "../../lib/api";
import { setCardsInCache, useAccounts, useAction, useGroups, useProfile } from "../../lib/queries";
import { groupRows, type GroupCardConfig } from "../../lib/tree";
import { ui } from "../../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../../components/common";
import { Ic } from "../../components/icons";
import { Field } from "../../components/form";
import { Picker, PickerButton } from "../../components/pickers";
import { ScopePicker } from "../../components/ScopePicker";
import { useCategoryItems, useScopeItems, type PickItem } from "../../components/pickItems";
import { PERIOD_LABELS, type Period } from "./period";
import { Select } from "../../components/Select";

const CARD_HINTS: Record<CardType, string> = {
    balance: "Kontostand eines Kontos, einer Gruppe oder aller Konten mit Verlauf",
    recent: "Die neuesten Umsätze, auf Wunsch nur einer Kategorie oder vorgemerkte",
    groups: "Kontogruppen mit ihren Salden",
    cashflow: "Eingänge und Ausgaben eines Zeitraums, ohne Umbuchungen; Erstattungen in Ausgaben-Kategorien senken die Ausgaben",
    upcoming: "Anstehende Termin- und Daueraufträge",
    category: "Summe einer Kategorie im Zeitraum, aufgeteilt nach Unterkategorien",
    dates: "Kommende Termine aus den Infos der Konten und Kontogruppen",
};

const GROUP_FILTER_LABELS: Record<CardGroupFilter, string> = { show: "Anzeigen", only: "Nur diese", hide: "Ausblenden" };

const GROUP_FILTERS = [
    { key: "empty", label: "Gruppen ohne Konten" },
    { key: "closed", label: "Gruppen mit nur aufgelösten Konten" },
] as const;

export function AddCardDialog() {
    const action = useAction();
    const add = async (type: CardType) => {
        const card = await action.run(() => call(routes.createCard, { body: { type } }), { ok: `Karte „${CARD_LABELS[type]}“ hinzugefügt` });
        if (card) {
            setCardsInCache((cs) => [...cs, card]);
            ui.open({ kind: "cardSettings", cardId: card.id });
        }
    };
    return (
        <Modal title="Karte hinzufügen" onClose={() => ui.close()}>
            <p className="muted">Jeder Kartentyp lässt sich mehrfach mit eigenen Einstellungen anlegen.</p>
            <div className="kind-list">
                {CARD_TYPES.map((t) => (
                    <button key={t} className="bank-item" onClick={() => void add(t)}>
                        <span className="acc-ic"><Ic icon={Check} size={16} /></span>
                        <span>
                            <b>{CARD_LABELS[t]}</b>
                            <small>{CARD_HINTS[t]}</small>
                        </span>
                        <Ic icon={ChevronRight} size={16} />
                    </button>
                ))}
            </div>
        </Modal>
    );
}

export function CardSettingsDialog({ cardId }: { cardId: number }) {
    const profile = useProfile();
    const card = profile.data?.cards.find((c) => c.id === cardId);
    useCloseDialogWhenGone(profile.isSuccess && !card, GONE.card);
    if (!card) return null;
    return <CardForm card={card} />;
}

function CardForm({ card }: { card: Card }) {
    const [title, setTitle] = useState(card.title ?? "");
    const [cfg, setCfg] = useState<Record<string, unknown>>(card.config);
    const scopes = useScopeItems();
    const groupItems = useMemo(() => scopes.filter((x) => x.value.startsWith("group:")), [scopes]);
    const rootItems = useMemo(() => [{ value: "top", label: "Oberste Ebene", top: true }, ...groupItems], [groupItems]);
    const cats = useCategoryItems();
    const allCats = useCategoryItems({ all: true });
    const action = useAction();
    const set = (k: string, v: unknown) => setCfg((c) => ({ ...c, [k]: v }));
    const has = (k: string) => k in card.config;

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        const r = await action.run(() => call(routes.updateCard, { params: { id: card.id }, body: { title: title.trim() || null, config: cfg } }), { ok: "Karte gespeichert" });
        if (r) {
            setCardsInCache((cs) => cs.map((c) => (c.id === r.id ? r : c)));
            ui.close();
        }
    };

    return (
        <Modal title={`Karte einstellen · ${CARD_LABELS[card.type]}`} onClose={() => ui.close()} narrow>
            <form className="form-grid" onSubmit={save} noValidate>
                <div className="field">
                    <label className="flabel" htmlFor="cd-title">Titel</label>
                    <input className="inp inp-sm" id="cd-title" placeholder={CARD_LABELS[card.type]} value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                {has("scope") && (
                    <Field id="cd-scope" label="Konten">
                        <ScopePicker id="cd-scope" value={cfg.scope as AccountScope} onChange={(v) => set("scope", v)} />
                    </Field>
                )}
                {card.type === "category" && (
                    <Field id="cd-cat" label="Kategorie">
                        <ItemPicker
                            id="cd-cat"
                            items={cats}
                            value={cfg.categoryId == null ? "" : String(cfg.categoryId)}
                            onPick={(v) => set("categoryId", Number(v))}
                            placeholder="Kategorie suchen …"
                            empty="Kategorie wählen"
                            fallback={<Ic icon={Tag} size={14} />}
                        />
                    </Field>
                )}
                {card.type === "recent" && (
                    <>
                        <Field id="cd-rcat" label="Kategorie">
                            <ItemPicker
                                id="cd-rcat"
                                items={allCats}
                                value={cfg.categoryId == null ? "all" : String(cfg.categoryId)}
                                onPick={(v) => set("categoryId", v === "all" ? null : Number(v))}
                                placeholder="Kategorie suchen …"
                                fallback={<Ic icon={Tag} size={14} />}
                            />
                        </Field>
                        <div className="field">
                            <label className="flabel" htmlFor="cd-count">Anzahl</label>
                            <input className="inp inp-sm" id="cd-count" type="number" min={3} max={25} value={Number(cfg.count)} onChange={(e) => set("count", Math.min(25, Math.max(3, Number(e.target.value) || 8)))} />
                        </div>
                        <label className="check-row">
                            <input type="checkbox" checked={!!cfg.pendingOnly} onChange={(e) => set("pendingOnly", e.target.checked)} />
                            <span>Nur vorgemerkte Umsätze</span>
                        </label>
                    </>
                )}
                {card.type === "balance" && (
                    <>
                        <div className="field">
                            <span className="flabel">Zeitraum</span>
                            <div className="seg justify-self-start" role="group" aria-label="Zeitraum">
                                <button type="button" aria-pressed={cfg.days === 30} onClick={() => set("days", 30)}>30 Tage</button>
                                <button type="button" aria-pressed={cfg.days === 90} onClick={() => set("days", 90)}>90 Tage</button>
                            </div>
                        </div>
                        <label className="check-row">
                            <input type="checkbox" checked={!!cfg.forecast} onChange={(e) => set("forecast", e.target.checked)} />
                            <span>Prognose</span>
                        </label>
                    </>
                )}
                {card.type === "groups" && (
                    <>
                        <GroupSelection items={groupItems} cfg={cfg as unknown as GroupCardConfig} onChange={(ids) => set("groupIds", ids)} />
                        {cfg.groupIds === null && (
                            <>
                                <Field id="cd-root" label="Startknoten">
                                    <ItemPicker
                                        id="cd-root"
                                        items={rootItems}
                                        value={cfg.rootGroupId == null ? "top" : `group:${String(cfg.rootGroupId)}`}
                                        onPick={(v) => set("rootGroupId", v === "top" ? null : Number(v.slice(6)))}
                                        placeholder="Gruppe suchen …"
                                        fallback={<Ic icon={Folder} size={14} />}
                                    />
                                </Field>
                                <div className="field">
                                    <label className="flabel" htmlFor="cd-depth">Tiefe</label>
                                    <Select small id="cd-depth" value={String(cfg.depth)} options={[1, 2, 3, 4].map((d) => ({ value: String(d), label: `${d} ${d === 1 ? "Ebene" : "Ebenen"}` }))} onChange={(v) => set("depth", Number(v))} />
                                </div>
                                {GROUP_FILTERS.map(({ key, label }) => (
                                    <div className="field" key={key}>
                                        <span className="flabel">{label}</span>
                                        <div className="seg justify-self-start" role="group" aria-label={label}>
                                            {(Object.keys(GROUP_FILTER_LABELS) as CardGroupFilter[]).map((f) => (
                                                <button key={f} type="button" aria-pressed={cfg[key] === f} onClick={() => set(key, f)}>{GROUP_FILTER_LABELS[f]}</button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}
                    </>
                )}
                {has("period") && (
                    <div className="field">
                        <label className="flabel" htmlFor="cd-period">Zeitraum</label>
                        <Select small id="cd-period" value={String(cfg.period)} options={(Object.keys(PERIOD_LABELS) as Period[]).map((p) => ({ value: p, label: PERIOD_LABELS[p] }))} onChange={(v) => set("period", v)} />
                    </div>
                )}
                {card.type === "upcoming" && (
                    <div className="field">
                        <label className="flabel" htmlFor="cd-days">Zeitraum (Tage)</label>
                        <input className="inp inp-sm" id="cd-days" type="number" min={7} max={90} value={Number(cfg.days)} onChange={(e) => set("days", Math.min(90, Math.max(7, Number(e.target.value) || 30)))} />
                    </div>
                )}
                {card.type === "dates" && (
                    <>
                        <div className="field">
                            <label className="flabel" htmlFor="cd-days">Zeitraum (Tage)</label>
                            <input className="inp inp-sm" id="cd-days" type="number" min={7} max={365} value={Number(cfg.days)} onChange={(e) => set("days", Math.min(365, Math.max(7, Number(e.target.value) || 90)))} />
                        </div>
                        <div className="field">
                            <label className="flabel" htmlFor="cd-count">Anzahl</label>
                            <input className="inp inp-sm" id="cd-count" type="number" min={1} max={20} value={Number(cfg.count)} onChange={(e) => set("count", Math.min(20, Math.max(1, Number(e.target.value) || 5)))} />
                        </div>
                    </>
                )}
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Check}>
                        Speichern
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

/**
 * Whether the card follows the levels of the tree (`null`) or shows just picked groups. Picking starts
 * with the groups the card shows so far, and a choice survives switching back and forth.
 */
function GroupSelection({ items, cfg, onChange }: { items: PickItem[]; cfg: GroupCardConfig; onChange: (ids: number[] | null) => void }) {
    const groups = useGroups().data;
    const accounts = useAccounts().data;
    const [last, setLast] = useState(cfg.groupIds);
    const ids = cfg.groupIds;
    // Dissolved groups do not count and are dropped with the next change
    const values = (ids ?? []).map((id) => `group:${id}`).filter((v) => items.some((x) => x.value === v));
    const pick = (next: number[]) => {
        setLast(next);
        onChange(next);
    };
    const start = () => {
        if (ids !== null || !groups || !accounts) return;
        // Like the card: a dissolved start node counts as the top level
        const rootGroupId = groups.some((g) => g.id === cfg.rootGroupId) ? cfg.rootGroupId : null;
        pick(last ?? groupRows(groups, accounts, { ...cfg, rootGroupId }).map((r) => r.group.id));
    };
    const toggle = (v: string) => pick((values.includes(v) ? values.filter((x) => x !== v) : [...values, v]).map((x) => Number(x.slice(6))));
    const names = items.filter((x) => values.includes(x.value)).map((x) => x.label);
    return (
        <>
            <div className="field">
                <span className="flabel">Auswahl</span>
                <div className="seg justify-self-start" role="group" aria-label="Auswahl">
                    <button type="button" aria-pressed={ids === null} onClick={() => onChange(null)}>Nach Ebenen</button>
                    <button
                        type="button"
                        aria-pressed={ids !== null}
                        // The groups shown so far are known only with the accounts
                        disabled={!groups || !accounts}
                        onClick={start}
                    >
                        Einzeln
                    </button>
                </div>
            </div>
            {ids !== null && (
                <Field id="cd-groups" label="Kontogruppen">
                    <Picker
                        items={items}
                        selected={values}
                        onPick={toggle}
                        placeholder="Gruppe suchen …"
                        trigger={
                            <PickerButton id="cd-groups" set={names.length > 0} icon={<Ic icon={Folder} size={14} />}>
                                {names.length === 0 ? "Gruppen wählen" : names.length === 1 ? names[0] : `${names.length} Gruppen`}
                            </PickerButton>
                        }
                    />
                </Field>
            )}
        </>
    );
}

/** A picker over `items` whose trigger shows the chosen item with its symbol. */
function ItemPicker({ id, items, value, onPick, placeholder, empty = "", fallback }: { id: string; items: PickItem[]; value: string; onPick: (v: string) => void; placeholder: string; empty?: string; fallback: ReactNode }) {
    const item = items.find((x) => x.value === value);
    return (
        <Picker
            items={items}
            value={value}
            onPick={onPick}
            placeholder={placeholder}
            trigger={
                <PickerButton id={id} set={!!item && value !== "all" && value !== "top"} icon={item?.icon ?? fallback}>
                    {item?.label ?? empty}
                </PickerButton>
            }
        />
    );
}
