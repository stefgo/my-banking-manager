// The actions of the activity log and how clients name them. The server logs only these (`logActivity`),
// so each one has a name; entries of earlier versions may hold others, which clients show as they are.

export const ACTIVITY_LABELS = {
    setup: "Eingerichtet",
    unlock: "Entsperrt",
    lock: "Gesperrt",
    login: "Angemeldet",
    login_failed: "Anmeldung fehlgeschlagen",
    reauth_failed: "Bestätigung fehlgeschlagen",
    password_confirm_failed: "Passwortbestätigung fehlgeschlagen",
    logout: "Abgemeldet",
    totp_set_up: "Authenticator eingerichtet",
    totp_changed: "Authenticator gewechselt",
    totp_reset: "Authenticator zurückgesetzt",
    user_created: "Benutzer angelegt",
    user_renamed: "Benutzer umbenannt",
    user_deleted: "Benutzer entfernt",
    access_changed: "Rechte geändert",
    password_changed: "Passwort geändert",
    password_set: "Passwort gesetzt",
    password_recovered: "Passwort mit Wiederherstellungsschlüssel gesetzt",
    recovery_key_replaced: "Wiederherstellungsschlüssel ersetzt",
    session_locked: "Sitzung gesperrt",
    session_unlocked: "Sitzung entsperrt",
    device_created: "Geräte-Token erzeugt",
    device_revoked: "Gerät abgemeldet",
    passkey_added: "Passkey hinzugefügt",
    passkey_renamed: "Passkey umbenannt",
    passkey_removed: "Passkey entfernt",
    account_created: "Konto angelegt",
    account_deleted: "Konto gelöscht",
    account_closed: "Konto aufgelöst",
    account_reopened: "Konto wieder geöffnet",
    account_detached: "Konto vom Bankzugang gelöst",
    accounts_taken_over: "Konten übernommen",
    group_deleted: "Kontogruppe gelöscht",
    reconcile: "Saldo abgeglichen",
    bank_connection_created: "Bankzugang angelegt",
    bank_connection_renamed: "Bankzugang umbenannt",
    bank_connection_deleted: "Bankzugang gelöscht",
    bank_login_set: "Anmeldung beim Bankzugang hinterlegt",
    bank_login_deleted: "Anmeldung beim Bankzugang gelöscht",
    bank_login_fetch_all: "„Alle abrufen“ für Bankzugang geändert",
    counter_booking: "Gegenbuchung angelegt",
    counter_linked: "Umsätze verknüpft",
    counter_unlinked: "Verknüpfung gelöst",
    paid_released: "Zuordnung zur Zahlung gelöst",
    // Settlements by hand, before "Andere Quelle": older entries only
    settled: "Von Hand im Saldo ausgeglichen",
    settled_many: "Mehrere Umsätze im Saldo ausgeglichen",
    counter_links: "Vorhandene Umsätze verknüpft",
    funding_source: "Herkunft einer Zahlung festgelegt",
    funding_sources: "Herkunft mehrerer Zahlungen festgelegt",
    funding_repayment: "Rückzahlung zugeordnet",
    funding_refund: "Erstattung zugeordnet",
    funding_retry: "Zuordnung verworfen",
    funding_confirmed: "Zuordnungen bestätigt",
    funding_settings: "Einstellungen des Zuordners geändert",
    funding_reset: "Gelerntes des Zuordners zurückgesetzt",
    transaction_created: "Umsatz von Hand angelegt",
    transaction_changed: "Umsatz geändert",
    transaction_text_set: "Eigenen Text gesetzt",
    transaction_text_cleared: "Eigenen Text entfernt",
    category_assigned: "Kategorie zugewiesen",
    transaction_deleted: "Umsatz gelöscht",
    transaction_restored: "Umsatz wiederhergestellt",
    transaction_purged: "Umsatz endgültig gelöscht",
    category_deleted: "Kategorie gelöscht",
    rule_deleted: "Regel gelöscht",
    // Written by migration 0061: rules know accounts only, no groups and names
    rule_converted: "Regel auf Konten umgestellt",
    rules_applied: "Regeln angewendet",
    import: "CSV importiert",
    import_undone: "Import rückgängig",
    import_removed: "Import aus Liste entfernt",
    import_format_deleted: "Importformat gelöscht",
    bank_consent_given: "Freigabe bei der Bank erteilt",
    sync: "Abgerufen",
    sync_failed: "Abruf fehlgeschlagen",
    transfer_submitted: "An die Bank gesendet",
    transfer_executed: "Von der Bank angenommen",
    transfer_rejected: "Von der Bank abgelehnt",
    transfer_failed: "Nicht gesendet",
    transfer_cancelled: "Abgebrochen",
    transfer_unknown: "Ausgang unbekannt",
    transfer_removed: "Aus dem Verlauf gelöscht",
    payee_deleted: "Empfänger gelöscht",
    activity_retention: "Aufbewahrung des Protokolls geändert",
    backup_created: "Sicherung erstellt",
} as const satisfies Record<string, string>;

export type ActivityAction = keyof typeof ACTIVITY_LABELS;

/** What a client shows for an action of the log; an unknown one (older version) as it is. */
export const activityLabel = (action: string): string => (ACTIVITY_LABELS as Record<string, string>)[action] ?? action;

// ---------- Records an entry refers to ----------

/**
 * Kinds of records an entry of the log can name. A new kind is one more entry here and a describer in
 * the server; the table needs no change.
 */
export const ACTIVITY_REF_KINDS = ["transaction", "import"] as const;

/**
 * The fields of a booking whose changes the log keeps, with their names. Values are raw: cents,
 * `JJJJ-MM-TT`, names at the time; clients format them.
 * - `counter`: the account of the counter booking (`ActivityAccount`)
 * - `counterpartyEdit`, `remittanceEdit`: the user's own text; null: none, false: the bank's value on purpose
 * - `funding`: `<role>:<source or none>[:open]` (role payment, refund, repayment, entry)
 * - `purged`: the booking was deleted for good
 */
export const ACTIVITY_FIELDS = {
    bookingDate: "Buchungstag",
    valueDate: "Wertstellung",
    amount: "Betrag",
    status: "Status",
    counterparty: "Gegenseite",
    iban: "IBAN",
    remittance: "Verwendungszweck",
    counterpartyEdit: "Eigene Gegenseite",
    remittanceEdit: "Eigener Verwendungszweck",
    category: "Kategorie",
    counter: "Gegenbuchung",
    paid: "Bezahlt",
    funding: "Herkunft",
    deleted: "Gelöscht",
    purged: "Endgültig gelöscht",
} as const satisfies Record<string, string>;
export type ActivityField = keyof typeof ACTIVITY_FIELDS;

/** What a client shows for a field of a change; an unknown one (newer server) as it is. */
export const activityFieldLabel = (field: string): string => (ACTIVITY_FIELDS as Record<string, string>)[field] ?? field;
