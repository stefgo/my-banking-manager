// The passkeys of a user as the user sees them (plans/passkeys-prf.md). What opens the database lies
// in the key store; a passkey without a row opens nothing (the sign-in removes its slot).

import type { Passkey } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notFound } from "../errors.js";

interface PasskeyRow {
    id: number;
    user_id: number;
    credential_id: string;
    name: string;
    sealed_user_key: string | null;
    created_at: string;
    last_used_at: string | null;
}

const toPasskey = (r: PasskeyRow): Passkey => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at, userKey: r.sealed_user_key !== null });

export function listPasskeys(db: Db, userId: number): Passkey[] {
    return (db.prepare("SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at, id").all(userId) as PasskeyRow[]).map(toPasskey);
}

export function passkeyByCredential(db: Db, credentialId: string): PasskeyRow | undefined {
    return db.prepare("SELECT * FROM passkeys WHERE credential_id = ?").get(credentialId) as PasskeyRow | undefined;
}

/** An own passkey of the user; 404 for anyone else's. */
export function requireOwnPasskey(db: Db, userId: number, id: number): PasskeyRow {
    const row = db.prepare("SELECT * FROM passkeys WHERE id = ? AND user_id = ?").get(id, userId) as PasskeyRow | undefined;
    if (!row) throw notFound("Passkey");
    return row;
}

export function insertPasskey(db: Db, input: { userId: number; credentialId: string; name: string; sealedUserKey: string | null }): Passkey {
    const id = Number(
        db
            .prepare("INSERT INTO passkeys (user_id, credential_id, name, sealed_user_key, created_at) VALUES (?, ?, ?, ?, ?)")
            .run(input.userId, input.credentialId, input.name, input.sealedUserKey, new Date().toISOString()).lastInsertRowid,
    );
    return toPasskey(db.prepare("SELECT * FROM passkeys WHERE id = ?").get(id) as PasskeyRow);
}

export function passkeyToApi(db: Db, id: number): Passkey {
    return toPasskey(db.prepare("SELECT * FROM passkeys WHERE id = ?").get(id) as PasskeyRow);
}

export function markPasskeyUsed(db: Db, credentialId: string): void {
    db.prepare("UPDATE passkeys SET last_used_at = ? WHERE credential_id = ?").run(new Date().toISOString(), credentialId);
}

/** Credential ids of a user's passkeys, in the database. */
export function credentialIdsOfUser(db: Db, userId: number): string[] {
    return (db.prepare("SELECT credential_id FROM passkeys WHERE user_id = ?").all(userId) as { credential_id: string }[]).map((r) => r.credential_id);
}

export function deleteUserPasskeys(db: Db, userId: number): void {
    db.prepare("DELETE FROM passkeys WHERE user_id = ?").run(userId);
}
