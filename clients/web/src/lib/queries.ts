import { QueryClient, useInfiniteQuery, useMutation, useQuery, keepPreviousData } from "@tanstack/react-query";
import { useEffect, useMemo, useReducer } from "react";
import {
    routes,
    type AccountScope,
    type Card,
    type ClientKind,
    type Profile,
    type RuleCounts,
    type SettingKey,
    type Settings,
    type Topic,
    type Transaction,
    type TransactionQuery,
    type TxRange,
    type TxDateBounds,
} from "@mbm/shared";
import { ApiFailure, call, errorText } from "./api";
import { indexCategories } from "./tree";
import { FIRST_HISTORY_PAGE, historyItems, historyPage, historyQuery, nextHistoryPage, type HistoryPageParam } from "./transfer";
import { findCachedTx } from "./txCache";
import { ui } from "./ui";

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => !(err instanceof ApiFailure && err.status >= 400 && err.status < 500) && count < 2,
        },
    },
});

/** Query keys per topic of a server event. */
const TOPIC_KEYS: Record<Topic, string[][]> = {
    accounts: [["accounts"], ["stats"], ["transfers", "accounts"]],
    groups: [["groups"]],
    // Not the counts of the rules: working them out goes through every booking. They are fetched
    // again whenever they come into view (`useRuleCounts`).
    // Deleting bookings also changes what is new
    // A fetch also lets the matcher decide anew
    transactions: [["transactions"], ["stats"], ["payees"], ["mandates"], ["transfer-payees"], ["transfers"], ["unread"], ["funding"]],
    categories: [["categories"], ["paypal-templates"]],
    rules: [["rules"], ["transactions", "rule-path"], ["paypal-templates"]],
    imports: [["imports"]],
    importFormats: [["import-formats"]],
    users: [["users"]],
    devices: [["devices"]],
    // The sign-in shows the passkey button once there is one
    passkeys: [["passkeys"], ["status"]],
    activity: [["activity"]],
    connections: [["connections"], ["transfers", "accounts"]],
    // The forecast counts on orders and on transfers that are not booked yet
    orders: [["orders"], ["stats", "forecast"]],
    transfers: [["transfers"], ["stats", "forecast"]],
    payees: [["transfer-payees"]],
    bankDirectory: [["bank-directory"], ["banks"], ["bank-of"]],
    // Marked on another device of this user: the counts and the marks in the lists
    unread: [["unread"], ["transactions"]],
    // The origin of payments shows in the bookings (their details, the search)
    funding: [["funding"], ["transactions"], ["accounts", "reconciliation"]],
};

export function invalidate(...topics: Topic[]): void {
    for (const t of topics) for (const key of TOPIC_KEYS[t]) void queryClient.invalidateQueries({ queryKey: key });
}

// ---------- Reads ----------

const countsById = (counts: readonly RuleCounts[]): ReadonlyMap<number, RuleCounts> => new Map(counts.map((c) => [c.ruleId, c]));

/**
 * Asked again on every return to the window: a new web client may wait on the server (see Gate). Failed while the
 * last answer is known, it asks on until the server answers.
 */
export const useStatus = () =>
    useQuery({
        queryKey: ["status"],
        queryFn: () => call(routes.status),
        staleTime: 0,
        retry: 1,
        refetchOnWindowFocus: true,
        refetchInterval: (q) => (q.state.status === "error" && q.state.data ? 5000 : false),
    });

export const useMe = (enabled: boolean) =>
    useQuery({ queryKey: ["me"], queryFn: () => call(routes.me), enabled, retry: false, staleTime: Infinity });

export const useProfile = (enabled = true) =>
    useQuery({ queryKey: ["profile"], queryFn: () => call(routes.profile, { query: { client: "web" } }), enabled, staleTime: Infinity });

