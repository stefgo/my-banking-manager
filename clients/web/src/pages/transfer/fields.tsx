import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { cleanIban, groupIban, ibanLength, ibanProblem, isValidIban, routes, SEPA_NAME_MAX } from "@mbm/shared";
import { call } from "../../lib/api";
import { fieldProps } from "../../lib/fields";
import { useAccounts, useAction, useTransferPayees } from "../../lib/queries";
import { blzOfIban, ibanAsTyped } from "../../lib/transfer";
import type { PayeePick, TransferAccount } from "../../lib/transferForm";
import { Amt } from "../../components/common";
import { Field } from "../../components/form";
import { Ic, Tile } from "../../components/icons";
import { Picker } from "../../components/pickers";
import { Tip } from "../../components/Tip";

/**
 * The start of a new transfer or order on a split page: the accounts to send from, one below the
 * other and all as wide as the widest. A click starts with that account; below them, e.g. a button
 * to a transfer that still waits.
 */
export function StartAccounts({ label, accounts, onPick, children }: { label: string; accounts: TransferAccount[]; onPick: (a: TransferAccount) => void; children?: ReactNode }) {
    return (
        <section className="split-start" aria-label={label}>
            <div className="split-start-accounts">
                {accounts.map((a) => (
                    <button key={a.id} type="button" className="from-opt" onClick={() => onPick(a)}>
                        <FromAccountBody account={a} />
                    </button>
                ))}
            </div>
            {children}
        </section>
    );
}

/** Up to this many accounts the form shows them as tiles; with more, as a list to pick from. */
const FROM_TILES_MAX = 4;

