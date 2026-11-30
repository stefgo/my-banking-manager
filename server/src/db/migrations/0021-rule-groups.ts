import type { Migration } from "./index.js";

// A rule may also be limited to account groups. A group stands for the accounts in it and below it
// at the time of reading, so nothing is copied here. Rules stored so far have none.
export const ruleGroups: Migration = {
    name: "0021-rule-groups",
    up: (db) => {
        db.exec(`
            CREATE TABLE rule_groups (
                rule_id INTEGER NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
                group_id INTEGER NOT NULL REFERENCES account_groups(id) ON DELETE CASCADE,
                PRIMARY KEY (rule_id, group_id)
            );
            CREATE INDEX rule_groups_group ON rule_groups (group_id);
        `);
    },
};
