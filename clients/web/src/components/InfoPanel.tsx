import { Copy, NotebookPen, NotebookText } from "lucide-react";
import { todayIso, type InfoDate } from "@mbm/shared";
import { copyText } from "../lib/clipboard";
import { dateText } from "../lib/format";
import { dateValue, hasInfo, type AnyInfo } from "../lib/info";
import { Amt } from "./common";
import { Ic } from "./icons";
import { Tip } from "./Tip";

/** "Infos" in the header of the transaction list: shows and hides the panel below. */
export function InfoToggle({ info, open, onToggle }: { info: AnyInfo; open: boolean; onToggle: () => void }) {
    const n = info.attributes.length + (info.dates?.length ?? 0);
    const note = info.notes.trim() !== "";
    return (
        <button className="btn btn-sm" aria-pressed={open} onClick={onToggle}>
            <Ic icon={NotebookText} size={14} />
            Infos
            {n > 0 && <span className="muted">{n}</span>}
            {note && (
                <>
                    <span className="info-dot" title="Mit Notiz" />
                    <span className="sr-only">, mit Notiz</span>
                </>
            )}
        </button>
    );
}

/**
 * The label/value pairs, the dates and the note of an account, a group or a category; `balance` is
 * the current balance of the account or group, which dates with `balance` show. Without `onEdit` only to read.
 */
export function InfoPanel({ info, balance = null, onEdit }: { info: AnyInfo; balance?: number | null; onEdit?: () => void }) {
    if (!hasInfo(info)) {
        return (
            <div className="info-panel info-empty">
                <p className="muted small">Noch keine Infos, etwa Kundennummer, Ansprechpartner{info.dates ? ", Termine" : ""} oder eine Notiz.</p>
                {onEdit && (
                    <button className="btn btn-sm" onClick={onEdit}>
                        <Ic icon={NotebookPen} size={14} />
                        Infos hinzufügen
                    </button>
                )}
            </div>
        );
    }
    const notes = info.notes.trim();
    const dates = info.dates ?? [];
    const main = info.attributes.length > 0 || dates.length > 0;
    return (
        <div className="info-panel">
            <div className={`info-cols ${main && notes ? "two" : ""}`}>
                {main && (
                    <div className="info-main">
                        {info.attributes.length > 0 && (
                            <dl className="d-list info-list">
                                {info.attributes.map((a) => (
                                    <div key={a.key}>
                                        <dt>{a.key}</dt>
                                        <dd>
                                            <span className="info-val">{a.value || <span className="faint">–</span>}</span>
                                            {a.value && (
                                                <Tip label="Kopieren">
                                                    <button className="copy" aria-label={`${a.key} kopieren`} onClick={() => copyText(a.value)}>
                                                        <Ic icon={Copy} size={14} />
                                                    </button>
                                                </Tip>
                                            )}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                        {dates.length > 0 && <InfoDates dates={dates} balance={balance} />}
                    </div>
                )}
                {notes && (
                    <div className="info-note">
                        <span className="label">Notiz</span>
                        <p>{notes}</p>
                    </div>
                )}
            </div>
            {onEdit && (
                <div>
                    <button className="btn btn-sm" onClick={onEdit}>
                        <Ic icon={NotebookPen} size={14} />
                        Bearbeiten
                    </button>
                </div>
            )}
        </div>
    );
}

/** The dates, past ones dimmed. */
function InfoDates({ dates, balance }: { dates: InfoDate[]; balance: number | null }) {
    const today = todayIso();
    return (
        <div className="info-dates">
            <span className="label">Termine</span>
            <ul>
                {dates.map((d, i) => (
                    <li key={i} className={d.date < today ? "past" : undefined}>
                        <span className="info-dday">{dateText(d.date)}</span>
                        <span className="info-dkey">{d.key}</span>
                        {/* The amount or the current balance, signed like amounts elsewhere */}
                        {dateValue(d, balance) !== null && <Amt cents={dateValue(d, balance)!} signed />}
                    </li>
                ))}
            </ul>
        </div>
    );
}
