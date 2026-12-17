import { useSyncExternalStore } from "react";
import { z } from "zod";
import { AccountScope, Id } from "@mbm/shared";
import { TxFilter, TxFilters, TxView } from "./search";
import { TxHeads } from "./txHead";

export const COUNTER_DAYS = [3, 7, 15, 30, "all"] as const;
const CounterDays = z.union([z.literal(3), z.literal(7), z.literal(15), z.literal(30), z.literal("all")]);
export type CounterDays = z.infer<typeof CounterDays>;
/** Without "all": over all days every amount would pair with every other. */
export const LINK_RUN_DAYS = [3, 7, 15, 30] as const;
const LinkRunDays = z.union([z.literal(3), z.literal(7), z.literal(15), z.literal(30)]);
export type LinkRunDays = z.infer<typeof LinkRunDays>;

/**
 * Settings this browser keeps for itself in localStorage. Only operating values without any bank
 * or personal data belong here: ids, fixed choices, yes/no; never names, amounts or search texts
 * (an approved exception to "nothing in browser storage"). Without storage (private window,
 * blocked site data) or with a broken value the system default applies.
 */
/** Width of the sidebar in pixels: what can be dragged, and where a double click returns to. */
export const SIDEBAR_WIDTH = { min: 220, max: 440, default: 272 } as const;

export const LOCAL_SETTINGS = {
    sidebarWidth: { schema: z.number().int().min(SIDEBAR_WIDTH.min).max(SIDEBAR_WIDTH.max), default: SIDEBAR_WIDTH.default as number },
    /** Sidebar reduced to a column of symbols (wide layout only). */
    sidebarCollapsed: { schema: z.boolean(), default: false },
    /** Account groups folded in the sidebar. */
    collapsedGroups: { schema: z.array(Id).max(1000), default: [] as number[] },
    /** Categories unfolded in the sidebar. */
    expandedCategories: { schema: z.array(Id).max(1000), default: [] as number[] },
    /** "Verlauf" and "Infos" in the head of the transaction list per account, group, category or "all". */
    txHeads: { schema: TxHeads, default: {} as TxHeads },
    /** Account, group or "all" shown on the orders page. */
    ordersScope: { schema: AccountScope, default: "all" },
    /** Filters of the transaction list per account, group, category or "all" (no search text). */
    txFilters: { schema: TxFilters, default: {} as TxFilters },
    /** Filters pinned for every view of the transaction list; null: none (no search text, see `pinnedFilter`). */
    txPin: { schema: TxFilter.nullable(), default: null as TxFilter | null },
    /** The last account, group or category shown in the transaction list (see `txHome`). */
    lastTxView: { schema: TxView.nullable(), default: null as TxView | null },
    /** Days around a booking in which "Mit Umsatz verknüpfen" looks for the other side. */
    counterDays: { schema: CounterDays, default: 7 as CounterDays },
    /** Days apart of the extended search on the page "Umsätze verknüpfen". */
    linkRunDays: { schema: LinkRunDays, default: 7 as LinkRunDays },
} as const;

export type LocalSettingKey = keyof typeof LOCAL_SETTINGS;
export type LocalSettings = { [K in LocalSettingKey]: z.infer<(typeof LOCAL_SETTINGS)[K]["schema"]> };

const PREFIX = "mbm.";
/** Keys of earlier versions: one head for every view; `txHeads` replaced them. */
const OBSOLETE = ["showBalanceChart", "balanceChartGroup", "balanceChartStyle", "showInfo"];
const listeners = new Set<() => void>();
const cache = new Map<LocalSettingKey, unknown>();

function storage(): Storage | null {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

export function readLocalSetting<K extends LocalSettingKey>(key: K): LocalSettings[K] {
    if (cache.has(key)) return cache.get(key) as LocalSettings[K];
    const def = LOCAL_SETTINGS[key];
    let value: LocalSettings[K] = def.default as LocalSettings[K];
    try {
        const raw = storage()?.getItem(PREFIX + key);
        if (raw != null) {
            const parsed = def.schema.safeParse(JSON.parse(raw));
            if (parsed.success) value = parsed.data as LocalSettings[K];
        }
    } catch {
        // unreadable or no storage: keep the default
    }
    cache.set(key, value);
    return value;
}

/** Stores a value in this browser; an invalid value is ignored. */
export function writeLocalSetting<K extends LocalSettingKey>(key: K, value: LocalSettings[K]): void {
    const parsed = LOCAL_SETTINGS[key].schema.safeParse(value);
    if (!parsed.success) return;
    cache.set(key, parsed.data);
    try {
        storage()?.setItem(PREFIX + key, JSON.stringify(parsed.data));
    } catch {
        // full or blocked storage: the value lasts until the page reloads
    }
    for (const l of listeners) l();
}

/** Removes what earlier versions stored and nothing reads any more. */
export function dropObsoleteSettings(): void {
    try {
        for (const key of OBSOLETE) storage()?.removeItem(PREFIX + key);
    } catch {
        // blocked storage: nothing to remove
    }
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    // Another tab of this browser changed a value
    const onStorage = (e: StorageEvent) => {
        if (e.key === null || e.key.startsWith(PREFIX)) {
            cache.clear();
            listener();
        }
    };
    globalThis.addEventListener?.("storage", onStorage);
    return () => {
        listeners.delete(listener);
        globalThis.removeEventListener?.("storage", onStorage);
    };
}

export function useLocalSetting<K extends LocalSettingKey>(key: K): LocalSettings[K] {
    return useSyncExternalStore(subscribe, () => readLocalSetting(key));
}

/** Only for tests: forget the values read so far. */
export function resetLocalSettingsCache(): void {
    cache.clear();
}
