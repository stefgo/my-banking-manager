// Routes for the origin of payments (plans/herkunft-zuordner.md): what the matcher decided, the
// corrections of the user, its settings and what it learnt.

import type { FastifyInstance } from "fastify";
import { routes } from "@mbm/shared";
import { handle, type AppContext } from "../http/route.js";
import * as accounts from "../services/accounts.js";
import * as funding from "../services/funding.js";
import * as fundingview from "../services/fundingview.js";
import * as fundingCases from "../usecases/funding.js";

const OK = { ok: true } as const;

export function registerFundingRoutes(app: FastifyInstance, ctx: AppContext): void {
    handle(app, ctx, routes.fundingSummary, ({ db, session }) => fundingview.fundingSummary(db, session.userId));

    handle(app, ctx, routes.funding, ({ db, session, params }) => {
        accounts.requireAccount(db, params.id);
        return fundingview.fundingOverview(db, params.id, session.userId);
    });

    handle(app, ctx, routes.fundingSeen, ({ change, session, params }) => {
        change((c) => fundingCases.markSeen(c, params.id, session.userId));
        return OK;
    });

    handle(app, ctx, routes.setFundingSource, ({ change, params, body }) => {
        change((c) => fundingCases.setSource(c, params.id, body.source, body.counterId));
        return OK;
    });

    handle(app, ctx, routes.setFundingSources, ({ change, body }) => change((c) => fundingCases.setSources(c, body.ids, body.source)));

    handle(app, ctx, routes.setFundingRepayment, ({ change, params, body }) => {
        change((c) => fundingCases.setRepayment(c, params.id, body.otherId));
        return OK;
    });

    handle(app, ctx, routes.setFundingRefund, ({ change, params, body }) => {
        change((c) => fundingCases.setRefund(c, params.id, body.paymentId));
        return OK;
    });

    handle(app, ctx, routes.fundingCandidates, ({ db, params }) => funding.fundingCandidates(db, params.id));

    handle(app, ctx, routes.fundingDebits, ({ db, params }) => funding.fundingDebits(db, params.id));

    handle(app, ctx, routes.retryFunding, ({ change, params }) => {
        change((c) => fundingCases.retry(c, params.id));
        return OK;
    });

    handle(app, ctx, routes.fundingSettings, ({ db, params }) => {
        accounts.requireAccount(db, params.id);
        return fundingview.fundingSettingsData(db, params.id);
    });

    handle(app, ctx, routes.updateFundingSettings, ({ change, params, body }) => change((c) => fundingCases.updateSettings(c, params.id, body)));

    handle(app, ctx, routes.fundingModel, ({ db, params }) => {
        accounts.requireAccount(db, params.id);
        return fundingview.fundingModel(db, params.id);
    });

    handle(app, ctx, routes.resetFundingModel, ({ change, params }) => {
        change((c) => fundingCases.resetModel(c, params.id));
        return OK;
    });
}
