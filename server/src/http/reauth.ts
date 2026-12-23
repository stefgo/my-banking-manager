// Confirmation of sensitive steps by the signed-in user: the current TOTP code, the password, or one
// of the own passkeys in place of either or both.
// Wrong codes and passwords of a session count together, also wrong passwords when unlocking
// it; the fifth signs the session out. The counters live in memory only. A session has one check at a
// time, so requests sent together get no more guesses than those sent one after another.

import type { FastifyReply, FastifyRequest } from "fastify";
import type { PasskeyAssertion } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { verifyTotp, type FieldCipher } from "../crypto/secrets.js";
import { deviceActive, logActivity, requireUser, revokeDevice, setTotpLastStep, type Actor } from "../services/users.js";
import type { Config } from "../config.js";
import type { WebAuthn } from "../crypto/webauthn.js";
import { passkeyByCredential } from "../services/passkeys.js";
import type { Vault } from "../vault.js";
import type { EventHub } from "./events.js";
import { expectedFor } from "./network.js";
import { AppError } from "../errors.js";

/** Wrong codes or passwords of a session; the fifth signs it out. */
export const MAX_SESSION_FAILURES = 5;

/** The signed-in session a confirmation belongs to. */
export interface ReauthRequest {
    db: Db;
    fields: FieldCipher;
    session: { userId: number; userName: string; deviceId: number };
    actor: Actor;
    request: FastifyRequest;
    reply: FastifyReply;
}

type Proof<T> = T | { passkey: PasskeyAssertion };

export class Reauth {
    private readonly failures = new Map<number, number>();
    /** Sessions with a check under way. */
    private readonly checking = new Set<number>();

    constructor(
        private readonly vault: Vault,
        private readonly events: EventHub,
        private readonly clearSession: (reply: FastifyReply) => void,
        private readonly passkeys: { webauthn: WebAuthn; config: Pick<Config, "passkeyRpId" | "allowedOrigins"> },
    ) {}

    /**
     * Counts a wrong code or password of a session. The fifth signs the session out and throws
     * 401 `signed_out`; before that it returns and the caller throws its own error.
     */
    countFailure(db: Db, session: { userId: number; userName: string; deviceId: number }, reply: FastifyReply): void {
        const count = (this.failures.get(session.deviceId) ?? 0) + 1;
        if (count < MAX_SESSION_FAILURES) {
            this.failures.set(session.deviceId, count);
            return;
        }
        this.failures.delete(session.deviceId);
        revokeDevice(db, session.deviceId);
        logActivity(db, { userId: session.userId, userName: session.userName, deviceId: session.deviceId }, "logout", null, "nach fünf Fehlversuchen");
        this.clearSession(reply);
        this.events.signOutDevice(session.deviceId);
        this.events.changed("devices", "activity");
        throw new AppError("unauthorized", "signed_out", "Zu viele Fehlversuche. Bitte neu anmelden.");
    }

    /**
     * Runs the one check a session may have at a time; throws 429 for another one before any key is
     * derived. If the session was signed out meanwhile, throws 401 `signed_out`, whatever the result.
     */
    private async checked<T>(deviceId: number, check: () => Promise<T>): Promise<T> {
        if (this.checking.has(deviceId)) throw new AppError("too_many", "throttled", "Gerade läuft schon eine Prüfung. Bitte gleich noch einmal.");
        this.checking.add(deviceId);
        try {
            const result = await check();
            // The database may have been locked while the key was derived: then this throws 423
            if (!deviceActive(this.vault.database, deviceId)) throw new AppError("unauthorized", "signed_out", "Bitte melde dich an.");
            return result;
        } finally {
            this.checking.delete(deviceId);
        }
    }

    /** The session entered a right code or password: its count starts again. */
    succeeded(deviceId: number): void {
        this.failures.delete(deviceId);
    }

    /** Checks the signed-in user's password; throws 401 `wrong_password` (or `signed_out`). */
    async password(req: ReauthRequest, password: string, message = "Das Passwort stimmt nicht."): Promise<void> {
        if (await this.checked(req.session.deviceId, () => this.vault.checkPassword(req.session.userId, password))) {
            this.succeeded(req.session.deviceId);
            return;
        }
        const db = this.vault.database;
        logActivity(db, req.actor, "reauth_failed", "Passwort");
        this.events.changed("activity");
        this.countFailure(db, req.session, req.reply);
        throw new AppError("unauthorized", "wrong_password", message);
    }

