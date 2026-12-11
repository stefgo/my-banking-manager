import { describe, expect, it } from "vitest";
import { confirmationText, decidedText, featureName, featureValue, fundingHint, labelName, pointsText, SOURCE_NAME } from "./funding";

describe("texts of the origin of payments", () => {
    it("says who decided and how sure", () => {
        expect(decidedText({ madeBy: "auto", level: "sure", open: false }, 0.974)).toBe("automatisch, sicher (97 %)");
        expect(decidedText({ madeBy: "auto", level: "possible", open: true })).toBe("offen, Vorschlag möglich");
        expect(decidedText({ madeBy: "user", level: "sure", open: false }, 1)).toBe("von dir");
        expect(decidedText({ madeBy: "user", level: "sure", open: false }, 1, { name: "Ben", me: "Anna" })).toBe("von Ben");
        expect(decidedText({ madeBy: "user", level: "sure", open: false }, 1, { name: "Anna", me: "Anna" })).toBe("von dir");
        expect(decidedText({ madeBy: "user", level: "sure", open: false }, 1, { name: null, me: "Anna" })).toBe("von Hand");
    });

    it("says who confirmed a decision of the matcher and when", () => {
        const at = "2026-12-11T09:00:00.000Z";
        expect(confirmationText({ by: "Ben", at }, "Anna")).toBe("bestätigt von Ben am 11.12.2026");
        expect(confirmationText({ by: "Anna", at }, "Anna")).toBe("bestätigt von dir am 11.12.2026");
        expect(confirmationText({ by: null, at }, "Anna")).toBe("bestätigt am 11.12.2026");
    });

    it("names features and their values", () => {
        expect(featureName("M2")).toBe("Abstand Kauf → Rückzahlung");
        expect(featureValue("M2", "30")).toBe("30 Tage");
        expect(featureValue("M2", "1")).toBe("1 Tag");
        expect(featureValue("M6", "credit")).toBe(`zuletzt ${SOURCE_NAME.credit}`);
        expect(featureValue("M7", "declined")).toBe("abgelehnt oder abgebrochen");
        expect(featureValue("X9", "odd")).toBe("odd");
        expect(labelName("source", "settled")).toBe("Erstattet, Herkunft offen");
        expect(labelName("repaymentPair", "no")).toBe("Rückzahlung gehört nicht dazu");
    });

    it("writes points signed with one decimal", () => {
        expect(pointsText(2.345)).toBe("+2,3");
        expect(pointsText(-0.44)).toBe("−0,4");
        expect(pointsText(0.01)).toBe("0");
    });

    it("hints at an account only with something to see", () => {
        expect(fundingHint(undefined)).toBeNull();
        expect(fundingHint({ accountId: 1, fresh: 0, changed: 0, open: 0, stale: 0, overdue: 0 })).toBeNull();
        expect(fundingHint({ accountId: 1, fresh: 3, changed: 1, open: 2, stale: 0, overdue: 0 })).toBe("Herkunft: 3 neu, 1 geändert, 2 offen");
        expect(fundingHint({ accountId: 1, fresh: 0, changed: 0, open: 0, stale: 1, overdue: 0 })).toBe("Herkunft: 1 würde heute anders");
        expect(fundingHint({ accountId: 1, fresh: 0, changed: 0, open: 1, stale: 0, overdue: 1 })).toBe("Herkunft: 1 offen, 1 ohne Rückzahlung");
    });
});
