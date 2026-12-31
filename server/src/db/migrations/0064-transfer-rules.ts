import type { Migration } from "./index.js";

const NAME = "Umbuchungen";

// The moves between own accounts MBM linked by fixed features become two rules the user can see and
// change, in a topic above all others. rules.supplied names them, so that a deleted one can be made
// anew. The documents are those of services/suppliedrules.ts at this point.
const RULES = [
    { key: "transfer-reference", name: "Umbuchung mit gleicher Referenz", link: "konto:anders iban:gegen referenz:gegen abstand:10" },
    { key: "transfer-iban", name: "Umbuchung mit IBAN", link: "konto:anders iban:gegen abstand:5" },
];

export const transferRules: Migration = {
    name: "0064-transfer-rules",
    up: (db) => {
        db.exec(`
            ALTER TABLE rules ADD COLUMN supplied TEXT;
            CREATE UNIQUE INDEX rules_supplied ON rules (supplied) WHERE supplied IS NOT NULL;
            UPDATE rule_topics SET position = position + 1;
        `);
        const names = new Set((db.prepare("SELECT name FROM rule_topics").all() as { name: string }[]).map((t) => t.name.toLocaleLowerCase("de-DE")));
        let name = NAME;
        for (let n = 2; names.has(name.toLocaleLowerCase("de-DE")); n++) name = `${NAME} ${n}`;
        const topic = db.prepare("INSERT INTO rule_topics (name, mode, active, position) VALUES (?, 'all', 1, 0)").run(name).lastInsertRowid;
        const at = new Date().toISOString();
        const add = db.prepare("INSERT INTO rules (topic_id, position, active, definition, version, supplied, created_at, updated_at) VALUES (?, ?, 1, ?, 2, ?, ?, ?)");
        RULES.forEach((r, i) => {
            const definition = { name: r.name, query: "betrag<=-0,01", categoryId: null, accountIds: null, extracts: [], edits: [], link: { query: r.link, several: "nearest" }, create: null };
            add.run(topic, i, JSON.stringify(definition), r.key, at, at);
        });
    },
};
