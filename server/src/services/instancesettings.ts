// Settings of the installation, for everybody (shared/src/settings.ts): key and value as JSON, like
// the settings of a user. A missing or unreadable value is the default.

import { INSTANCE_SETTINGS, type InstanceSettingKey, type InstanceSettings } from "@mbm/shared";
import { nowIso, type Db } from "../db/database.js";
import { badRequest } from "../errors.js";

export function getInstanceSetting<K extends InstanceSettingKey>(db: Db, key: K): InstanceSettings[K] {
    const row = db.prepare("SELECT value FROM instance_settings WHERE key = ?").get(key) as { value: string } | undefined;
    if (!row) return INSTANCE_SETTINGS.defaults[key];
    const parsed = INSTANCE_SETTINGS.defs[key].schema.safeParse(JSON.parse(row.value));
    return parsed.success ? (parsed.data as InstanceSettings[K]) : INSTANCE_SETTINGS.defaults[key];
}

export function setInstanceSetting<K extends InstanceSettingKey>(db: Db, key: K, value: InstanceSettings[K]): void {
    const parsed = INSTANCE_SETTINGS.defs[key].schema.safeParse(value);
    if (!parsed.success) throw badRequest(`Ungültiger Wert für „${key}“.`);
    db.prepare(
        `INSERT INTO instance_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).run(key, JSON.stringify(parsed.data), nowIso());
}
