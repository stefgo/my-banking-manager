import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Rules belong to a topic (rule_topics): all topics run in their order, and `mode` says whether
// only the first rule of one that hits acts or every one. Every rule there is moves to the topic
// "Allgemein" of mode 'first', in its order, which is what one list of rules did until now.
export const ruleTopics: Migration = {
    name: "0063-rule-topics",
    foreignKeysOff: true,
    up: (db) => {
        const seq = sequence(db, "rules");
        db.exec(`
            CREATE TABLE rule_topics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL CHECK (name <> ''),
                mode TEXT NOT NULL DEFAULT 'first' CHECK (mode IN ('first', 'all')),
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                position INTEGER NOT NULL
            );
            INSERT INTO rule_topics (id, name, mode, active, position) VALUES (1, 'Allgemein', 'first', 1, 0);

            CREATE TABLE rules_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                topic_id INTEGER NOT NULL REFERENCES rule_topics(id),
                position INTEGER NOT NULL,                                -- among the rules of the topic
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                definition TEXT NOT NULL CHECK (json_valid(definition)),  -- RuleDocument in shared
                version INTEGER NOT NULL,                                 -- format of definition
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            INSERT INTO rules_new (id, topic_id, position, active, definition, version, created_at, updated_at)
                SELECT id, 1, position, active, definition, version, created_at, updated_at FROM rules;
            DROP TABLE rules;
            ALTER TABLE rules_new RENAME TO rules;
            CREATE INDEX rules_topic ON rules (topic_id, position);
        `);
        keepSequence(db, "rules", seq);
    },
};
