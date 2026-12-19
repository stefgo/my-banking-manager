// How settings are described: one list per owner (user, installation), each entry with its type and
// its fallback default. A new setting is one more entry; the database keeps key and value as JSON
// and needs no change. The lists stay apart because their owners do: user settings go with the
// user, those of the installation concern everybody.

import { z } from "zod";

export interface SettingDef<S extends z.ZodType = z.ZodType> {
    schema: S;
    default: z.infer<S>;
}

type Values<T extends Record<string, SettingDef>> = { [K in keyof T]: z.infer<T[K]["schema"]> };

/** Keys, defaults and the schema of all values of a list of settings. */
export function defineSettings<T extends Record<string, SettingDef>>(defs: T) {
    const keys = Object.keys(defs) as (keyof T & string)[];
    return {
        defs,
        keys,
        defaults: Object.fromEntries(keys.map((k) => [k, defs[k]!.default])) as Values<T>,
        schema: z.object(Object.fromEntries(keys.map((k) => [k, defs[k]!.schema])) as { [K in keyof T]: T[K]["schema"] }),
    };
}

// ---------- Settings of the installation ----------

/** How long the activity log keeps its entries, in months; null: for good. */
export const ACTIVITY_RETENTION_MONTHS = [3, 6, 12, 24, 60, 120] as const;
export const ActivityRetention = z.union([z.literal(3), z.literal(6), z.literal(12), z.literal(24), z.literal(60), z.literal(120), z.null()]);
export type ActivityRetention = z.infer<typeof ActivityRetention>;

export const INSTANCE_SETTINGS = defineSettings({
    activityRetention: { schema: ActivityRetention, default: null as ActivityRetention },
});

export type InstanceSettingKey = (typeof INSTANCE_SETTINGS.keys)[number];
export type InstanceSettings = typeof INSTANCE_SETTINGS.defaults;

/** "unbegrenzt", "6 Monate", "2 Jahre". */
export function retentionLabel(months: ActivityRetention): string {
    if (months === null) return "unbegrenzt";
    if (months < 12) return `${months} Monate`;
    return months === 12 ? "1 Jahr" : `${months / 12} Jahre`;
}
