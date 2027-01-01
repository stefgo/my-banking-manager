// Routes for the data of MBM: profile, groups and accounts, bookings, figures, categories, rules and
// CSV imports. Writing routes run a use case as one change (usecases/, http/route.ts change()).

import type { FastifyInstance } from "fastify";
import { routes, todayIso } from "@mbm/shared";
import { conflict } from "../errors.js";
import { handle, type AppContext } from "../http/route.js";
import * as accounts from "../services/accounts.js";
import { listGroups } from "../services/accountviews.js";
import * as categories from "../services/categories.js";
import * as counterlink from "../services/counterlink.js";
import { bookingRulePath } from "../services/rulepath.js";
import { forecast } from "../services/forecast.js";
import * as importFormats from "../services/importFormats.js";
import * as imports from "../services/imports.js";
import { paypalTemplates } from "../services/paypal.js";
import { reconciliation } from "../services/reconcile.js";
import * as profile from "../services/profile.js";
import * as rulerun from "../services/rulerun.js";
import * as rules from "../services/rules.js";
import * as counters from "../services/counters.js";
import * as figures from "../services/figures.js";
import * as payees from "../services/payees.js";
import * as tx from "../services/transactions.js";
import * as unread from "../services/unread.js";
import * as accountCases from "../usecases/accounts.js";
import * as bookingCases from "../usecases/bookings.js";
import * as categoryCases from "../usecases/categories.js";
import * as importCases from "../usecases/imports.js";
import * as profileCases from "../usecases/profile.js";
import * as ruleCases from "../usecases/rules.js";

const OK = { ok: true as const };

