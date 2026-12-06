import type { FastifyInstance } from "fastify";
import { formatSignedCents, routes, todayIso } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { conflict } from "../http/errors.js";
import { handle, type AppContext } from "../http/route.js";
import * as accounts from "../services/accounts.js";
import * as categories from "../services/categories.js";
import * as counterlink from "../services/counterlink.js";
import { forecast } from "../services/forecast.js";
import { runAccountFunding } from "../services/funding.js";
import * as importFormats from "../services/importFormats.js";
import * as imports from "../services/imports.js";
import * as orders from "../services/orders.js";
import { paypalTemplates } from "../services/paypal.js";
import { reconciliation } from "../services/reconcile.js";
import { releasePaid } from "../services/rulepaid.js";
import * as profile from "../services/profile.js";
import * as rules from "../services/rules.js";
import * as tx from "../services/transactions.js";
import * as unread from "../services/unread.js";
import { logActivity } from "../services/users.js";

const OK = { ok: true as const };

export function registerDataRoutes(app: FastifyInstance, ctx: AppContext): void {
    const { events } = ctx;

    // ---------- Profile ----------

    handle(app, ctx, routes.profile, ({ db, session, query }) => {
        profile.ensureCards(db, session.userId);
        const settings = profile.readSettings(db, session.userId, query.client, ctx.config.profileDefaults[query.client]);
        return { settings, cards: profile.listCards(db, session.userId) };
    });

    handle(app, ctx, routes.clientSettings, ({ db, session, query }) =>
        profile.readSettings(db, session.userId, query.client, ctx.config.profileDefaults[query.client]),
    );

    handle(app, ctx, routes.setSetting, ({ db, session, params, query, body }) => {
        profile.writeSetting(db, session.userId, query.client, params.key, body.value);
        events.profileChanged(session.userId, session.deviceId);
        return OK;
    });

    handle(app, ctx, routes.createCard, ({ db, session, body }) => {
        const card = profile.createCard(db, session.userId, body);
        events.profileChanged(session.userId, session.deviceId);
        return card;
    });

    handle(app, ctx, routes.updateCard, ({ db, session, params, body }) => {
        const card = profile.updateCard(db, session.userId, params.id, body);
        events.profileChanged(session.userId, session.deviceId);
        return card;
    });

    handle(app, ctx, routes.deleteCard, ({ db, session, params }) => {
        profile.deleteCard(db, session.userId, params.id);
        events.profileChanged(session.userId, session.deviceId);
        return OK;
    });

    handle(app, ctx, routes.orderCards, ({ db, session, body }) => {
        db.transaction(() => profile.orderCards(db, session.userId, body.ids))();
        events.profileChanged(session.userId, session.deviceId);
        return OK;
    });

    handle(app, ctx, routes.resetCards, ({ db, session }) => {
        const cards = db.transaction(() => profile.resetCards(db, session.userId))();
        events.profileChanged(session.userId, session.deviceId);
        return cards;
    });

    // ---------- Groups and accounts ----------

    handle(app, ctx, routes.listGroups, ({ db }) => accounts.listGroups(db));

    handle(app, ctx, routes.createGroup, ({ db, body }) => {
        const group = accounts.createGroup(db, body);
        events.changed("groups");
        return group;
    });

    handle(app, ctx, routes.updateGroup, ({ db, params, body }) => {
        const group = accounts.updateGroup(db, params.id, body);
        events.changed("groups");
        return group;
    });

    handle(app, ctx, routes.deleteGroup, ({ db, params }) => {
        db.transaction(() => accounts.deleteGroup(db, params.id))();
        // What it held took its place in the rules
        events.changed("groups", "accounts", "rules");
        return OK;
    });

    handle(app, ctx, routes.moveTreeNode, ({ db, body }) => {
        db.transaction(() => accounts.moveTreeNode(db, body))();
        // Rules limited to a group may hit other bookings now
        events.changed("groups", "accounts", "rules");
        return OK;
    });

    handle(app, ctx, routes.listAccounts, ({ db }) => accounts.listAccounts(db));

    handle(app, ctx, routes.reconciliation, ({ db, params }) => {
        accounts.getAccount(db, params.id);
        return reconciliation(db, params.id);
    });

    handle(app, ctx, routes.createOfflineAccount, ({ db, actor, body }) => {
        const account = accounts.createOfflineAccount(db, body);
        logActivity(db, actor, "account_created", account.name, "Offline-Konto");
        events.changed("accounts", "activity");
        return account;
    });

    handle(app, ctx, routes.updateAccount, ({ db, params, body }) => {
        const account = accounts.updateAccount(db, params.id, body);
        events.changed("accounts", "transactions");
        return account;
    });

    handle(app, ctx, routes.deleteAccount, ({ db, actor, params }) => {
        const row = db.transaction(() => accounts.deleteAccount(db, params.id))();
        logActivity(db, actor, "account_deleted", row.name);
        // A rule may have lost its account
        events.changed("accounts", "transactions", "categories", "rules", "activity");
        return OK;
    });

    handle(app, ctx, routes.closeAccount, ({ db, actor, params, body }) => {
        if (ctx.transfers.activeOn(params.id)) throw conflict("Von diesem Konto läuft gerade eine Überweisung oder ein Auftrag. Bitte erst abschließen oder abbrechen.", "transfer_running");
        const account = db.transaction(() => {
            const closed = accounts.closeAccount(db, params.id, body.date);
            // The bank's orders would go on in the preview; a fetch after reopening brings them back
            orders.clearOrders(db, params.id);
            logActivity(db, actor, "account_closed", closed.name, `zum ${body.date.split("-").reverse().join(".")}`);
            return closed;
        })();
        events.changed("accounts", "transactions", "orders", "connections", "activity");
        return account;
    });

    handle(app, ctx, routes.reopenAccount, ({ db, actor, params }) => {
        const account = db.transaction(() => {
            const opened = accounts.reopenAccount(db, params.id);
            logActivity(db, actor, "account_reopened", opened.name);
            return opened;
        })();
        events.changed("accounts", "transactions", "orders", "connections", "activity");
        return account;
    });

    handle(app, ctx, routes.paypalTemplates, ({ db, params }) => paypalTemplates(db, params.id));

    handle(app, ctx, routes.reconcile, ({ db, actor, params, body }) => {
        const result = db.transaction(() => tx.reconcile(db, params.id, body.date, body.balance, actor.userId))();
        if (result.transactionId) {
            logActivity(db, actor, "reconcile", accounts.getAccount(db, params.id).name, `Differenz ${formatSignedCents(result.difference)}`);
            events.changed("accounts", "transactions", "categories", "activity");
        }
        return result;
    });

    // ---------- Transactions ----------

    handle(app, ctx, routes.listTransactions, ({ db, session, query }) => tx.listTransactions(db, query, session.userId));

    handle(app, ctx, routes.unreadCounts, ({ db, session }) => unread.unreadCounts(db, session.userId));

    handle(app, ctx, routes.markRead, ({ db, session, body }) => {
        const changed = db.transaction(() =>
            body.scope ? unread.markScopeRead(db, session.userId, body.scope) : unread.setUnread(db, session.userId, body.ids ?? [], body.unread),
        )();
        // Only this user's other devices: the asking one updates itself
        if (changed) events.changedForUser(session.userId, session.deviceId, "unread");
        return { changed };
    });

    handle(app, ctx, routes.createTransaction, ({ db, actor, params, body }) => {
        const t = db.transaction(() => tx.createManual(db, params.id, body, actor.userId))();
        events.changed("accounts", "transactions", "categories");
        return t;
    });

    handle(app, ctx, routes.updateTransaction, ({ db, params, body }) => {
        const t = db.transaction(() => tx.updateTransaction(db, params.id, body))();
        events.changed("accounts", "transactions", "categories");
        return t;
    });

    /** Account, day and amount of a booking, for the activity log. */
    const describe = (db: Db, t: { accountId: number; bookingDate: string; amount: number }) =>
        [accounts.getAccount(db, t.accountId).name, `${t.bookingDate.split("-").reverse().join(".")}, ${formatSignedCents(t.amount)}`] as const;

    handle(app, ctx, routes.deleteTransaction, ({ db, actor, params }) => {
        db.transaction(() => {
            const t = tx.deleteTransaction(db, params.id);
            // The case of the booking is assessed again (plans/herkunft-zuordner.md)
            runAccountFunding(db, t.accountId);
            logActivity(db, actor, "transaction_deleted", ...describe(db, t));
        })();
        events.changed("accounts", "transactions", "categories", "activity", "unread");
        return OK;
    });

    handle(app, ctx, routes.purgeTransaction, ({ db, actor, params }) => {
        db.transaction(() => {
            const t = tx.purgeTransaction(db, params.id);
            logActivity(db, actor, "transaction_purged", ...describe(db, t));
        })();
        events.changed("transactions", "imports", "activity");
        return OK;
    });

    handle(app, ctx, routes.transactionTechnical, ({ db, params }) => tx.transactionTechnical(db, params.id));

    handle(app, ctx, routes.restoreTransaction, ({ db, actor, params }) => {
        const t = db.transaction(() => {
            const restored = tx.restoreTransaction(db, params.id);
            runAccountFunding(db, restored.accountId);
            logActivity(db, actor, "transaction_restored", ...describe(db, restored));
            return restored;
        })();
        events.changed("accounts", "transactions", "categories", "activity");
        return t;
    });

    handle(app, ctx, routes.assignCategory, ({ db, body }) => {
        const changed = db.transaction(() => tx.assignCategory(db, body.ids, body.categoryId))();
        events.changed("transactions", "categories");
        return { changed };
    });

    handle(app, ctx, routes.setTransactionEdit, ({ db, params, body }) => {
        const t = tx.setTransactionEdit(db, params.id, params.field, body.value);
        events.changed("transactions");
        return t;
    });

    handle(app, ctx, routes.clearTransactionEdit, ({ db, params }) => {
        const t = tx.clearTransactionEdit(db, params.id, params.field);
        events.changed("transactions");
        return t;
    });

    handle(app, ctx, routes.createCounterBooking, ({ db, actor, params, body }) => {
        const t = db.transaction(() => tx.createCounter(db, params.id, body.accountId, actor.userId, body.categoryId ?? null))();
        logActivity(db, actor, "counter_booking", accounts.getAccount(db, body.accountId).name, formatSignedCents(t.amount));
        events.changed("accounts", "transactions", "categories", "activity");
        return t;
    });

    handle(app, ctx, routes.counterCandidates, ({ db, session, params, query }) => tx.counterCandidates(db, params.id, session.userId, query.days));

    handle(app, ctx, routes.linkCounterBooking, ({ db, actor, params, body }) => {
        const t = db.transaction(() => {
            const linked = tx.linkCounter(db, params.id, body.transactionId);
            logActivity(db, actor, "counter_linked", ...describe(db, linked));
            return linked;
        })();
        events.changed("transactions", "activity");
        return t;
    });

    handle(app, ctx, routes.deleteCounterBooking, ({ db, actor, params, query }) => {
        db.transaction(() => {
            const t = tx.getTransaction(db, params.id);
            const deleted = tx.unlinkCounter(db, params.id, query.mode);
            runAccountFunding(db, t.accountId);
            logActivity(db, actor, "counter_unlinked", ...describe(db, t));
            if (deleted) logActivity(db, actor, "transaction_deleted", ...describe(db, deleted));
        })();
        events.changed("accounts", "transactions", "categories", "activity", "unread");
        return OK;
    });

    handle(app, ctx, routes.releasePaid, ({ db, actor, params }) => {
        db.transaction(() => {
            const accountId = releasePaid(db, params.id);
            runAccountFunding(db, accountId);
            logActivity(db, actor, "paid_released", ...describe(db, tx.getTransaction(db, params.id)));
        })();
        events.changed("accounts", "transactions", "funding", "activity");
        return OK;
    });

    handle(app, ctx, routes.settleTransaction, ({ db, actor, params, body }) => {
        const t = db.transaction(() => {
            const entry = tx.settleWithUnknown(db, params.id, actor.userId, body.categoryId ?? null);
            logActivity(db, actor, "settled", accounts.getAccount(db, entry.accountId).name, formatSignedCents(entry.amount));
            return entry;
        })();
        events.changed("accounts", "transactions", "categories", "activity");
        return t;
    });

    handle(app, ctx, routes.settleTransactions, ({ db, actor, body }) => {
        const r = db.transaction(() => {
            const result = tx.settleMany(db, body.ids, actor.userId, body.categoryId ?? null);
            if (result.settled) logActivity(db, actor, "settled_many", null, `${result.settled} ${result.settled === 1 ? "Umsatz" : "Umsätze"}`);
            return result;
        })();
        if (r.settled) events.changed("accounts", "transactions", "categories", "activity");
        return r;
    });

    handle(app, ctx, routes.counterLinkSummary, ({ db }) => counterlink.counterLinkSummary(db));

    handle(app, ctx, routes.previewCounterLinks, ({ db, query }) => counterlink.planCounterLinks(db, query));

    handle(app, ctx, routes.applyCounterLinks, ({ db, actor, body }) => {
        const linked = db.transaction(() => {
            const n = counterlink.commitCounterLinks(db, body);
            if (n) logActivity(db, actor, "counter_links", null, `${n} ${n === 1 ? "Paar" : "Paare"}`);
            return n;
        })();
        if (linked) events.changed("transactions", "activity");
        return { linked };
    });

    handle(app, ctx, routes.payees, ({ db, query }) => tx.payees(db, query.accountId));
    handle(app, ctx, routes.mandates, ({ db }) => tx.mandates(db));

    handle(app, ctx, routes.series, ({ db, query }) => ({
        points: tx.balanceSeries(db, query.scope, query.days, query.range, todayIso(), { from: query.from, to: query.to }),
    }));

    handle(app, ctx, routes.forecast, ({ db, query }) => forecast(db, query.scope));

    handle(app, ctx, routes.flows, ({ db, query }) => ({
        points: tx.flowSeries(db, query.scope, query.days, query.range, todayIso(), { from: query.from, to: query.to }, { category: query.category, dir: query.dir }),
    }));

    handle(app, ctx, routes.cashflow, ({ db, query }) => tx.cashflow(db, query.scope, query.from, query.to));

    handle(app, ctx, routes.categorySums, ({ db, query }) => ({ sums: tx.categorySums(db, query.scope, query.from, query.to) }));

    // ---------- Categories and rules ----------

    handle(app, ctx, routes.listCategories, ({ db }) => categories.listCategories(db));

    handle(app, ctx, routes.createCategory, ({ db, body }) => {
        const c = categories.createCategory(db, body);
        events.changed("categories");
        return c;
    });

    handle(app, ctx, routes.updateCategory, ({ db, params, body }) => {
        const c = db.transaction(() => categories.updateCategory(db, params.id, body))();
        events.changed("categories", "transactions");
        return c;
    });

    handle(app, ctx, routes.deleteCategory, ({ db, actor, params, query }) => {
        const c = db.transaction(() => categories.deleteCategory(db, params.id, query.moveTo))();
        logActivity(db, actor, "category_deleted", c.name);
        events.changed("categories", "transactions", "rules", "activity");
        return OK;
    });

    handle(app, ctx, routes.moveCategory, ({ db, body }) => {
        db.transaction(() => categories.moveCategory(db, body))();
        // Which bookings a subtree covers and which count in the figures may change
        events.changed("categories", "transactions");
        return OK;
    });

    handle(app, ctx, routes.moveUncategorized, ({ db, body }) => {
        db.transaction(() => categories.moveUncategorized(db, body))();
        // Bookings without a category now belong elsewhere: lists and figures change
        events.changed("categories", "transactions");
        return OK;
    });

    handle(app, ctx, routes.listRules, ({ db }) => rules.listRules(db));

    handle(app, ctx, routes.createRule, ({ db, body }) => {
        // Existing bookings change only once the user confirms the check of a run
        const id = rules.createRule(db, body);
        events.changed("rules");
        return rules.getRule(db, id);
    });

    handle(app, ctx, routes.updateRule, ({ db, params, body }) => {
        rules.updateRule(db, params.id, body);
        // Linked bookings show the rule's name
        events.changed("rules", "transactions");
        return rules.getRule(db, params.id);
    });

    handle(app, ctx, routes.deleteRule, ({ db, params }) => {
        rules.deleteRule(db, params.id);
        events.changed("rules", "transactions");
        return OK;
    });

    handle(app, ctx, routes.orderRules, ({ db, body }) => {
        db.transaction(() => rules.orderRules(db, body.ids))();
        events.changed("rules");
        return OK;
    });

    handle(app, ctx, routes.testRule, ({ db, body }) => rules.testRule(db, body));

    handle(app, ctx, routes.previewRules, ({ db, query }) => rules.previewRules(db, query.ruleId, query.mode));

    handle(app, ctx, routes.applyRules, ({ db, actor, body }) => {
        const changed = db.transaction(() => {
            const n = rules.commitRuleRun(db, body);
            // Counter bookings of the rules find their payment, older ones too (plans/herkunft-schritt-4b-5-6.md, B)
            for (const accountId of rules.linkPaidCounters(db, null)) runAccountFunding(db, accountId);
            // Counts only: rule texts and booking values stay out of the log
            if (n) logActivity(db, actor, "rules_applied", null, `${n} Umsätze`);
            return n;
        })();
        // Counter bookings the run made change balances
        if (changed) events.changed("accounts", "transactions", "categories", "rules", "activity");
        return { changed };
    });

    // ---------- CSV import ----------

    handle(app, ctx, routes.importPreview, ({ db, params, body }) => imports.previewImport(db, params.id, body.content, { columns: body.columns, format: body.format }));

    handle(app, ctx, routes.importCommit, ({ db, actor, params, body }) => {
        const result = db.transaction(() =>
            imports.commitImport(db, params.id, body.fileName, body.content, { columns: body.columns, format: body.format }, actor.userId, body.createCategories, body.replaceCategoryLines, body.excludeLines),
        )();
        const created = result.createdCategories ? `, ${result.createdCategories} Kategorien angelegt` : "";
        const changed = result.recategorized ? `, ${result.recategorized} Kategorien geändert` : "";
        const categories = result.categoriesFilled ? `, ${result.categoriesFilled} Kategorien ergänzt` : "";
        const filled = result.bookingTextsFilled ? `, ${result.bookingTextsFilled} Umsatzarten ergänzt` : "";
        const details = result.detailsFilled ? `, ${result.detailsFilled} Details ergänzt` : "";
        const excluded = result.excluded ? `, ${result.excluded} abgewählt` : "";
        logActivity(db, actor, "import", accounts.getAccount(db, params.id).name, `${body.fileName}: ${result.imported} neu, ${result.skipped} schon vorhanden${created}${changed}${categories}${filled}${details}${excluded}`);
        events.changed("accounts", "transactions", "categories", "imports", "activity", "unread");
        return result;
    });

    handle(app, ctx, routes.listImports, ({ db }) => imports.listImports(db));

    handle(app, ctx, routes.listImportFormats, ({ db }) => importFormats.listImportFormats(db));

    handle(app, ctx, routes.detectImportFormat, ({ db, body }) => imports.detectImportFormat(db, body.content));

    handle(app, ctx, routes.createImportFormat, ({ db, body }) => {
        const format = importFormats.createImportFormat(db, body);
        events.changed("importFormats");
        return format;
    });

    handle(app, ctx, routes.updateImportFormat, ({ db, params, body }) => {
        const format = importFormats.updateImportFormat(db, params.id, body);
        events.changed("importFormats");
        return format;
    });

    handle(app, ctx, routes.deleteImportFormat, ({ db, params }) => {
        importFormats.deleteImportFormat(db, params.id);
        events.changed("importFormats");
        return OK;
    });

    handle(app, ctx, routes.undoImport, ({ db, actor, params }) => {
        const r = db.transaction(() => imports.undoImport(db, params.id))();
        if (r.removed > 0) logActivity(db, actor, "import_undone", r.fileName, `${r.removed} Buchungen entfernt`);
        else logActivity(db, actor, "import_removed", r.fileName);
        events.changed("accounts", "transactions", "categories", "imports", "activity");
        return OK;
    });
}
