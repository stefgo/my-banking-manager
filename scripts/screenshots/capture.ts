// Takes every screenshot in docs/assets/screenshots/.
//
//     npm run screenshots              # build the web client, then capture
//     npm run screenshots -- --no-build
//
// No MBM server, no database, no connector and no bank are involved. The built web client is
// served by serve.ts, and every request to /api is answered inside the browser from the invented
// data in fixtures.ts. Each answer is checked against the response schema of its route in
// shared/src/api.ts: an answer that no longer fits stops the run, so the fixtures cannot drift
// away from the API unnoticed.
//
// Three things keep the output the same from run to run, so a capture does not change every image:
// the browser's clock is frozen to fixtures.FIXED_NOW, the timezone and locale are fixed, and the
// version comes from the root package.json.

import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page, type Request as PageRequest } from "playwright";
import { routes, type ActivityRefKind, type RouteDef } from "@mbm/shared";
import { serve } from "./serve.js";
import * as fx from "./fixtures.js";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WEB_ROOT = path.join(REPO, "clients/web/dist");
const OUT = path.join(REPO, "docs/assets/screenshots");
const PORT = 4183;
/** Pictures taken at the same time, each in a context of its own. More gain little and strain a small machine. */
const PARALLEL = 4;

/** Wide enough for the sidebar, the overview's two columns and the detail drawer beside the list. */
const WIDTH = 1440;
const START_HEIGHT = 900;
const SCALE = 2;
/** Bounds of the fitted height: an application, not a scroll of one. */
const MIN_HEIGHT = 640;
const MAX_HEIGHT = 1500;
const CONTENT_MARGIN = 24;
const PHONE = { width: 390, height: 844 };

