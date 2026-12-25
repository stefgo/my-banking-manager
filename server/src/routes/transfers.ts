// Routes for transfers and payees.

import type { FastifyInstance } from "fastify";
import { routes } from "@mbm/shared";
import { handle, type AppContext } from "../http/route.js";
import { requireAccess } from "../services/access.js";
import { listPayees } from "../services/payees.js";
import { markPasswordEntered } from "../services/users.js";
import * as transferCases from "../usecases/transfers.js";

export function registerTransferRoutes(app: FastifyInstance, ctx: AppContext): void {
    // Looked up per request, not once: tests replace the manager with shorter time limits
    const transfers = () => ctx.transfers;

    handle(app, ctx, routes.transferAccounts, ({ db, viewer }) => transfers().accounts(db, viewer));

    handle(app, ctx, routes.createTransfer, async ({ db, session, viewer, body, userKey }) => {
        requireAccess(viewer, body.accountId, "edit");
        return transfers().start(db, session, userKey(), body);
    });

    // Standing orders and scheduled transfers: changed and deleted at the bank like a transfer
    handle(app, ctx, routes.changeOrder, async ({ db, session, params, body, userKey }) => {
        return transfers().changeOrder(db, session, userKey(), params.kind, params.id, body);
    });
    handle(app, ctx, routes.deleteOrder, async ({ db, session, params, body, userKey }) => {
        return transfers().deleteOrder(db, session, userKey(), params.kind, params.id, body);
    });

    handle(app, ctx, routes.listTransfers, ({ db, viewer, query }) => transfers().list(db, viewer, query));
    handle(app, ctx, routes.getTransfer, ({ db, session, params }) => transfers().view(db, params.id, session.userId));
    handle(app, ctx, routes.deleteTransfer, ({ params, change }) => {
        change((c) => transferCases.removeTransfer(c, transfers(), params.id));
        return { ok: true as const };
    });
    handle(app, ctx, routes.confirmTransfer, ({ session, params }) => transfers().confirm(params.id, session.userId));
    handle(app, ctx, routes.transferTan, ({ session, params, body }) => transfers().tan(params.id, session.userId, body.tan));
    handle(app, ctx, routes.cancelTransfer, ({ session, params }) => transfers().cancel(params.id, session.userId));

    handle(app, ctx, routes.listPayees, ({ db, viewer }) => listPayees(db, viewer));
    handle(app, ctx, routes.deletePayee, ({ params, change }) => {
        change((c) => transferCases.deletePayee(c, params.id));
        return { ok: true as const };
    });

    handle(app, ctx, routes.confirmPassword, async (req) => {
        // A wrong password counts against this session; the fifth signs it out
        await ctx.reauth.passwordOrPasskey(req, req.body);
        markPasswordEntered(ctx.vault.database, req.session.deviceId);
        return { ok: true as const };
    });
}
