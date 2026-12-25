// Profile: what concerns only me. Users: what concerns someone else. System: what concerns everybody.
// `description` is the line under the tab's name in the head of the tab.
export const SETTINGS_TABS = [
    { id: "accounts", label: "Konten", group: "data", description: "Bankzugänge, Anmeldungen und Offline-Konten" },
    { id: "rules", label: "Regeln", group: "data", description: "Ordnen neuen Umsätzen Kategorie, Text oder Gegenbuchung zu", admin: true },
    { id: "imports", label: "Importe", group: "data", description: "CSV-Dateien und ihre Formate" },
    { id: "links", label: "Verknüpfungen", group: "data", description: "Zwei Seiten einer Umbuchung zwischen deinen Konten", admin: true },
    { id: "deleted", label: "Gelöschte", group: "data", description: "Gelöschte Umsätze wiederherstellen oder endgültig löschen" },
    { id: "profile", label: "Profil", group: "me", description: "Anmeldung, Geräte und Darstellung" },
    { id: "users", label: "Benutzer", group: "admin", description: "Wer MBM nutzen darf", admin: true },
    { id: "system", label: "System", group: "admin", description: "Wiederherstellungsschlüssel und Sperren für alle", admin: true },
    { id: "activity", label: "Protokoll", group: "admin", description: "Wer wann was geändert hat; die letzten 200 Einträge" },
    { id: "versions", label: "Versionen", group: "admin", description: "Versionen von Server, Konnektoren und Client" },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];
type SettingsGroup = (typeof SETTINGS_TABS)[number]["group"];

/** What a member finds in the log: only what they did themselves. */
export const OWN_ACTIVITY = "Was du geändert hast; die letzten 200 Einträge";

/** The tabs in their groups, in the order of the list: data, me, administration; those with `admin` only for administrators. */
export const settingsGroups = (admin: boolean): { id: SettingsGroup; label: string; tabs: (typeof SETTINGS_TABS)[number][] }[] => (
    [
        ["data", "Daten"],
        ["me", "Ich"],
        ["admin", "Verwaltung"],
    ] as const
).map(([id, label]) => ({ id, label, tabs: SETTINGS_TABS.filter((t) => t.group === id && (admin || !("admin" in t))) }));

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
