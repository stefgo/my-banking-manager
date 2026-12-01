import { Info } from "lucide-react";
import { FORECAST_DAYS, type AccountScope } from "@mbm/shared";
import { useAccounts, useForecast, useGroups } from "../../lib/queries";
import { scopeName } from "../../lib/tree";
import { dateText, dayMonth, fmtSigned, roughly } from "../../lib/format";
import { ui } from "../../lib/ui";
import { Amt, Modal } from "../../components/common";
import { Ic } from "../../components/icons";
import { forecastFlags, growthLabel, lowestAmount, lowestLabel, SOURCE_LABELS } from "./forecast";

/** An estimate with its sign. */
const change = (cents: number): string => (cents > 0 ? "+" : "") + roughly(cents);

/** What the forecast of the balance is made of, so that it adds up. */
export function ForecastDialog({ scope }: { scope: AccountScope }) {
    const forecast = useForecast(scope).data;
    const accounts = useAccounts().data ?? [];
    const groups = useGroups().data ?? [];
    const close = () => ui.close();
    const last = forecast?.points.at(-1);
    if (!forecast || !last) return null;
    const { items, rest, weekly } = forecast;
    const flags = forecastFlags(forecast);
    const growth = growthLabel(forecast);
    const name = (id: number) => accounts.find((a) => a.id === id)?.name ?? "";
    const several = new Set(items.map((i) => i.accountId)).size > 1;
    return (
        <Modal title="So entsteht die Prognose" onClose={close}>
            <p className="muted">
                {scopeName(scope, groups, accounts)}, die nächsten {FORECAST_DAYS} Tage. {lowestLabel(forecast)} <span className="amt">{lowestAmount(forecast)}</span>
            </p>
            <dl className="fc-sum">
                <dt>Saldo heute</dt>
                <dd><Amt cents={forecast.start.balance} /></dd>
                <dt>Feste Zahlungen</dt>
                <dd className="amt">{fmtSigned(items.reduce((s, i) => s + i.amount, 0))}</dd>
                {!flags.withoutRest && (
                    <>
                        <dt>Alles andere</dt>
                        <dd className="amt">ca. {change(rest.total)}</dd>
                    </>
                )}
                <dt><b>Saldo am {dateText(last.date)}</b></dt>
                <dd className="amt"><b>ca. {roughly(last.balance)}</b></dd>
            </dl>

            <section className="fc-sec">
                <h3 className="label">Feste Zahlungen</h3>
                {items.length === 0 && <p className="muted">Keine bekannt oder erkannt.</p>}
                <ul className="fc-items">
                    {items.map((i, n) => (
                        <li key={n}>
                            <span className="fc-date">{dayMonth(i.date)}</span>
                            <span className="fc-name">
                                <b>{i.name || "—"}</b>
                                <small>{SOURCE_LABELS[i.source]}{several && ` · ${name(i.accountId)}`}</small>
                            </span>
                            <Amt cents={i.amount} signed />
                        </li>
                    ))}
                </ul>
            </section>

            {!flags.withoutRest && (
                <section className="fc-sec">
                    <h3 className="label">Alles andere, je Tag</h3>
                    <dl className="fc-sum">
                        <dt>Mittel der letzten 12 Monate{rest.pastYear === null && ", soweit vorhanden"}</dt>
                        <dd className="amt">ca. {change(rest.mean)}</dd>
                        {rest.pastYear !== null && (
                            <>
                                <dt>Vorjahr, gleiche 30 Tage{growth && `, mit ${growth} Jahressteigerung`}</dt>
                                <dd className="amt">ca. {change(rest.pastYear)}</dd>
                                <dt><b>Je zur Hälfte</b></dt>
                                <dd className="amt"><b>ca. {change(rest.perDay)}</b></dd>
                            </>
                        )}
                    </dl>
                    {rest.missing.length > 0 && <p className="muted">Ohne {rest.missing.map(name).join(", ")}: weniger als 13 Wochen Umsätze.</p>}
                </section>
            )}

            <section className="fc-sec">
                <h3 className="label">Fehlertoleranz</h3>
                {flags.tolerance && weekly !== null && last.high !== null ? (
                    <p className="muted">
                        Alles andere schwankt um etwa <span className="amt">{roughly(weekly)}</span> je Woche. Daraus folgen <span className="amt">±{roughly(last.high - last.balance)}</span> nach {FORECAST_DAYS} Tagen.
                    </p>
                ) : (
                    <p className="muted">Dafür braucht MBM mindestens 13 Wochen Umsätze.</p>
                )}
            </section>

            <div className={`note ${flags.stale ? "warn" : ""}`}>
                <Ic icon={Info} size={16} />
                <span>
                    {flags.stale && <>Der letzte Abruf war am {dateText(flags.stale)}. Was seitdem geschah, ist geschätzt. </>}
                    Die Prognose ist eine Schätzung aus deinen Umsätzen. Was sich ändert, kennt sie noch nicht.
                </span>
            </div>
        </Modal>
    );
}
