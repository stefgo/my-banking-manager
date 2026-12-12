import { ArrowLeftRight } from "lucide-react";
import { chipDate } from "../lib/orders";
import { Amt } from "./common";
import { Ic } from "./icons";

/** One order or one run of an order: date chip, payee, a line of details, amount. */
export function OrderRow({
    date,
    name,
    detail,
    amount,
    ownPayee,
    selected = false,
    onClick,
}: {
    /** Day it runs; null for an order that has ended. */
    date: string | null;
    name: string;
    detail: string;
    amount: number;
    /** The own account the order moves money to; leads the details behind the transfer symbol. */
    ownPayee?: string;
    selected?: boolean;
    onClick: () => void;
}) {
    const chip = date ? chipDate(date) : null;
    return (
        <button type="button" className={`up ${selected ? "sel" : ""} ${chip ? "" : "ended"}`} aria-pressed={selected || undefined} onClick={onClick}>
            <span className="datechip" aria-hidden={!chip || undefined}>
                {chip ? (
                    <>
                        <b>{chip[0]}</b>
                        <span>{chip[1]}</span>
                    </>
                ) : (
                    <span>Ende</span>
                )}
            </span>
            <span className="up-main">
                <b>{name || "—"}</b>
                <small>
                    {ownPayee !== undefined && <Ic icon={ArrowLeftRight} size={12} aria-label="Umbuchung auf" />}
                    <span>{[ownPayee, detail].filter(Boolean).join(" · ")}</span>
                </small>
            </span>
            {/* An order is a debit of its account */}
            <Amt cents={-amount} className="up-amt" />
        </button>
    );
}