export const useAccounts = () => useQuery({ queryKey: ["accounts"], queryFn: () => call(routes.listAccounts) });
export const useGroups = () => useQuery({ queryKey: ["groups"], queryFn: () => call(routes.listGroups) });
export const useCategories = () => useQuery({ queryKey: ["categories"], queryFn: () => call(routes.listCategories) });
/** The way of a booking through the rules of today; asked for once shown, and again with every change of rules or bookings. */
export const useRulePath = (id: number, enabled: boolean) => useQuery({ queryKey: ["transactions", "rule-path", id], queryFn: () => call(routes.rulePath, { params: { id } }), enabled });

/** The rules are the administrators'; a member works without them. */
export const useRules = () => useQuery({ queryKey: ["rules"], queryFn: () => call(routes.listRules), enabled: useMe(true).data?.role === "admin" });
/** What each rule hits, by its id. The server reads every booking for it: `enabled` only while the numbers show; always asked anew then, as bookings do not refetch it. */
export const useRuleCounts = (enabled: boolean) =>
    useQuery({ queryKey: ["rules", "counts"], queryFn: () => call(routes.ruleCounts), select: countsById, staleTime: 0, enabled: useMe(true).data?.role === "admin" && enabled });
/** The topics of the rules in their order; administrators only. */
export const useRuleTopics = () => useQuery({ queryKey: ["rules", "topics"], queryFn: () => call(routes.listRuleTopics), enabled: useMe(true).data?.role === "admin" });
export const useUsers = () => useQuery({ queryKey: ["users"], queryFn: () => call(routes.listUsers) });
/** The levels of the members on the accounts; administrators only. */
export const useAccess = () => useQuery({ queryKey: ["users", "access"], queryFn: () => call(routes.listAccess) });
export const useDevices = () => useQuery({ queryKey: ["devices"], queryFn: () => call(routes.listDevices) });
export const usePasskeys = (enabled = true) => useQuery({ queryKey: ["passkeys"], queryFn: () => call(routes.listPasskeys), enabled });
/** How the server sees this connection (address, internal or not); asked fresh each time. */
export const useConnection = () => useQuery({ queryKey: ["connection"], queryFn: () => call(routes.connection), staleTime: 0 });
/** Asked again on each visit: backups every backupHours hours come without an event. */
export const useBackups = () => useQuery({ queryKey: ["backups"], queryFn: () => call(routes.backups), staleTime: 0 });
export const useActivity = () => useQuery({ queryKey: ["activity"], queryFn: () => call(routes.activity, { query: { limit: 200 } }) });
/** All records an entry of the log names; loaded only once `enabled`. */
export const useActivityRefs = (id: number, enabled: boolean) => useQuery({ queryKey: ["activity", "refs", id], queryFn: () => call(routes.activityRefs, { params: { id } }), enabled });
/** The entries of the log that name a booking, newest first; loaded only once `enabled`. */
export const useTxActivity = (id: number, enabled: boolean) =>
    useQuery({ queryKey: ["activity", "transaction", id], queryFn: () => call(routes.activity, { query: { limit: 100, kind: "transaction", ref: id } }), enabled });
export const useActivitySettings = () => useQuery({ queryKey: ["activity", "settings"], queryFn: () => call(routes.activitySettings) });
export const useImports = () => useQuery({ queryKey: ["imports"], queryFn: () => call(routes.listImports) });
export const useImportFormats = () => useQuery({ queryKey: ["import-formats"], queryFn: () => call(routes.listImportFormats) });
export const usePayees = () => useQuery({ queryKey: ["payees"], queryFn: () => call(routes.payees, { query: {} }) });
/** The SEPA mandates of the bookings, for suggestions after mandat:; loaded only once `enabled`. */
export const useMandates = (enabled: boolean) => useQuery({ queryKey: ["mandates"], queryFn: () => call(routes.mandates), enabled });
/** The rule drafts for a PayPal account and the rules that already book counter bookings in it. */
export const usePaypalTemplates = (accountId: number) => useQuery({ queryKey: ["paypal-templates", accountId], queryFn: () => call(routes.paypalTemplates, { params: { id: accountId } }) });

