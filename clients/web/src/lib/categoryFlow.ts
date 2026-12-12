// How a category counts in income and expenses (plans/kategorie-art.md, plans/kategorie-auswertung-menue.md):
// words, the choices of the menu "Auswertungen" and the menu itself, for the sidebar and the head of the category.

import { routes, type Category, type CategoryFlow } from "@mbm/shared";
import { call } from "./api";
import type { MenuEntry } from "./menus";
import type { useAction } from "./queries";
import { categoryPath, type CategoryIndex } from "./tree";

/** How a setting reads after "zählt" in a message: „Einkaufen“ zählt als Ausgabe. */
const FLOW_TEXT: Record<CategoryFlow, string> = { sign: "nach Vorzeichen", income: "als Einnahme", expense: "als Ausgabe", none: "nicht in Auswertungen" };

/** How a setting reads in a label: "Auswertungen: als Ausgabe", "Wie übergeordnet (zählt nicht)". */
const FLOW_SHORT: Record<CategoryFlow, string> = { sign: "nach Vorzeichen", income: "als Einnahme", expense: "als Ausgabe", none: "zählt nicht" };

const CHOICE_LABEL: Record<CategoryFlow, string> = { sign: "Nach Vorzeichen", income: "Als Einnahme", expense: "Als Ausgabe", none: "Nicht zählen" };

/** One entry of the choice: its words, whether it holds now and the setting it stores (null: that of the parent). */
export interface FlowChoice {
    label: string;
    checked: boolean;
    flow: CategoryFlow | null;
}

/**
 * The choices for a category with its own setting `own` below a parent counting `parentFlow` (null on the top level).
 * Below the top it may count as its parent does; on the top level having no setting means by sign, so that is stored.
 * "Nicht zählen" comes last, apart from the three ways of counting.
 */
export function flowChoices(own: CategoryFlow | null, parentFlow: CategoryFlow | null): FlowChoice[] {
    const top = parentFlow === null;
    const current = own ?? (top ? "sign" : null);
    const choice = (flow: CategoryFlow): FlowChoice => ({ label: CHOICE_LABEL[flow], checked: current === flow, flow: top && flow === "sign" ? null : flow });
    return [
        ...(top ? [] : [{ label: `Wie übergeordnet (${FLOW_SHORT[parentFlow]})`, checked: current === null, flow: null }]),
        choice("sign"),
        choice("income"),
        choice("expense"),
        choice("none"),
    ];
}

/** The entry of the menu of a category: "Auswertungen: als Ausgabe", "(übernommen)" when the parent's setting holds. */
export function flowMenuLabel(c: Pick<Category, "parentId" | "flow" | "effectiveFlow">): string {
    return `Auswertungen: ${FLOW_SHORT[c.effectiveFlow]}${c.parentId !== null && c.flow === null ? " (übernommen)" : ""}`;
}

/** The button in the head of a category: "Zählt als Ausgabe", "Zählt nicht". */
export function flowButtonText(flow: CategoryFlow): string {
    return flow === "none" ? "Zählt nicht" : `Zählt ${FLOW_SHORT[flow]}`;
}

/** The choices of category `c` as menu entries, each storing its setting. */
export function flowMenuItems(c: Category, idx: CategoryIndex, action: ReturnType<typeof useAction>): MenuEntry[] {
    const parentFlow = c.parentId !== null ? (idx.byId.get(c.parentId)?.effectiveFlow ?? "sign") : null;
    const set = (flow: CategoryFlow | null) =>
        void action.run(() => call(routes.updateCategory, { params: { id: c.id }, body: { flow } }), {
            topics: ["categories", "transactions"],
            ok: `„${c.name}“ zählt ${flow === null && parentFlow !== null ? `wie „${categoryPath(idx, c.parentId)}“ (${FLOW_SHORT[parentFlow]})` : FLOW_TEXT[flow ?? "sign"]}`,
        });
    const choices = flowChoices(c.flow, parentFlow);
    const entry = (x: FlowChoice): MenuEntry => ({ label: x.label, checked: x.checked, run: () => set(x.flow) });
    return [...choices.slice(0, -1).map(entry), { separator: true }, entry(choices.at(-1)!)];
}

/** The entry "Auswertungen: …" with its choices as a submenu. */
export function flowMenuEntry(c: Category, idx: CategoryIndex, action: ReturnType<typeof useAction>): MenuEntry {
    return { label: flowMenuLabel(c), items: flowMenuItems(c, idx, action) };
}
