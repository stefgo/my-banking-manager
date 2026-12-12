// The side a category counts on in income and expenses (plans/kategorie-art.md): words and menu choices.

import type { CategoryFlow } from "@mbm/shared";

/** How a side reads after "zählt": "zählt als Ausgabe". */
export const FLOW_TEXT: Record<CategoryFlow, string> = { sign: "nach Vorzeichen", income: "als Einnahme", expense: "als Ausgabe" };

const FLOWS: CategoryFlow[] = ["sign", "income", "expense"];

/** One entry of the menu: its words, whether it holds now and the side it stores (null: that of the parent). */
export interface FlowChoice {
    label: string;
    checked: boolean;
    flow: CategoryFlow | null;
}

/**
 * The choices for a category with its own side `own` below a parent counting on `parentFlow` (null on the top level).
 * Below the top it may count as its parent does; on the top level having no side means by sign, so that is stored.
 */
export function flowChoices(own: CategoryFlow | null, parentFlow: CategoryFlow | null): FlowChoice[] {
    const top = parentFlow === null;
    const current = own ?? (top ? "sign" : null);
    return [
        ...(top ? [] : [{ label: `Zählt wie übergeordnet (${FLOW_TEXT[parentFlow]})`, checked: current === null, flow: null }]),
        ...FLOWS.map((flow) => ({ label: `Zählt ${FLOW_TEXT[flow]}`, checked: current === flow, flow: top && flow === "sign" ? null : flow })),
    ];
}
