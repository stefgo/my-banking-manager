import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropObsoleteSettings, readLocalSetting, resetLocalSettingsCache, writeLocalSetting } from "./localSettings";

function memoryStorage(initial: Record<string, string> = {}): Storage {
    const data = new Map(Object.entries(initial));
    return {
        get length() {
            return data.size;
        },
        clear: () => data.clear(),
        getItem: (k) => data.get(k) ?? null,
        key: (i) => [...data.keys()][i] ?? null,
        removeItem: (k) => void data.delete(k),
        setItem: (k, v) => void data.set(k, v),
    };
}

beforeEach(() => resetLocalSettingsCache());
afterEach(() => vi.unstubAllGlobals());

describe("local settings", () => {
    it("falls back to the system defaults without stored values", () => {
        vi.stubGlobal("localStorage", memoryStorage());
        expect(readLocalSetting("sidebarWidth")).toBe(272);
        expect(readLocalSetting("sidebarCollapsed")).toBe(false);
        expect(readLocalSetting("txHeads")).toEqual({});
        expect(readLocalSetting("txFilters")).toEqual({});
        expect(readLocalSetting("txPin")).toBeNull();
    });

    it("keeps the pinned filters, never a search text", () => {
        const storage = memoryStorage();
        vi.stubGlobal("localStorage", storage);
        writeLocalSetting("txPin", { cat: "5", scope: "account:2", dir: "out", q: "rewe" } as never);
        expect(JSON.parse(storage.getItem("mbm.txPin") ?? "null")).toEqual({ cat: "5", scope: "account:2", dir: "out" });
        writeLocalSetting("txPin", { cat: "all" });
        expect(JSON.parse(storage.getItem("mbm.txPin") ?? "null")).toEqual({ cat: "5", scope: "account:2", dir: "out" });
        writeLocalSetting("txPin", null);
        expect(storage.getItem("mbm.txPin")).toBe("null");
    });

    it("reads valid values and ignores broken ones", () => {
        vi.stubGlobal("localStorage", memoryStorage({
            "mbm.sidebarWidth": "300",
            "mbm.sidebarCollapsed": "true",
            "mbm.collapsedGroups": "[3,4]",
            "mbm.expandedCategories": "[0]",
            "mbm.txHeads": JSON.stringify({ "account:2": { chart: true, chartGroup: "quarter" }, "category:none": { info: true, name: "Miete" } }),
            "mbm.txFilters": JSON.stringify({ "account:2": { dir: "out" }, "group:1": { q: "rewe" }, "category:7": { scope: "account:2" } }),
        }));
        expect(readLocalSetting("sidebarWidth")).toBe(300);
        expect(readLocalSetting("sidebarCollapsed")).toBe(true);
        expect(readLocalSetting("collapsedGroups")).toEqual([3, 4]);
        expect(readLocalSetting("expandedCategories")).toEqual([]);
        // Unknown fields such as a search text are dropped
        expect(readLocalSetting("txFilters")).toEqual({ "account:2": { dir: "out" }, "group:1": {}, "category:7": { scope: "account:2" } });
        expect(readLocalSetting("txHeads")).toEqual({ "account:2": { chart: true, chartGroup: "quarter" }, "category:none": { info: true } });
        resetLocalSettingsCache();
        vi.stubGlobal("localStorage", memoryStorage({ "mbm.sidebarWidth": "{kaputt", "mbm.sidebarCollapsed": "\"ja\"" }));
        expect(readLocalSetting("sidebarWidth")).toBe(272);
        expect(readLocalSetting("sidebarCollapsed")).toBe(false);
    });

    it("stores valid values and rejects invalid ones", () => {
        const storage = memoryStorage();
        vi.stubGlobal("localStorage", storage);
        writeLocalSetting("sidebarCollapsed", true);
        writeLocalSetting("sidebarWidth", 5000);
        writeLocalSetting("txHeads", { "account:1": { chartGroup: "week" } } as never);
        writeLocalSetting("txHeads", { Girokonto: { chart: true } });
        writeLocalSetting("txFilters", { "konto:1": { dir: "in" } } as never);
        expect(storage.getItem("mbm.sidebarCollapsed")).toBe("true");
        expect(storage.getItem("mbm.sidebarWidth")).toBeNull();
        expect(storage.getItem("mbm.txHeads")).toBeNull();
        expect(storage.getItem("mbm.txFilters")).toBeNull();
        resetLocalSettingsCache();
        expect(readLocalSetting("sidebarCollapsed")).toBe(true);
    });

    it("removes the one head of earlier versions, nothing else", () => {
        const storage = memoryStorage({ "mbm.showBalanceChart": "true", "mbm.balanceChartGroup": "\"month\"", "mbm.balanceChartStyle": "\"line\"", "mbm.showInfo": "true", "mbm.sidebarWidth": "300" });
        vi.stubGlobal("localStorage", storage);
        dropObsoleteSettings();
        expect(storage.length).toBe(1);
        expect(storage.getItem("mbm.sidebarWidth")).toBe("300");
    });

    it("keeps working when the storage throws", () => {
        const throwing = memoryStorage();
        throwing.getItem = () => {
            throw new Error("blocked");
        };
        throwing.setItem = () => {
            throw new Error("blocked");
        };
        vi.stubGlobal("localStorage", throwing);
        expect(readLocalSetting("sidebarWidth")).toBe(272);
        writeLocalSetting("sidebarWidth", 320);
        expect(readLocalSetting("sidebarWidth")).toBe(320);
    });
});