const VERSION = (JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8")) as { version: string }).version;

type Theme = "dark" | "light";
type ServerState = "setup" | "locked" | "ready";

interface Shot {
    name: string;
    route: string;
    /** Default: both. Only the shots on docs/index.md are pairs, see scripts/screenshots/README.md. */
    themes?: Theme[];
    state?: ServerState;
    /** A fixed viewport instead of one fitted to the content. */
    viewport?: { width: number; height: number };
    phone?: boolean;
    /** Scrolls to the top right before the picture: a list that changes while it loads may keep a few pixels. */
    fromTop?: boolean;
    /** Settings the app keeps in localStorage, without the prefix "mbm.", set before the page loads. */
    storage?: Record<string, unknown>;
    /** State the URL cannot carry (an open drawer or dialog); runs once the route has settled. */
    prepare?: (page: Page) => Promise<void>;
}

const ORDERS_STORAGE = { ordersScope: fx.ORDERS_PICK };

const LEBENSMITTEL = fx.categories.find((c) => c.name === "Lebensmittel")!.id;

/** The invented file the import pictures read. */
const importSample = { name: "umsaetze-2026.csv", mimeType: "text/csv", buffer: Buffer.from(fx.importSampleCsv) };

const SHOTS: Shot[] = [
    // Pairs for the start page of the documentation
    { name: "uebersicht", route: "/" },
    { name: "umsaetze", route: `/transactions?scope=account:${fx.GIRO}` },
    { name: "ueberweisen", route: "/transfer" },
    { name: "auftraege", route: "/orders", storage: ORDERS_STORAGE },
    // Single dark shots for the pages below it
    { name: "anmelden", route: "/", state: "locked", themes: ["dark"], viewport: { width: 1000, height: 760 } },
    { name: "einrichten", route: "/", state: "setup", themes: ["dark"], viewport: { width: 1000, height: 900 } },
    {
        name: "umsatz-details",
        route: `/transactions?scope=account:${fx.GIRO}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByText("Versandhaus Nordlicht").first().click();
        },
    },
    {
        name: "umsatz-regeln",
        route: `/transactions?scope=account:${fx.GIRO}`,
        themes: ["dark"],
        viewport: { width: WIDTH, height: 1000 },
        prepare: async (page) => {
            await page.getByText("Geldautomat Hauptstraße").first().click();
            await page.getByRole("button", { name: "Welche Regeln wirken?" }).click();
            await page.locator(".rpath").waitFor();
        },
    },
    {
        name: "umsaetze-verlauf",
        route: `/transactions?scope=account:${fx.GIRO}&range=365`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Verlauf" }).click();
            await page.getByRole("button", { name: "Eingänge und Ausgaben", exact: true }).click();
            await page.getByRole("button", { name: "Monat", exact: true }).click();
        },
    },
    {
        name: "kategorien",
        route: `/transactions?ctx=cat&cat=${LEBENSMITTEL}&range=365`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Verlauf" }).click();
            await page.getByRole("button", { name: "Monat", exact: true }).click();
        },
    },
    { name: "suche", route: `/transactions`, themes: ["dark"], fromTop: true, prepare: (page) => search(page, "gegenseite:Frischemarkt betrag:>50") },
    {
        // Search and filter pinned on the Girokonto, then the group "Alltag" picked in the sidebar
        name: "filter-angepinnt",
        route: `/transactions?scope=account:${fx.GIRO}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.locator("#q").fill("Frischemarkt");
            await page.getByRole("button", { name: /^Richtung:/ }).click();
            await page.getByRole("menuitem", { name: "Ausgaben", exact: true }).click();
            await page.getByRole("button", { name: "Suche und Filter anpinnen" }).click();
            await page.locator(".sidebar").getByText("Alltag", { exact: true }).click();
            await page.getByRole("button", { name: "Suche und Filter anpinnen", pressed: true }).waitFor();
        },
    },
    // Girokonto and Tagesgeld together, as a card or Ctrl-click in the sidebar picks them
    { name: "umsaetze-auswahl", route: `/transactions?scope=account:${fx.GIRO},account:${fx.SAVINGS}`, themes: ["dark"] },
    {
        // The accounts of the card "Saldo mit Verlauf": Girokonto and Tagesgeld
        name: "karte-konten",
        route: "/",
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Karte einstellen" }).first().click();
            await page.getByRole("menuitem", { name: "Einstellen …" }).click();
            await page.getByLabel("Konten", { exact: true }).click();
            await page.getByRole("option", { name: "Girokonto", exact: true }).click();
            await page.getByRole("option", { name: "Tagesgeld", exact: true }).click();
        },
    },
    { name: "bargeld", route: `/transactions?scope=account:${fx.CASH}`, themes: ["dark"] },
    { name: "paypal", route: `/transactions?scope=account:${fx.PAYPAL}`, themes: ["dark"] },
    {
        name: "herkunft-festlegen",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            // A payment without a debit anywhere: its money came from another source
            await page.getByText("Spielwerkstatt Holzwurm", { exact: true }).first().click();
            // In the details the action sits in "Weitere"
            await page.locator(".d-actions").getByRole("button", { name: "Weitere" }).click();
            await page.getByRole("menuitem", { name: "Herkunft festlegen …" }).click();
            const dialog = page.getByRole("dialog", { name: "Herkunft festlegen" });
            await dialog.getByRole("radio", { name: /^Andere Quelle/ }).click();
        },
    },
    {
        name: "herkunft",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: /^Herkunft: / }).click();
            const dialog = page.getByRole("dialog", { name: /^Herkunft von Zahlungen/ });
            // "Zu bestätigen" shows first: the credit at Eichenhain, new and not confirmed yet
            await dialog.getByRole("button", { name: /^Zu bestätigen/ }).waitFor();
            await dialog.getByRole("button", { name: "Warum?" }).first().click();
        },
    },
    {
        name: "abgleich",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: /nicht belegt$/ }).click();
            await page.getByRole("dialog", { name: /^Abgleich mit dem Saldo der Bank/ }).waitFor();
        },
    },
    {
        name: "herkunft-gelernt",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: /^Herkunft: / }).click();
            await page.getByRole("button", { name: "Was MBM gelernt hat" }).click();
            await page.getByRole("dialog", { name: "Was MBM gelernt hat" }).waitFor();
        },
    },
    {
        name: "umsatz-herkunft",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByText("Möbelhaus Eichenhain", { exact: true }).last().click();
            await page.getByRole("button", { name: "Herkunft ändern …" }).waitFor();
        },
    },
    {
        name: "umsatz-andere-quelle",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            // The payment, not its settlement: the one with "Herkunft ändern"
            const shown = page.getByRole("button", { name: "Herkunft ändern …" });
            const rows = page.getByText("Rösterei Bohnenglück", { exact: true });
            for (let i = 0, n = await rows.count(); i < n && !(await shown.isVisible()); i++) await rows.nth(i).click();
            await page.getByText("Ausgeglichen", { exact: true }).waitFor();
        },
    },
    {
        name: "umsatz-abgelehnt",
        route: `/transactions?scope=account:${fx.PAYPAL}`,
        themes: ["dark"],
        prepare: async (page) => {
            // Payment and refund share the name: open the one with the mark
            const shown = page.getByText("Als abgelehnt gemeldet.");
            const rows = page.getByText("Buchladen Seitenwind", { exact: true });
            for (let i = 0, n = await rows.count(); i < n && !(await shown.isVisible()); i++) await rows.nth(i).click();
            await shown.waitFor();
        },
    },
    {
        name: "ueberweisung-formular",
        route: "/transfer",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 1180 },
        prepare: async (page) => {
            await page.getByRole("region", { name: "Neue Überweisung von" }).getByRole("button", { name: /Girokonto/ }).click();
            await page.getByRole("combobox", { name: "Empfänger" }).fill("Elektro");
            await page.getByRole("option", { name: /Elektro Funke GmbH/ }).first().click();
            // The suggestion moves the focus to the amount in the next frame: typing before that
            // would go to the name field
            await page.waitForFunction(() => document.activeElement?.id === "tr-amount");
            await page.keyboard.type("238,50");
            await page.keyboard.press("Tab");
            await page.keyboard.type("Rechnung RE-2026-1203");
        },
    },
    {
        name: "auftrag-details",
        route: "/orders",
        storage: ORDERS_STORAGE,
        themes: ["dark"],
        // The details with their buttons are taller than the list
        viewport: { width: WIDTH, height: 900 },
        prepare: async (page) => {
            await page.getByText("Hausverwaltung Lindenhof GmbH").first().click();
        },
    },
    {
        name: "auftrag-neu",
        route: "/orders",
        storage: ORDERS_STORAGE,
        themes: ["dark"],
        viewport: { width: WIDTH, height: 1180 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Neuer Auftrag" }).click();
            await page.getByPlaceholder("Name oder Firma").fill("Mia Muster");
            await page.locator("#tr-iban").fill("DE44500105179438371294");
            await page.getByPlaceholder("0,00").fill("50,00");
            await page.locator("#tr-purpose").fill("Taschengeld");
            // Rhythm and the next dates are chosen at the check
            await page.getByRole("button", { name: "Weiter zur Prüfung" }).click();
            await page.locator("#tr-exec").waitFor();
        },
    },
    { name: "einstellungen-konten", route: "/settings?tab=accounts", themes: ["dark"], prepare: (page) => openAccess(page, "Sparkasse") },
    {
        name: "konto-hinzufuegen",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        // A small dialog: on the full page it would be a stamp in a large blurred picture
        viewport: { width: 1200, height: 720 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Konto hinzufügen" }).first().click();
        },
    },
    {
        name: "bank-weiterer-zugang",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        viewport: { width: 1200, height: 760 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Konto hinzufügen" }).first().click();
            await page.getByRole("button", { name: /Bank \(FinTS\)/ }).click();
            await page.locator("#bs-q").fill("12030000");
            await page.locator(".bank-results .bank-item").first().click();
            await page.locator("#bs-name").fill("Geschäftlich");
        },
    },
    {
        name: "psd2-einrichten",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        viewport: { width: 1200, height: 820 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Konto hinzufügen" }).first().click();
            await page.getByRole("button", { name: /Bank über PSD2/ }).click();
        },
    },
    {
        name: "vwbank-einrichten",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        viewport: { width: 1200, height: 760 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Konto hinzufügen" }).first().click();
            await page.getByRole("button", { name: /VW Bank \(nur Umsätze\)/ }).click();
            await page.locator("#ws-user").fill("alex.beispiel");
            await page.locator("#ws-pass").fill("beispiel-passwort");
        },
    },
    { name: "einstellungen-regeln", route: "/settings?tab=rules", themes: ["dark"], prepare: openTopics },
    {
        name: "einstellungen-regel-bearbeiten",
        route: "/settings?tab=rules",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 760 },
        prepare: async (page) => {
            await openTopics(page);
            await ruleMenu(page, "gegenseite:Hausverwaltung").click();
            await page.getByRole("menuitem", { name: "Bearbeiten" }).click();
            await page.locator(".rf-probe").waitFor();
        },
    },
    {
        name: "einstellungen-regel-gegenbuchung",
        route: "/settings?tab=rules",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 700 },
        prepare: async (page) => {
            await openTopics(page);
            await ruleMenu(page, "gegenseite:Kreditkartenabrechnung").click();
            await page.getByRole("menuitem", { name: "Bearbeiten" }).click();
            await page.locator(".rf-probe").waitFor();
            // The rule is the last one: without scrolling, the actions and the test run lie below the picture
            await page.locator(".rf-probe").evaluate((el) => el.scrollIntoView({ block: "end" }));
        },
    },
    {
        name: "einstellungen-regel-anlegen",
        route: "/settings?tab=rules",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 700 },
        prepare: async (page) => {
            await openTopics(page);
            await ruleMenu(page, "zweck:Bargeldauszahlung").click();
            await page.getByRole("menuitem", { name: "Bearbeiten" }).click();
            await page.locator(".rf-probe").waitFor();
            await page.locator(".rule-edit").evaluate((el) => el.scrollIntoView({ block: "start" }));
        },
    },
    {
        name: "einstellungen-paypal-regeln",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        viewport: { width: 1200, height: 820 },
        prepare: async (page) => {
            // "Regeln für PayPal …" sits in the "…" menu of the account (the access of the same name has one before it)
            await openAccess(page, "PayPal");
            await page.getByRole("region", { name: "PayPal" }).getByRole("button", { name: "Aktionen für „PayPal“" }).last().click();
            await page.getByRole("menuitem", { name: "Regeln für PayPal …" }).click();
            await page.getByRole("button", { name: /Lastschriften vom Girokonto/ }).waitFor();
        },
    },
    {
        name: "einstellungen-regel-paypal",
        route: "/settings?tab=accounts",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 760 },
        prepare: async (page) => {
            // The draft for the direct debits: the caret after mandat:, the mandates suggested
            // "Regeln für PayPal …" sits in the "…" menu of the account (the access of the same name has one before it)
            await openAccess(page, "PayPal");
            await page.getByRole("region", { name: "PayPal" }).getByRole("button", { name: "Aktionen für „PayPal“" }).last().click();
            await page.getByRole("menuitem", { name: "Regeln für PayPal …" }).click();
            await page.getByRole("button", { name: /Lastschriften vom Girokonto/ }).click();
            await page.getByRole("option").first().waitFor();
        },
    },
    { name: "einstellungen-profil", route: "/settings?tab=profile", themes: ["dark"] },
    { name: "einstellungen-benutzer", route: "/settings?tab=users", themes: ["dark"] },
    {
        name: "einstellungen-rechte",
        route: "/settings?tab=users",
        themes: ["dark"],
        viewport: { width: 1200, height: 960 },
        prepare: async (page) => {
            await page.getByRole("button", { name: "Rechte …" }).click();
            await page.getByRole("dialog").getByText("Urlaubskasse").waitFor();
        },
    },
    { name: "einstellungen-system", route: "/settings?tab=system", themes: ["dark"] },
    { name: "einstellungen-importe", route: "/settings?tab=imports", themes: ["dark"] },
    { name: "einstellungen-verknuepfungen", route: "/settings?tab=links", themes: ["dark"] },
    {
        name: "umsaetze-verknuepfen",
        route: "/links/run",
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Paare suchen" }).click();
            await page.locator(".lr-row").first().waitFor();
        },
    },
    {
        name: "umsaetze-verknuepfen-mehrdeutig",
        route: "/links/run",
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Paare suchen" }).click();
            await page.getByRole("button", { name: /^Mehrdeutig/ }).click();
            await page.locator(".lr-row").first().click();
            await page.locator(".lr-alts").first().waitFor();
        },
    },
    {
        name: "umsaetze-verknuepfen-erweitert",
        route: "/links/run",
        themes: ["dark"],
        prepare: async (page) => {
            await page.getByRole("button", { name: "Paare suchen" }).click();
            await page.getByRole("button", { name: /^Erweitert/ }).click();
            await page.locator(".lr-row").nth(1).click();
            await page.locator(".lr-alts").first().waitFor();
        },
    },
    { name: "einstellungen-geloeschte", route: "/settings?tab=deleted", themes: ["dark"] },
    {
        name: "import-pruefen",
        route: `/import?account=${fx.CASH}`,
        themes: ["dark"],
        prepare: async (page) => {
            await page.locator('.imp-file input[type="file"]').setInputFiles(importSample);
            await page.locator(".wb-nav").waitFor();
            await page.getByRole("button", { name: "Weiter", exact: true }).click();
            await page.getByRole("button", { name: "Weiter zur Prüfung" }).click();
            await page.locator(".rv-filter").waitFor();
        },
    },
    {
        name: "importformat-bearbeiten",
        route: "/import-format?key=builtin:moneymoney",
        themes: ["dark"],
        viewport: { width: WIDTH, height: 980 },
        prepare: async (page) => {
            await page.locator('.wb-sample input[type="file"]').setInputFiles(importSample);
            await page.locator(".wb-nav").waitFor();
        },
    },
    { name: "einstellungen-protokoll", route: "/settings?tab=activity", themes: ["dark"] },
    { name: "einstellungen-versionen", route: "/settings?tab=versions", themes: ["dark"] },
    { name: "handy-uebersicht", route: "/", themes: ["dark"], phone: true },
    { name: "handy-umsaetze", route: `/transactions?scope=account:${fx.GIRO}`, themes: ["dark"], phone: true },
];