// ---------- Transfers ----------

export const useTransferAccounts = () => useQuery({ queryKey: ["transfers", "accounts"], queryFn: () => call(routes.transferAccounts) });
/** The history of transfers, newest first: 20 at first, `loadMore` adds 50 older ones. */
export function useTransfers() {
    const q = useInfiniteQuery({
        queryKey: ["transfers", "list"],
        initialPageParam: FIRST_HISTORY_PAGE,
        queryFn: async ({ pageParam }: { pageParam: HistoryPageParam }) => historyPage(await call(routes.listTransfers, { query: historyQuery(pageParam) }), pageParam),
        getNextPageParam: nextHistoryPage,
    });
    const data = useMemo(() => (q.data ? historyItems(q.data.pages) : undefined), [q.data]);
    return { data, isError: q.isError, error: q.error, refetch: q.refetch, hasMore: q.hasNextPage, loadingMore: q.isFetchingNextPage, loadMore: () => void q.fetchNextPage() };
}
export const useTransfer = (id: number | null) =>
    useQuery({
        queryKey: ["transfers", "one", id],
        queryFn: () => call(routes.getTransfer, { params: { id: id! } }),
        enabled: id !== null,
        staleTime: 0,
        // Server events announce every change; this only covers a lost connection
        refetchInterval: (q) => (q.state.data && !q.state.data.finishedAt ? 3000 : false),
    });
export const useTransferPayees = () => useQuery({ queryKey: ["transfer-payees"], queryFn: () => call(routes.listPayees) });

export const useTransactions = (q: TransactionQuery, enabled = true) =>
    useQuery({
        queryKey: ["transactions", q],
        queryFn: () => call(routes.listTransactions, { query: q }),
        placeholderData: keepPreviousData,
        enabled,
    });

/**
 * Bookings of other accounts that can be linked to this one. Asked anew for each dialog and under no
 * topic: once linked, the booking has no candidates any more and the server refuses the question.
 * `days`: only bookings at most that many days before or after it; without it all.
 */
export const useCounterCandidates = (id: number, days: number | undefined, enabled: boolean) =>
    useQuery({
        queryKey: ["counter-candidates", id, days ?? "all"],
        queryFn: () => call(routes.counterCandidates, { params: { id }, query: { days } }),
        enabled,
        staleTime: 0,
        gcTime: 0,
        placeholderData: keepPreviousData,
    });

/** Everything stored about a booking, fetched only while its section is open. */
export const useTxTechnical = (id: number, enabled: boolean) =>
    useQuery({ queryKey: ["transactions", "technical", id], queryFn: () => call(routes.transactionTechnical, { params: { id } }), enabled });
/** Number of linked pairs of each kind. */
export const useCounterLinkSummary = () => useQuery({ queryKey: ["transactions", "link-summary"], queryFn: () => call(routes.counterLinkSummary) });

// ---------- Origin of payments ----------

/** The bank's balance against the bookings of an account; changes with the accounts (a fetch brings both). */
export const useReconciliation = (accountId: number) => useQuery({ queryKey: ["accounts", "reconciliation", accountId], queryFn: () => call(routes.reconciliation, { params: { id: accountId } }) });
/** Accounts with decisions of the matcher, with what there is to look at. */
export const useFundingSummary = () => useQuery({ queryKey: ["funding", "summary"], queryFn: () => call(routes.fundingSummary) });
export const useFundingOverview = (accountId: number) => useQuery({ queryKey: ["funding", "overview", accountId], queryFn: () => call(routes.funding, { params: { id: accountId } }) });
export const useFundingSettings = (accountId: number) => useQuery({ queryKey: ["funding", "settings", accountId], queryFn: () => call(routes.fundingSettings, { params: { id: accountId } }) });
export const useFundingModel = (accountId: number, enabled: boolean) =>
    useQuery({ queryKey: ["funding", "model", accountId], queryFn: () => call(routes.fundingModel, { params: { id: accountId } }), enabled });
