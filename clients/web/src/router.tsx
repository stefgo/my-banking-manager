import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { AdminOnly } from "./shell/AdminOnly";
import { Gate } from "./shell/Gate";
import { AppError, PageError } from "./components/ErrorBoundary";
import { OverviewPage } from "./pages/Overview";
import { TransactionsPage } from "./pages/Transactions";
import { SettingsPage } from "./pages/Settings";
import { settingsTabFrom, type SettingsTab } from "./lib/settingsTabs";
import { TransferPage } from "./pages/Transfer";
import { OrdersPage } from "./pages/Orders";
import { AccountsPage } from "./pages/Accounts";
import { ImportPage } from "./pages/Import";
import { ImportFormatPage } from "./pages/ImportFormat";
import { LinkRunPage } from "./pages/LinkRun";
import { RunRulesPage } from "./pages/RunRules";
import { BankCallbackPage } from "./pages/BankCallback";
import { registerImportNavigation } from "./lib/importNav";
import { registerRuleNavigation, type RunTarget } from "./lib/rules";
import { compactTxSearch, parseTxSearch } from "./lib/search";

// An error in the frame of the app takes the window; one of a page only that page (see ErrorBoundary)
const root = createRootRoute({ component: Gate, errorComponent: AppError });

const overview = createRoute({ getParentRoute: () => root, path: "/", component: OverviewPage });

const transactionsRoute = createRoute({
    getParentRoute: () => root,
    path: "/transactions",
    validateSearch: (raw: Record<string, unknown>) => compactTxSearch(parseTxSearch(raw)),
    component: TransactionsPage,
});

const accountsPage = createRoute({ getParentRoute: () => root, path: "/accounts", component: AccountsPage });
const transfer = createRoute({ getParentRoute: () => root, path: "/transfer", component: TransferPage });
const orders = createRoute({ getParentRoute: () => root, path: "/orders", component: OrdersPage });

const settingsRoute = createRoute({
    getParentRoute: () => root,
    path: "/settings",
    // `new`: the form for a new rule is open
    validateSearch: (raw: Record<string, unknown>): { tab?: SettingsTab; new?: true } => {
        const tab = settingsTabFrom(raw.tab);
        if (!tab) return {};
        return tab === "rules" && raw.new === true ? { tab, new: true } : { tab };
    },
    component: SettingsPage,
});

const importRoute = createRoute({
    getParentRoute: () => root,
    path: "/import",
    validateSearch: (raw: Record<string, unknown>): { account?: number } => (Number.isSafeInteger(raw.account) && (raw.account as number) > 0 ? { account: raw.account as number } : {}),
    component: ImportPage,
});

const importFormatRoute = createRoute({
    getParentRoute: () => root,
    path: "/import-format",
    // "new", or the key of a format ("builtin:…", "custom:<id>")
    validateSearch: (raw: Record<string, unknown>): { key: string } => ({ key: typeof raw.key === "string" && raw.key.length <= 80 ? raw.key : "new" }),
    component: () => <AdminOnly><ImportFormatPage /></AdminOnly>,
});

const runRulesRoute = createRoute({
    getParentRoute: () => root,
    path: "/rules/run",
    validateSearch: (raw: Record<string, unknown>): RunTarget => {
        const id = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : undefined);
        const [rule, topic] = [id(raw.rule), id(raw.topic)];
        return rule !== undefined ? { rule } : topic !== undefined ? { topic } : {};
    },
    // The page offers no choice of rules: without one, back to the list
    beforeLoad: ({ search }) => {
        if (search.rule === undefined && search.topic === undefined) throw redirect({ to: "/settings", search: { tab: "rules" }, replace: true });
    },
    component: () => <AdminOnly><RunRulesPage /></AdminOnly>,
});

const linkRunRoute = createRoute({ getParentRoute: () => root, path: "/links/run", component: () => <AdminOnly><LinkRunPage /></AdminOnly> });

// The bank sends the browser back here after a PSD2 approval (code and state in the address)
const bankCallback = createRoute({ getParentRoute: () => root, path: "/bank-callback", component: BankCallbackPage });

export const router = createRouter({
    routeTree: root.addChildren([overview, transactionsRoute, accountsPage, transfer, orders, settingsRoute, importRoute, importFormatRoute, runRulesRoute, linkRunRoute, bankCallback]),
    defaultPreload: false,
    defaultErrorComponent: PageError,
    scrollRestoration: true,
});

registerImportNavigation((accountId) => void router.navigate({ to: "/import", search: accountId === undefined ? {} : { account: accountId } }));

registerRuleNavigation(
    (target) => void router.navigate({ to: "/rules/run", search: target }),
    () => void router.navigate({ to: "/settings", search: { tab: "rules" } }),
);

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}