/** Opens every topic of the rules; they start closed. */
async function openTopics(page: Page): Promise<void> {
    const closed = page.locator(".topic-name[aria-expanded=false]");
    await closed.first().waitFor();
    while (await closed.count()) await closed.first().click();
}

/** Unfolds the card of a bank access in the settings; they start folded. */
async function openAccess(page: Page, name: string): Promise<void> {
    await page.getByRole("region", { name }).getByRole("button", { name, exact: true }).click();
}

/** The "…" of the rule with this query. */
const ruleMenu = (page: Page, query: string) => page.locator(".rule", { hasText: query }).getByRole("button", { name: "Weitere Aktionen für die Regel" });

async function search(page: Page, text: string): Promise<void> {
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
}

// ---------- Answers ----------

interface Request {
    params: Record<string, unknown>;
    query: Record<string, unknown>;
    body: unknown;
}

type Answer = (r: Request, ctx: { theme: Theme; state: ServerState }) => unknown;

const OK = { ok: true };

const ANSWERS: Partial<Record<keyof typeof routes, Answer>> = {
    status: (_, ctx) => ({ state: ctx.state, passkeys: true, passwordAllowed: true, version: VERSION, webBuild: null, webTheme: ctx.theme }),
    me: () => fx.me,
    profile: (_, ctx) => fx.profile(ctx.theme),
    clientSettings: (_, ctx) => fx.profile(ctx.theme).settings,
    setSetting: () => OK,
    listGroups: () => fx.groups,
    listAccounts: () => fx.accounts,
    listCategories: () => fx.categoryList,
    listRules: () => fx.rules,
    ruleCounts: () => fx.ruleCounts,
    listRuleTopics: () => fx.ruleTopics,
    getTransaction: (r) => fx.transaction(Number(r.params.id)),
    rulePath: (r) => fx.rulePath(Number(r.params.id)),
    testRule: (r) => fx.testRule(r.body as Parameters<typeof fx.testRule>[0]),
    listTransactions: (r) => fx.listTransactions(r.query as unknown as fx.TxQuery),
    unreadCounts: () => fx.unreadCounts(),
    markRead: () => ({ changed: 0 }),
    series: (r) => fx.series(r.query as Parameters<typeof fx.series>[0]),
    forecast: (r) => fx.forecast(r.query as Parameters<typeof fx.forecast>[0]),
    cashflow: (r) => fx.cashflow(r.query as Parameters<typeof fx.cashflow>[0]),
    flows: (r) => fx.flows(r.query as Parameters<typeof fx.flows>[0]),
    categorySums: (r) => fx.categorySums(r.query as Parameters<typeof fx.categorySums>[0]),
    counterLinkSummary: () => fx.counterLinkSummary,
    previewCounterLinks: () => fx.counterLinks(),
    payees: () => fx.payees(),
    mandates: () => fx.mandates(),
    paypalTemplates: (r) => fx.paypalTemplates(Number(r.params.id)),
    listOrders: (r) => fx.ordersInScope(String(r.query.scope)),
    upcomingOrders: (r) => fx.upcoming(r.query as Parameters<typeof fx.upcoming>[0]),
    listUsers: () => fx.users,
    listAccess: () => fx.access,
    listDevices: () => fx.devices,
    listPasskeys: () => fx.passkeys,
    connection: () => fx.connection,
    backups: () => fx.backups,
    activity: (r) => (r.query.kind ? fx.activityOf(r.query.kind as ActivityRefKind, Number(r.query.ref)) : fx.activity),
    activityRefs: (r) => fx.activity.find((e) => e.id === Number(r.params.id))?.refs ?? [],
    activitySettings: () => fx.activitySettings,
    activityRetentionPreview: () => ({ removed: 0 }),
    listImports: () => fx.imports,
    listImportFormats: () => fx.importFormats,
    detectImportFormat: () => ({ format: fx.importPreview.format, formatKey: fx.importPreview.formatKey }),
    importPreview: () => fx.importPreview,
    listConnections: () => fx.connections,
    lastOfferedAccounts: (r) => (Number(r.params.id) === 2 ? fx.paypalOfferedAccounts : fx.offeredAccounts),
    connectorStatus: () => fx.connectorStatus.map((c) => ({ ...c, version: VERSION })),
    versions: () => ({ ...fx.versions, server: VERSION, connectors: fx.connectorStatus.map((c) => ({ ...c, version: VERSION })) }),
    bankDirectory: () => fx.bankDirectory,
    searchBanks: (r) => fx.searchBanks(String(r.query.q)),
    listSync: () => [],
    transferAccounts: () => fx.transferAccounts,
    listTransfers: () => fx.transfers,
    getTransfer: (r) => fx.transfers.find((t) => t.id === r.params.id),
    listPayees: () => fx.transferPayees,
    fundingSummary: () => fx.fundingSummary,
    reconciliation: (r) => fx.reconciliation(Number(r.params.id)),
    funding: (r) => fx.fundingOverview(Number(r.params.id)),
    fundingSettings: () => fx.fundingSettings,
    fundingModel: () => fx.fundingModel,
    fundingCandidates: (r) => fx.fundingCandidates(Number(r.params.id)),
    // "Herkunft festlegen" asks for the debits of the payment; the picture shows another source
    fundingDebits: () => [],
};

