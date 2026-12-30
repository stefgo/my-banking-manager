// Searches stored for all users (rules, "nie auf Kredit") find an account by its ident and its number,
// never by a name or the group it lies in. The form says which account a "konto:" means, and what to
// write where a name was typed.

import { foldText, txQueryTerms, type Account, type AccountGroup } from "@mbm/shared";
import type { QueryMode } from "./queryMode";
import { accountNumberOf } from "./querytarget";

/** The terms "konto:" of a stored search, each with the accounts it finds. */
function accountTerms(query: string, mode: QueryMode, accounts: readonly Account[]) {
    return txQueryTerms(query, mode === "rule" || mode === "counter" ? { mode } : {}).flatMap(({ from, to, node }) =>
        node.k === "text" && node.field === "account"
            ? [{ text: query.slice(from, to), node, found: accounts.filter((a) => node.whole(a.ident) || node.testCompact(foldText(accountNumberOf(a) ?? "").replace(/ /g, ""))) }]
            : [],
    );
}

/** The accounts a stored search names with "konto:", by the names the user gave them; each once. */
export const storedAccountNames = (query: string, mode: QueryMode, accounts: readonly Account[]): string[] => [...new Set(accountTerms(query, mode, accounts).flatMap((t) => t.found.map((a) => a.name)))];

/** Which accounts each "konto:" finds, and what "konto:{name}" can find; empty without any. */
export const storedAccountText = (query: string, mode: QueryMode, accounts: readonly Account[]): string => {
    const found = new Map(accountTerms(query, mode, accounts).flatMap((t) => (t.found.length ? [[t.text, t.found] as const] : [])));
    // A value the rule extracts, only in the search for the other side
    const parts = mode === "counter" ? txQueryTerms(query, { mode }).flatMap(({ node }) => (node.k === "part" && node.field === "account" ? [`konto:{${node.name}}`] : [])) : [];
    return [
        ...[...found].map(([text, list]) => `${text} ist ${list.map((a) => `„${a.name}“`).join(", ")}`),
        ...[...new Set(parts)].map((p) => `${p} findet Ident, IBAN oder Kontonummer, keinen Namen`),
    ].join(" · ");
};

/** What to write instead, for the first "konto:" that finds no account but fits a name or a group; null without one. */
export function storedAccountHint(query: string, mode: QueryMode, accounts: readonly Account[], groups: readonly AccountGroup[]): string | null {
    for (const { node, found } of accountTerms(query, mode, accounts)) {
        if (found.length) continue;
        const named = accounts.filter((a) => node.test(foldText(a.name)) || node.test(foldText(a.accountName)));
        if (named.length) return `Kontonamen findet konto: hier nicht. Schreib stattdessen den Ident: ${named.map((a) => `konto:${a.ident} für „${a.name}“`).join(", ")}.`;
        const group = groups.find((g) => node.test(foldText(g.name)));
        if (group) return `„${group.name}“ ist eine Kontogruppe. Hier findet konto: nur Konten, über Ident, IBAN oder Kontonummer.`;
    }
    return null;
}
