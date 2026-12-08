// Routes for the origin of payments (plans/herkunft-zuordner.md): what the matcher decided, the
// corrections of the user, its settings and what it learnt.

import type { FastifyInstance } from "fastify";
import { formatSignedCents, routes } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { handle, type AppContext } from "../http/route.js";
import * as accounts from "../services/accounts.js";
import * as funding from "../services/funding.js";
import { getTransaction } from "../services/transactions.js";
import { logActivity } from "../services/users.js";

const OK = { ok: true } as const;

export function registerFundingRoutes(app: FastifyInstance, ctx: AppContext): void {
    const { events } = ctx;
    /** Account, day and amount of a booking, for the activity log. */
    const describe = (db: Db, id: number) => {
        const t = getTransaction(db, id);
        return [accounts.getAccount(db, t.accountId).name, `${t.bookingDate.split("-").reverse().join(".")}, ${formatSignedCents(t.amount)}`] as const;
    };
    const changed = () => events.changed("accounts", "transactions", "funding", "activity");

    handle(app, ctx, routes.fundingSummary, ({ db, session }) => funding.fundingSummary(db, session.userId));

    handle(app, ctx, routes.funding, ({ db, session, params }) => {
        accounts.requireAccount(db, params.id);
        return funding.fundingOverview(db, params.id, session.userId);
    });

    handle(app, ctx, routes.fundingSeen, ({ db, session, params }) => {
        accounts.requireAccount(db, params.id);
        funding.markFundingSeen(db, params.id, session.userId);
        events.changed("funding");
        return OK;
    });

    handle(app, ctx, routes.setFundingSource, ({ db, actor, params, body }) => {
        db.transaction(() => {
            funding.setFundingSource(db, params.id, body.source, actor.userId, body.counterId);
            logActivity(db, actor, "funding_source", ...describe(db, params.id));
        })();
        changed();
        return OK;
    });

    handle(app, ctx, routes.setFundingSources, ({ db, actor, body }) => {
        const r = db.transaction(() => {
            const result = funding.setFundingSources(db, body.ids, body.source, actor.userId);
            if (result.set) logActivity(db, actor, "funding_sources", null, `${result.set} ${result.set === 1 ? "Zahlung" : "Zahlungen"}`);
            return result;
        })();
        if (r.set) changed();
        return r;
    });

    handle(app, ctx, routes.setFundingRepayment, ({ db, actor, params, body }) => {
        db.transaction(() => {
            funding.setFundingRepayment(db, params.id, body.otherId, actor.userId);
            logActivity(db, actor, "funding_repayment", ...describe(db, params.id));
        })();
        changed();
        return OK;
    });

    handle(app, ctx, routes.setFundingRefund, ({ db, actor, params, body }) => {
        db.transaction(() => {
            funding.setFundingRefund(db, params.id, body.paymentId, actor.userId);
            logActivity(db, actor, "funding_refund", ...describe(db, params.id));
        })();
        changed();
        return OK;
    });

    handle(app, ctx, routes.fundingCandidates, ({ db, params }) => funding.fundingCandidates(db, params.id));

    handle(app, ctx, routes.fundingDebits, ({ db, params }) => funding.fundingDebits(db, params.id));

    handle(app, ctx, routes.retryFunding, ({ db, actor, params }) => {
        db.transaction(() => {
            const accountId = funding.retryFunding(db, params.id);
            logActivity(db, actor, "funding_retry", accounts.getAccount(db, accountId).name);
        })();
        changed();
        return OK;
    });

    handle(app, ctx, routes.fundingSettings, ({ db, params }) => {
        accounts.requireAccount(db, params.id);
        return funding.fundingSettingsData(db, params.id);
    });

    handle(app, ctx, routes.updateFundingSettings, ({ db, actor, params, body }) => {
        const account = accounts.requireAccount(db, params.id);
        const saved = db.transaction(() => {
            const s = funding.setFundingSettings(db, params.id, body);
            funding.runAccountFunding(db, params.id);
            logActivity(db, actor, "funding_settings", account.name);
            return s;
        })();
        changed();
        return saved;
    });

    handle(app, ctx, routes.fundingModel, ({ db, params }) => {
        accounts.requireAccount(db, params.id);
        return funding.fundingModel(db, params.id);
    });

    handle(app, ctx, routes.resetFundingModel, ({ db, actor, params }) => {
        const account = accounts.requireAccount(db, params.id);
        db.transaction(() => {
            funding.resetFundingLearning(db, params.id);
            funding.runAccountFunding(db, params.id);
            logActivity(db, actor, "funding_reset", account.name);
        })();
        changed();
        return OK;
    });
}
