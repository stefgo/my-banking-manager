import { z } from "zod";
import { Id } from "./common.js";
import { defineSettings } from "../settings.js";
import { SCOPE_MAX_PARTS } from "../scope.js";

// ---------- Settings of the user profile ----------

export const ClientKind = z.enum(["web", "macos", "ios"]);
export type ClientKind = z.infer<typeof ClientKind>;

/** Device classes as the UI names them. */
export const CLIENT_LABELS: Record<ClientKind, string> = { web: "Browser", macos: "macOS", ios: "iOS" };

export const TxRange = z.enum(["month", "last", "year", "lastYear", "30", "90", "365", "all"]);
export type TxRange = z.infer<typeof TxRange>;

export const Theme = z.enum(["system", "dark", "light"]);
export type Theme = z.infer<typeof Theme>;

/** "all", "group:<id>", "account:<id>", or several groups and accounts joined by commas (see `scope.ts`). */
export const AccountScope = z
    .string()
    .max(1000)
    .regex(new RegExp(`^(all|(group|account):\\d+(,(group|account):\\d+){0,${SCOPE_MAX_PARTS - 1}})$`), "Konto, Gruppe, Auswahl oder alle");
export type AccountScope = z.infer<typeof AccountScope>;

/** States of a transfer as its filter offers them; "running" stands for all that are not over yet. */
export const TransferState = z.enum(["running", "executed", "rejected", "failed", "cancelled", "unknown"]);
export type TransferState = z.infer<typeof TransferState>;

/** Filters of the history of transfers; no search text. No `states` means all; they came later: a value kept without them still counts. */
export const TransferFilter = z.object({ scope: AccountScope, states: z.array(TransferState).max(TransferState.options.length).default([]), range: TxRange });
export type TransferFilter = z.infer<typeof TransferFilter>;

/** Widths the page may grow to on a wide screen, in CSS pixels; `null` uses the full width. */
export const MAX_WIDTHS = [1460, 1760, 2080, 2400, null] as const;
export const MaxWidth = z.union([z.literal(1460), z.literal(1760), z.literal(2080), z.literal(2400), z.null()]);
export type MaxWidth = z.infer<typeof MaxWidth>;

/**
 * Every setting the server keeps in the profile: its type, its fallback default and whether it is
 * kept per device class (`perClient`) or for all clients of the user. A new setting is one more
 * entry here (`defineSettings`); the database needs no change. View state a client keeps for itself (in the web
 * client: sidebar width, folded tree nodes, balance chart, filters per account) is not part of it.
 */
const USER_SETTINGS = defineSettings({
    theme: { perClient: true, schema: Theme, default: "dark" as const },
    hideAmountsOnStart: { perClient: true, schema: z.boolean(), default: false },
    maxWidth: { perClient: true, schema: MaxWidth, default: 1460 as MaxWidth },
    /** The booking details offer the stored values of a booking as they are (column names, raw). */
    showTechnical: { perClient: true, schema: z.boolean(), default: false },
    /** Closed accounts and groups with nothing but closed accounts are listed; only the iOS app hides them. */
    showClosedAccounts: { perClient: true, schema: z.boolean(), default: false },
    /** The web client's filters above the history of transfers; the same in every browser of the user. */
    transferFilter: { perClient: false, schema: TransferFilter, default: { scope: "all", states: [], range: "all" } as TransferFilter },
    /** Accounts and groups the web client offers to start a transfer from. */
    transferFrom: { perClient: false, schema: AccountScope, default: "all" as AccountScope },
});

export const SETTINGS = USER_SETTINGS.defs;
export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = USER_SETTINGS.keys;
export type Settings = typeof USER_SETTINGS.defaults;
export const SettingsSchema = USER_SETTINGS.schema;
export const DEFAULT_SETTINGS = USER_SETTINGS.defaults;

/** Start values per device class that the server's configuration sets, until a user changes them. */
export const ProfileDefaults = z.object({
    theme: Theme.default(SETTINGS.theme.default),
    hideAmountsOnStart: z.boolean().default(SETTINGS.hideAmountsOnStart.default),
    maxWidth: MaxWidth.default(SETTINGS.maxWidth.default),
});
export type ProfileDefaults = z.infer<typeof ProfileDefaults>;

export const SetSettingRequest = z.object({ value: z.unknown() });
export const SettingParams = z.object({ key: z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]) });
export const ClientQuery = z.object({ client: ClientKind.default("web") });

// ---------- Cards of the overview ----------

export const CARD_TYPES = ["balance", "recent", "groups", "cashflow", "upcoming", "category", "dates"] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const CARD_LABELS: Record<CardType, string> = {
    balance: "Saldo mit Verlauf",
    recent: "Letzte Umsätze",
    groups: "Kontogruppen",
    cashflow: "Eingänge und Ausgaben",
    upcoming: "Demnächst",
    category: "Kategorie im Monat",
    dates: "Termine",
};

