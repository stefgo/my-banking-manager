// Filters of the transaction view live in the URL: back/forward and bookmarks work. The search
// text does not: it often holds bank data and stays in memory (`ui.searches`, `ui.pinnedSearch`).

import { z } from "zod";
import { AccountScope, joinScope, scopeParts, TxRange } from "@mbm/shared";

export interface TxSearch {
    scope: AccountScope;
    /** "all", or a comma-separated list of category ids and "none". */
    cat: string;
    dir: "all" | "in" | "out";
    /** "reportable": only bookings that count in figures (as on the overview), "internal": only the others. */
    stats: "all" | "reportable" | "internal";
    range?: TxRange;
    /**
     * What the list was opened by: an account ("acc") or a category ("cat"), which is then the view and
     * no filter, or neither ("all": the free list, where both are filters; see `viewKind`).
     */
    ctx: "acc" | "cat" | "all";
    /** "none": no view picked yet; the page asks to pick one in the sidebar instead of a list. */
    view?: "none";
}

// Same format as `category` of the transaction query
const CAT_LIST = /^(all|(none|\d+)(,(none|\d+)){0,99})$/;

/** The picked categories of a `cat` value; empty for all. */
export function catList(cat: string): string[] {
    return cat === "all" ? [] : cat.split(",");
}

/** The `cat` value of a list for the URL; undefined (all) when empty. */
export function catParam(list: string[]): string | undefined {
    return list.length ? [...new Set(list)].join(",") : undefined;
}

/** Shows the view of one category (picked in the sidebar) instead of the account view. */
export function isCategoryView(s: TxSearch): boolean {
    return s.ctx === "cat" && /^(none|\d+)$/.test(s.cat);
}

/**
 * The free list: opened by neither an account nor a category, so both are filters. Every list of all
 * accounts is one; with an account filter `ctx` tells it from the view of that account.
 */
export function isFreeView(s: TxSearch): boolean {
    return !isCategoryView(s) && (s.ctx === "all" || s.scope === "all");
}

/** The kind of view decides which filters it has: categories (account), accounts (category) or both (free). */
export type TxViewKind = "account" | "category" | "free";

export function viewKind(s: TxSearch): TxViewKind {
    return isCategoryView(s) ? "category" : isFreeView(s) ? "free" : "account";
}

/**
 * The view a search shows, as the key of everything that belongs to one view alone: "all" (the free list), an
 * account, a group, several of them (see `joinScope`) or a category ("category:none" is "Ohne Kategorie"). The filters, the search
 * text and the head of one view never change another one.
 */
export const TxViewKey = z.string().regex(/^(all|(account|group):\d+(,(account|group):\d+){0,49}|category:(\d+|none))$/);
export type TxViewKey = z.infer<typeof TxViewKey>;

export function viewKeyOf(s: TxSearch): TxViewKey {
    return isCategoryView(s) ? `category:${s.cat}` : isFreeView(s) ? "all" : s.scope;
}

export const DEFAULT_TX_SEARCH: TxSearch = { scope: "all", cat: "all", dir: "all", stats: "all", ctx: "acc" };

export function parseTxSearch(raw: Record<string, unknown>): TxSearch {
    const s = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
    const scope = s(raw.scope);
    const cat = s(raw.cat);
    const dir = s(raw.dir);
    const stats = s(raw.stats);
    const range = TxRange.safeParse(s(raw.range));
    return {
        // One way to write each choice, so that views and pinned filters match
        scope: AccountScope.safeParse(scope).success ? joinScope(scopeParts(scope)) : "all",
        cat: CAT_LIST.test(cat) ? cat : "all",
        dir: dir === "in" || dir === "out" ? dir : "all",
        stats: stats === "reportable" || stats === "internal" ? stats : "all",
        range: range.success ? range.data : undefined,
        ctx: raw.ctx === "cat" || raw.ctx === "all" ? raw.ctx : "acc",
        view: raw.view === "none" ? "none" : undefined,
    };
}

