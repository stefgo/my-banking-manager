import Fastify, { LogController, type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { FastifyBaseLogger as Logger } from "fastify";
import { AutoLock } from "./autolock.js";
import { BackupSchedule } from "./backupschedule.js";
import { systemClock, type Clock } from "./clock.js";
import { pruneActivity } from "./services/activitylog.js";
import { BankDirectory } from "./services/bankdirectory.js";
import type { Db } from "./db/database.js";
import { BankSessions } from "./services/banksessions.js";
import { ConnectorRegistry, type EmbeddableConnector, type EmbeddedLoader } from "./connectors/client.js";
import { LockedFailures } from "./services/lockedfailures.js";
import { LockedNames } from "./services/lockednames.js";
import { SyncManager } from "./services/sync.js";
import { TransferManager } from "./services/transfers.js";
import type { Config } from "./config.js";
import { CLOSE_LOCKED, CLOSE_SESSION_LOCKED, CLOSE_SIGNED_OUT, EventHub } from "./http/events.js";
import { AppError } from "./errors.js";
import { httpStatus } from "./http/errors.js";
import { isApiRoute, registerOriginCheck } from "./http/origin.js";
import { NetworkPolicy } from "./http/network.js";
import { WebAuthn } from "./crypto/webauthn.js";
import { Reauth } from "./http/reauth.js";
import { contentSecurityPolicy, loadWebClient, newNonce } from "./http/webclient.js";
import { allowsLargeBody, BODY_LIMIT, SESSION_COOKIE, sessionOf, type AppContext } from "./http/route.js";
import { registerBankRoutes } from "./routes/bank.js";
import { registerDataRoutes } from "./routes/data.js";
import { registerFundingRoutes } from "./routes/funding.js";
import { registerPasskeyRoutes } from "./routes/passkeys.js";
import { registerSystemRoutes } from "./routes/system.js";
import { registerTransferRoutes } from "./routes/transfers.js";
import type { Vault } from "./vault.js";

export interface BuiltApp {
    app: FastifyInstance;
    ctx: AppContext;
}

export interface AppOptions {
    /** For tests: how an embedded connector is made, by name (default: its package's /embedded). */
    loadEmbeddedConnectors?: Partial<Record<EmbeddableConnector, EmbeddedLoader>>;
    /** For tests: the time of decisions (default: the system's). */
    clock?: Clock;
}

export async function buildApp(config: Config, vault: Vault, logger: Logger, opts: AppOptions = {}): Promise<BuiltApp> {
    const app = Fastify({
        loggerInstance: logger,
        trustProxy: config.trustProxy,
        // Larger only for the routes in LARGE_BODY_ROUTES (CSV files, long lists of choices)
        bodyLimit: BODY_LIMIT,
        logController: new LogController({ disableRequestLogging: true }),
    });
    const clock = opts.clock ?? systemClock;
    const events = new EventHub();
    const connectors = new ConnectorRegistry(config, opts.loadEmbeddedConnectors ? { loadEmbedded: opts.loadEmbeddedConnectors } : {});
    await connectors.start(logger);
    const bankSessions = new BankSessions(clock);
    const sync = new SyncManager({ vault, notify: events, connectors, clock }, config.bankPollMs);
    const transfers = new TransferManager({ vault, notify: events, connectors, sync, transferConfirmMinutes: config.transferConfirmMinutes, clock }, { pollMs: config.bankPollMs, log: logger });
    // Transfers that were waiting when the server stopped end as cancelled or unknown
    vault.onOpen((db) => transfers.recover(db));
    // Failed sign-ins while the database was closed
    const lockedFailures = new LockedFailures(clock);
    vault.onOpen((db) => lockedFailures.write(db));
    // Who is signed in, for windows that reload while the database is closed
    const lockedNames = new LockedNames(config, clock);
    vault.onBeforeLock((db) => lockedNames.remember(db));
    // The log keeps its entries as long as the installation says: at each opening and once a day
    const pruneLog = (db: Db) => {
        if (pruneActivity(db, new Date())) events.changed("activity");
    };
    vault.onOpen(pruneLog);
    const pruneDaily = setInterval(() => {
        if (vault.state() !== "ready") return;
        try {
            pruneLog(vault.database);
        } catch (err) {
            logger.error({ err }, "activity log retention failed");
        }
    }, 24 * 60 * 60 * 1000);
    pruneDaily.unref();
    const webauthn = new WebAuthn(() => clock.now());
    const network = new NetworkPolicy(config);
    const reauth = new Reauth(vault, events, (reply) => reply.clearCookie(SESSION_COOKIE, { path: "/" }), { webauthn, config });
    const autoLock = new AutoLock({ vault, events, config, sync, transfers, clock }, logger);
    vault.onLock(() => events.locked());
    // Nothing of the bank stays in memory while the server is locked
    vault.onLock(() => {
        bankSessions.clear();
        sync.clearOnLock();
    });
    autoLock.start();
    // Public data from bundesbank.de, checked once a day; works also while the server is locked
    const bankDirectory = new BankDirectory({
        dataDir: config.dataDir,
        pageUrl: config.bankDirectoryUrl,
        autoUpdate: config.bankDirectoryUpdate,
        log: logger,
        onChange: () => events.changed("bankDirectory"),
    });
    bankDirectory.start();
    // Encrypted backups into <dataDir>/backups/ every backupHours hours, open or locked
    const backupSchedule = new BackupSchedule(vault, config, logger);
    backupSchedule.start();
    const ctx: AppContext = { config, vault, events, autoLock, connectors, sync, transfers, bankDirectory, bankSessions, reauth, webauthn, network, lockedFailures, lockedNames, webClient: loadWebClient(config.webRoot) };
    app.addHook("onClose", async () => {
        clearInterval(pruneDaily);
        backupSchedule.stop();
        ctx.autoLock.stop();
        ctx.bankDirectory.stop();
        await ctx.connectors.close();
    });

    await app.register(cookie);
    // Clients send only short events (ClientEvent); ws would take up to 100 MiB per message
    await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
    // Requests of other pages in a signed-in browser (same site, other origin) go no further
    registerOriginCheck(app, config.allowedOrigins);

    // Security headers for the API and the web client.
    app.addHook("onSend", async (request, reply, payload) => {
        // API answers hold bank data: the browser must not keep them in its cache
        if (isApiRoute(request)) reply.header("Cache-Control", "no-store");
        reply.header("X-Content-Type-Options", "nosniff");
        reply.header("Referrer-Policy", "no-referrer");
        reply.header("X-Frame-Options", "DENY");
        // index.html sets its own, with the nonce of this delivery; everything else allows no inserted style
        if (!reply.hasHeader("Content-Security-Policy")) reply.header("Content-Security-Policy", contentSecurityPolicy());
        return payload;
    });

    app.setErrorHandler((err, request, reply) => {
        if (err instanceof AppError) {
            return reply.status(httpStatus(err)).send({ error: err.code, message: err.message });
        }
        const status = (err as { statusCode?: number }).statusCode;
        if (status && status >= 400 && status < 500) {
            const message = status !== 413 ? "Ungültige Anfrage." : allowsLargeBody(request) ? "Die Datei ist zu groß." : "Die Anfrage ist zu groß.";
            return reply.status(status).send({ error: "invalid", message });
        }
        request.log.error({ err }, "request failed");
        return reply.status(500).send({ error: "internal", message: "Auf dem Server ist ein Fehler aufgetreten." });
    });

    registerSystemRoutes(app, ctx);
    registerPasskeyRoutes(app, ctx);
    registerDataRoutes(app, ctx);
    registerFundingRoutes(app, ctx);
    registerBankRoutes(app, ctx);
    registerTransferRoutes(app, ctx);

    app.get("/api/events", { websocket: true }, (socket, request) => {
        try {
            const session = vault.state() === "ready" ? sessionOf(ctx, request) : null;
            if (!session) {
                socket.close(CLOSE_SIGNED_OUT, "signed out");
                return;
            }
            if (ctx.autoLock.lockIfIdle(session)) {
                socket.close(CLOSE_SESSION_LOCKED, "session locked");
                return;
            }
            events.add(socket, { userId: session.userId, deviceId: session.deviceId, kind: session.kind });
        } catch {
            socket.close(CLOSE_LOCKED, "locked");
        }
    });

    app.get("/api/health", async () => ({ ok: true, state: vault.state() }));

    app.all("/api/*", async (_request, reply) => reply.status(404).send({ error: "not_found", message: "Diese Schnittstelle gibt es nicht." }));

    const web = ctx.webClient;
    if (web) {
        // index.html only with the build in it: "/" and every other path is a route of the web client
        await app.register(fastifyStatic, { root: config.webRoot, wildcard: false, index: false, globIgnore: ["index.html"] });
        app.setNotFoundHandler((request, reply) => {
            if (request.method !== "GET" && request.method !== "HEAD") return reply.status(404).send({ error: "not_found", message: "Nicht gefunden." });
            // A new nonce each time, so never a stored page: it would meet the policy of another delivery
            const nonce = newNonce();
            return reply
                .header("Cache-Control", "no-store")
                .header("Content-Security-Policy", contentSecurityPolicy(nonce))
                .type("text/html; charset=utf-8")
                .send(web.page(nonce));
        });
    }

    return { app, ctx };
}