export const CardPeriod = z.enum(["month", "lastMonth", "30", "90", "365"]);

/** Whether a card shows a kind of group along with the others, alone, or not at all. */
export const CardGroupFilter = z.enum(["show", "only", "hide"]);
export type CardGroupFilter = z.infer<typeof CardGroupFilter>;

export const CARD_CONFIGS = {
    balance: z.object({
        scope: AccountScope.default("all"),
        days: z.union([z.literal(30), z.literal(90)]).default(30),
        forecast: z.boolean().default(true),
    }),
    recent: z.object({
        scope: AccountScope.default("all"),
        categoryId: Id.nullable().default(null),
        pendingOnly: z.boolean().default(false),
        count: z.number().int().min(3).max(25).default(8),
    }),
    groups: z.object({
        /** Just these groups, whatever the other settings say; `null` follows the other settings. */
        groupIds: z.array(Id).max(500).nullable().default(null),
        rootGroupId: Id.nullable().default(null),
        depth: z.number().int().min(1).max(4).default(3),
        /** Groups without any account, subgroups included. */
        empty: CardGroupFilter.default("show"),
        /** Groups whose accounts, subgroups included, are all closed. */
        closed: CardGroupFilter.default("show"),
    }),
    cashflow: z.object({
        scope: AccountScope.default("all"),
        period: CardPeriod.default("month"),
    }),
    upcoming: z.object({
        scope: AccountScope.default("all"),
        count: z.number().int().min(1).max(20).default(5),
        days: z.number().int().min(7).max(90).default(30),
    }),
    category: z.object({
        categoryId: Id.nullable().default(null),
        scope: AccountScope.default("all"),
        period: CardPeriod.default("month"),
    }),
    /** Dates from the own information of accounts and groups. */
    dates: z.object({
        scope: AccountScope.default("all"),
        count: z.number().int().min(1).max(20).default(5),
        days: z.number().int().min(7).max(365).default(90),
    }),
} as const;

/** Overview grid: 12 columns, rows of a fixed height (see the web client's `.card-grid`). */
export const GRID_COLUMNS = 12;
export const GRID_MAX_ROWS = 12;

/** Width in grid columns (1–12). */
export const CardWidth = z.number().int().min(1).max(GRID_COLUMNS);
/** Height in grid rows (2–12); `null` follows the content. */
export const CardHeight = z.number().int().min(2).max(GRID_MAX_ROWS).nullable();

/** Default width and the smallest size a card's content still fits in, per type. */
export const CARD_SIZES: Record<CardType, { width: number; minWidth: number; minHeight: number }> = {
    balance: { width: 8, minWidth: 4, minHeight: 5 },
    recent: { width: 8, minWidth: 4, minHeight: 3 },
    groups: { width: 4, minWidth: 3, minHeight: 3 },
    cashflow: { width: 4, minWidth: 3, minHeight: 2 },
    upcoming: { width: 4, minWidth: 3, minHeight: 2 },
    category: { width: 4, minWidth: 3, minHeight: 3 },
    dates: { width: 4, minWidth: 3, minHeight: 2 },
};

/** Raises a size below the type's minimum to that minimum. */
export function clampCardSize(type: CardType, width: number, height: number | null): { width: number; height: number | null } {
    const min = CARD_SIZES[type];
    return {
        width: Math.min(GRID_COLUMNS, Math.max(min.minWidth, width)),
        height: height === null ? null : Math.min(GRID_MAX_ROWS, Math.max(min.minHeight, height)),
    };
}

export const Card = z.object({
    id: Id,
    position: z.number().int(),
    type: z.enum(CARD_TYPES),
    width: CardWidth,
    height: CardHeight,
    title: z.string().nullable(),
    config: z.record(z.string(), z.unknown()),
});
export type Card = z.infer<typeof Card>;

export const CreateCardRequest = z.object({
    type: z.enum(CARD_TYPES),
    width: CardWidth.optional(),
    height: CardHeight.optional(),
    title: z.string().trim().max(60).nullable().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
});
export const UpdateCardRequest = z.object({
    width: CardWidth.optional(),
    height: CardHeight.optional(),
    title: z.string().trim().max(60).nullable().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
});
export const OrderCardsRequest = z.object({ ids: z.array(Id) });

/** The overview a new user starts with (the click dummy's overview). */
export const DEFAULT_CARDS: { type: CardType; width: number }[] = [
    { type: "balance", width: 8 },
    { type: "groups", width: 4 },
    { type: "recent", width: 8 },
    { type: "cashflow", width: 4 },
    { type: "upcoming", width: 4 },
];

export const Profile = z.object({
    settings: SettingsSchema,
    cards: z.array(Card),
});
export type Profile = z.infer<typeof Profile>;