/** Only what differs from the defaults goes into the URL. */
export function compactTxSearch(s: Partial<TxSearch>): Partial<TxSearch> {
    const out: Partial<TxSearch> = {};
    if (s.scope && s.scope !== "all") out.scope = s.scope;
    if (s.cat && s.cat !== "all") out.cat = s.cat;
    if (s.dir && s.dir !== "all") out.dir = s.dir;
    if (s.stats && s.stats !== "all") out.stats = s.stats;
    if (s.range) out.range = s.range;
    if (s.ctx === "cat") out.ctx = "cat";
    // Without an account filter the list is free anyway
    if (s.ctx === "all" && out.scope) out.ctx = "all";
    if (s.view === "none") out.view = "none";
    return out;
}

// ---------- Ways into the list ----------

/**
 * How the list is entered; every place that opens it says which kind it is:
 * - `account` / `category`: picked in the sidebar. The view shows its own search and kept filters.
 * - `show`: from outside the list (overview, settings, new account). The search of the view is
 *   cleared (or replaced by `q`), the list shows what was asked for, a view without filters its kept ones.
 * - `query`: with a search of its own (palette, rule). It replaces the search of "Alle Konten", and
 *   the list shows what that search looked through: all accounts (or `scope` as the account filter),
 *   all dates, no other filters.
 */
export type TxEntry =
    | { kind: "account"; scope: AccountScope }
    | { kind: "category"; cat: string }
    | { kind: "show"; search?: Partial<TxSearch>; q?: string }
    | { kind: "query"; q: string; scope?: AccountScope };

/**
 * The URL filters of an entry and the new search text of its view (undefined: its own stays).
 * `kept` are the filters this browser keeps per view; an entry never changes them. With a `pin`
 * a view entered without filters shows the pinned ones instead of its own.
 */
export function txEntry(e: TxEntry, kept: TxFilters = {}, pin: TxFilter | null = null): { search: Partial<TxSearch>; q?: string } {
    // A view entered without filters shows the pinned or the kept ones
    const withKept = (s: Partial<TxSearch>) => {
        const full = parseTxSearch(s as Record<string, unknown>);
        if (filterOf(full)) return compactTxSearch(full);
        const kind = viewKind(full);
        return compactTxSearch({ ...full, ...filterPatch(pin ? pinnedFilter(pin, kind) : kept[viewKeyOf(full)], kind) });
    };
    switch (e.kind) {
        case "account":
            return { search: withKept({ scope: e.scope }) };
        case "category":
            return { search: withKept({ cat: e.cat, ctx: "cat" }) };
        case "show":
            return { search: withKept(e.search ?? {}), q: e.q ?? "" };
        case "query":
            return { search: { range: "all", ...(e.scope && e.scope !== "all" ? { scope: e.scope, ctx: "all" as const } : {}) }, q: e.q.trim() };
    }
}

// ---------- Last view ----------

/**
 * A view the sidebar marks: an account, a group or a category ("category:none" is "Ohne
 * Kategorie"). "Umsätze" in the navigation returns to the last one shown; the free list has no
 * node in the sidebar and is never one.
 */
export const TxView = z.string().regex(/^(account:\d+|group:\d+|category:(\d+|none))$/);
export type TxView = z.infer<typeof TxView>;

/** The view a search shows, when the sidebar marks it. */
export function txViewOf(s: TxSearch): TxView | undefined {
    if (s.view === "none") return undefined;
    if (isCategoryView(s)) return `category:${s.cat}`;
    return isFreeView(s) ? undefined : s.scope;
}

/** What exists to show; undefined while it is still loading. */
export interface KnownNodes {
    accounts?: ReadonlySet<number>;
    groups?: ReadonlySet<number>;
    categories?: ReadonlySet<number>;
}

/**
 * Where "Umsätze" leads: the last view, entered as from the sidebar (with its kept filters and its
 * search), or the hint to pick one when there is none or it is gone. A view whose list is still
 * loading counts as there.
 */
