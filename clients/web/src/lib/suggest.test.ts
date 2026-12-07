import { describe, expect, it } from "vitest";
import { applySuggestion, suggest, type SuggestContext } from "./suggest";

const ctx: SuggestContext = { categories: ["Lebensmittel", "Lebensversicherung", "Freizeit & Kultur"], accounts: ["Girokonto", "Bargeld"] };
const at = (text: string, c: SuggestContext = ctx) => suggest(text, text.length, c);

describe("suggestions while typing", () => {
    it("offers the mandates after mandat:, with what tells them apart", () => {
        const mandates = [
            { value: "PP-AB12", hint: "PayPal · Girokonto · 300 Umsätze, 3.2021–11.2026" },
            { value: "PP CD 34", hint: "PayPal · Girokonto · 6 Umsätze, 1.2025–6.2025" },
        ];
        const c = { ...ctx, mandates };
        expect(at("mandat:", c)?.items.map((i) => [i.label, i.hint])).toEqual(mandates.map((m) => [m.value, m.hint]));
        expect(at("mandat:pp-a", c)?.items.map((i) => i.insert)).toEqual(["mandat:PP-AB12 "]);
        expect(at("mandate:ppcd", c)?.items.map((i) => i.insert)).toEqual(['mandate:"PP CD 34" ']);
        expect(at("mandat:34", c)?.items.map((i) => i.label)).toEqual(["PP CD 34"]);
        expect(at("mandat:pp-ab12", c)).toBeNull();
        expect(at("mand")?.items.map((i) => i.label)).toEqual(["mandat:"]);
    });

    it("offers field names for a word at the start or after a space", () => {
        expect(at("geg")?.items.map((i) => i.label)).toEqual(["gegenseite:"]);
        expect(at("rewe ka")?.items.map((i) => i.label)).toEqual(["kategorie:", "kat:"]);
        expect(at("rewe ka")?.from).toBe(5);
    });

    it("offers English field names only where no German one fits", () => {
        expect(at("am")?.items.map((i) => i.label)).toEqual(["amount:"]);
        expect(at("pu")?.items.map((i) => i.label)).toEqual(["purpose:"]);
        expect(at("da")?.items.map((i) => i.label)).toEqual(["datum:"]);
        expect(at("date")?.items.map((i) => i.label)).toEqual(["date:"]);
        expect(at("ca", { ...ctx, mode: "rule" })).toBeNull();
    });

    it("offers names after English fields too", () => {
        expect(at("category:leb")?.items.map((i) => i.label)).toEqual(["Lebensmittel", "Lebensversicherung"]);
        expect(at("Account:geld")?.items.map((i) => i.insert)).toEqual(["Account:Bargeld "]);
        expect(at("is:")?.items.map((i) => i.insert)).toEqual(["is:neu ", "is:verknüpft ", "is:autoverknüpft ", "is:ausgeglichen ", "is:abgelehnt ", "is:vorgemerkt ", "is:bezahlt ", "is:herkunft-offen "]);
    });

    it("stays quiet for operators, numbers and other words", () => {
        expect(at("rewe UND")).toBeNull();
        expect(at("12,50")).toBeNull();
        expect(at("rewe")).toBeNull();
        expect(at("rewe ")).toBeNull();
    });

    it("offers category and account names after their field", () => {
        expect(at("kategorie:leb")?.items.map((i) => i.label)).toEqual(["Lebensmittel", "Lebensversicherung"]);
        expect(at("konto:geld")?.items.map((i) => i.label)).toEqual(["Bargeld"]);
        expect(at("kat=leb")?.items.map((i) => i.insert)).toEqual(["kat=Lebensmittel ", "kat=Lebensversicherung "]);
        expect(at("category=fre")?.items.map((i) => i.insert)).toEqual(['category="Freizeit & Kultur" ']);
        expect(at("kat=lebensmittel")).toBeNull();
        expect(at("konto=geld")).toBeNull();
        expect(at("kat=leb", { ...ctx, mode: "rule" })).toBeNull();
        expect(at("zweck:leb")).toBeNull();
    });

    it("offers the values of ist:", () => {
        expect(at("is")?.items.map((i) => i.label)).toEqual(["ist:"]);
        expect(at("ist:")?.items.map((i) => i.insert)).toEqual(["ist:neu ", "ist:verknüpft ", "ist:autoverknüpft ", "ist:ausgeglichen ", "ist:abgelehnt ", "ist:vorgemerkt ", "ist:bezahlt ", "ist:herkunft-offen "]);
        expect(at("herkunft:")?.items.map((i) => i.insert)).toEqual(["herkunft:kredit ", "herkunft:guthaben ", "herkunft:abbuchung ", "herkunft:erstattet "]);
        expect(at("herk")?.items.map((i) => i.label)).toEqual(["herkunft:"]);
        expect(at("ist:verkn")?.items.map((i) => i.label)).toEqual(["verknüpft", "autoverknüpft"]);
        expect(at("ist:ne")?.items.map((i) => i.label)).toEqual(["neu"]);
    });

    it("quotes names with spaces", () => {
        expect(at("kat:frei")?.items[0]?.insert).toBe('kat:"Freizeit & Kultur" ');
        expect(at("kat:leb")?.items[0]?.insert).toBe("kat:Lebensmittel ");
    });

    it("leaves the category out of rules", () => {
        const rule = { ...ctx, mode: "rule" as const };
        expect(at("ka", rule)?.items.map((i) => i.label)).toBeUndefined();
        expect(at("kategorie:leb", rule)).toBeNull();
        expect(at("ko", rule)?.items.map((i) => i.label)).toEqual(["konto:"]);
        expect(at("is", rule)).toBeNull();
        expect(at("ist:", rule)).toBeNull();
        expect(at("herk", rule)).toBeNull();
        expect(at("herkunft:", rule)).toBeNull();
    });

    it("offers the category but not ist: in the review of an import and for pairs", () => {
        for (const mode of ["import", "pairs"] as const) {
            const c = { ...ctx, mode };
            expect(at("ka", c)?.items.map((i) => i.label)).toEqual(["kategorie:", "kat:"]);
            expect(at("kat:leb", c)?.items.map((i) => i.label)).toEqual(["Lebensmittel", "Lebensversicherung"]);
            expect(at("is", c)).toBeNull();
            expect(at("ist:", c)).toBeNull();
            expect(at("herkunft:", c)).toBeNull();
        }
    });

    it("offers the terms of the search for the other side", () => {
        const c = { ...ctx, mode: "counter" as const, parts: ["haendler", "monat", "haendler"] };
        expect(at("abs", c)?.items.map((i) => i.label)).toEqual(["abstand:"]);
        expect(at("abs")).toBeNull();
        expect(at("betrag:g", c)?.items.map((i) => i.insert)).toEqual(["betrag:gegen "]);
        expect(at("konto:", c)?.items.map((i) => i.label)).toEqual(["gleich", "anders", "Girokonto", "Bargeld"]);
        expect(at("konto:", ctx)?.items.map((i) => i.label)).toEqual(["Girokonto", "Bargeld"]);
        expect(at("zweck:{", c)?.items.map((i) => i.insert)).toEqual(["zweck:{haendler} ", "zweck:{monat} "]);
        expect(at("{mo", c)?.items.map((i) => i.label)).toEqual(["{monat}"]);
        expect(at("{monat}", c)).toBeNull();
        expect(at("zweck:{", ctx)).toBeNull();
    });

    it("replaces the whole word at the cursor", () => {
        // Cursor after "geg" inside "gegxx": the whole word goes
        const text = "rewe gegxx datum:2026";
        const r = suggest(text, 8, ctx)!;
        expect(applySuggestion(text, r, r.items[0]!)).toEqual({ text: "rewe gegenseite: datum:2026", caret: 16 });
    });
});
