import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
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
import { registerRuleNavigation } from "./lib/rules";
import { compactTxSearch, parseTxSearch } from "./lib/search";

// An error in the frame of the app takes the window; one of a page only that page (see ErrorBoundary)
const root = createRootRoute({ component: Gate, errorComponent: AppError });

const overview = createRoute({ getParentRoute: () => root, path: "/", component: OverviewPage });

export const transactionsRoute = createRoute({
    getParentRoute: () => root,
    path: "/transactions",
    validateSearch: (raw: Record<string, unknown>) => compactTxSearch(parseTxSearch(raw)),
    component: TransactionsPage,
});

const accountsPage = createRoute({ getParentRoute: () => root, path: "/accounts", component: AccountsPage });
const transfer = createRoute({ getParentRoute: () => root, path: "/transfer", component: TransferPage });
const orders = createRoute({ getParentRoute: () => root, path: "/orders", component: OrdersPage });

export const settingsRoute = createRoute({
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

export const importRoute = createRoute({
    getParentRoute: () => root,
    path: "/import",
    validateSearch: (raw: Record<string, unknown>): { account?: number } => (Number.isSafeInteger(raw.account) && (raw.account as number) > 0 ? { account: raw.account as number } : {}),
    component: ImportPage,
});

export const importFormatRoute = createRoute({
    getParentRoute: () => root,
    path: "/import-format",
    // "new", or the key of a format ("builtin:…", "custom:<id>")
    validateSearch: (raw: Record<string, unknown>): { key: string } => ({ key: typeof raw.key === "string" && raw.key.length <= 80 ? raw.key : "new" }),
    component: ImportFormatPage,
});

export const runRulesRoute = createRoute({
    getParentRoute: () => root,
    path: "/rules/run",
    validateSearch: (raw: Record<string, unknown>): { rule?: number } => (Number.isSafeInteger(raw.rule) && (raw.rule as number) > 0 ? { rule: raw.rule as number } : {}),
    component: RunRulesPage,
});

export const linkRunRoute = createRoute({ getParentRoute: () => root, path: "/links/run", component: LinkRunPage });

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
    (ruleId) => void router.navigate({ to: "/rules/run", search: ruleId === undefined ? {} : { rule: ruleId } }),
    () => void router.navigate({ to: "/settings", search: { tab: "rules" } }),
);

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}

export const ROUTE_TITLES: Record<string, string> = {
    "/": "Übersicht",
    "/transactions": "Umsätze",
    "/accounts": "Konten",
    "/transfer": "Überweisen",
    "/orders": "Aufträge",
    "/settings": "Einstellungen",
    "/import": "Importieren",
    "/import-format": "Importformat",
    "/rules/run": "Regeln ausführen",
    "/links/run": "Umsätze verknüpfen",
    "/bank-callback": "Freigabe",
};