/** Bookings to pick from in a correction; asked anew for each dialog. */
export const useFundingCandidates = (txId: number) =>
    useQuery({ queryKey: ["funding", "candidates", txId], queryFn: () => call(routes.fundingCandidates, { params: { id: txId } }), staleTime: 0, gcTime: 0 });

/** "Welche Abbuchung?": counter bookings of debits that may have paid payment `txId`; null: none asked for. */
export const useFundingDebits = (txId: number | null) =>
    useQuery({ queryKey: ["funding", "debits", txId], queryFn: () => call(routes.fundingDebits, { params: { id: txId! } }), enabled: txId !== null, staleTime: 0, gcTime: 0 });

export const useSeries = (scope: AccountScope, days: number, range?: TxRange, span?: TxDateBounds) =>
    useQuery({
        queryKey: ["stats", "series", scope, days, range, span?.from, span?.to],
        queryFn: () => call(routes.series, { query: { scope, days, range, from: span?.from, to: span?.to } }),
    });

/** The expected balance of the next 30 days. */
export const useForecast = (scope: AccountScope, enabled = true) =>
    useQuery({ queryKey: ["stats", "forecast", scope], queryFn: () => call(routes.forecast, { query: { scope } }), enabled });

/** Income and expenses per day over the days of the balance series. */
export const useFlows = (scope: AccountScope, days: number, range?: TxRange, span?: TxDateBounds) =>
    useQuery({
        queryKey: ["stats", "flows", scope, days, range, span?.from, span?.to],
        queryFn: () => call(routes.flows, { query: { scope, days, range, from: span?.from, to: span?.to } }),
    });

export const useOrders = (scope: AccountScope = "all") => useQuery({ queryKey: ["orders", "list", scope], queryFn: () => call(routes.listOrders, { query: { scope } }) });

export const useUpcomingOrders = (scope: AccountScope, days: number, count: number) =>
    useQuery({ queryKey: ["orders", "upcoming", scope, days, count], queryFn: () => call(routes.upcomingOrders, { query: { scope, days, count } }) });

export const useCashflow = (scope: AccountScope, from: string, to: string) =>
    useQuery({ queryKey: ["stats", "cashflow", scope, from, to], queryFn: () => call(routes.cashflow, { query: { scope, from, to } }) });

export const useCategorySums = (scope: AccountScope, from: string, to: string) =>
    useQuery({ queryKey: ["stats", "categories", scope, from, to], queryFn: () => call(routes.categorySums, { query: { scope, from, to } }) });

/** Categories with lookup by id, children per parent, top-level order. */
export function useCategoryIndex() {
    const q = useCategories();
    const index = useMemo(() => indexCategories(q.data?.items ?? [], q.data?.none), [q.data]);
    return { ...q, index, uncategorized: q.data?.uncategorized ?? 0 };
}

// ---------- Profile ----------

export function useSettings(): Settings | undefined {
    return useProfile().data?.settings;
}

/** Settings of one device class; the web class comes from the profile of this client. */
export function useClientSettings(client: ClientKind): Settings | undefined {
    const own = useSettings();
    const other = useQuery({
        queryKey: ["profile", "client", client],
        queryFn: () => call(routes.clientSettings, { query: { client } }),
        enabled: client !== "web",
        staleTime: Infinity,
    });
    return client === "web" ? own : other.data;
}

/** Changes one setting of a device class at once in the cache and then on the server. */
export async function saveSetting<K extends SettingKey>(key: K, value: Settings[K], client: ClientKind = "web"): Promise<void> {
    if (client === "web") queryClient.setQueryData<Profile>(["profile"], (p) => (p ? { ...p, settings: { ...p.settings, [key]: value } } : p));
    else queryClient.setQueryData<Settings>(["profile", "client", client], (s) => (s ? { ...s, [key]: value } : s));
    try {
        await call(routes.setSetting, { params: { key }, query: { client }, body: { value } });
    } catch (err) {
        ui.toast(errorText(err), "error");
        void queryClient.invalidateQueries({ queryKey: ["profile"] });
    }
}

