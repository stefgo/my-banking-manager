import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { APP_API, CLIENT_LABELS, routes, type ClientKind } from "@mbm/shared";
import { withKey, WrongSecretError } from "../crypto/keystore.js";
import { newToken, newTotpSecret, totpUri, verifyTotp } from "../crypto/secrets.js";
import { listBackups } from "../db/backup.js";
import type { Db } from "../db/database.js";
import { conflict, AppError } from "../errors.js";
import { announce, handle, SESSION_COOKIE, tokenOf, type AppContext } from "../http/route.js";
import { AttemptGate, MAX_ADDRESS_FAILURES, MAX_CODE_FAILURES, Throttle } from "../http/throttle.js";
import { ensureCards } from "../services/profile.js";
import { serverVersion } from "../version.js";
import * as userCases from "../usecases/users.js";
import * as activityCases from "../usecases/activity.js";
import { countOlder, listActivity, listRefs } from "../services/activitylog.js";
import { listGrants, losesEdit, requireRecords, rightsOf, type UserRights } from "../services/access.js";
import { requireAccount } from "../services/accounts.js";
import { getInstanceSetting } from "../services/instancesettings.js";
import { attachUserKey, forgetUserKey, rewrapForPassword, storeRewrappedKey, userKeyAtLogin, userKeyOfPasskey, userKeyOfSession } from "../services/userkey.js";
import { deleteUserPasskeys, markPasskeyUsed, passkeyByCredential } from "../services/passkeys.js";
import { PAIRING_SECONDS, Pairings } from "../services/pairings.js";
import { runChange } from "../services/change.js";
import type { FailureKind } from "../services/lockedfailures.js";
import { prfBytes } from "../crypto/webauthn.js";
import { expectedFor, limitKey, rpIdOf } from "../http/network.js";
import {
    createDevice,
    createUser,
    createUserWithRights,
    deleteUser,
    deviceActive,
    findUserByName,
    getUserRow,
    listDevices,
    listUsers,
    logActivity,
    markPasswordEntered,
    requireDeletableUser,
    requireUser,
    resolveToken,
    revokeUserDevices,
    setTotp,
    setTotpStep,
    type Session,
    type UserRow,
} from "../services/users.js";

/** Readable name of a browser from its user agent, e.g. "Safari auf macOS". */
export function browserName(ua: string | undefined): string {
    if (!ua) return "Browser";
    const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
    return os ? `${browser} auf ${os}` : browser;
}

