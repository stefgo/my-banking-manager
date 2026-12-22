// Use cases of sessions, devices and users that do not touch the key store. Those that do (new user,
// new password, removing a user) run inside the vault's callbacks and stay in routes/system.ts.

import { hashToken } from "../crypto/secrets.js";
import type { Change } from "../services/change.js";
import { deleteUserPasskeys } from "../services/passkeys.js";
import { attachUserKey } from "../services/userkey.js";
import { createDevice as insertDevice, requireUser, revokeDevice as revoke, revokeUserDevices, setTotp } from "../services/users.js";

/** Ends this session; the caller clears its cookie. */
export function logout(c: Change, deviceId: number, token: string | null): void {
    if (token) c.db.prepare("UPDATE devices SET revoked_at = ? WHERE token_hash = ?").run(new Date().toISOString(), hashToken(token));
    c.log("logout");
    c.signOutDevice(deviceId);
    c.touch("devices");
}

/** Another user loses the second factor and all sessions; they set up a new one at sign-in. */
export function resetTotp(c: Change, userId: number): void {
    const user = requireUser(c.db, userId);
    setTotp(c.db, user.id, null, null);
    for (const id of revokeUserDevices(c.db, user.id)) c.signOutDevice(id);
    // A passkey replaces password and code: whoever lost the second factor may have lost it with it.
    // Its slots in the keystore went before this change (Vault.removeUserPasskeys)
    deleteUserPasskeys(c.db, user.id);
    c.log("totp_reset", user.name);
    c.touch("users", "devices", "passkeys");
}

/** A paired device of the user; it gets the user key of the session that started the pairing, if any. */
export function createDevice(c: Change, userId: number, name: string, userKey: Buffer | null): { deviceId: number; token: string } {
    // The password was not entered for this token: its first transfer asks for it
    const { device, token } = insertDevice(c.db, userId, name, "device", false);
    if (userKey) attachUserKey(c.db, device.id, token, userKey);
    c.log("device_created", name);
    c.touch("devices");
    return { deviceId: device.id, token };
}

export function revokeDevice(c: Change, deviceId: number): void {
    const name = (c.db.prepare("SELECT name FROM devices WHERE id = ?").get(deviceId) as { name: string } | undefined)?.name ?? null;
    revoke(c.db, deviceId);
    c.log("device_revoked", name);
    c.signOutDevice(deviceId);
    c.touch("devices");
}