    /** Checks the recovery key in place of a code; throws 401 `wrong_recovery_key` (or `signed_out`). */
    async recoveryKey(req: ReauthRequest, recoveryKey: string): Promise<void> {
        if (await this.checked(req.session.deviceId, () => this.vault.checkRecoveryKey(recoveryKey))) {
            this.succeeded(req.session.deviceId);
            return;
        }
        const db = this.vault.database;
        logActivity(db, req.actor, "reauth_failed", "Wiederherstellungsschlüssel");
        this.events.changed("activity");
        this.countFailure(db, req.session, req.reply);
        throw new AppError("unauthorized", "wrong_recovery_key", "Der Wiederherstellungsschlüssel stimmt nicht.");
    }

    /**
     * Checks the signed-in user's current TOTP code; a code works only once. A code used before
     * does not count as a failure: whoever just signed in waits for the next one.
     */
    code(req: ReauthRequest, code: string): void {
        const { db, session } = req;
        const user = requireUser(db, session.userId);
        if (!user.totp_secret) throw new AppError("conflict", "totp_missing", "Bitte zuerst die Authenticator-App einrichten: abmelden und neu anmelden.");
        const secret = req.fields.open(user.totp_secret);
        const step = verifyTotp(secret, code, user.totp_last_step);
        if (step !== null) {
            setTotpLastStep(db, user.id, step);
            this.succeeded(session.deviceId);
            return;
        }
        if (user.totp_last_step !== null && verifyTotp(secret, code, null) !== null) {
            throw new AppError("unauthorized", "code_used", "Dieser Code wurde schon verwendet. Bitte den nächsten Code abwarten.");
        }
        logActivity(db, req.actor, "reauth_failed", "Code");
        this.events.changed("activity");
        this.countFailure(db, session, req.reply);
        throw new AppError("unauthorized", "wrong_code", "Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.");
    }

    /**
     * Checks one of the signed-in user's passkeys (answer to passkeyChallenge); throws 401
     * `wrong_passkey` (or `signed_out`). An expired challenge does not count as a failure.
     */
    async passkey(req: ReauthRequest, assertion: PasskeyAssertion): Promise<void> {
        const slot = this.vault.passkey(assertion.id);
        try {
            if (!slot || slot.userId !== req.session.userId || !passkeyByCredential(req.db, assertion.id)) {
                throw new AppError("unauthorized", "wrong_passkey", "Der Passkey wurde nicht erkannt.");
            }
            const expected = expectedFor(req.request, this.passkeys.config);
            await this.checked(req.session.deviceId, () => this.passkeys.webauthn.assertion(assertion, slot, "confirm", req.session.deviceId, expected));
        } catch (err) {
            if (err instanceof AppError && err.code === "wrong_passkey") {
                const db = this.vault.database;
                logActivity(db, req.actor, "reauth_failed", "Passkey");
                this.events.changed("activity");
                this.countFailure(db, req.session, req.reply);
            }
            throw err;
        }
        this.succeeded(req.session.deviceId);
    }

    /** The code, or a passkey. */
    async codeOrPasskey(req: ReauthRequest, proof: Proof<{ code: string }>): Promise<void> {
        if ("passkey" in proof) return this.passkey(req, proof.passkey);
        this.code(req, proof.code);
    }

    /** The password, or a passkey. */
    async passwordOrPasskey(req: ReauthRequest, proof: Proof<{ password: string }>, message?: string): Promise<void> {
        if ("passkey" in proof) return this.passkey(req, proof.passkey);
        await this.password(req, proof.password, message);
    }

    /** Password and code (the password first: a wrong one must not use up the code), or a passkey. */
    async passwordCodeOrPasskey(req: ReauthRequest, proof: Proof<{ password: string; code: string }>): Promise<void> {
        if ("passkey" in proof) return this.passkey(req, proof.passkey);
        await this.password(req, proof.password);
        this.code(req, proof.code);
    }
}