export function registerSystemRoutes(app: FastifyInstance, ctx: AppContext): void {
    // The counters below belong to this server instance

    // ---------- Throttling of failed sign-ins ----------

    const throttle = new Throttle();
    // Failures of an address, whatever the names it tries; a success does not reset them
    const addressThrottle = new Throttle(Date.now, 10_000, MAX_ADDRESS_FAILURES);
    // Wrong codes of a user, from any address. Only after the right password: a stranger who knows the
    // name alone must not be able to lock the user out
    const codeThrottle = new Throttle(Date.now, 10_000, MAX_CODE_FAILURES);
    // Tries that derive a key with scrypt at the same time (passkeys need none)
    const gate = new AttemptGate();

    function throttleKey(request: FastifyRequest, name: string): string {
        return `${limitKey(request.ip)}|${name.trim().toLowerCase()}`;
    }

    interface Try {
        /** A wrong password, code or key: counts for the address and name, and for the address. */
        fail(): void;
        /** Forgets the failures of the address and name; those of the address stay. */
        succeed(): void;
        release(): void;
    }

    /**
     * Reserves a try for `key` (address and name) before anything is derived: the address must not
     * be waiting, the key not either, and with `derivesKey` the gate must have room. Throws 429.
     */
    function beginTry(request: FastifyRequest, key: string, derivesKey = true): Try {
        const releases: (() => void)[] = [];
        const releaseAll = () => {
            for (const release of releases.splice(0).reverse()) release();
        };
        try {
            releases.push(addressThrottle.begin(limitKey(request.ip)));
            releases.push(throttle.begin(key));
            if (derivesKey) releases.push(gate.enter(limitKey(request.ip)));
        } catch (err) {
            releaseAll();
            throw err;
        }
        return {
            fail() {
                throttle.fail(key);
                addressThrottle.fail(limitKey(request.ip));
            },
            succeed() {
                throttle.succeed(key);
            },
            release: releaseAll,
        };
    }

    /**
     * A failed sign-in leaves a trace: in the activity log, or while the database is closed in the
     * server log and at the next opening in the activity log. Never with a name that is not known.
     */
    function noteFailure(request: FastifyRequest, kind: FailureKind, user?: Pick<UserRow, "id" | "name">, details: string | null = null): void {
        if (ctx.vault.state() === "ready") {
            logActivity(ctx.vault.database, { userId: user?.id ?? null, userName: user?.name ?? null, deviceId: null }, "login_failed", kind, details);
            ctx.events.changed("activity");
            return;
        }
        ctx.lockedFailures.note(kind);
        request.log.warn({ kind, address: request.ip }, "sign-in failed while locked");
    }

    /** One try with the recovery key: wrong keys of a client count together, on every route. */
    async function withRecoveryThrottle<T>(request: FastifyRequest, attempt: () => Promise<T>): Promise<T> {
        const guess = beginTry(request, throttleKey(request, "recovery-key"));
        try {
            const result = await attempt();
            guess.succeed();
            return result;
        } catch (err) {
            // A wrong key in a session has its own entry (Reauth)
            if (err instanceof AppError && err.code === "wrong_secret") noteFailure(request, "Wiederherstellung");
            if (err instanceof AppError && (err.code === "wrong_secret" || err.code === "wrong_recovery_key")) guess.fail();
            throw err;
        } finally {
            guess.release();
        }
    }

    // ---------- TOTP set-up in progress ----------

    // The stored secret stays valid until a new one is confirmed: giving up changes nothing
    interface PendingTotp {
        userId: number;
        secret: string;
        expires: number;
        userKey: Buffer | null;
        /** Replaces a second factor at sign-in: the user's old sessions end with the confirmation. */
        replaces: boolean;
        /** Started in this signed-in session and confirmed only there, without a new sign-in. */
        deviceId: number | null;
        /** Ends it when it expires, so its user key does not stay in memory. */
        timer: NodeJS.Timeout;
    }

    const TOTP_SETUP_MS = 10 * 60_000;
    const pendingTotp = new Map<string, PendingTotp>();

    /** Forgets set-ups under way and overwrites the user keys they hold. */
    function dropTotpSetups(which: (p: PendingTotp) => boolean): void {
        for (const [k, p] of pendingTotp) {
            if (!which(p)) continue;
            clearTimeout(p.timer);
            p.userKey?.fill(0);
            pendingTotp.delete(k);
        }
    }

    const pairings = new Pairings();

    /** Password or second factor set anew, or the user removed: who began with the old ones must not finish. */
    const dropPendingOf = (userId: number) => {
        dropTotpSetups((p) => p.userId === userId);
        pairings.drop((p) => p.userId === userId);
    };

    ctx.vault.onLock(() => {
        dropTotpSetups(() => true);
        pairings.clear();
    });

    function startTotpSetup(
        user: Pick<UserRow, "id" | "name">,
        userKey: Buffer | null = null,
        { replaces = false, deviceId = null }: { replaces?: boolean; deviceId?: number | null } = {},
    ): { setupToken: string; secret: string; uri: string } {
        dropTotpSetups((p) => p.expires < Date.now() || p.userId === user.id);
        const setupToken = newToken();
        const secret = newTotpSecret();
        const timer = setTimeout(() => dropTotpSetups((p) => p.timer === timer), TOTP_SETUP_MS);
        timer.unref();
        pendingTotp.set(setupToken, { userId: user.id, secret, expires: Date.now() + TOTP_SETUP_MS, userKey, replaces, deviceId, timer });
        return { setupToken, secret, uri: totpUri(secret, user.name) };
    }

    const { vault, events, config, autoLock, reauth, network, webauthn } = ctx;

    const meOf = (userId: number, name: string, deviceId: number, sessionLocked = false) => ({
        id: userId,
        name,
        role: requireUser(vault.database, userId).role,
        deviceId,
        sessionLocked,
        sessionIdleMinutes: config.sessionIdleMinutes,
    });

    const signIn = (request: FastifyRequest, reply: FastifyReply, user: UserRow, client: ClientKind, deviceName: string | undefined, userKey: Buffer | null, via: string | null = null) => {
        const db = vault.database;
        const kind = client === "web" ? "web" : "device";
        const name = deviceName || (client === "web" ? browserName(request.headers["user-agent"]) : CLIENT_LABELS[client]);
        const { device, token } = createDevice(db, user.id, name, kind);
        autoLock.noteInput(device.id);
        if (userKey) attachUserKey(db, device.id, token, userKey);
        ensureCards(db, user.id);
        logActivity(db, { userId: user.id, userName: user.name, deviceId: device.id }, "login", name, via);
        events.changed("devices", "activity");
        if (client === "web") {
            reply.setCookie(SESSION_COOKIE, token, {
                httpOnly: true,
                sameSite: "strict",
                path: "/",
                secure: config.secureCookies === "auto" ? request.protocol === "https" : config.secureCookies,
                maxAge: config.sessionDays * 86_400,
            });
            return { status: "ok" as const, user: meOf(user.id, user.name, device.id) };
        }
        return { status: "ok" as const, user: meOf(user.id, user.name, device.id), token };
    };

    // ---------- System ----------

    /** The user of this browser's session while the server is locked: only for the cookie of that session. */
    const lockedAs = (request: FastifyRequest) => {
        const token = vault.state() === "locked" ? request.cookies?.[SESSION_COOKIE] : undefined;
        const name = token ? ctx.lockedNames.nameOf(token) : undefined;
        return name === undefined ? {} : { lockedAs: { name } };
    };

    handle(app, ctx, routes.status, ({ request }) => ({
        state: vault.state(),
        passkeys: vault.hasPasskeys(),
        passwordAllowed: network.passwordAllowed(request),
        version: serverVersion(),
        webBuild: ctx.webClient?.build ?? null,
        webTheme: config.profileDefaults.web.theme,
        appApi: { ...APP_API },
        ...lockedAs(request),
    }));

    handle(app, ctx, routes.versions, async ({ db }) => {
        await ctx.connectors.refresh();
        const sql = db.prepare("SELECT sqlite_version() AS sqlite, sqlite3mc_version() AS ciphers").get() as { sqlite: string; ciphers: string };
        const last = db.prepare("SELECT name FROM migrations ORDER BY name DESC LIMIT 1").get() as { name: string } | undefined;
        return {
            server: serverVersion(),
            webBuild: ctx.webClient?.build ?? null,
            connectors: ctx.connectors.status(),
            node: process.versions.node,
            sqlite: sql.sqlite,
            sqliteCiphers: sql.ciphers.replace(/^SQLite3 Multiple Ciphers\s*/, ""),
            schema: last?.name ?? null,
        };
    });

    handle(app, ctx, routes.connection, ({ request }) => network.connection(request));

    handle(app, ctx, routes.setup, async ({ body, request }) => {
        network.requirePasswordAllowed(request);
        let userId = 0;
        const seed = { categories: body.defaultCategories, accountGroups: body.defaultAccountGroups };
        const recoveryKey = await vault.setup(body.name, body.password, seed, (db) => (userId = createUser(db, body.name, "admin").id));
        const db = vault.database;
        const user = requireUser(db, userId);
        logActivity(db, { userId: null, userName: null, deviceId: null }, "setup");
        logActivity(db, { userId: user.id, userName: user.name, deviceId: null }, "user_created", user.name);
        const userKey = await userKeyAtLogin(db, user.id, body.password, vault.kdf);
        return { recoveryKey, totp: startTotpSetup(user, userKey) };
    });

    handle(app, ctx, routes.recover, async ({ body, request }) => {
        network.requirePasswordAllowed(request);
        const user = await withRecoveryThrottle(request, () =>
            vault.recover(
                body.recoveryKey,
                body.password,
                (db) => findUserByName(db, body.name),
                (db, user) => {
                    // Whoever knew the old password is out; the user signs in again with the second factor
                    for (const id of revokeUserDevices(db, user.id)) events.signOutDevice(id);
                    forgetUserKey(db, user.id);
                    dropPendingOf(user.id);
                    // Their slots went with the new password (Vault.recover)
                    deleteUserPasskeys(db, user.id);
                    logActivity(db, { userId: user.id, userName: user.name, deviceId: null }, "password_recovered", null, "mit Wiederherstellungsschlüssel");
                },
            ),
        );
        events.changed("devices", "passkeys", "activity");
        if (!body.resetTotp) return { ok: true as const };
        // The phone is gone as well: a new secret, which replaces the old one once confirmed
        const userKey = await userKeyAtLogin(vault.database, user.id, body.password, vault.kdf);
        return { ok: true as const, totp: startTotpSetup(user, userKey, { replaces: true }) };
    });

    // Phone lost, password known: the bank logins stay, because the password still opens the user key
    handle(app, ctx, routes.recoverTotp, async ({ body, request }) => {
        network.requirePasswordAllowed(request);
        // One answer for all three, so a try does not tell which of them was right
        const wrong = () => new AppError("unauthorized", "wrong_secret", "Name, Passwort oder Wiederherstellungsschlüssel stimmt nicht.");
        const user = await withRecoveryThrottle(request, async () => {
            if (!(await vault.checkRecoveryKey(body.recoveryKey))) throw wrong();
            try {
                return await vault.attempt<UserRow>({ name: body.name }, body.password, ({ db, userId, wasLocked }) => {
                    const row = getUserRow(db, userId);
                    if (!row) throw new WrongSecretError();
                    if (wasLocked) logActivity(db, { userId: row.id, userName: row.name, deviceId: null }, "unlock");
                    return { keep: true, value: row };
                });
            } catch (err) {
                if (err instanceof WrongSecretError) throw wrong();
                throw err;
            }
        });
        const userKey = await userKeyAtLogin(vault.database, user.id, body.password, vault.kdf);
        events.changed("activity");
        return startTotpSetup(user, userKey, { replaces: true });
    });

    handle(app, ctx, routes.lock, ({ db, actor }) => {
        // A running transfer would lose its result; its approval runs out after a few minutes anyway
        if (ctx.transfers.active()) throw new AppError("conflict", "transfer_running", "Eine Überweisung läuft noch. Bitte erst abschließen oder abbrechen.");
        logActivity(db, actor, "lock");
        vault.lock();
        return { ok: true as const };
    });

    handle(app, ctx, routes.newRecoveryKey, async (req) => {
        const { body, actor } = req;
        await reauth.passwordCodeOrPasskey(req, body);
        const recoveryKey = await vault.replaceRecoveryKey((db) => logActivity(db, actor, "recovery_key_replaced"));
        events.changed("activity");
        return { recoveryKey };
    });

    // ---------- Backups ----------

    const backups = () => ({ hours: config.backupHours, keep: config.backupKeep, backups: listBackups(config.dataDir) });
    handle(app, ctx, routes.backups, () => backups());
    handle(app, ctx, routes.createBackup, async ({ actor }) => {
        const made = await vault.backup(config.backupKeep);
        // The name only: the log is in the database, which the backup holds already without this entry
        // Locked meanwhile (autoLock): the backup stands, only the entry is missing
        if (vault.state() === "ready") logActivity(vault.database, actor, "backup_created", made.name);
        events.changed("activity");
        return backups();
    });

    handle(app, ctx, routes.activity, ({ db, viewer, query }) => {
        if (!query.kind || !query.ref) return listActivity(db, query.limit, viewer);
        requireRecords(db, viewer, query.kind, [query.ref], "read");
        return listActivity(db, query.limit, viewer, { kind: query.kind, id: query.ref });
    });
    handle(app, ctx, routes.activityRefs, ({ db, viewer, params }) => listRefs(db, params.id, viewer));
    handle(app, ctx, routes.activitySettings, ({ db }) => ({ retention: getInstanceSetting(db, "activityRetention") }));
    handle(app, ctx, routes.activityRetentionPreview, ({ db, query }) => ({ removed: countOlder(db, query.months ?? null, new Date()) }));
    handle(app, ctx, routes.setActivitySettings, async (req) => {
        // Shorter, it removes entries of everybody: only with the password or a passkey
        await ctx.reauth.passwordOrPasskey(req, req.body);
        return req.change((c) => activityCases.setRetention(c, req.body.retention, new Date()));
    });

    // ---------- Sign-in ----------

    /** A wrong password: counts against the session it came from (with wrong confirmations), the fifth signs that session out. */
    const wrongPassword = (request: FastifyRequest, reply: FastifyReply, name: string): never => {
        if (vault.state() === "ready") {
            const db = vault.database;
            const user = findUserByName(db, name);
            const token = tokenOf(request);
            const session = token ? resolveToken(db, token, config.sessionDays, false) : null;
            // An unknown name is whatever the client sent: it is not written into the log
            noteFailure(request, "Passwort", user, user ? null : "unbekannter Name");
            if (session && session.userId === user?.id) reauth.countFailure(db, session, reply);
        } else noteFailure(request, "Passwort");
        throw new AppError("unauthorized", "wrong_login", "Name oder Passwort stimmt nicht.");
    };

    type LoginOutcome =
        | { kind: "resumed"; user: UserRow; session: Session; wasLocked: boolean }
        | { kind: "signed_in"; user: UserRow; wasLocked: boolean }
        | { kind: "totp_setup"; user: UserRow; wasLocked: boolean }
        | { kind: "code_required" };

    // One way in for every case: the password opens a locked database and a locked session.
    // Whoever still holds a session of this user needs no code; everybody else needs the second
    // factor, and without it a locked database stays locked.
    handle(app, ctx, routes.login, async ({ body, request, reply }) => {
        if (!network.passwordAllowed(request)) {
            if (vault.state() === "ready") {
                const db = vault.database;
                const user = findUserByName(db, body.name);
                logActivity(db, { userId: user?.id ?? null, userName: user?.name ?? null, deviceId: null }, "login_failed", "Passwort von außerhalb");
                events.changed("activity");
            }
            network.requirePasswordAllowed(request);
        }
        const guess = beginTry(request, throttleKey(request, body.name));
        let outcome: LoginOutcome;
        try {
            outcome = await vault.attempt<LoginOutcome>({ name: body.name }, body.password, ({ db, fields, userId, wasLocked }) => {
                const user = getUserRow(db, userId);
                if (!user) throw new WrongSecretError();
                const token = tokenOf(request);
                const session = token ? resolveToken(db, token, config.sessionDays, false) : null;
                if (session && session.userId === user.id) return { keep: true, value: { kind: "resumed", user, session, wasLocked } };
                if (!user.totp_secret) return { keep: true, value: { kind: "totp_setup", user, wasLocked } };
                if (!body.code) return { keep: false, value: { kind: "code_required" } };
                // Throws 429 while the user's codes wait, also for a right one. Nothing below waits
                codeThrottle.begin(String(user.id))();
                const step = verifyTotp(fields.open(user.totp_secret), body.code, user.totp_last_step);
                if (step === null) {
                    guess.fail();
                    codeThrottle.fail(String(user.id));
                    logActivity(db, { userId: user.id, userName: user.name, deviceId: null }, "login_failed", "Code");
                    throw new AppError("unauthorized", "wrong_code", "Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.");
                }
                codeThrottle.succeed(String(user.id));
                setTotpStep(db, user.id, step);
                return { keep: true, value: { kind: "signed_in", user, wasLocked } };
            });
        } catch (err) {
            if (!(err instanceof WrongSecretError)) throw err;
            guess.fail();
            return wrongPassword(request, reply, body.name);
        } finally {
            guess.release();
        }
        if (outcome.kind === "code_required") return { status: "code_required" as const };

        const db = vault.database;
        const { user } = outcome;
        // The password is at hand only now: unwrap (or create) the key that seals bank logins
        const userKey = await userKeyAtLogin(db, user.id, body.password, vault.kdf);
        let handedOn = false;
        try {
            if (outcome.wasLocked) logActivity(db, { userId: user.id, userName: user.name, deviceId: null }, "unlock");
            if (outcome.kind === "totp_setup") {
                events.changed("activity");
                const totp = startTotpSetup(user, userKey);
                handedOn = true;
                return { status: "totp_setup" as const, ...totp };
            }
            guess.succeed();
            if (outcome.kind === "signed_in") return signIn(request, reply, user, body.client, body.deviceName, userKey);
            return resume(request, user, outcome.session, userKey);
        } finally {
            // The set-up of the second factor keeps it until it is confirmed or ends
            if (!handedOn) userKey.fill(0);
        }
    });

    /** The existing session of this user goes on: unlocked, its count of failures reset. */
    const resume = (request: FastifyRequest, user: UserRow, session: Session, userKey: Buffer | null, via: string | null = null) => {
        const db = vault.database;
        const token = tokenOf(request);
        // Without a key (passkey of a user whose password was set by someone else) the session keeps its own
        if (token && userKey) attachUserKey(db, session.deviceId, token, userKey);
        reauth.succeeded(session.deviceId);
        markPasswordEntered(db, session.deviceId);
        autoLock.unlockSession(session.deviceId);
        if (session.idleLocked) logActivity(db, { userId: user.id, userName: user.name, deviceId: session.deviceId }, "session_unlocked", null, via);
        events.changed("activity");
        return { status: "ok" as const, user: meOf(user.id, user.name, session.deviceId) };
    };

    // ---------- Passkeys ----------

    const PASSKEY_TIMEOUT_MS = 2 * 60_000;

    handle(app, ctx, routes.passkeyLoginOptions, ({ request }) => {
        if (vault.state() === "setup") throw new AppError("conflict", "not_set_up", "MBM ist noch nicht eingerichtet.");
        return { challenge: webauthn.loginChallenge(limitKey(request.ip)), rpId: rpIdOf(request, config), prfSalt: vault.prfSalt(), timeout: PASSKEY_TIMEOUT_MS };
    });

    type PasskeyOutcome = { kind: "resumed"; user: UserRow; session: Session; wasLocked: boolean } | { kind: "signed_in"; user: UserRow; wasLocked: boolean } | { kind: "gone" };

    // A passkey stands for both factors (possession and the user's verification on the device): no
    // code. Its signature is checked first, with the public key from the key store; then its PRF
    // output opens the database, and the user key, if the passkey holds one.
    handle(app, ctx, routes.passkeyLogin, async ({ body, request, reply }) => {
        // HKDF instead of scrypt: no place in the gate, but the failures count for the address as well
        const guess = beginTry(request, `${limitKey(request.ip)}|passkey`, false);
        const credentialId = body.assertion.id;
        const slot = vault.passkey(credentialId);
        let prf: Buffer | undefined;
        let outcome: PasskeyOutcome;
        try {
            if (!slot) throw new AppError("unauthorized", "wrong_passkey", "Der Passkey wurde nicht erkannt.");
            await webauthn.assertion(body.assertion, slot, "login", null, expectedFor(request, config));
            prf = prfBytes(body.prf);
            outcome = await vault.attemptWithPasskey<PasskeyOutcome>(credentialId, prf, ({ db, userId, wasLocked }) => {
                const row = passkeyByCredential(db, credentialId);
                const user = getUserRow(db, userId);
                if (!row || row.user_id !== userId || !user) return { keep: false, value: { kind: "gone" } };
                const token = tokenOf(request);
                const session = token ? resolveToken(db, token, config.sessionDays, false) : null;
                if (session && session.userId === user.id) return { keep: true, value: { kind: "resumed", user, session, wasLocked } };
                return { keep: true, value: { kind: "signed_in", user, wasLocked } };
            });
        } catch (err) {
            const wrong = err instanceof WrongSecretError || (err instanceof AppError && err.code === "wrong_passkey");
            if (!wrong) throw err;
            guess.fail();
            noteFailure(request, "Passkey", slot && vault.state() === "ready" ? getUserRow(vault.database, slot.userId) : undefined);
            throw new AppError("unauthorized", "wrong_passkey", "Der Passkey wurde nicht erkannt.");
        } finally {
            guess.release();
            prf?.fill(0);
        }
        if (outcome.kind === "gone") {
            // Removed meanwhile, or its user is gone: the slot must not open the database any more
            await vault.dropPasskeySlot(credentialId);
            throw new AppError("unauthorized", "passkey_unknown", "Dieser Passkey gehört zu keinem Benutzer mehr.");
        }
        guess.succeed();
        const db = vault.database;
        const { user } = outcome;
        const userKey = withKey(prfBytes(body.prf), (key) => userKeyOfPasskey(db, credentialId, key));
        try {
            markPasskeyUsed(db, credentialId);
            if (outcome.wasLocked) logActivity(db, { userId: user.id, userName: user.name, deviceId: null }, "unlock", null, "Passkey");
            if (outcome.kind === "signed_in") return signIn(request, reply, user, body.client, body.deviceName, userKey, "Passkey");
            return resume(request, user, outcome.session, userKey, "Passkey");
        } finally {
            userKey?.fill(0);
        }
    });

    handle(app, ctx, routes.passkeyChallenge, ({ request, session }) => ({
        challenge: webauthn.challenge("confirm", session.deviceId),
        rpId: rpIdOf(request, config),
        allowCredentials: vault.passkeyIds(session.userId),
        timeout: PASSKEY_TIMEOUT_MS,
    }));

    handle(app, ctx, routes.confirmTotp, async ({ body, request, reply }) => {
        network.requirePasswordAllowed(request);
        const pending = pendingTotp.get(body.setupToken);
        // A change started in a session is no way to sign in
        if (!pending || pending.expires < Date.now() || pending.deviceId !== null) throw new AppError("unauthorized", "setup_expired", "Die Einrichtung ist abgelaufen. Bitte noch einmal anmelden.");
        const step = verifyTotp(pending.secret, body.code, null);
        if (step === null) throw new AppError("unauthorized", "wrong_code", "Der Code stimmt nicht. Stimmt die Uhrzeit auf dem Telefon?");
        // The phone is lost, and a passkey may be on it. The slots go first: they must not open the database
        // again. Meanwhile the set-up may have ended (used, or a new password).
        if (pending.replaces) {
            await vault.removeUserPasskeys(pending.userId);
            if (pendingTotp.get(body.setupToken) !== pending) throw new AppError("unauthorized", "setup_expired", "Die Einrichtung ist abgelaufen. Bitte noch einmal anmelden.");
        }
        // From here on the key is this request's to overwrite
        clearTimeout(pending.timer);
        pendingTotp.delete(body.setupToken);
        try {
            const db = vault.database;
            setTotp(db, pending.userId, vault.fields.seal(pending.secret), step);
            const user = requireUser(db, pending.userId);
            setTotpStep(db, user.id, step);
            const who = { userId: user.id, userName: user.name, deviceId: null };
            if (pending.replaces) {
                deleteUserPasskeys(db, user.id);
                for (const id of revokeUserDevices(db, user.id)) events.signOutDevice(id);
                logActivity(db, who, "totp_changed", null, "mit Wiederherstellungsschlüssel");
                events.changed("users", "passkeys");
            } else {
                logActivity(db, who, "totp_set_up");
            }
            return signIn(request, reply, user, body.client, body.deviceName, pending.userKey);
        } finally {
            pending.userKey?.fill(0);
        }
    });

    // Changing the own second factor needs both factors; without the phone, the recovery key
    // stands in for the code. The old secret stays valid until the new one is confirmed.
    handle(app, ctx, routes.startTotpChange, async (req) => {
        const { body, session } = req;
        if ("passkey" in body) await reauth.passkey(req, body.passkey);
        else {
            await reauth.password(req, body.password);
            if ("code" in body) reauth.code(req, body.code);
            else await withRecoveryThrottle(req.request, () => reauth.recoveryKey(req, body.recoveryKey));
        }
        return startTotpSetup(requireUser(req.db, session.userId), null, { deviceId: session.deviceId });
    });

    handle(app, ctx, routes.confirmTotpChange, ({ db, fields, session, actor, body }) => {
        const pending = pendingTotp.get(body.setupToken);
        if (!pending || pending.expires < Date.now() || pending.deviceId !== session.deviceId) {
            throw new AppError("unauthorized", "setup_expired", "Die Einrichtung ist abgelaufen. Bitte noch einmal beginnen.");
        }
        const step = verifyTotp(pending.secret, body.code, null);
        if (step === null) throw new AppError("unauthorized", "wrong_code", "Der Code stimmt nicht. Stimmt die Uhrzeit auf dem Telefon?");
        clearTimeout(pending.timer);
        pendingTotp.delete(body.setupToken);
        setTotp(db, session.userId, fields.seal(pending.secret), step);
        dropPendingOf(session.userId);
        // Other sessions end; this one stays
        for (const id of revokeUserDevices(db, session.userId, session.deviceId)) events.signOutDevice(id);
        logActivity(db, actor, "totp_changed");
        events.changed("users", "devices", "activity");
        return { ok: true as const };
    });

    handle(app, ctx, routes.logout, ({ change, session, request, reply }) => {
        change((c) => userCases.logout(c, session.deviceId, tokenOf(request)));
        reply.clearCookie(SESSION_COOKIE, { path: "/" });
        return { ok: true as const };
    });

    handle(app, ctx, routes.me, ({ session }) => meOf(session.userId, session.userName, session.deviceId, session.idleLocked));

    handle(app, ctx, routes.lockSession, ({ session }) => {
        if (!session.idleLocked) autoLock.lockSession(session.deviceId);
        return { ok: true as const };
    });

    // Steps after a vault operation run in its callbacks: the database may be locked once it is done

    handle(app, ctx, routes.changePassword, async (req) => {
        const { session, actor, body } = req;
        // The password first: a wrong one must not use up the code
        await reauth.password(req, body.current, "Das bisherige Passwort stimmt nicht.");
        reauth.code(req, body.code);
        // Same user key, wrapped for the new password before that password takes effect
        const rewrapped = await rewrapForPassword(req.db, session.userId, body.current, body.next, vault.kdf);
        await vault.setUserPassword(body.next, {
            user: (db) => requireUser(db, session.userId),
            then: (db, user) => {
                if (rewrapped) storeRewrappedKey(db, rewrapped);
                dropPendingOf(user.id);
                // Other sessions of the user end; this one stays
                for (const id of revokeUserDevices(db, user.id, session.deviceId)) events.signOutDevice(id);
                logActivity(db, actor, "password_changed");
            },
        });
        events.changed("devices", "activity");
        return { ok: true as const };
    });

    // ---------- Users ----------

    handle(app, ctx, routes.listUsers, ({ db }) => listUsers(db));

    handle(app, ctx, routes.createUser, async (req) => {
        const { db, actor, body } = req;
        // A name in use costs no code
        if (findUserByName(db, body.name)) throw conflict(`Es gibt schon einen Benutzer „${body.name}“.`, "name_taken");
        await reauth.codeOrPasskey(req, body);
        const user = await vault.setUserPassword(body.password, {
            // With the rights in one go: an account that does not exist leaves no user behind
            user: (db) => createUserWithRights(db, body.name, { role: body.role, levels: new Map(body.accounts.map((a) => [a.accountId, a.level])) }, actor.userId),
            then: (db, u) => logActivity(db, actor, "user_created", u.name, body.role === "admin" ? "Verwalter" : "Mitglied"),
            // Without a slot in the key store the user could never sign in
            undo: (db, u) => db.prepare("DELETE FROM users WHERE id = ?").run(u.id),
        });
        events.changed("users", "activity");
        return user;
    });

    handle(app, ctx, routes.deleteUser, async (req) => {
        const { db, session, actor, params, body } = req;
        if (params.id === session.userId) throw conflict("Du kannst dich nicht selbst entfernen.", "self");
        const user = requireDeletableUser(db, params.id);
        // Nobody else can give its approval or see it through
        const refuseWhileTransferring = () => {
            if (ctx.transfers.active(params.id)) throw new AppError("conflict", "transfer_running", `Eine Überweisung von ${user.name} läuft noch. Bitte warte, bis sie fertig ist.`);
        };
        refuseWhileTransferring();
        await reauth.codeOrPasskey(req, body);
        refuseWhileTransferring();
        // The slots go first: a removed user's password and passkeys must never open the database again
        await vault.removeUser(user.id, (open) => {
            deleteUser(open, user.id);
            dropPendingOf(user.id);
            logActivity(open, actor, "user_deleted", user.name);
        });
        events.signOutUser(params.id);
        ctx.bankSessions.dropUser(params.id);
        events.changed("users", "devices", "activity");
        return { ok: true as const };
    });

    handle(app, ctx, routes.setUserPassword, async (req) => {
        const { db, session, actor, params, body } = req;
        // This way drops the bank logins; the own password is changed in the profile, which keeps them
        if (params.id === session.userId) throw conflict("Dein eigenes Passwort änderst du im Profil.", "self");
        requireUser(db, params.id);
        await reauth.codeOrPasskey(req, body);
        await vault.setUserPassword(body.password, {
            user: (db) => requireUser(db, params.id),
            // Whoever had the old password may have added a passkey: they go as well
            dropPasskeys: true,
            then: (db, user) => {
                for (const id of revokeUserDevices(db, user.id)) events.signOutDevice(id);
                // Nobody else may open this user's bank logins: the key goes, the PIN is asked for again
                forgetUserKey(db, user.id);
                dropPendingOf(user.id);
                deleteUserPasskeys(db, user.id);
                logActivity(db, actor, "password_set", user.name);
            },
        });
        events.changed("devices", "passkeys", "activity");
        return { ok: true as const };
    });

    handle(app, ctx, routes.resetUserTotp, async (req) => {
        const { session, params, body } = req;
        if (params.id === session.userId) throw conflict("Deinen eigenen Authenticator wechselst du im Profil.", "self");
        requireUser(req.db, params.id);
        await reauth.passwordOrPasskey(req, body);
        // The slots go first: the user's passkeys must never open the database again
        await vault.removeUserPasskeys(params.id);
        // A change opens the database anew: it may have been locked while the password was checked
        req.change((c) => userCases.resetTotp(c, params.id));
        dropPendingOf(params.id);
        return { ok: true as const };
    });

    handle(app, ctx, routes.listAccess, ({ db }) => listGrants(db));

    /** A transfer needs its user to the end: what they would lose must not have one running. */
    const refuseWhileTransferring = (db: Db, userId: number, next: UserRights) => {
        if (ctx.transfers.activeOf(userId, losesEdit(db, userId, next))) throw conflict("Von einem Konto, das der Benutzer verlieren würde, läuft gerade seine Überweisung. Bitte warte, bis sie fertig ist.", "transfer_running");
    };

    handle(app, ctx, routes.setUserAccess, async (req) => {
        const { params, body } = req;
        requireUser(req.db, params.id);
        await reauth.codeOrPasskey(req, body);
        refuseWhileTransferring(req.db, params.id, { role: body.role, levels: new Map(body.accounts.map((a) => [a.accountId, a.level])) });
        req.change((c) => userCases.setUserAccess(c, params.id, body.role, body.accounts));
        return { ok: true as const };
    });

    handle(app, ctx, routes.setAccountAccess, async (req) => {
        const { params, body } = req;
        requireAccount(req.db, params.id);
        await reauth.codeOrPasskey(req, body);
        const wanted = new Map(body.users.map((u) => [u.userId, u.level]));
        for (const user of listUsers(req.db).filter((u) => u.role === "member")) {
            const levels = new Map(rightsOf(req.db, user.id).levels);
            const level = wanted.get(user.id);
            if (level) levels.set(params.id, level);
            else levels.delete(params.id);
            refuseWhileTransferring(req.db, user.id, { role: user.role, levels });
        }
        req.change((c) => userCases.setAccountAccess(c, params.id, body.users));
        return { ok: true as const };
    });

    handle(app, ctx, routes.listDevices, ({ db, session, viewer }) => listDevices(db, session.deviceId, viewer));

    // ---------- Pairing an app ----------

    handle(app, ctx, routes.startPairing, async (req) => {
        const { db, session, body, request } = req;
        await reauth.codeOrPasskey(req, body);
        // The device gets the user key of the session that lets it in
        const current = tokenOf(request);
        const userKey = current ? userKeyOfSession(db, session.deviceId, current) : null;
        return { code: pairings.start({ userId: session.userId, deviceId: session.deviceId, name: body.name, userKey }), validSeconds: PAIRING_SECONDS };
    });

    // The code stands for the confirmation in the web client, like a passkey: it works from any network
    handle(app, ctx, routes.pair, ({ body, db, request }) => {
        const guess = beginTry(request, `${limitKey(request.ip)}|pairing`, false);
        try {
            const pairing = pairings.take(body.code);
            if (pairing && "used" in pairing) {
                noteFailure(request, "Kopplungscode", getUserRow(db, pairing.userId), "schon verwendet");
                throw new AppError("unauthorized", "pairing_used", "Dieser Code wurde schon verwendet. Warst du das nicht, melde im Web-Client das neue Gerät unter „Meine Geräte“ ab. Erzeuge dort einen neuen Code.");
            }
            try {
                if (!pairing || !deviceActive(db, pairing.deviceId)) {
                    guess.fail();
                    noteFailure(request, "Kopplungscode");
                    throw new AppError("unauthorized", "pairing_expired", "Der Code ist abgelaufen oder stimmt nicht. Erzeuge im Web-Client einen neuen.");
                }
                const user = requireUser(db, pairing.userId);
                const actor = { userId: user.id, userName: user.name, deviceId: pairing.deviceId };
                const { value, changes } = runChange(db, actor, (c) => userCases.createDevice(c, user.id, pairing.name, pairing.userKey));
                announce(events, null, changes);
                guess.succeed();
                return { user: meOf(user.id, user.name, value.deviceId), token: value.token };
            } finally {
                pairing?.userKey?.fill(0);
            }
        } finally {
            guess.release();
        }
    });

    handle(app, ctx, routes.revokeDevice, ({ change, params }) => {
        change((c) => userCases.revokeDevice(c, params.id));
        return { ok: true as const };
    });
}