export function txHome(last: TxView | null, known: KnownNodes, kept: TxFilters = {}, pin: TxFilter | null = null): Partial<TxSearch> {
    const m = last ? /^(account|group|category):(\d+|none)$/.exec(last) : null;
    if (!m) return { view: "none" };
    const [, kind, id] = m as unknown as [string, "account" | "group" | "category", string];
    const set = kind === "account" ? known.accounts : kind === "group" ? known.groups : known.categories;
    const exists = id === "none" ? kind === "category" : !set || set.has(Number(id));
    if (!exists) return { view: "none" };
    return txEntry(kind === "category" ? { kind, cat: id } : { kind: "account", scope: `${kind}:${id}` }, kept, pin).search;
}

// ---------- Filters kept per view ----------

/**
 * The filters this browser keeps per view: category (view of an account or a group), account
 * (view of a category), both of them (free list), direction, statistics and range. Never the search text: it often
 * holds bank data (counterparty, amount, IBAN).
 */
export const TxFilter = z.object({
    cat: z.string().regex(CAT_LIST).refine((c) => c !== "all").optional(),
    scope: AccountScope.refine((s) => s !== "all").optional(),
    dir: z.enum(["in", "out"]).optional(),
    stats: z.enum(["reportable", "internal"]).optional(),
    range: TxRange.optional(),
});
export type TxFilter = z.infer<typeof TxFilter>;

/** Most views this browser keeps something for. */
export const MAX_KEPT_VIEWS = 500;
export const TxFilters = z
    .record(TxViewKey, TxFilter)
    .refine((r) => Object.keys(r).length <= MAX_KEPT_VIEWS);
export type TxFilters = z.infer<typeof TxFilters>;

/** The filters a search sets in its view, without what the view itself is; undefined when none is set. */
export function filterOf(s: TxSearch): TxFilter | undefined {
    const f: TxFilter = {};
    const kind = viewKind(s);
    if (kind !== "account" && s.scope !== "all") f.scope = s.scope;
    if (kind !== "category" && s.cat !== "all") f.cat = s.cat;
    if (s.dir !== "all") f.dir = s.dir;
    if (s.stats !== "all") f.stats = s.stats;
    if (s.range) f.range = s.range;
    return Object.keys(f).length ? f : undefined;
}

export const sameFilter = (a: TxFilter | undefined, b: TxFilter | undefined) =>
    a?.cat === b?.cat && a?.scope === b?.scope && a?.dir === b?.dir && a?.stats === b?.stats && a?.range === b?.range;

/** The entries with that of one view replaced (newest last) or removed; beyond the limit the oldest go. */
export function withView<T>(all: Record<TxViewKey, T>, view: TxViewKey, value: T | undefined): Record<TxViewKey, T> {
    const entries = Object.entries(all).filter(([k]) => k !== view);
    if (value !== undefined) entries.push([view, value]);
    return Object.fromEntries(entries.slice(-MAX_KEPT_VIEWS));
}

/** The kept filters with those of one view replaced or removed; the same object when nothing changes. */
export function withFilter(all: TxFilters, view: TxViewKey, f: TxFilter | undefined): TxFilters {
    return sameFilter(all[view], f) ? all : withView(all, view, f);
}

// ---------- Pinned search and filters ----------

// Pinned, search and filters hold in every view (`txPin`; null: nothing pinned). The category
// filter applies in the views of accounts and groups, the account filter in those of categories,
// both in the free list; the pin keeps both. Its search text lives in memory only (`ui.pinnedSearch`).

/** The pinned filters a view shows: the category filter, the account filter or both, by its kind. */
export function pinnedFilter(pin: TxFilter, kind: TxViewKind): TxFilter | undefined {
    const f: TxFilter = {};
    if (kind !== "account" && pin.scope !== undefined) f.scope = pin.scope;
    if (kind !== "category" && pin.cat !== undefined) f.cat = pin.cat;
    if (pin.dir !== undefined) f.dir = pin.dir;
    if (pin.stats !== undefined) f.stats = pin.stats;
    if (pin.range !== undefined) f.range = pin.range;
    return Object.keys(f).length ? f : undefined;
}

