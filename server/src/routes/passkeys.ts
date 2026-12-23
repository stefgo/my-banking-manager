// The own passkeys in the profile. Signing in with one lives with the other
// ways in, in routes/system.ts.

import type { FastifyInstance } from "fastify";
import { routes } from "@mbm/shared";
import { prfBytes } from "../crypto/webauthn.js";
import { conflict } from "../errors.js";
import { handle, tokenOf, type AppContext } from "../http/route.js";
import { expectedFor, rpIdOf } from "../http/network.js";
import { insertPasskey, listPasskeys, requireOwnPasskey } from "../services/passkeys.js";
import { sealForPasskey, userKeyOfSession } from "../services/userkey.js";
import { logActivity, requireUser } from "../services/users.js";
import * as passkeyCases from "../usecases/passkeys.js";

const TIMEOUT_MS = 2 * 60_000;

export function registerPasskeyRoutes(app: FastifyInstance, ctx: AppContext): void {
    const { vault, events, config, webauthn, reauth } = ctx;

    handle(app, ctx, routes.listPasskeys, ({ db, session }) => listPasskeys(db, session.userId));

    // A passkey opens the database like a password: adding one takes the same as changing it
    handle(app, ctx, routes.passkeyRegisterOptions, async (req) => {
        const { body, session, request } = req;
        await reauth.password(req, body.password);
        reauth.code(req, body.code);
        const prfSalt = await vault.ensurePrfSalt();
        const user = requireUser(vault.database, session.userId);
        return {
            challenge: webauthn.challenge("register", session.deviceId),
            proveChallenge: webauthn.challenge("prove", session.deviceId),
            rp: { id: rpIdOf(request, config), name: "My Banking Manager" },
            user: { id: vault.userHandle(user.id), name: user.name, displayName: user.name },
            prfSalt,
            excludeCredentials: vault.passkeyIds(user.id),
            timeout: TIMEOUT_MS,
        };
    });

    // The registration gives the public key; the sign-in right after it proves the passkey and brings
    // its PRF output, which wraps the data key and the user key
    handle(app, ctx, routes.addPasskey, async ({ body, session, actor, request }) => {
        const expected = expectedFor(request, config);
        const { credentialId, publicKey } = await webauthn.registration(body.registration, session.deviceId, expected);
        if (vault.passkey(credentialId)) throw conflict("Diesen Passkey gibt es schon.", "passkey_exists");
        const info = { credentialId, userId: session.userId, publicKey, rpId: expected.rpId };
        await webauthn.assertion(body.assertion, info, "prove", session.deviceId, expected);
        const prf = prfBytes(body.prf);
        const token = tokenOf(request);
        const userKey = token ? userKeyOfSession(vault.database, session.deviceId, token) : null;
        try {
            const passkey = await vault.addPasskey(info, prf, (db) => {
                const added = insertPasskey(db, { userId: session.userId, credentialId, name: body.name, sealedUserKey: userKey ? sealForPasskey(userKey, prf, credentialId) : null });
                logActivity(db, actor, "passkey_added", body.name);
                return added;
            });
            events.changed("activity");
            events.changedForUser(session.userId, session.deviceId, "passkeys");
            return passkey;
        } finally {
            userKey?.fill(0);
            prf.fill(0);
        }
    });

    handle(app, ctx, routes.renamePasskey, ({ change, session, params, body }) => change((c) => passkeyCases.renamePasskey(c, session.userId, params.id, body.name)));

    // Taking access away needs no confirmation, like signing out a device
    handle(app, ctx, routes.deletePasskey, async ({ db, session, actor, params }) => {
        const row = requireOwnPasskey(db, session.userId, params.id);
        await vault.removePasskeys([row.credential_id], (open) => {
            open.prepare("DELETE FROM passkeys WHERE id = ?").run(row.id);
            logActivity(open, actor, "passkey_removed", row.name);
        });
        events.changed("activity");
        events.changedForUser(session.userId, session.deviceId, "passkeys");
        return { ok: true as const };
    });
}