// Fixed paths before paths with a placeholder, as Fastify decides: /api/transfers/payees is not
// /api/transfers/:id
const ROUTES = Object.entries(routes as Record<string, RouteDef>)
    .map(([name, def]) => ({
        name: name as keyof typeof routes,
        def,
        re: new RegExp(`^${def.path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`),
        placeholders: (def.path.match(/:/g) ?? []).length,
    }))
    .sort((a, b) => a.placeholders - b.placeholders);

/** Answers that did not fit their schema, or requests without an answer. A clean run has none. */
const problems: string[] = [];

async function mockApi(page: Page, ctx: { theme: Theme; state: ServerState }): Promise<void> {
    await page.route("**/api/**", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const match = ROUTES.find((r) => r.def.method === req.method() && r.re.test(url.pathname));
        const fulfill = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
        if (!match) {
            problems.push(`unknown route ${req.method()} ${url.pathname}`);
            return fulfill(404, { error: "not_found", message: "Unbekannte Route" });
        }
        const answer = ANSWERS[match.name];
        if (!answer) {
            problems.push(`no answer for ${match.name} (${req.method()} ${url.pathname})`);
            return fulfill(500, { error: "unmocked", message: `Keine Antwort für ${match.name}` });
        }
        const def = match.def as RouteDef & { params?: import("zod").ZodType; query?: import("zod").ZodType; response: import("zod").ZodType };
        const raw = req.postData();
        const params = def.params?.safeParse(match.re.exec(url.pathname)?.groups ?? {});
        const query = def.query?.safeParse(Object.fromEntries(url.searchParams));
        if (params?.success === false || query?.success === false) {
            problems.push(`${match.name}: the client sent parameters the route refuses (${url.pathname}${url.search})`);
            return fulfill(400, { error: "bad_request", message: "Ungültige Anfrage" });
        }
        const request: Request = {
            params: (params?.data ?? {}) as Record<string, unknown>,
            query: (query?.data ?? {}) as Record<string, unknown>,
            body: raw ? JSON.parse(raw) : undefined,
        };
        const body = answer(request, ctx);
        const checked = def.response.safeParse(body);
        if (!checked.success) {
            problems.push(`${match.name}: the answer does not fit the schema\n${checked.error.issues.slice(0, 5).map((i) => `      ${i.path.join(".")}: ${i.message}`).join("\n")}`);
        }
        return fulfill(200, body);
    });
    // Server events: the connection opens and stays quiet, as on a server where nothing changes
    await page.routeWebSocket("**/api/events", () => {});
}

