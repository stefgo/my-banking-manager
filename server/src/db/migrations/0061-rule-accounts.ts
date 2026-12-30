import { foldText, RuleDocumentV1, TXQUERY_MAX_LENGTH, txQueryTerms, type TxQueryOptions } from "@mbm/shared";
import type Database from "better-sqlite3-multiple-ciphers";
import type { Migration } from "./index.js";

// Rules know accounts only, no groups and no names: both become a matter of each user.
// - A group in the scope of a rule becomes the accounts in it and below it (format 2 of the document).
// - "konto:" in stored searches (rules, "nie auf Kredit") finds an account by its ident or its number at
//   the bank, no longer by its name or its groups. A term that would find other accounts than before is
//   replaced by the idents of those it meant, once, here.
// - A rule left without accounts, or with a search that cannot be replaced, is switched off. So is one
//   with "konto:{name}": whether the rule extracts a name or a number, nobody knows here.
// What changed stands in the activity log. rule_refs loses group_id (rebuilt).

export interface RuleAccount {
    id: number;
    ident: string;
    name: string;
    iban: string | null;
    /** What the bank knows an account without an IBAN by. */
    bank_number: string | null;
    group_id: number | null;
}

/** A search after the step. */
interface Search {
    text: string;
    /** A term could not be replaced: the text is as before. */
    lost: boolean;
    /** It has "konto:{name}". */
    part: boolean;
}

const REPLACED = "konto: durch den Ident der gemeinten Konten ersetzt";
const LOST = "konto: findet keine Namen und Gruppen mehr, bitte anpassen";
const PART = "konto:{…} findet keine Namen mehr, bitte prüfen";

const compact = (s: string): string => foldText(s).replace(/ /g, "");

/** Puts accounts in place of groups, and idents in place of names, by `accounts` and the groups in `db`. */
export function toAccounts(db: Database.Database, accounts: readonly RuleAccount[]) {
    const groups = new Map((db.prepare("SELECT id, name, parent_id FROM account_groups").all() as { id: number; name: string; parent_id: number | null }[]).map((g) => [g.id, g]));
    /** The group of the account and those above it; guards against cycles. */
    const above = new Map(
        accounts.map((a) => {
            const path: { id: number; name: string }[] = [];
            for (let g = a.group_id === null ? undefined : groups.get(a.group_id); g && path.length < 100; g = g.parent_id === null ? undefined : groups.get(g.parent_id)) path.push(g);
            return [a.id, path];
        }),
    );

    const search = (text: string, options: TxQueryOptions): Search => {
        const terms = txQueryTerms(text, options);
        const part = terms.some(({ node }) => node.k === "part" && node.field === "account");
        let next = text;
        for (const { from, to, node } of terms.reverse()) {
            if (node.k !== "text" || node.field !== "account") continue;
            const number = (n: string | null) => !!n && node.testCompact(compact(n));
            const before = accounts.filter((a) => node.test(foldText(a.name)) || number(a.iban) || above.get(a.id)!.some((g) => node.test(foldText(g.name))));
            const after = accounts.filter((a) => number(a.iban ?? a.bank_number));
            if (before.length === after.length && before.every((a) => after.includes(a))) continue;
            // It found nothing, and now would find an account by its number
            if (!before.length) return { text, lost: true, part };
            const idents = before.map((a) => `konto:${a.ident}`);
            next = `${next.slice(0, from)}${idents.length === 1 ? idents[0]! : `(${idents.join(" ODER ")})`}${next.slice(to)}`;
        }
        // Too long, or with too many terms
        if (next !== text && (next.length > TXQUERY_MAX_LENGTH || !txQueryTerms(next, options).length)) return { text, lost: true, part };
        return { text: next, lost: false, part };
    };

    const rule = (doc: RuleDocumentV1) => {
        const { groupIds, ...rest } = doc;
        const chosen = new Set(doc.accountIds ?? []);
        for (const a of accounts) if (above.get(a.id)!.some((g) => groupIds.includes(g.id))) chosen.add(a.id);
        const accountIds = doc.accountIds === null ? null : [...chosen].sort((a, b) => a - b);
        const query = search(doc.query, { mode: "rule" });
        const link = doc.link && search(doc.link.query, { mode: "counter" });
        const match = doc.create?.matchQuery ? search(doc.create.matchQuery, { mode: "counter" }) : null;
        const searches = [query, link, match].filter((s) => s !== null);
        const scoped = accountIds !== null && groupIds.length > 0;
        const lost = searches.some((s) => s.lost);
        const part = searches.some((s) => s.part);
        const replaced = query.text !== doc.query || (link !== null && link.text !== doc.link!.query) || (match !== null && match.text !== doc.create!.matchQuery);
        return {
            doc: {
                ...rest,
                accountIds,
                query: query.text,
                link: link && { query: link.text },
                create: doc.create && { ...doc.create, matchQuery: match ? match.text : doc.create.matchQuery },
            },
            /** Whether the rule must not run any more. */
            off: lost || part || accountIds?.length === 0,
            notes: [
                ...(scoped ? [accountIds.length ? "Gruppen durch ihre Konten ersetzt" : "Gruppen ohne Konten entfernt"] : []),
                ...(replaced ? [REPLACED] : []),
                ...(lost ? [LOST] : []),
                ...(part ? [PART] : []),
            ],
        };
    };
    return { rule, search };
}

