import { ArrowLeftRight, CreditCard, Landmark, type LucideIcon } from "lucide-react";
import type { PaypalTemplate, PaypalTemplateKey } from "@mbm/shared";
import { useAccounts, usePaypalTemplates } from "../lib/queries";
import { openRuleForm, openRules } from "../lib/rules";
import { ui } from "../lib/ui";
import { plural } from "../lib/format";
import { Hint, Modal } from "../components/common";
import { Ic } from "../components/icons";

/** What each draft does, and what the form asks for first. */
const TEXTS: Record<PaypalTemplateKey, { icon: LucideIcon; title: string; text: (name: string) => string; note: (name: string) => string }> = {
    debits: {
        icon: Landmark,
        title: "Lastschriften vom Girokonto",
        text: (name) => `Jede Lastschrift von PayPal im Girokonto bekommt ihre Gegenbuchung in „${name}“. Welche Lastschriften zu diesem PayPal-Konto gehören, sagt das Mandat.`,
        note: (name) => `Wähle nach „mandat:“ das Mandat von „${name}“. Die Vorschläge nennen Gegenseite, Konto, Anzahl und Zeitraum.`,
    },
    card: {
        icon: CreditCard,
        title: "Zahlungen über die Kreditkarte",
        text: (name) => `Jede Belastung und Gutschrift von PayPal auf der Kreditkarte bekommt ihre Gegenbuchung in „${name}“.`,
        note: (name) => `Wähle unter „Gilt für“ die Kreditkarte, mit der „${name}“ bezahlt.`,
    },
    payouts: {
        icon: ArrowLeftRight,
        title: "Auszahlungen aufs Bankkonto",
        text: (name) => `Jede Auszahlung aus „${name}“ wird mit ihrer Gutschrift auf einem anderen Konto verknüpft, die 0 bis 8 Tage später kommt.`,
        note: (name) => `Die Regel verknüpft Auszahlungen aus „${name}“ mit der Gutschrift bei der Bank. Die Probe zeigt, was sie findet.`,
    },
};

/**
 * Rule drafts for a PayPal account. PayPal reports the payment, not the debit from current account
 * or card that paid for it; these rules book it from the bank's bookings. Each draft opens the rule
 * form; saved, it is a rule like any other.
 */
export function PaypalRulesDialog({ accountId }: { accountId: number }) {
    const account = (useAccounts().data ?? []).find((a) => a.id === accountId);
    const { data, error } = usePaypalTemplates(accountId);
    if (!account) return null;
    const open = (d: PaypalTemplate) => {
        ui.close();
        openRuleForm({
            kind: "draft",
            draft: { name: d.name, query: d.query, categoryId: d.categoryId, extracts: d.extracts, edits: [], accountIds: d.accountIds, link: d.link, create: d.create, placeFirst: true, gap: d.gap, note: TEXTS[d.key].note(account.name) },
        });
    };
    const rules = data?.rules.length ?? 0;
    return (
        <Modal title={`Regeln für „${account.name}“`} onClose={() => ui.close()}>
            <div className="form-grid" style={{ maxWidth: "none", gap: 16 }}>
                <p className="muted">
                    PayPal meldet nur die Zahlung an den Händler, nicht die Abbuchung von Girokonto oder Kreditkarte. Diese Regeln buchen sie aus den Umsätzen deiner Bank als
                    Gegenbuchung in „{account.name}“. So zählt keine Ausgabe doppelt.
                </p>
                {error && <Hint tone="bad">Die Vorlagen ließen sich nicht laden.</Hint>}
                {data && (
                    <div className="kind-list">
                        {data.templates.map((d) => {
                            const t = TEXTS[d.key];
                            return (
                                <button key={d.key} type="button" className="bank-item" onClick={() => open(d)}>
                                    <span className="acc-ic"><Ic icon={t.icon} size={16} /></span>
                                    <span>
                                        <b>{t.title}</b>
                                        <small>{t.text(account.name)}</small>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
                {data && data.templates[0]?.categoryId === null && (
                    <Hint>Es gibt keine Kategorie, die nicht in Auswertungen zählt. Ohne sie zählen beide Seiten jeder Gegenbuchung in den Auswertungen; wähle im Formular eine passende Kategorie.</Hint>
                )}
                <p className="muted small">
                    Jede Vorlage öffnet das Regelformular, die Regel kommt vor ältere Regeln, die dieselben Umsätze treffen. Gespeichert wirkt sie auf neue Umsätze; für vorhandene
                    wähle „Speichern & ausführen“.
                    {rules > 0 && (
                        <>
                            {" "}
                            {plural(rules, "Regel legt", "Regeln legen")} schon Gegenbuchungen in „{account.name}“ an:{" "}
                            <button
                                type="button"
                                className="link"
                                onClick={() => {
                                    ui.close();
                                    openRules();
                                }}
                            >
                                Zu den Regeln
                            </button>
                        </>
                    )}
                </p>
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Schließen</button>
                </div>
            </div>
        </Modal>
    );
}