// ---------- Capture ----------

/**
 * Reports every style or script the Content-Security-Policy blocks (serve.ts sends the server's). Chromium
 * also logs each as a console error; this names the directive and what was blocked.
 */
async function reportPolicyViolations(page: Page): Promise<void> {
    await page.exposeFunction("__mbmPolicyViolation", (text: string) => problems.push(`Content-Security-Policy: ${text}`));
    await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) => {
            const report = (window as unknown as { __mbmPolicyViolation: (t: string) => void }).__mbmPolicyViolation;
            report(`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} ${e.sample ? `(${e.sample})` : ""} on ${location.pathname}`);
        });
    });
}

function reportPageErrors(page: Page): void {
    trackRequests(page);
    page.on("pageerror", (err) => problems.push(`page error: ${err.message}`));
    page.on("console", (msg) => {
        if (msg.type() === "error" && !msg.text().includes("status of 4")) problems.push(`console: ${msg.text()}`);
    });
}

/** The requests under way on each page, to name them when it does not come to rest. */
const openRequests = new WeakMap<Page, Set<PageRequest>>();

function trackRequests(page: Page): void {
    const open = new Set<PageRequest>();
    openRequests.set(page, open);
    page.on("request", (r) => open.add(r));
    page.on("requestfinished", (r) => open.delete(r));
    page.on("requestfailed", (r) => open.delete(r));
}