export function setCardsInCache(update: (cards: Card[]) => Card[]): void {
    queryClient.setQueryData<Profile>(["profile"], (p) => (p ? { ...p, cards: update(p.cards) } : p));
}

// ---------- Writes ----------

interface ActionOptions<T> {
    ok?: string | ((r: T) => string);
    topics?: Topic[];
    quiet?: boolean;
    /** Handles an error itself (e.g. at a form field); true = no message. */
    onError?: (err: unknown) => boolean;
}

/**
 * Runs a change on the server, shows a toast with the result or the server's message, and
 * refreshes the given topics. The server's event reaches every client, this one too; refreshing
 * here as well shows the change at once and without a connection, at the cost of a second fetch.
 */
export function useAction() {
    const m = useMutation({ mutationFn: async (fn: () => Promise<unknown>) => fn() });
    const run = async <T>(fn: () => Promise<T>, opts: ActionOptions<T> = {}): Promise<T | undefined> => {
        try {
            const result = (await m.mutateAsync(fn)) as T;
            if (opts.topics) invalidate(...opts.topics);
            if (opts.ok) ui.toast(typeof opts.ok === "function" ? opts.ok(result) : opts.ok);
            return result;
        } catch (err) {
            if (opts.onError?.(err)) return undefined;
            if (!opts.quiet) ui.toast(errorText(err), "error");
            return undefined;
        }
    };
    return {
        /**
         * True while any action of this hook runs. On purpose one flag for all of them: a component
         * locks all its buttons while one of its changes is on its way, so no two contradicting
         * changes (e.g. confirm and cancel) go out at once. Actions that may run side by side need a
         * hook each.
         */
        pending: m.isPending,
        run,
        /** Like `run`, but only says whether it worked (for confirmations that stay open on failure). */
        succeeds: async <T>(fn: () => Promise<T>, opts: ActionOptions<T> = {}): Promise<boolean> => (await run(fn, opts)) !== undefined,
    };
}

/** A booking from any loaded list; only when none has it, it is fetched on its own. */
export const useTxById = (id: number | null | undefined): Transaction | undefined => useTxLookup(id).tx;

/**
 * Like `useTxById`, and whether the booking is gone for sure: no loaded list has it and the server
 * does not know it (deleted bookings it still knows; gone is one deleted for good).
 */
export function useTxLookup(id: number | null | undefined): { tx: Transaction | undefined; gone: boolean } {
    // Read the cache again on every list change so edits show at once
    const version = useTransactionsVersion();
    const cached = useMemo(
        () =>
            id == null
                ? undefined
                : findCachedTx<Transaction>(
                      queryClient
                          .getQueryCache()
                          .findAll({ queryKey: ["transactions"] })
                          .map((q) => ({ data: q.state.data, updatedAt: q.state.dataUpdatedAt, invalidated: q.state.isInvalidated })),
                      id,
                  ),
        // `version` stands for the cache, which the hook cannot name
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [id, version],
    );
    // Under "transactions": changes of the bookings fetch it again. Gone for good: no booking.
    const one = useQuery({
        queryKey: ["transactions", "one", id],
        queryFn: () => call(routes.getTransaction, { params: { id: id! } }),
        enabled: id != null && !cached,
    });
    const gone = id != null && !cached && one.error instanceof ApiFailure && one.error.status === 404;
    return { tx: cached ?? one.data, gone };
}

/** Counts up whenever a list of bookings got new data, which the cache lookup above cannot see. */
function useTransactionsVersion(): number {
    const [version, bump] = useReducer((n: number) => n + 1, 0);
    useEffect(
        () =>
            queryClient.getQueryCache().subscribe((e) => {
                if (e.type === "updated" && e.action.type === "success" && e.query.queryKey[0] === "transactions") bump();
            }),
        [],
    );
    return version;
}
