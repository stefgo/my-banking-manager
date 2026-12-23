// The web routes of the connector API (shared/src/connector-api.ts, /v1/web/…) for the VW Bank, over
// Fastify. Only reading: no route for payments or orders exists here. Request bodies carry user name
// and password: they are never logged, and neither are answers with bank data.
//
// A fetch run: the first call signs in and answers "approval"; the server asks /v1/operations/:id
// until the approval in the app is given, then gets the data and a state naming the open session.
// The next calls of the run hand in that state and need no approval; /v1/web/close signs out.

import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import { z } from "zod";
import { connectorRoutes, type ConnectorAccountRef, type ConnectorChallenge, type ConnectorError, type ConnectorRouteDef, type ConnectorRoutes, type WebLogin } from "@mbm/shared";
import { fetchAccounts, fetchCashflow, LOOKAHEAD_DAYS } from "../bank.js";
import { addDays, berlinDay } from "../berlin.js";
import { createHttp, ForbiddenCallError, VwBankError } from "../http.js";
import { checkApproval, completeLogin, startLogin } from "../login.js";
import { connectorAccount, connectorBalance, connectorTransactions, futureBookings, type FutureBookings } from "../mapping.js";
import type { VwAccount } from "../schemas.js";
import { loginId, Store, type Action, type OpenSession, type PendingOperation } from "../store.js";

export interface ApiOptions {
    version: string;
    /** For tests: a simulated bank. */
    fetch?: typeof fetch;
    /** For tests: the clock. */
    now?: () => number;
    /** Least time between two looks at the approval. */
    pollMs?: number;
    /** How long the user has for the approval. */
    approvalMs?: number;
    /** How long an unused session stays open. */
    idleMs?: number;
}

class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly body: ConnectorError,
    ) {
        super(body.message);
    }
}

/** The bank keeps bookings for 365 days back; it refuses a period that starts earlier. */
const MAX_DAYS = 365;

type Body<K extends keyof ConnectorRoutes> = ConnectorRoutes[K] extends { body: z.ZodType } ? z.output<ConnectorRoutes[K]["body"]> : undefined;
type Params<K extends keyof ConnectorRoutes> = ConnectorRoutes[K] extends { params: z.ZodType } ? z.output<ConnectorRoutes[K]["params"]> : undefined;
type Handler<K extends keyof ConnectorRoutes> = (req: { body: Body<K>; params: Params<K> }) => Promise<unknown>;