/** The pin after the filters of a view changed: a filter this view does not have stays. */
export function withPin(pin: TxFilter, s: TxSearch): TxFilter {
    const f: TxFilter = { ...filterOf(s) };
    const kind = viewKind(s);
    if (kind === "category" && pin.cat !== undefined) f.cat = pin.cat;
    if (kind === "account" && pin.scope !== undefined) f.scope = pin.scope;
    return f;
}

/** What to put into the URL so that a view shows exactly these filters. */
export function filterPatch(f: TxFilter | undefined, kind: TxViewKind): Partial<TxSearch> {
    const what: Partial<TxSearch> =
        kind === "category" ? { scope: f?.scope } : kind === "free" ? { scope: f?.scope, cat: f?.cat, ctx: "all" } : { cat: f?.cat, ctx: undefined };
    return { ...what, dir: f?.dir, stats: f?.stats, range: f?.range };
}

/** Does an entry bring a search or filters of its own? Then it ends the pin. */
export function liftsPin(e: TxEntry): boolean {
    return e.kind === "query" || (e.kind === "show" && !!filterOf(parseTxSearch((e.search ?? {}) as Record<string, unknown>)));
}

// ---------- What no longer exists ----------

/** Every account, group and category there is; all three lists must be loaded. */
export type AllNodes = Required<KnownNodes>;

const scopeExists = (scope: AccountScope, known: AllNodes): boolean => scopeParts(scope).every((p) => (p.kind === "account" ? known.accounts : known.groups).has(p.id));

const categoryExists = (cat: string, known: AllNodes): boolean => cat === "none" || known.categories.has(Number(cat));

/** Does the account, group or category of a view still exist? */
export function viewExists(view: TxViewKey, known: AllNodes): boolean {
    return view.startsWith("category:") ? categoryExists(view.slice("category:".length), known) : scopeExists(view, known);
}

/** The entries of views that still exist; the same object when all do. */
export function pruneViews<T>(all: Readonly<Record<TxViewKey, T>>, known: AllNodes): Readonly<Record<TxViewKey, T>> {
    const entries = Object.entries(all);
    const kept = entries.filter(([view]) => viewExists(view, known));
    return kept.length === entries.length ? all : Object.fromEntries(kept);
}

/** Filters without accounts, groups and categories that no longer exist; the same object when all do. */
export function cleanFilter(f: TxFilter, known: AllNodes): TxFilter {
    const list = catList(f.cat ?? "all");
    const cats = list.filter((c) => categoryExists(c, known));
    const scopeGone = f.scope !== undefined && !scopeExists(f.scope, known);
    if (cats.length === list.length && !scopeGone) return f;
    const { cat: _cat, scope, ...rest } = f;
    const cat = catParam(cats);
    return { ...rest, ...(cat !== undefined && { cat }), ...(scope !== undefined && !scopeGone && { scope }) };
}

/** The kept filters of views and nodes that still exist; the same object when all do. */
export function pruneFilters(all: TxFilters, known: AllNodes): TxFilters {
    let out: TxFilters = pruneViews(all, known);
    for (const [view, f] of Object.entries(out)) {
        const clean = cleanFilter(f, known);
        if (clean !== f) out = withFilter(out, view, Object.keys(clean).length ? clean : undefined);
    }
    return out;
}

export const RANGE_LABELS: Record<TxRange, string> = {
    month: "Dieser Monat",
    last: "Letzter Monat",
    year: "Aktuelles Jahr",
    lastYear: "Vorjahr",
    "30": "30 Tage",
    "90": "90 Tage",
    "365": "12 Monate",
    all: "Alle",
};