/** A part of an order the bank does not let a change touch. */
export function Locked({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
    return (
        <div className="field">
            <span className="flabel">{label}</span>
            <div className={`tf-locked ${mono ? "mono" : ""}`}>{value}</div>
            <p className="hint">Die Bank erlaubt nicht, das zu ändern.</p>
        </div>
    );
}

/** The inside of an account tile: symbol, name and balance (or the bank access, without balance). */
export function FromAccountBody({ account }: { account: TransferAccount }) {
    const full = useAccounts().data?.find((x) => x.id === account.id);
    return (
        <>
            {full && <Tile icon={full.icon} color={full.color} size={14} />}
            <span>
                <b>{account.name}</b>
                <small>{full ? <Amt cents={full.balance} /> : account.connectionName}</small>
            </span>
        </>
    );
}

/** The account to send from: one is just shown, up to four are tiles, more a list to pick from. */
export function FromAccount({ accounts, value, error, onPick }: { accounts: TransferAccount[]; value: string; error?: string; onPick: (a: TransferAccount) => void }) {
    const all = useAccounts().data ?? [];
    const [open, setOpen] = useState(false);
    const body = (a: TransferAccount) => <FromAccountBody account={a} />;
    const current = accounts.find((a) => String(a.id) === value);
    let control: React.ReactNode;
    if (accounts.length === 1) {
        control = (
            <div className="from-opt from-one" id="tr-acc" aria-labelledby="tr-acc-label tr-acc" tabIndex={-1}>
                {body(accounts[0]!)}
            </div>
        );
    } else if (accounts.length > FROM_TILES_MAX) {
        const items = accounts.map((a) => {
            const full = all.find((x) => x.id === a.id);
            return { value: String(a.id), label: a.name, search: a.connectionName, icon: full ? <Tile icon={full.icon} color={full.color} size={12} className="ti-s" /> : undefined, hint: full ? <Amt cents={full.balance} /> : a.connectionName };
        });
        control = (
            <Picker
                open={open}
                onOpenChange={setOpen}
                items={items}
                value={value}
                placeholder="Konto suchen …"
                onPick={(v) => {
                    const a = accounts.find((x) => String(x.id) === v);
                    if (a) onPick(a);
                }}
                trigger={
                    <button type="button" className="from-opt from-pick" id="tr-acc" aria-labelledby="tr-acc-label tr-acc" aria-invalid={error ? true : undefined}>
                        {current ? body(current) : <span className="faint">Konto wählen</span>}
                        <Ic icon={ChevronDown} size={15} />
                    </button>
                }
            />
        );
    } else {
        control = (
            <div className="from" role="radiogroup" aria-labelledby="tr-acc-label" id="tr-acc">
                {accounts.map((a) => (
                    <button key={a.id} type="button" role="radio" aria-checked={String(a.id) === value} className="from-opt" onClick={() => onPick(a)}>
                        {body(a)}
                    </button>
                ))}
            </div>
        );
    }
    return (
        <div className="field">
            <span className="flabel" id="tr-acc-label">
                Von Konto
            </span>
            {control}
            {error && <p className="hint bad">{error}</p>}
        </div>
    );
}

/** The bank of a German IBAN, from the Bundesbank's directory on the server. */
export function BankName({ iban }: { iban: string }) {
    const blz = isValidIban(iban) ? blzOfIban(iban) : null;
    const q = useQuery({ queryKey: ["bank-of", blz], queryFn: () => call(routes.searchBanks, { query: { q: blz! } }), enabled: blz !== null, staleTime: Infinity });
    const hit = q.data?.find((b) => b.blz === blz);
    if (!blz) return <span className="faint">{isValidIban(iban) ? "Bank im Ausland" : "—"}</span>;
    return <span>{hit ? `${hit.name}${hit.place ? `, ${hit.place}` : ""}` : "unbekannt"}</span>;
}

export function IbanField({ value, error, onChange }: { value: string; error?: string; onChange: (v: string) => void }) {
    const clean = cleanIban(value);
    const problem = clean ? ibanProblem(clean) : null;
    const complete = clean !== "" && problem === null;
    // Says early what is wrong, but not while the IBAN is still being typed: a wrong country code
    // at once, length and check digits once the length of that country is reached
    const len = ibanLength(clean);
    const early = problem && clean.length >= 2 && (len === null || clean.length >= len) ? problem : undefined;
    const shown = error ?? early;
    // Paper form while typing; the caret stays behind the character it was behind
    const write = (el: HTMLInputElement, raw: string, pos: number) => {
        const typed = cleanIban(raw);
        if (len !== null && clean.length >= len && typed.length > (ibanLength(typed) ?? 34)) {
            // Like a field at its maximum length: a complete IBAN takes no more characters
            const back = Math.max(0, pos - (raw.length - value.length));
            requestAnimationFrame(() => el.setSelectionRange(back, back));
            return;
        }
        const next = ibanAsTyped(raw, pos);
        onChange(next.value);
        requestAnimationFrame(() => {
            if (document.activeElement === el) el.setSelectionRange(next.caret, next.caret);
        });
    };
    const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const el = e.currentTarget;
        const pos = el.selectionStart ?? 0;
        if (pos !== el.selectionEnd) return;
        // A space between groups is not deleted on its own but with the character beyond it
        if (e.key === "Backspace" && pos > 1 && el.value[pos - 1] === " ") {
            e.preventDefault();
            write(el, el.value.slice(0, pos - 2) + el.value.slice(pos), pos - 2);
        } else if (e.key === "Delete" && el.value[pos] === " ") {
            e.preventDefault();
            write(el, el.value.slice(0, pos) + el.value.slice(pos + 2), pos);
        }
    };
    return (
        <Field id="tr-iban" label="IBAN" error={shown} hint={complete ? <BankName iban={clean} /> : undefined}>
            <input
                className="inp mono tf-iban"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(e) => write(e.currentTarget, e.currentTarget.value, e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                onKeyDown={key}
                {...fieldProps("tr-iban", shown, complete)}
            />
        </Field>
    );
}

/**
 * The payee's name with suggestions: saved payees first, then counterparties of debits. A saved
 * payee leaves the list with ✕ or the Delete key.
 */
export function PayeeField({ name, error, onName, onPick }: { name: string; error?: string; onName: (v: string) => void; onPick: (p: PayeePick) => void }) {
    const data = useTransferPayees().data;
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const action = useAction();
    const items = useMemo(() => {
        const all: (PayeePick & { id?: number })[] = [...(data?.payees ?? []), ...(data?.suggestions ?? [])];
        const q = name.trim().toLowerCase();
        const compact = q.replace(/\s/g, "");
        return q ? all.filter((p) => p.name.toLowerCase().includes(q) || (compact.length >= 4 && p.iban.toLowerCase().includes(compact))).slice(0, 7) : [];
    }, [data, name]);
    const shown = open && items.length > 0;
    const take = (i: number) => {
        const p = items[i];
        if (!p) return;
        onPick(p);
        setOpen(false);
        setActive(-1);
    };
    const remove = (i: number) => {
        const p = items[i];
        if (p?.id === undefined) return;
        setActive(-1);
        void action.run(() => call(routes.deletePayee, { params: { id: p.id! } }), { topics: ["payees"], ok: `„${p.name}“ ist nicht mehr unter den Empfängern.` });
    };
    const left = SEPA_NAME_MAX - name.length;
    return (
        <Field id="tr-name" label="Empfänger" error={error} hint={left < 15 ? `Noch ${left} Zeichen` : undefined}>
            <div className="suggest-wrap">
                <input
                    className="inp"
                    placeholder="Name oder Firma"
                    autoComplete="off"
                    maxLength={SEPA_NAME_MAX}
                    value={name}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={shown}
                    aria-controls={shown ? "tr-name-list" : undefined}
                    aria-activedescendant={shown && active >= 0 ? `tr-name-${active}` : undefined}
                    onChange={(e) => {
                        onName(e.target.value);
                        setOpen(true);
                        setActive(-1);
                    }}
                    onBlur={() => setOpen(false)}
                    onKeyDown={(e) => {
                        if (!shown) return;
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                            e.preventDefault();
                            const n = items.length;
                            setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
                        } else if ((e.key === "Enter" || e.key === "Tab") && active >= 0) {
                            e.preventDefault();
                            take(active);
                        } else if (e.key === "Escape") {
                            e.preventDefault();
                            setOpen(false);
                        } else if (e.key === "Delete" && active >= 0 && items[active]?.id !== undefined) {
                            e.preventDefault();
                            remove(active);
                        }
                    }}
                    {...fieldProps("tr-name", error)}
                />
                {shown && (
                    <div className="suggest" role="listbox" id="tr-name-list" aria-label="Empfänger">
                        {items.map((p, i) => (
                            <div
                                key={p.iban}
                                id={`tr-name-${i}`}
                                role="option"
                                aria-selected={i === active}
                                className={`pop-item ${i === active ? "on" : ""}`}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    take(i);
                                }}
                            >
                                <span>{p.name}</span>
                                <small className="mono">{groupIban(p.iban)}</small>
                                {p.id !== undefined && (
                                    <Tip label="Aus den Empfängern entfernen" keys={["Entf"]}>
                                        <button
                                            type="button"
                                            tabIndex={-1}
                                            className="suggest-del"
                                            aria-label={`„${p.name}“ aus den Empfängern entfernen`}
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                            }}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                remove(i);
                                            }}
                                        >
                                            <Ic icon={X} size={13} />
                                        </button>
                                    </Tip>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </Field>
    );
}
