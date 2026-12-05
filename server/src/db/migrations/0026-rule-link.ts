import type { Migration } from "./index.js";

// The rule action "Mit Gegenbuchung verknüpfen".
// - rules.link_query: the search for the other side of a pair; NULL: the rule links nothing.
// - transactions.counter_rule_id: at both sides of a pair, the rule that linked it. When the rule
//   goes, the pair stays.
export const ruleLink: Migration = {
    name: "0026-rule-link",
    up: (db) => {
        db.exec(`
            ALTER TABLE rules ADD COLUMN link_query TEXT;
            ALTER TABLE transactions ADD COLUMN counter_rule_id INTEGER REFERENCES rules(id) ON DELETE SET NULL;
            CREATE INDEX transactions_counter_rule ON transactions (counter_rule_id);
        `);
    },
};