export function buildApi(o: ApiOptions): { app: FastifyInstance; store: Store } {
    const app = Fastify({ logger: false, bodyLimit: 64 * 1024 });
    const now = o.now ?? Date.now;
    const pollMs = o.pollMs ?? 2_000;
    const store = new Store({ now, approvalMs: o.approvalMs ?? 5 * 60_000, idleMs: o.idleMs ?? 3 * 60_000 });
    app.addHook("onClose", async () => store.close());
    const today = () => berlinDay(new Date(now()).toISOString())!;
    const daysBack = (n: number) => berlinDay(new Date(now() - n * 86_400_000).toISOString())!;

    const route = <K extends keyof ConnectorRoutes>(name: K, handler: Handler<K>) => {
        const def = connectorRoutes[name] as ConnectorRouteDef;
        app.route({
            method: def.method,
            url: def.path,
            handler: async (request, reply) => {
                try {
                    const body = def.body ? parse(def.body, request.body) : undefined;
                    const params = def.params ? parse(def.params, request.params) : undefined;
                    return reply.send(await handler({ body, params } as { body: Body<K>; params: Params<K> }));
                } catch (e) {
                    return sendError(reply, e);
                }
            },
        });
    };

    const challenge = (op: PendingOperation): ConnectorChallenge => ({
        decoupled: true,
        text: "Bitte die Anmeldung in der App der VW Bank freigeben.",
        medium: "",
        validUntil: new Date(op.expiresAt).toISOString(),
        methodName: "Freigabe in der App",
    });
    const approval = (op: PendingOperation) => ({ status: "approval" as const, operationId: op.id, challenge: challenge(op) });
    const done = async (s: OpenSession, action: Action) => ({ status: "done" as const, data: await action(s), state: s.key });
    /** A session just opened whose first call fails: the server never learns its key, so it is signed out here. */
    const doneOrClose = async (s: OpenSession, action: Action) => {
        try {
            return await done(s, action);
        } catch (e) {
            await store.closeSession(s.key);
            throw e;
        }
    };

    /**
     * Runs `action` in the open session the state names; without one, signs in: answers "approval"
     * and runs it once the approval is given (operation route).
     */
    const inSession = async (login: WebLogin, action: Action) => {
        const id = loginId(login);
        const open = store.session(login.state, id);
        if (open) {
            try {
                return await done(open, action);
            } catch (e) {
                if (!(e instanceof VwBankError && e.code === "session_ended")) throw e;
                // The bank ended the session meanwhile: sign in anew.
                store.dropSession(open.key);
            }
        }
        const http = createHttp({ fetch: o.fetch });
        const start = await startLogin(http, login);
        if (start.state === "open") return doneOrClose(store.openSession(id, http), action);
        return approval(store.addOperation({ login: id, http, pending: start, action, nextPollAt: now() + pollMs }));
    };

    const accountsOf = async (s: OpenSession): Promise<VwAccount[]> => (s.accounts ??= await fetchAccounts(s.http));
    const accountOf = async (s: OpenSession, ref: ConnectorAccountRef): Promise<VwAccount> => {
        const found = (await accountsOf(s)).find((a) => a.AccountNumber === ref.accountNumber);
        if (!found) throw new ApiError(422, { error: "not_supported", message: "Die VW Bank führt dieses Konto nicht (mehr) für diesen Zugang." });
        return found;
    };
    /** The bookings the bank dated after today, once per session and account. */
    const futureOf = async (s: OpenSession, a: VwAccount): Promise<FutureBookings> => {
        const known = s.future.get(a.AccountNumber);
        if (known) return known;
        const day = today();
        const future = futureBookings(await fetchCashflow(s.http, a.AccountNumber, addDays(day, 1), addDays(day, LOOKAHEAD_DAYS)), a, day);
        s.future.set(a.AccountNumber, future);
        return future;
    };

    route("info", async () => ({ name: "vwbank", version: o.version, productConfigured: true, capabilities: ["accounts", "balances", "transactions", "web"], sites: ["vwbank"] }));

    route("webAccounts", async ({ body }) => inSession(body.login, async (s) => ({ accounts: (await accountsOf(s)).map(connectorAccount) })));

    route("webBalances", async ({ body }) =>
        inSession(body.login, async (s) => {
            const balances = [];
            for (const ref of body.accounts) {
                const account = await accountOf(s, ref);
                const b = connectorBalance(account, today(), await futureOf(s, account));
                if (b) balances.push(b);
            }
            return { balances };
        }),
    );

    route("webTransactions", async ({ body }) =>
        inSession(body.login, async (s) => {
            const account = await accountOf(s, body.account);
            const earliest = daysBack(MAX_DAYS);
            const from = body.from && body.from > earliest ? body.from : earliest;
            const to = body.to && body.to < today() ? body.to : today();
            if (from > to) return { transactions: [] };
            const answer = await fetchCashflow(s.http, account.AccountNumber, from, to);
            const booked = connectorTransactions(answer.CashflowList, connectorAccount(account).currency, from, to);
            // Bookings dated after today come as pending, whatever the start: they are matched anew at every fetch.
            const pending = to === today() ? (await futureOf(s, account)).transactions : [];
            return { transactions: [...booked, ...pending] };
        }),
    );

    route("webClose", async ({ body }) => {
        await store.closeSession(body.state);
        return { ok: true };
    });

    const unknownOperation = () => new ApiError(404, { error: "operation_unknown", message: "Der Vorgang ist unbekannt oder abgelaufen." });

    // Looks at the approval when due; once given, opens the session and runs the waiting call.
    route("operation", async ({ params }) => {
        const op = store.operation(params.id);
        if (!op) throw unknownOperation();
        return store.locked(op, async () => {
            if (!store.holds(op)) throw unknownOperation();
            if (now() < op.nextPollAt) return approval(op);
            let state;
            try {
                state = await checkApproval(op.http, op.pending);
            } catch (e) {
                store.dropOperation(op.id);
                throw e;
            }
            if (state === "pending") {
                op.nextPollAt = now() + pollMs;
                return approval(op);
            }
            store.detachOperation(op.id);
            try {
                await completeLogin(op.http, op.pending);
            } catch (e) {
                op.http.clear();
                throw e;
            }
            return doneOrClose(store.openSession(op.login, op.http), op.action);
        });
    });

    route("cancelOperation", async ({ params }) => {
        if (!store.dropOperation(params.id)) throw unknownOperation();
        return { ok: true };
    });

    return { app, store };
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
    const r = schema.safeParse(value ?? {});
    if (!r.success) {
        const issue = r.error.issues[0];
        throw new ApiError(400, { error: "invalid", message: `${issue?.path.join(".") ?? ""}: ${issue?.message ?? "Ungültige Anfrage"}` });
    }
    return r.data;
}

function sendError(reply: FastifyReply, e: unknown) {
    let status = 500;
    let body: ConnectorError = { error: "internal", message: "Interner Fehler im Konnektor." };
    if (e instanceof ApiError) ({ status, body } = e);
    else if (e instanceof VwBankError) [status, body] = fromBank(e);
    else if (e instanceof ForbiddenCallError) body = { error: "internal", message: "Der Konnektor hat einen Aufruf verweigert, der nicht zum Lesen gehört." };
    return reply.status(status).send(body);
}

/** What the user reads; `site_changed` carries the call and the field (never a value) as bank code. */
function fromBank(e: VwBankError): [number, ConnectorError] {
    switch (e.code) {
        case "login_refused":
            return [422, { error: "pin_wrong", message: "Die VW Bank hat die Anmeldung abgelehnt. Bitte Benutzername und Passwort prüfen; MBM versucht es nicht von selbst noch einmal." }];
        case "no_push_approval":
            return [422, { error: "no_tan_method", message: "Die VW Bank bietet für diesen Zugang keine Freigabe in der App an." }];
        case "approval_rejected":
            return [422, { error: "bank_error", message: "Die Anmeldung wurde in der App abgelehnt." }];
        case "approval_expired":
            return [422, { error: "bank_error", message: "Die Freigabe in der App kam nicht rechtzeitig. Bitte noch einmal abrufen." }];
        case "session_ended":
            return [422, { error: "bank_error", message: "Die VW Bank hat die Sitzung beendet. Bitte noch einmal abrufen." }];
        case "site_changed":
            return [502, { error: "site_changed", message: "Das Online-Banking der VW Bank antwortet anders als erwartet. Der Abruf wurde abgebrochen, nichts wurde übernommen.", bankCodes: [{ code: "site_changed", text: e.message }] }];
        case "unreachable":
            return [502, { error: "unreachable", message: "Die VW Bank ist nicht erreichbar." }];
        case "timeout":
            return [504, { error: "timeout", message: "Die VW Bank hat nicht rechtzeitig geantwortet." }];
        case "too_large":
            return [502, { error: "bank_answer_invalid", message: "Die Antwort der VW Bank ist zu groß." }];
        case "bank_error":
            return [502, { error: "bank_error", message: "Die VW Bank hat einen Fehler gemeldet." }];
    }
}