/** Waits until the lazy routes have mounted and the entry transitions have run. */
async function settle(page: Page): Promise<void> {
    await page.waitForLoadState("networkidle").catch((err: unknown) => {
        const open = [...(openRequests.get(page) ?? [])].map((r) => `${r.method()} ${r.url()}`);
        throw new Error(`${page.url()} never came to rest; open requests: ${open.join(", ") || "none"}`, { cause: err });
    });
    await page.waitForTimeout(700);
}

/** A render error leaves the router's error page behind: a good picture of the wrong thing. */
async function assertRendered(page: Page, route: string): Promise<void> {
    const text = await page.evaluate(() => document.body.textContent ?? "");
    if (text.includes("Something went wrong") || text.includes("Not Found")) throw new Error(`${route} shows an error page instead of the app`);
}

/** Shrinks or grows the viewport to the height the page fills, so short pages are not half empty. */
async function fitToContent(page: Page): Promise<void> {
    const needed = await page.evaluate((margin) => {
        const main = document.querySelector("main");
        if (!main || main.children.length === 0) return document.documentElement.scrollHeight;
        const bottom = Math.max(...[...main.children].map((c) => c.getBoundingClientRect().bottom));
        return bottom + main.scrollTop + margin;
    }, CONTENT_MARGIN);
    const height = Math.min(Math.max(Math.ceil(needed), MIN_HEIGHT), MAX_HEIGHT);
    await page.setViewportSize({ width: WIDTH, height });
    await page.waitForTimeout(300);
}

