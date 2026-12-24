import { ArrowLeftRight } from "lucide-react";
import { Amt, DateChip, Parts } from "./common";
import { Ic } from "./icons";

/** One order or one run of an order: date chip, payee, a line of details, amount. */
export function OrderRow({
    date,
    name,
    details,
    due,
    amount,
    ownPayee,
    selected = false,
    onClick,
}: {
    /** Day it runs; null for an order that has ended. */
    date: string | null;
    name: string;
    /** Parts of the line below the name; one that does not fit moves to a line of its own. */
    details: string[];
    /** How long until then, the last part. */
    due?: string | null;
    amount: number;
    /** The own account the order moves money to; leads the details behind the transfer symbol. */
    ownPayee?: string;
    selected?: boolean;
    onClick: () => void;
}) {
    return (
        <button type="button" className={`up ${selected ? "sel" : ""} ${date ? "" : "ended"}`} aria-pressed={selected || undefined} onClick={onClick}>
            <DateChip date={date} />
            <span className="up-main">
                <b>{name || "—"}</b>
                <small>
                    <Parts>
                        {ownPayee !== undefined && (
                            <span className="part">
                                <Ic icon={ArrowLeftRight} size={12} aria-label="Umbuchung auf" /> {ownPayee}
                            </span>
                        )}
                        {details.filter(Boolean).map((d, i) => (
                            <span key={i} className="part">{d}</span>
                        ))}
                        {due && <span className="part due">{due}</span>}
                    </Parts>
                </small>
            </span>
            {/* An order is a debit of its account */}
            <Amt cents={-amount} className="up-amt" />
        </button>
    );
}
