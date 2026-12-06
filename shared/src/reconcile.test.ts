import { describe, expect, it } from "vitest";
import { reconcile, reconcileTotals } from "./reconcile.js";

const TODAY = "2026-12-31";
const bal = (...pairs: [string, number][]) => pairs.map(([day, amount]) => ({ day, amount }));
const tx = (date: string, amount: number) => ({ date, amount });

describe("reconcile", () => {
    it("needs two days with a balance", () => {
        expect(reconcile(bal(["2026-11-01", 0]), [tx("2026-11-02", -500)], TODAY)).toEqual([]);
    });

    it("finds a section proven, unproven or overproven, counting bookings of the end day and not of the start day", () => {
        const s = reconcile(bal(["2026-10-01", 1000], ["2026-10-05", 500], ["2026-11-01", 500], ["2026-11-20", 300]), [tx("2026-10-01", -999), tx("2026-10-05", -500), tx("2026-10-20", -2500), tx("2026-11-10", -100)], TODAY);
        expect(s.map((x) => [x.from, x.to, x.booked, x.count, x.diff, x.rest, x.status])).toEqual([
            ["2026-10-01", "2026-10-05", -500, 1, 0, 0, "proven"],
            ["2026-10-05", "2026-11-01", -2500, 1, 2500, 2500, "unproven"],
            ["2026-11-01", "2026-11-20", -100, 1, -100, -100, "overproven"],
        ]);
        expect(reconcileTotals(s)).toEqual({ unproven: 2500, overproven: 100 });
    });

    it("leaves a section pending for 13 days after its end", () => {
        const s = reconcile(bal(["2026-12-01", 0], ["2026-12-19", 0]), [tx("2026-12-10", -500)], TODAY);
        expect(s[0]).toMatchObject({ rest: 500, status: "pending" });
        expect(reconcile(bal(["2026-12-01", 0], ["2026-12-18", 0]), [tx("2026-12-10", -500)], TODAY)[0]!.status).toBe("unproven");
        expect(reconcileTotals(reconcile(bal(["2026-12-01", 0], ["2026-12-19", 0]), [tx("2026-12-10", -500)], TODAY))).toEqual({ unproven: 0, overproven: 0 });
    });

    it("cancels opposite differences at most 13 days apart, in either order, the nearest first", () => {
        // A payment counted in the balance a section later
        const later = reconcile(bal(["2026-10-01", 0], ["2026-10-03", 0], ["2026-10-06", -500]), [tx("2026-10-02", -500)], TODAY);
        expect(later.map((x) => [x.diff, x.rest, x.status])).toEqual([[500, 0, "proven"], [-500, 0, "proven"]]);
        // The balance first, the booking later
        const earlier = reconcile(bal(["2026-10-01", 0], ["2026-10-03", -500], ["2026-10-06", -500]), [tx("2026-10-05", -500)], TODAY);
        expect(earlier.map((x) => x.rest)).toEqual([0, 0]);
        // The nearest takes it; the farther keeps its rest
        const three = reconcile(bal(["2026-10-01", 0], ["2026-10-02", 0], ["2026-10-10", 0], ["2026-10-11", -500]), [tx("2026-10-02", -500), tx("2026-10-10", -500)], TODAY);
        expect(three.map((x) => [x.diff, x.rest])).toEqual([[500, 500], [500, 0], [-500, 0]]);
        // Part of a difference cancels out
        const part = reconcile(bal(["2026-10-01", 0], ["2026-10-02", 0], ["2026-10-04", -200]), [tx("2026-10-02", -500)], TODAY);
        expect(part.map((x) => x.rest)).toEqual([300, 0]);
    });

    it("does not cancel differences more than 13 days apart", () => {
        const s = reconcile(bal(["2026-10-01", 0], ["2026-10-02", 0], ["2026-10-16", -500]), [tx("2026-10-02", -500)], TODAY);
        expect(s.map((x) => x.rest)).toEqual([500, -500]);
    });

    it("takes sums per day with their count", () => {
        const s = reconcile(bal(["2026-10-01", 0], ["2026-10-05", -300]), [{ date: "2026-10-03", amount: -300, count: 4 }], TODAY);
        expect(s[0]).toMatchObject({ count: 4, rest: 0, status: "proven" });
    });
});
