import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { routes, type RouteBody, type RouteDef, type RouteParams, type RouteQuery, type RouteResponse } from "@mbm/shared";
import type { Config } from "../config.js";
import type { Db } from "../db/database.js";
import type { FieldCipher } from "../crypto/secrets.js";
import { resolveToken, type Actor, type Session } from "../services/users.js";
import { userKeyOfSession } from "../services/userkey.js";
import type { AutoLock } from "../autolock.js";
import type { BankDirectory } from "../services/bankdirectory.js";
import type { BankSessions } from "../services/banksessions.js";
import { requireAdmin, requireRecords, viewerOf, type Viewer } from "../services/access.js";
import { runChange, type Change, type Changes } from "../services/change.js";
import type { ConnectorRegistry } from "../connectors/client.js";
import type { SyncManager } from "../services/sync.js";
import type { TransferManager } from "../services/transfers.js";
import type { Vault } from "../vault.js";
import type { EventHub } from "./events.js";
import { AppError } from "../errors.js";
import type { Reauth } from "./reauth.js";
import type { NetworkPolicy } from "./network.js";
import type { LockedFailures } from "../services/lockedfailures.js";
import type { LockedNames } from "../services/lockednames.js";
import type { WebAuthn } from "../crypto/webauthn.js";
import type { WebClient } from "./webclient.js";

export const SESSION_COOKIE = "mbm_session";

/** Largest body of a request; also for requests without a sign-in. */
export const BODY_LIMIT = 1024 * 1024;
/** Largest body of the routes below: a CSV file (up to 20 MB) or a long list of choices. */
export const LARGE_BODY_LIMIT = 25 * 1024 * 1024;

/** The routes whose bodies may exceed `BODY_LIMIT`. Each needs a signed-in user. */
export const LARGE_BODY_ROUTES: readonly RouteDef[] = [
    // The CSV file as text
    routes.importPreview,
    routes.importCommit,
    routes.detectImportFormat,
    // The choices that differ from a preview, one per booking or pair
    routes.applyRules,
    routes.applyCounterLinks,
];

const largeBodyPaths = new Set(LARGE_BODY_ROUTES.map((r) => `${r.method} ${r.path}`));

/** True for a request to one of `LARGE_BODY_ROUTES` (by its route, not its URL). */
export const allowsLargeBody = (request: FastifyRequest): boolean => largeBodyPaths.has(`${request.method} ${request.routeOptions.url}`);

export interface AppContext {
    config: Config;
    vault: Vault;
    events: EventHub;
    autoLock: AutoLock;
    connectors: ConnectorRegistry;
    sync: SyncManager;
    transfers: TransferManager;
    bankDirectory: BankDirectory;
    /** What setting up a bank access keeps between two requests; emptied when the server locks. */
    bankSessions: BankSessions;
    /** Confirmation of sensitive steps with code, password or passkey; counts wrong ones per session. */
    reauth: Reauth;
    /** Challenges and checks of passkeys. */
    webauthn: WebAuthn;
    /** Whether a request may use password, TOTP and recovery key (passwordNetworks). */
    network: NetworkPolicy;
    /** Failed sign-ins while the server is locked, for the activity log. */
    lockedFailures: LockedFailures;
    /** Names of the browser sessions while the server is locked, in memory only. */
    lockedNames: LockedNames;
    /** The built web client, if this server delivers one. */
    webClient: WebClient | null;
}

type Parsed<T> = T extends z.ZodType ? z.output<T> : undefined;

export interface Req<R extends RouteDef> {
    params: Parsed<R["params"]>;
    query: Parsed<R["query"]>;
    body: Parsed<R["body"]>;
    /** Set for routes with access "user" or "session". */
    session: Session;
    actor: Actor;
    /** What the signed-in user may see and do; services that read for a user take it. */
    viewer: Viewer;
    db: Db;
    fields: FieldCipher;
    request: FastifyRequest;
    reply: FastifyReply;
    /**
     * The signed-in user's key for their bank logins, unwrapped with this session's token. Each call
     * gives a new copy, overwritten with zeros once the handler is done: whatever needs it longer
     * (a fetch, a transfer) keeps its own copy. Throws 403 `relogin_required` for sessions from before
     * the user key existed.
     */
    userKey(): Buffer;
    /**
     * Runs a use case as one change: one transaction with its activity log entries and the matcher;
     * the topics it touched go to the clients after the commit.
     */
    change<T>(fn: (c: Change) => T): T;
}

/** Tells the clients what a committed change touched. */
export function announce(events: EventHub, session: Session | null, changes: Changes): void {
    for (const deviceId of changes.signedOut) events.signOutDevice(deviceId);
    if (changes.topics.length) events.changed(...changes.topics);
    if (session && changes.own.length) events.changedForUser(session.userId, session.deviceId, ...changes.own);
    if (session && changes.user.length) events.changedForUser(session.userId, null, ...changes.user);
    if (session && changes.profile) events.profileChanged(session.userId, session.deviceId);
    for (const userId of changes.access) events.accessChanged(userId);
}

