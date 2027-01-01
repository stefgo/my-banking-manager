import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Folder, Send, X } from "lucide-react";
import { cleanIban, groupIban, ibanLength, ibanProblem, isValidIban, routes, SEPA_NAME_MAX, type Account, type AccountScope } from "@mbm/shared";
import { useIsAdmin } from "../../lib/rights";
import { call } from "../../lib/api";
import { fieldProps } from "../../lib/fields";
import { saveSetting, useAccounts, useAction, useGroups, useSettings, useTransferPayees } from "../../lib/queries";
import { cleanFilter } from "../../lib/search";
import { blzOfIban, ibanAsTyped } from "../../lib/transfer";
import { TO_ANYONE, type PayeePick, type TransferAccount } from "../../lib/transferForm";
import { accountPath, accountsInScope, accountTree, prunedTree, treeMembers } from "../../lib/tree";
import { Amt } from "../../components/common";
import { Field } from "../../components/form";
import { Ic, Tile } from "../../components/icons";
import { Removable } from "../../components/ListFilters";
import { Picker } from "../../components/pickers";
import { ScopePicker } from "../../components/ScopePicker";
import { Tip } from "../../components/Tip";

/**
 * The start of a new transfer on a split page: the accounts to send from, one below the other and
 * all as wide as the widest, above them a filter (kept in the user's profile) once there are several.
 * A click starts with that account; below them, e.g. a button to a transfer that still waits.
 */
