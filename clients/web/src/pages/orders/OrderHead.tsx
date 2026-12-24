// The head of the orders page for the account, group or accounts picked in the tree, built like the head
// of "Umsätze": symbol, kind and name, the bank details of one account, on the right the number of
// orders and their last fetch, below the actions.

import type { ReactNode } from "react";
import { Folder } from "lucide-react";
import { groupCardNumber, groupIban, singleAccount, singleGroup, type AccountScope } from "@mbm/shared";
import { useConnections } from "../../lib/bank";
import { dateTime, plural } from "../../lib/format";
import { useAccounts, useGroups } from "../../lib/queries";
import { scopeName } from "../../lib/tree";
import { Parts } from "../../components/common";
import { ContextHead } from "../../components/ContextHead";
import { Ic, Sym } from "../../components/icons";

export function OrderHead({ scope, accountCount, orderCount, oldestFetch, neverFetched, children }: {
    scope: AccountScope;
    /** Accounts of the pick that offer orders. */
    accountCount: number;
    orderCount: number;
    /** The oldest last fetch among them, so the stamp never claims more than is true. */
    oldestFetch: string | null;
    /** Accounts of the pick never fetched. */
    neverFetched: number;
    /** The actions. */
    children: ReactNode;
}) {
    const groups = useGroups().data ?? [];
    const accounts = useAccounts().data ?? [];
    const connections = useConnections().data;
    const account = accounts.find((a) => a.id === singleAccount(scope));
    const group = groups.find((g) => g.id === singleGroup(scope));
    const node = account ?? group;
    const connection = account?.connectionId != null ? connections?.find((c) => c.id === account.connectionId) : undefined;

    return (
        <section className="hero ctx">
            <ContextHead
                icon={
                    node ? (
                        <span className={`ctx-ic tone k-${node.color}`} aria-hidden="true">
                            <Sym name={node.icon} size={18} />
                        </span>
                    ) : (
                        <span className="ctx-ic" aria-hidden="true">
                            <Ic icon={Folder} size={18} />
                        </span>
                    )
                }
                kind={account ? "Konto" : undefined}
                name={scopeName(scope, groups, accounts)}
                lines={
                    <Parts className="ctx-lines">
                        {account
                            ? [
                                  <span key="number" className="part mono">{account.kind === "credit_card" ? (account.cardNumber ? groupCardNumber(account.cardNumber) : "Kreditkarte") : account.iban ? groupIban(account.iban) : connection?.kind === "psd2" ? "PSD2 über Enable Banking" : "Ohne IBAN"}</span>,
                                  connection?.bankName && <span key="bank" className="part">{connection.bankName}</span>,
                              ]
                            : [
                                  <span key="kind" className="part">{group ? "Kontogruppe" : "Auswahl"}</span>,
                                  <span key="count" className="part">{plural(accountCount, "Konto", "Konten")}</span>,
                              ]}
                    </Parts>
                }
                figure={
                    <>
                        <span className="label keep">Aufträge</span>
                        <b className="big-amt">{orderCount}</b>
                    </>
                }
                notes={
                    <small>
                        {oldestFetch ? `zuletzt abgerufen ${dateTime(oldestFetch)}` : "noch nicht abgerufen"}
                        {oldestFetch && neverFetched > 0 ? ` · ${plural(neverFetched, "Konto", "Konten")} offen` : ""}
                    </small>
                }
                actions={children}
            />
        </section>
    );
}
