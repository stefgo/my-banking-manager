// Profile: what concerns only me. Users: what concerns someone else. System: what concerns everybody.
export const SETTINGS_TABS = [
    { id: "accounts", label: "Konten", group: "data" },
    { id: "rules", label: "Regeln", group: "data" },
    { id: "imports", label: "Importe", group: "data" },
    { id: "links", label: "Verknüpfungen", group: "data" },
    { id: "deleted", label: "Gelöschte", group: "data" },
    { id: "profile", label: "Profil", group: "me" },
    { id: "users", label: "Benutzer", group: "admin" },
    { id: "system", label: "System", group: "admin" },
    { id: "activity", label: "Protokoll", group: "admin" },
    { id: "versions", label: "Versionen", group: "admin" },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];
type SettingsGroup = (typeof SETTINGS_TABS)[number]["group"];

/** The tabs in their groups, in the order of the list: data, me, administration. */
export const SETTINGS_GROUPS: { id: SettingsGroup; label: string; tabs: (typeof SETTINGS_TABS)[number][] }[] = (
    [
        ["data", "Daten"],
        ["me", "Ich"],
        ["admin", "Verwaltung"],
    ] as const
).map(([id, label]) => ({ id, label, tabs: SETTINGS_TABS.filter((t) => t.group === id) }));

/** Tabs of earlier versions, so that saved links keep working. */
const MOVED_TABS = new Map<unknown, SettingsTab>([
    ["security", "system"],
    ["devices", "profile"],
]);

/** The tab a link asks for; undefined when there is no such tab. */
export function settingsTabFrom(raw: unknown): SettingsTab | undefined {
    const id = MOVED_TABS.get(raw) ?? raw;
    return SETTINGS_TABS.find((t) => t.id === id)?.id;
}