export function StartAccounts({ label, accounts, onPick, children }: { label: string; accounts: TransferAccount[]; onPick: (a: TransferAccount) => void; children?: ReactNode }) {
    const all = useAccounts().data;
    const groups = useGroups().data;
    const saved = useSettings()?.transferFrom ?? "all";
    const ids = useMemo(() => new Set(accounts.map((a) => a.id)), [accounts]);
    // A saved choice with an account or group that no longer offers transfers filters nothing
    const scope = useMemo((): AccountScope => {
        if (!all || !groups) return "all";
        const offered = treeMembers(prunedTree(accountTree(groups, all), (a) => ids.has(a.id)));
        const known = { accounts: new Set(offered.accounts.map((a) => a.id)), groups: new Set(offered.groups.map((g) => g.id)), categories: new Set<number>() };
        return cleanFilter({ scope: saved }, known).scope ?? "all";
    }, [all, groups, saved, ids]);
    const chosen = scope === "all" ? null : new Set(accountsInScope(scope, groups ?? [], all ?? []).map((a) => a.id));
    const setScope = (v: AccountScope) => void saveSetting("transferFrom", v);
    return (
        <section className="split-start" aria-label={label}>
            {accounts.length > 1 && (
                <div className="split-start-filter" role="group" aria-label="Konten zum Überweisen filtern">
                    <Removable label="Filter der Konten zum Überweisen" onClear={scope !== "all" ? () => setScope("all") : undefined}>
                        <ScopePicker value={scope} onChange={setScope} among={ids} icon={<Ic icon={Folder} size={15} />} />
                    </Removable>
                </div>
            )}
            <div className="split-start-accounts">
                {accounts.filter((a) => !chosen || chosen.has(a.id)).map((a) => (
                    <button key={a.id} type="button" className="from-opt" onClick={() => onPick(a)}>
                        <FromAccountBody account={a} />
                        <span className="go" aria-hidden="true">
                            <Ic icon={Send} size={14} />
                        </span>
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
    const options = accounts.map((a): AccountOption => {
        const full = all.find((x) => x.id === a.id);
        return { value: String(a.id), name: a.name, search: a.connectionName, body: <FromAccountBody account={a} />, icon: full ? <Tile icon={full.icon} color={full.color} size={12} className="ti-s" /> : undefined, hint: full ? <Amt cents={full.balance} /> : a.connectionName };
    });
    return <AccountChoice id="tr-acc" label="Von Konto" options={options} value={value} error={error} fixedWhenOne onPick={(v) => onPick(accounts.find((a) => String(a.id) === v)!)} />;
}

/**
 * Where a new transfer goes: "Überweisung" to anyone (the default), or one of the own bank accounts
 * as a rebooking. Below a chosen account its IBAN.
 */
export function ToAccount({ options, value, error, onAnyone, onPick }: { options: Account[]; value: string; error?: string; onAnyone: () => void; onPick: (a: Account) => void }) {
    const groups = useGroups().data ?? [];
    const anyone: AccountOption = {
        value: TO_ANYONE,
        name: "Überweisung",
        search: "",
        top: true,
        body: (
            <>
                <span className="acc-ic tone k-neutral" aria-hidden="true">
                    <Ic icon={Send} size={14} />
                </span>
                <span>
                    <b>Überweisung</b>
                    <small>An einen Empfänger deiner Wahl</small>
                </span>
            </>
        ),
        icon: <Ic icon={Send} size={14} />,
        hint: "Empfänger und IBAN",
    };
    const accounts = options.map(
        (a): AccountOption => ({
            value: String(a.id),
            name: a.name,
            path: accountPath(a, groups),
            search: a.iban ?? "",
            body: (
                <>
                    <Tile icon={a.icon} color={a.color} size={14} />
                    <span>
                        <b>{a.name}</b>
                        <small>
                            <Amt cents={a.balance} />
                        </small>
                    </span>
                </>
            ),
            icon: <Tile icon={a.icon} color={a.color} size={12} className="ti-s" />,
            hint: <Amt cents={a.balance} />,
        }),
    );
    const current = options.find((a) => String(a.id) === value);
    const iban = current?.iban ? cleanIban(current.iban) : "";
    return (
        <AccountChoice
            id="tr-to"
            label="An Konto"
            options={[anyone, ...accounts]}
            value={value}
            error={error}
            hint={
                iban && (
                    <>
                        <span className="mono">{groupIban(iban)}</span> · <BankName iban={iban} />
                    </>
                )
            }
            onPick={(v) => {
                if (v === TO_ANYONE) onAnyone();
                else onPick(options.find((a) => String(a.id) === v)!);
            }}
        />
    );
}

/** `path`: what the list shows instead of the name, the account with all its groups. */
type AccountOption = { value: string; name: string; path?: string; search: string; body: ReactNode; icon: ReactNode; hint: ReactNode; top?: boolean };

/** Picking an account: up to four as tiles, more as a list to search; with `fixedWhenOne` a single one is just shown. */
function AccountChoice({
    id,
    label,
    options,
    value,
    error,
    hint,
    fixedWhenOne = false,
    onPick,
}: {
    id: string;
    label: string;
    options: AccountOption[];
    value: string;
    error?: string | undefined;
    hint?: ReactNode;
    fixedWhenOne?: boolean;
    onPick: (value: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const labelId = `${id}-label`;
    const current = options.find((o) => o.value === value);
    let control: React.ReactNode;
    if (fixedWhenOne && options.length === 1) {
        control = (
            <div className="from-opt from-one" id={id} aria-labelledby={`${labelId} ${id}`} tabIndex={-1}>
                {options[0]!.body}
            </div>
        );
    } else if (options.length > FROM_TILES_MAX) {
        control = (
            <Picker
                open={open}
                onOpenChange={setOpen}
                items={options.map((o) => ({ value: o.value, label: o.path ?? o.name, path: o.path !== undefined, search: o.search, icon: o.icon, hint: o.hint, top: o.top }))}
                value={value}
                placeholder="Konto suchen …"
                onPick={onPick}
                trigger={
                    <button type="button" className="from-opt from-pick" id={id} aria-labelledby={`${labelId} ${id}`} aria-invalid={error ? true : undefined}>
                        {current ? current.body : <span className="faint">Konto wählen</span>}
                        <Ic icon={ChevronDown} size={15} />
                    </button>
                }
            />
        );
    } else {
        control = (
            <div className="from" role="radiogroup" aria-labelledby={labelId} id={id} aria-invalid={error ? true : undefined}>
                {options.map((o) => (
                    <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="from-opt" onClick={() => onPick(o.value)}>
                        {o.body}
                    </button>
                ))}
            </div>
        );
    }
    return (
        <div className="field">
            <span className="flabel" id={labelId}>
                {label}
            </span>
            {control}
            {error ? <p className="hint bad">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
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
    const admin = useIsAdmin();
    const remove = (i: number) => {
        const p = items[i];
        // The list is shared by everybody
        if (p?.id === undefined || !admin) return;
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
                                {admin && p.id !== undefined && (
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
