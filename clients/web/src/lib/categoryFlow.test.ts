import { describe, expect, it } from "vitest";
import { flowChoices } from "./categoryFlow";

describe("flowChoices", () => {
    const picked = (choices: ReturnType<typeof flowChoices>) => choices.filter((c) => c.checked).map((c) => c.label);

    it("offers a top-level category the three sides, by sign when it has none", () => {
        const choices = flowChoices(null, null);
        expect(choices.map((c) => c.label)).toEqual(["Zählt nach Vorzeichen", "Zählt als Einnahme", "Zählt als Ausgabe"]);
        expect(picked(choices)).toEqual(["Zählt nach Vorzeichen"]);
        // By sign is what having no side means up there
        expect(choices.map((c) => c.flow)).toEqual([null, "income", "expense"]);
        expect(picked(flowChoices("expense", null))).toEqual(["Zählt als Ausgabe"]);
    });

    it("lets a subcategory count as its parent does, or on a side of its own", () => {
        const choices = flowChoices(null, "expense");
        expect(choices[0]).toEqual({ label: "Zählt wie übergeordnet (als Ausgabe)", checked: true, flow: null });
        expect(choices.map((c) => c.flow)).toEqual([null, "sign", "income", "expense"]);
        expect(picked(flowChoices("sign", "expense"))).toEqual(["Zählt nach Vorzeichen"]);
        expect(picked(flowChoices("expense", "expense"))).toEqual(["Zählt als Ausgabe"]);
    });
});
