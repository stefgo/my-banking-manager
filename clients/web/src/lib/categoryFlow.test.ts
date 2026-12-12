import { describe, expect, it } from "vitest";
import { category } from "../testing/fixtures";
import { flowButtonText, flowChoices, flowMenuEntry, flowMenuLabel } from "./categoryFlow";
import { indexCategories } from "./tree";

describe("flowChoices", () => {
    const picked = (choices: ReturnType<typeof flowChoices>) => choices.filter((c) => c.checked).map((c) => c.label);

    it("offers a top-level category the four settings, by sign when it has none", () => {
        const choices = flowChoices(null, null);
        expect(choices.map((c) => c.label)).toEqual(["Nach Vorzeichen", "Als Einnahme", "Als Ausgabe", "Nicht zählen"]);
        expect(picked(choices)).toEqual(["Nach Vorzeichen"]);
        // By sign is what having no setting means up there
        expect(choices.map((c) => c.flow)).toEqual([null, "income", "expense", "none"]);
        expect(picked(flowChoices("none", null))).toEqual(["Nicht zählen"]);
    });

    it("lets a subcategory count as its parent does, or by a setting of its own", () => {
        const choices = flowChoices(null, "expense");
        expect(choices[0]).toEqual({ label: "Wie übergeordnet (als Ausgabe)", checked: true, flow: null });
        expect(choices.map((c) => c.flow)).toEqual([null, "sign", "income", "expense", "none"]);
        expect(flowChoices(null, "none")[0]!.label).toBe("Wie übergeordnet (zählt nicht)");
        expect(picked(flowChoices("sign", "none"))).toEqual(["Nach Vorzeichen"]);
    });
});

describe("the menu Auswertungen", () => {
    const shop = category({ id: 1, name: "Einkaufen", flow: "expense", effectiveFlow: "expense" });
    const shoes = category({ id: 2, name: "Schuhe", parentId: 1, flow: null, effectiveFlow: "expense" });
    const move = category({ id: 3, name: "Umbuchung", flow: "none", effectiveFlow: "none" });
    const idx = indexCategories([shop, shoes, move]);
    const action = {} as Parameters<typeof flowMenuEntry>[2];

    it("names the setting that holds, and whether it is the parent's", () => {
        expect(flowMenuLabel(shop)).toBe("Auswertungen: als Ausgabe");
        expect(flowMenuLabel(shoes)).toBe("Auswertungen: als Ausgabe (übernommen)");
        expect(flowMenuLabel(move)).toBe("Auswertungen: zählt nicht");
        expect(flowMenuLabel(category({ id: 4, name: "Neu" }))).toBe("Auswertungen: nach Vorzeichen");
    });

    it("holds the choices as a submenu, with Nicht zählen apart", () => {
        const entry = flowMenuEntry(shoes, idx, action);
        expect(entry.label).toBe("Auswertungen: als Ausgabe (übernommen)");
        expect(entry.items!.map((e) => (e.separator ? "—" : `${e.checked ? "✓ " : ""}${e.label}`))).toEqual([
            "✓ Wie übergeordnet (als Ausgabe)",
            "Nach Vorzeichen",
            "Als Einnahme",
            "Als Ausgabe",
            "—",
            "Nicht zählen",
        ]);
    });

    it("words the button in the head of the category", () => {
        expect(flowButtonText("expense")).toBe("Zählt als Ausgabe");
        expect(flowButtonText("sign")).toBe("Zählt nach Vorzeichen");
        expect(flowButtonText("none")).toBe("Zählt nicht");
    });
});
