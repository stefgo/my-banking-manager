// Use cases of sessions, devices and users that do not touch the key store. Those that do (new user,
// new password, removing a user) run inside the vault's callbacks and stay in routes/system.ts.

import { hashToken } from "../crypto/secrets.js";
import type { AccessLevel, Role } from "@mbm/shared";
import { noPermission, rightsOf, setRights } from "../services/access.js";
import { requireAccount } from "../services/accounts.js";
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
    const row = c.db.prepare("SELECT name, user_id FROM devices WHERE id = ?").get(deviceId) as { name: string; user_id: number } | undefined;
    if (row && !c.viewer.all && row.user_id !== c.actor.userId) throw noPermission("Geräte anderer meldet nur ein Verwalter ab.");
    const name = row?.name ?? null;
    revoke(c.db, deviceId);
    c.log("device_revoked", name);
    c.signOutDevice(deviceId);
    c.touch("devices");
}

const ROLE_NAMES: Record<Role, string> = { admin: "Verwalter", member: "Mitglied" };
const LEVEL_NAMES: Record<AccessLevel, string> = { read: "Ansehen", edit: "Bearbeiten", manage: "Verwalten" };

/** Role and levels of a user as the administrator set them. The caller makes sure no transfer of theirs runs on what goes. */
export function setUserAccess(c: Change, userId: number, role: Role, accounts: readonly { accountId: number; level: AccessLevel }[]): void {
    const user = requireUser(c.db, userId);
    if (!setRights(c.db, userId, { role, levels: new Map(accounts.map((a) => [a.accountId, a.level])) }, c.actor.userId)) return;
    c.log("access_changed", user.name, role === "admin" ? ROLE_NAMES.admin : `${ROLE_NAMES.member}, ${accounts.length} ${accounts.length === 1 ? "Konto" : "Konten"}`);
    c.accessChanged(userId);
    c.touch("users");
}

/** Who may do what with an account; administrators have every right already and are passed over. */
export function setAccountAccess(c: Change, accountId: number, users: readonly { userId: number; level: AccessLevel }[]): void {
    const account = requireAccount(c.db, accountId);
    const wanted = new Map(users.map((u) => [u.userId, u.level]));
    for (const id of wanted.keys()) requireUser(c.db, id);
    for (const { id, name } of c.db.prepare("SELECT id, name FROM users WHERE role = 'member' ORDER BY id").all() as { id: number; name: string }[]) {
        const { role, levels } = rightsOf(c.db, id);
        const next = new Map(levels);
        const level = wanted.get(id);
        if (level) next.set(accountId, level);
        else next.delete(accountId);
        if (!setRights(c.db, id, { role, levels: next }, c.actor.userId)) continue;
        c.log("access_changed", name, `${account.name}: ${level ? LEVEL_NAMES[level] : "kein Zugriff"}`);
        c.accessChanged(id);
    }
    c.touch("users");
}