/**
 * Each shot in a browser of its own: settings the app keeps in localStorage (such as "Verlauf")
 * would otherwise carry over from one shot to the next and make it depend on the order.
 */
async function capture(browser: Browser, origin: string, shot: Shot, theme: Theme): Promise<void> {
    const phone = !!shot.phone;
    const context = await browser.newContext({
        viewport: phone ? PHONE : { width: WIDTH, height: START_HEIGHT },
        deviceScaleFactor: SCALE,
        isMobile: phone,
        hasTouch: phone,
        locale: "de-DE",
        timezoneId: fx.TIMEZONE,
        reducedMotion: "reduce",
    });
    if (shot.storage) {
        const entries = Object.entries(shot.storage).map(([k, v]) => [`mbm.${k}`, JSON.stringify(v)]);
        await context.addInitScript((items) => {
            for (const [k, v] of items) localStorage.setItem(k, v);
        }, entries);
    }
    const page = await context.newPage();
    reportPageErrors(page);
    await reportPolicyViolations(page);
    await page.clock.setFixedTime(fx.FIXED_NOW);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await mockApi(page, { theme, state: shot.state ?? "ready" });
    await page.setViewportSize(shot.phone ? PHONE : (shot.viewport ?? { width: WIDTH, height: START_HEIGHT }));
    await page.goto(`${origin}${shot.route}`);
    await settle(page);
    await assertRendered(page, shot.route);
    if (shot.prepare) {
        await shot.prepare(page);
        await settle(page);
        await assertRendered(page, shot.route);
    }
    if (!shot.viewport && !shot.phone) await fitToContent(page);
    if (shot.fromTop) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(300);
    }
    const file = path.join(OUT, `${shot.name}-${theme}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    const { width, height } = page.viewportSize()!;
    console.log(`  ✓ ${path.relative(REPO, file)}  (${width}x${height})`);
    await context.close();
}

/**
 * Opens what inserts `<style>` elements of its own, under the server's Content-Security-Policy: a menu
 * and a dialog (react-remove-scroll), the popover inside it and a select list (Radix Select). Each needs
 * the nonce of the page (clients/web/src/lib/nonce.ts); a blocked one is a problem of the run. Takes no
 * picture.
 */
async function policyTour(browser: Browser, origin: string): Promise<void> {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: START_HEIGHT }, locale: "de-DE", timezoneId: fx.TIMEZONE, reducedMotion: "reduce" });
    const page = await context.newPage();
    reportPageErrors(page);
    await reportPolicyViolations(page);
    await page.clock.setFixedTime(fx.FIXED_NOW);
    await mockApi(page, { theme: "dark", state: "ready" });
    await page.goto(`${origin}/`);
    await settle(page);
    await page.getByRole("button", { name: "Karte einstellen" }).first().click();
    await page.getByRole("menuitem", { name: "Einstellen …" }).click();
    await page.getByLabel("Konten", { exact: true }).click();
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.goto(`${origin}/settings?tab=activity`);
    await settle(page);
    await page.getByRole("combobox").first().click();
    await page.getByRole("listbox").waitFor();
    const styled = await page.evaluate(() => document.querySelectorAll("style[nonce]").length);
    if (styled === 0) problems.push("Content-Security-Policy: the select list inserted no style with the nonce");
    console.log(`  ✓ styles under the Content-Security-Policy (${styled} with the nonce)`);
    await context.close();
}

async function main(): Promise<void> {
    if (!process.argv.includes("--no-build")) {
        console.log("Building the web client …");
        execFileSync("npm", ["run", "build", "-w", "clients/web"], { cwd: REPO, stdio: "ignore" });
    }
    if (!fs.existsSync(path.join(WEB_ROOT, "index.html"))) {
        console.error(`No built web client in ${path.relative(REPO, WEB_ROOT)}. Drop --no-build.`);
        process.exit(1);
    }
    const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
    fs.mkdirSync(OUT, { recursive: true });

    const site = await serve(WEB_ROOT, PORT);
    const browser = await chromium.launch();
    try {
        if (only.length === 0) await policyTour(browser, site.origin);
        const jobs = SHOTS.filter((s) => only.length === 0 || only.includes(s.name)).flatMap((shot) =>
            (shot.themes ?? (["light", "dark"] as Theme[])).map((theme) => ({ shot, theme })),
        );
        const worker = async () => {
            for (let job = jobs.shift(); job; job = jobs.shift()) {
                try {
                    await capture(browser, site.origin, job.shot, job.theme);
                } catch (err) {
                    jobs.length = 0; // the others finish their picture, none starts another
                    throw new Error(`${job.shot.name}-${job.theme} failed`, { cause: err });
                }
            }
        };
        const results = await Promise.allSettled(Array.from({ length: PARALLEL }, worker));
        const failed = results.find((r) => r.status === "rejected");
        if (failed) throw failed.reason;
    } finally {
        await browser.close();
        await site.close();
    }
    if (problems.length) {
        console.error(`\n${problems.length} problem(s):`);
        for (const p of [...new Set(problems)]) console.error(`  ! ${p}`);
        process.exit(1);
    }
}

main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
});