export function registerDataRoutes(app: FastifyInstance, ctx: AppContext): void {
    // ---------- Profile ----------

    handle(app, ctx, routes.profile, ({ db, session, query }) => {
        profile.ensureCards(db, session.userId);
        const settings = profile.readSettings(db, session.userId, query.client, ctx.config.profileDefaults[query.client]);
        return { settings, cards: profile.listCards(db, session.userId) };
    });

    handle(app, ctx, routes.clientSettings, ({ db, session, query }) =>
        profile.readSettings(db, session.userId, query.client, ctx.config.profileDefaults[query.client]),
    );

    handle(app, ctx, routes.setSetting, ({ change, session, params, query, body }) => {
        change((c) => profileCases.setSetting(c, session.userId, query.client, params.key, body.value));
        return OK;
    });

    handle(app, ctx, routes.createCard, ({ change, session, body }) => change((c) => profileCases.createCard(c, session.userId, body)));

    handle(app, ctx, routes.updateCard, ({ change, session, params, body }) => change((c) => profileCases.updateCard(c, session.userId, params.id, body)));

    handle(app, ctx, routes.deleteCard, ({ change, session, params }) => {
        change((c) => profileCases.deleteCard(c, session.userId, params.id));
        return OK;
    });

    handle(app, ctx, routes.orderCards, ({ change, session, body }) => {
        change((c) => profileCases.orderCards(c, session.userId, body.ids));
        return OK;
    });

    handle(app, ctx, routes.resetCards, ({ change, session }) => change((c) => profileCases.resetCards(c, session.userId)));

    // ---------- Groups and accounts ----------

    handle(app, ctx, routes.listGroups, ({ db, viewer }) => listGroups(db, viewer));

    handle(app, ctx, routes.createGroup, ({ change, body }) => change((c) => accountCases.createGroup(c, body)));

    handle(app, ctx, routes.updateGroup, ({ change, params, body }) => change((c) => accountCases.updateGroup(c, params.id, body)));

    handle(app, ctx, routes.deleteGroup, ({ change, params }) => {
        change((c) => accountCases.deleteGroup(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.moveTreeNode, ({ change, body }) => {
        change((c) => accountCases.moveTreeNode(c, body));
        return OK;
    });

    handle(app, ctx, routes.listAccounts, ({ db, viewer }) => accounts.listAccounts(db, viewer));

    handle(app, ctx, routes.reconciliation, ({ db, params }) => {
        accounts.requireAccount(db, params.id);
        return reconciliation(db, params.id);
    });

    handle(app, ctx, routes.createOfflineAccount, ({ change, body }) => change((c) => accountCases.createOfflineAccount(c, body)));

    handle(app, ctx, routes.updateAccount, ({ change, params, body }) => change((c) => accountCases.updateAccount(c, params.id, body)));

    handle(app, ctx, routes.setAccountView, ({ change, session, params, body }) => change((c) => accountCases.setAccountView(c, session.userId, params.id, body)));

    handle(app, ctx, routes.deleteAccount, async (req) => {
        const { change, params, body } = req;
        // What cannot be deleted anyway asks for no password
        accounts.requireDeletableAccount(req.db, params.id);
        await ctx.reauth.passwordOrPasskey(req, body);
        change((c) => accountCases.deleteAccount(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.closeAccount, ({ change, params, body }) => {
        if (ctx.transfers.activeOn(params.id)) throw conflict("Von diesem Konto läuft gerade eine Überweisung oder ein Auftrag. Bitte erst abschließen oder abbrechen.", "transfer_running");
        return change((c) => accountCases.closeAccount(c, params.id, body.date));
    });

    handle(app, ctx, routes.reopenAccount, ({ change, params }) => change((c) => accountCases.reopenAccount(c, params.id)));

    handle(app, ctx, routes.paypalTemplates, ({ db, params }) => paypalTemplates(db, params.id));

    handle(app, ctx, routes.reconcile, ({ change, params, body }) => change((c) => accountCases.reconcile(c, params.id, body.date, body.balance)));

    // ---------- Transactions ----------

    handle(app, ctx, routes.listTransactions, ({ db, viewer, query }) => tx.listTransactions(db, query, viewer));

    handle(app, ctx, routes.getTransaction, ({ db, viewer, params }) => tx.getTransaction(db, params.id, viewer));

    handle(app, ctx, routes.unreadCounts, ({ db, viewer }) => unread.unreadCounts(db, viewer));

    // Only this user's other devices hear of it: the asking one updates itself
    handle(app, ctx, routes.markRead, ({ change, viewer, body }) => change((c) => bookingCases.markRead(c, viewer, body)));

    handle(app, ctx, routes.createTransaction, ({ change, params, body }) => change((c) => bookingCases.createTransaction(c, params.id, body)));

    handle(app, ctx, routes.updateTransaction, ({ change, params, body }) => change((c) => bookingCases.updateTransaction(c, params.id, body)));

    handle(app, ctx, routes.deleteTransaction, ({ change, params }) => {
        change((c) => bookingCases.deleteTransaction(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.purgeTransaction, ({ change, params }) => {
        change((c) => bookingCases.purgeTransaction(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.transactionTechnical, ({ db, params }) => tx.transactionTechnical(db, params.id));

    handle(app, ctx, routes.restoreTransaction, ({ change, params }) => change((c) => bookingCases.restoreTransaction(c, params.id)));

    handle(app, ctx, routes.assignCategory, ({ change, body }) => change((c) => bookingCases.assignCategory(c, body.ids, body.categoryId)));

    handle(app, ctx, routes.setTransactionEdit, ({ change, params, body }) => change((c) => bookingCases.setTransactionEdit(c, params.id, params.field, body.value)));

    handle(app, ctx, routes.clearTransactionEdit, ({ change, params }) => change((c) => bookingCases.clearTransactionEdit(c, params.id, params.field)));

    handle(app, ctx, routes.createCounterBooking, ({ change, params, body }) => change((c) => bookingCases.createCounterBooking(c, params.id, body.accountId, body.categoryId ?? null)));

    handle(app, ctx, routes.rulePath, ({ db, params }) => bookingRulePath(db, params.id));

    handle(app, ctx, routes.counterCandidates, ({ db, viewer, params, query }) => counters.counterCandidates(db, params.id, viewer, query.days));

    handle(app, ctx, routes.linkCounterBooking, ({ change, params, body }) => change((c) => bookingCases.linkCounterBooking(c, params.id, body.transactionId)));

    handle(app, ctx, routes.deleteCounterBooking, ({ change, params, query }) => {
        change((c) => bookingCases.deleteCounterBooking(c, params.id, query.mode));
        return OK;
    });

    handle(app, ctx, routes.releasePaid, ({ change, params }) => {
        change((c) => bookingCases.releasePaid(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.counterLinkSummary, ({ db }) => counterlink.counterLinkSummary(db));

    handle(app, ctx, routes.previewCounterLinks, ({ db, viewer, query }) => counterlink.planCounterLinks(db, viewer, query));

    handle(app, ctx, routes.applyCounterLinks, ({ change, body }) => change((c) => bookingCases.applyCounterLinks(c, body)));

    handle(app, ctx, routes.payees, ({ db, viewer, query }) => payees.payees(db, viewer, query.accountId));
    handle(app, ctx, routes.mandates, ({ db, viewer }) => payees.mandates(db, viewer));

    handle(app, ctx, routes.series, ({ db, viewer, query }) => ({
        points: figures.balanceSeries(db, viewer, query.scope, query.days, query.range, todayIso(), { from: query.from, to: query.to }),
    }));

    handle(app, ctx, routes.forecast, ({ db, viewer, query }) => forecast(db, viewer, query.scope));

    handle(app, ctx, routes.flows, ({ db, viewer, query }) => ({
        points: figures.flowSeries(db, viewer, query.scope, query.days, query.range, todayIso(), { from: query.from, to: query.to }, { category: query.category, dir: query.dir }),
    }));

    handle(app, ctx, routes.cashflow, ({ db, viewer, query }) => figures.cashflow(db, viewer, query.scope, query.from, query.to));

    handle(app, ctx, routes.categorySums, ({ db, viewer, query }) => ({ sums: figures.categorySums(db, viewer, query.scope, query.from, query.to) }));

    // ---------- Categories and rules ----------

    handle(app, ctx, routes.listCategories, ({ db, viewer }) => categories.listCategories(db, viewer));

    handle(app, ctx, routes.createCategory, ({ change, body }) => change((c) => categoryCases.createCategory(c, body)));

    handle(app, ctx, routes.updateCategory, ({ change, params, body }) => change((c) => categoryCases.updateCategory(c, params.id, body)));

    handle(app, ctx, routes.deleteCategory, ({ change, params, query }) => {
        change((c) => categoryCases.deleteCategory(c, params.id, query.moveTo));
        return OK;
    });

    handle(app, ctx, routes.moveCategory, ({ change, body }) => {
        change((c) => categoryCases.moveCategory(c, body));
        return OK;
    });

    handle(app, ctx, routes.moveUncategorized, ({ change, body }) => {
        change((c) => categoryCases.moveUncategorized(c, body));
        return OK;
    });

    handle(app, ctx, routes.listRules, ({ db }) => rules.loadRules(db));

    handle(app, ctx, routes.ruleCounts, ({ db }) => rules.ruleCounts(db));

    handle(app, ctx, routes.createRule, ({ change, body }) => change((c) => ruleCases.createRule(c, body)));

    handle(app, ctx, routes.updateRule, ({ change, params, body }) => change((c) => ruleCases.updateRule(c, params.id, body)));

    handle(app, ctx, routes.deleteRule, ({ change, params }) => {
        change((c) => ruleCases.deleteRule(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.restoreRules, ({ change }) => change((c) => ruleCases.restoreRules(c)));

    handle(app, ctx, routes.orderRules, ({ change, body }) => {
        change((c) => ruleCases.orderRules(c, body));
        return OK;
    });

    handle(app, ctx, routes.listRuleTopics, ({ db }) => rules.listTopics(db));

    handle(app, ctx, routes.createRuleTopic, ({ change, body }) => change((c) => ruleCases.createTopic(c, body)));

    handle(app, ctx, routes.updateRuleTopic, ({ change, params, body }) => change((c) => ruleCases.updateTopic(c, params.id, body)));

    handle(app, ctx, routes.deleteRuleTopic, ({ change, params, query }) => {
        change((c) => ruleCases.deleteTopic(c, params.id, query.moveTo));
        return OK;
    });

    handle(app, ctx, routes.orderRuleTopics, ({ change, body }) => {
        change((c) => ruleCases.orderTopics(c, body.ids));
        return OK;
    });

    handle(app, ctx, routes.testRule, ({ db, body }) => rulerun.testRule(db, body));

    handle(app, ctx, routes.previewRules, ({ db, query }) => rulerun.previewRules(db, query, query.mode));

    handle(app, ctx, routes.applyRules, ({ change, body }) => change((c) => ruleCases.applyRules(c, body)));

    // ---------- CSV import ----------

    handle(app, ctx, routes.importPreview, ({ db, params, body }) => imports.previewImport(db, params.id, body.content, { columns: body.columns, format: body.format }));

    handle(app, ctx, routes.importCommit, ({ change, params, body }) => change((c) => importCases.commitImport(c, params.id, body)));

    handle(app, ctx, routes.listImports, ({ db, viewer }) => imports.listImports(db, viewer));

    handle(app, ctx, routes.listImportFormats, ({ db }) => importFormats.listImportFormats(db));

    handle(app, ctx, routes.detectImportFormat, ({ db, body }) => imports.detectImportFormat(db, body.content));

    handle(app, ctx, routes.createImportFormat, ({ change, body }) => change((c) => importCases.createImportFormat(c, body)));

    handle(app, ctx, routes.updateImportFormat, ({ change, params, body }) => change((c) => importCases.updateImportFormat(c, params.id, body)));

    handle(app, ctx, routes.deleteImportFormat, ({ change, params }) => {
        change((c) => importCases.deleteImportFormat(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.undoImport, ({ change, params }) => {
        change((c) => importCases.undoImport(c, params.id));
        return OK;
    });
}