export const ruleAccounts: Migration = {
    name: "0061-rule-accounts",
    foreignKeysOff: true,
    up: (db) => {
        const convert = toAccounts(db, db.prepare("SELECT id, ident, name, iban, bank_number, group_id FROM accounts ORDER BY id").all() as RuleAccount[]);
        const now = new Date().toISOString();
        const log = db.prepare("INSERT INTO activity_log (created_at, action, target, details, account_ident) VALUES (?, ?, ?, ?, ?)");
        db.exec(`
            DROP TABLE rule_refs;
            CREATE TABLE rule_refs (
                rule_id INTEGER NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK (role IN ('category', 'scope', 'create')),
                category_id INTEGER REFERENCES categories(id),
                account_id INTEGER REFERENCES accounts(id),
                CHECK ((category_id IS NOT NULL) + (account_id IS NOT NULL) = 1),
                CHECK ((role = 'category') = (category_id IS NOT NULL))
            );
            CREATE INDEX rule_refs_rule ON rule_refs (rule_id);
            CREATE INDEX rule_refs_category ON rule_refs (category_id);
            CREATE INDEX rule_refs_account ON rule_refs (account_id, role);
        `);
        const ref = db.prepare("INSERT INTO rule_refs (rule_id, role, category_id, account_id) VALUES (?, ?, ?, ?)");
        const store = db.prepare("UPDATE rules SET definition = ?, version = 2, active = ?, updated_at = ? WHERE id = ?");
        const rules = db.prepare("SELECT id, active, definition, updated_at FROM rules ORDER BY position, id").all() as { id: number; active: number; definition: string; updated_at: string }[];
        for (const r of rules) {
            const { doc, off, notes } = convert.rule(RuleDocumentV1.parse(JSON.parse(r.definition)));
            store.run(JSON.stringify(doc), r.active && !off ? 1 : 0, notes.length ? now : r.updated_at, r.id);
            if (doc.categoryId !== null) ref.run(r.id, "category", doc.categoryId, null);
            for (const id of doc.accountIds ?? []) ref.run(r.id, "scope", null, id);
            if (doc.create) ref.run(r.id, "create", null, doc.create.accountId);
            if (notes.length) log.run(now, "rule_converted", doc.name || doc.query, [...notes, ...(r.active && off ? ["Regel abgeschaltet"] : [])].join("; "), null);
        }

        // "nie auf Kredit" of the matcher: a search as in the list
        const settings = db.prepare("SELECT s.account_id AS id, s.never_credit_query AS query, a.name, a.ident FROM funding_settings s JOIN accounts a ON a.id = s.account_id WHERE s.never_credit_query IS NOT NULL").all() as { id: number; query: string; name: string; ident: string }[];
        for (const s of settings) {
            const { text, lost } = convert.search(s.query, {});
            if (text !== s.query) db.prepare("UPDATE funding_settings SET never_credit_query = ? WHERE account_id = ?").run(text, s.id);
            if (text !== s.query || lost) log.run(now, "funding_settings", s.name, `Nie auf Kredit: ${lost ? LOST : REPLACED}`, s.ident);
        }
    },
};
