// Use cases of passkeys that do not touch the key store. Adding and removing one write the key store
// first and stay in routes/passkeys.ts (plans/passkeys-prf.md).

import type { Passkey } from "@mbm/shared";
import type { Change } from "../services/change.js";
import { passkeyToApi, requireOwnPasskey } from "../services/passkeys.js";

export function renamePasskey(c: Change, userId: number, id: number, name: string): Passkey {
    const row = requireOwnPasskey(c.db, userId, id);
    c.db.prepare("UPDATE passkeys SET name = ? WHERE id = ?").run(name, row.id);
    c.log("passkey_renamed", name, row.name === name ? null : `vorher „${row.name}“`);
    c.touchOwn("passkeys");
    return passkeyToApi(c.db, row.id);
}