/** Reads the session token from the cookie (web) or the Authorization header (devices). */
export function tokenOf(request: FastifyRequest): string | null {
    const auth = request.headers.authorization;
    if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || null;
    return request.cookies?.[SESSION_COOKIE] ?? null;
}

export function sessionOf(ctx: AppContext, request: FastifyRequest): Session | null {
    const token = tokenOf(request);
    if (!token) return null;
    return resolveToken(ctx.vault.database, token, ctx.config.sessionDays);
}

const validateResponses = process.env.NODE_ENV !== "production";

function parse<T extends z.ZodType>(schema: T | undefined, value: unknown, where: string): z.output<T> | undefined {
    if (!schema) return undefined;
    const result = schema.safeParse(value ?? (where === "body" ? undefined : {}));
    if (!result.success) {
        const issue = result.error.issues[0];
        const field = issue?.path.length ? `${issue.path.join(".")}: ` : "";
        throw new AppError("invalid", "invalid", `${field}${issue?.message ?? "Ungültige Anfrage"}`);
    }
    return result.data;
}

/** Refuses what the user's role or level does not allow. "scoped" routes filter by `req.viewer` themselves. */
function checkRight(db: Db, viewer: Viewer, def: RouteDef, params: unknown): void {
    const { right } = def;
    if (right === null) throw new Error(`${def.method} ${def.path} needs a right`);
    if (right === "admin") requireAdmin(viewer);
    if (typeof right === "string") return;
    const { id, kind } = params as { id: number; kind?: "standing" | "scheduled" };
    requireRecords(db, viewer, right.of === "order" ? kind! : right.of, [id], right.account);
}

/**
 * Registers a handler for a route of the shared list. Params, query and body are checked against
 * the route's schemas; the access level decides whether the database must be open and a user
 * signed in.
 */
export function handle<R extends RouteDef>(
    app: FastifyInstance,
    ctx: AppContext,
    def: R,
    handler: (req: Req<R>) => Promise<z.input<R["response"]>> | z.input<R["response"]>,
): void {
    app.route({
        method: def.method,
        url: def.path,
        ...(LARGE_BODY_ROUTES.includes(def) ? { bodyLimit: LARGE_BODY_LIMIT } : {}),
        handler: async (request, reply) => {
            let session: Session | null = null;
            if (def.access !== "none") {
                if (ctx.vault.state() === "setup") throw new AppError("conflict", "not_set_up", "MBM ist noch nicht eingerichtet.");
                void ctx.vault.database; // throws 423 while locked
                if (def.access === "user" || def.access === "session") {
                    session = sessionOf(ctx, request);
                    if (!session) throw new AppError("unauthorized", "signed_out", "Bitte melde dich an.");
                    session = { ...session, idleLocked: ctx.autoLock.lockIfIdle(session) };
                    if (session.idleLocked && def.access === "user") {
                        throw new AppError("locked", "session_locked", "Die Sitzung ist gesperrt. Bitte das Passwort eingeben.");
                    }
                }
            }
            // Copies of the user key handed out in this request; zeroed when it ends
            const keys: Buffer[] = [];
            const actor: Actor = session ? { userId: session.userId, userName: session.userName, deviceId: session.deviceId } : { userId: null, userName: null, deviceId: null };
            const params = parse(def.params, request.params, "params");
            // Rights come before the handler, so a route cannot forget them
            const viewer = session ? viewerOf(ctx.vault.database, session.userId) : null;
            if (viewer) checkRight(ctx.vault.database, viewer, def, params);
            const req = {
                params,
                query: parse(def.query, request.query, "query"),
                body: parse(def.body, request.body, "body"),
                session: session as Session,
                actor,
                viewer: viewer as Viewer,
                get db() {
                    return ctx.vault.database;
                },
                get fields() {
                    return ctx.vault.fields;
                },
                request,
                reply,
                change<T>(fn: (c: Change) => T): T {
                    const { value, changes } = runChange(ctx.vault.database, actor, fn);
                    announce(ctx.events, session, changes);
                    return value;
                },
                userKey() {
                    const token = tokenOf(request);
                    const key = session && token ? userKeyOfSession(ctx.vault.database, session.deviceId, token) : null;
                    if (!key) throw new AppError("forbidden", "relogin_required", "Bitte einmal abmelden und neu anmelden, damit MBM deine Bank-Anmeldung schützen kann.");
                    keys.push(key);
                    return key;
                },
            } as Req<R>;
            let result: Awaited<ReturnType<typeof handler>>;
            try {
                result = await handler(req);
            } finally {
                for (const key of keys) key.fill(0);
            }
            if (validateResponses) {
                const check = def.response.safeParse(result);
                if (!check.success) {
                    request.log.error({ route: def.path, issues: check.error.issues.slice(0, 3) }, "response does not match the contract");
                    throw new AppError("internal", "contract", "Die Antwort des Servers passt nicht zum Vertrag.");
                }
            }
            return result;
        },
    });
}

export type { RouteBody, RouteParams, RouteQuery, RouteResponse };
