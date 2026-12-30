import { RuleDocumentV1 } from "@mbm/shared";
import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// A rule becomes a document.
// - rules.definition: JSON of the fields the rule form edits (RuleDocument in shared), with its
//   format in rules.version. position, active, created_at and updated_at stay columns.
// - rule_refs: every category, account and group a rule names, derived from the document on each
//   save. Without a delete rule: what a rule names can go only once the rule no longer names it
//   (releaseRuleRefs in server/src/services/rulestore.ts, the only code that writes rules).
// - rule_accounts, rule_groups and the columns name, query, category_id, extracts, edits,
//   all_accounts, link_query, create_account_id and create_match_query go.
// Nothing changes for a rule: one without an action or without accounts left stays as it is. A
// rule whose values do not fit the document stops the migration.
interface OldRule {
    id: number;
    name: string;
    query: string;
    category_id: number | null;
    extracts: string;
    edits: string;
    all_accounts: number;
    link_query: string | null;
    create_account_id: number | null;
    create_match_query: string | null;
    position: number;
    active: number;
    created_at: string;
}

export const ruleDefinitions: Migration = {
    name: "0042-rule-definitions",
    foreignKeysOff: true,
    up: (db) => {
        const rules = db.prepare("SELECT * FROM rules ORDER BY id").all() as OldRule[];
        const accounts = db.prepare("SELECT account_id AS id FROM rule_accounts WHERE rule_id = ? ORDER BY account_id");
        const groups = db.prepare("SELECT group_id AS id FROM rule_groups WHERE rule_id = ? ORDER BY group_id");
        const ids = (stmt: typeof accounts, ruleId: number) => (stmt.all(ruleId) as { id: number }[]).map((r) => r.id);
        const documents = rules.map((r) => {
            const doc = RuleDocumentV1.parse({
                name: r.name,
                query: r.query,
                categoryId: r.category_id,
                accountIds: r.all_accounts === 1 ? null : ids(accounts, r.id),
                groupIds: r.all_accounts === 1 ? [] : ids(groups, r.id),
                extracts: JSON.parse(r.extracts) as unknown,
                edits: JSON.parse(r.edits) as unknown,
                link: r.link_query === null ? null : { query: r.link_query },
                create: r.create_account_id === null ? null : { accountId: r.create_account_id, matchQuery: r.create_match_query || null },
            });
            return { rule: r, doc };
        });
        const seq = sequence(db, "rules");

        db.exec(`
            DROP TABLE rule_accounts;
            DROP TABLE rule_groups;
            CREATE TABLE rules_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                position INTEGER NOT NULL,
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                definition TEXT NOT NULL CHECK (json_valid(definition)),  -- RuleDocument in shared
                version INTEGER NOT NULL,                                 -- format of definition
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
        `);
        const insert = db.prepare("INSERT INTO rules_new (id, position, active, definition, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
        for (const { rule, doc } of documents) insert.run(rule.id, rule.position, rule.active ? 1 : 0, JSON.stringify(doc), 1, rule.created_at, rule.created_at);
        db.exec(`
            DROP TABLE rules;
            ALTER TABLE rules_new RENAME TO rules;

            CREATE TABLE rule_refs (
                rule_id INTEGER NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK (role IN ('category', 'scope', 'create')),
                category_id INTEGER REFERENCES categories(id),
                account_id INTEGER REFERENCES accounts(id),
                group_id INTEGER REFERENCES account_groups(id),
                CHECK ((category_id IS NOT NULL) + (account_id IS NOT NULL) + (group_id IS NOT NULL) = 1),
                CHECK ((role = 'category') = (category_id IS NOT NULL)),
                CHECK (role <> 'create' OR account_id IS NOT NULL)
            );
            CREATE INDEX rule_refs_rule ON rule_refs (rule_id);
            CREATE INDEX rule_refs_category ON rule_refs (category_id);
            CREATE INDEX rule_refs_account ON rule_refs (account_id, role);
            CREATE INDEX rule_refs_group ON rule_refs (group_id);
        `);
        keepSequence(db, "rules", seq);
        const ref = db.prepare("INSERT INTO rule_refs (rule_id, role, category_id, account_id, group_id) VALUES (?, ?, ?, ?, ?)");
        for (const { rule, doc } of documents) {
            if (doc.categoryId !== null) ref.run(rule.id, "category", doc.categoryId, null, null);
            for (const id of doc.accountIds ?? []) ref.run(rule.id, "scope", null, id, null);
            for (const id of doc.groupIds) ref.run(rule.id, "scope", null, null, id);
            if (doc.create) ref.run(rule.id, "create", null, doc.create.accountId, null);
        }

        if ((db.prepare("SELECT count(*) AS n FROM rules").get() as { n: number }).n !== rules.length) throw new Error("Migration 0042-rule-definitions would lose rules.");
    },
};
