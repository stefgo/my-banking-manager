import type { Migration } from "./index.js";
import { keepSequence, rebuildWithout, sequence } from "./rebuild.js";

interface Group {
    id: number;
    parent_id: number | null;
}

/** The cards of the overview name groups in `scope` ("group:3,account:5"), `groupIds` and `rootGroupId`; null: nothing to change. */
function withGroups(config: string, idOf: ReadonlyMap<number, number>): string | null {
    let c: Record<string, unknown>;
    try {
        c = JSON.parse(config) as Record<string, unknown>;
    } catch {
        return null;
    }
    if (typeof c !== "object" || c === null) return null;
    // A group the user does not see keeps its old id, which is nobody's of theirs
    const id = (x: unknown) => (typeof x === "number" ? (idOf.get(x) ?? x) : x);
    const next = { ...c };
    if (typeof c.scope === "string") next.scope = c.scope.replace(/\bgroup:(\d+)/g, (_, n: string) => `group:${String(id(Number(n)))}`);
    if (Array.isArray(c.groupIds)) next.groupIds = c.groupIds.map(id);
    if (c.rootGroupId !== undefined) next.rootGroupId = id(c.rootGroupId);
    const text = JSON.stringify(next);
    return text === JSON.stringify(c) ? null : text;
}

// What a user sees of an account becomes their own. account_groups gets an owner, and account_views
// holds group, order and "hidden" of each account, until now in accounts, and an own name, symbol and
// colour, which nobody has yet. Composite foreign keys keep everything of a
// user in groups of that user.
// The administrator with the smallest id keeps the groups with their ids. Every other administrator
// gets a copy of all, a member a copy of the groups they see: those that hold one of their accounts,
// and the groups above. So everybody sees the same as before.
export const accountTree: Migration = {
    name: "0062-account-tree",
    foreignKeysOff: true,
    up: (db) => {
        const users = db.prepare("SELECT id, role FROM users ORDER BY role <> 'admin', id").all() as { id: number; role: string }[];
        const groups = db.prepare("SELECT id, parent_id FROM account_groups ORDER BY id").all() as Group[];
        const accounts = db.prepare("SELECT id, group_id FROM accounts").all() as { id: number; group_id: number | null }[];
        const access = db.prepare("SELECT account_id AS id FROM account_access WHERE user_id = ?");
        const parentOf = new Map(groups.map((g) => [g.id, g.parent_id]));
        const seq = sequence(db, "account_groups");

        // Views name the tables that are made again
        const views = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'view'").all() as { name: string; sql: string }[];
        for (const v of views) db.exec(`DROP VIEW "${v.name}"`);

        db.exec(`
            CREATE TABLE account_groups_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                parent_id INTEGER,
                name TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                position INTEGER NOT NULL,
                info_attributes TEXT NOT NULL DEFAULT '[]',  -- JSON: [{ key, value }]
                info_notes TEXT NOT NULL DEFAULT '',
                info_dates TEXT NOT NULL DEFAULT '[]',
                UNIQUE (id, user_id),
                FOREIGN KEY (parent_id, user_id) REFERENCES account_groups (id, user_id)
            );
            CREATE TABLE account_views (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                group_id INTEGER,
                position INTEGER,               -- among the siblings; NULL: not placed yet, at the end
                name TEXT CHECK (name <> ''),
                icon TEXT,
                color TEXT,
                hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
                PRIMARY KEY (user_id, account_id),
                FOREIGN KEY (group_id, user_id) REFERENCES account_groups (id, user_id)
            );
        `);
        const copy = db.prepare(`
            INSERT INTO account_groups_new (id, user_id, parent_id, name, icon, color, position, info_attributes, info_notes, info_dates)
            SELECT @id, @user, @parent, name, icon, color, position, info_attributes, info_notes, info_dates FROM account_groups WHERE id = @from`);
        const place = db.prepare(`
            INSERT INTO account_views (user_id, account_id, group_id, position, hidden)
            SELECT @user, id, @group, position, hidden FROM accounts WHERE id = @account`);
        const cards = db.prepare("SELECT id, config FROM dashboard_cards WHERE user_id = ?");
        const setCard = db.prepare("UPDATE dashboard_cards SET config = ? WHERE id = ?");

        let last = Math.max(seq, 0, ...groups.map((g) => g.id));
        users.forEach((user, i) => {
            const seen = user.role === "admin" ? accounts : accounts.filter((a) => (access.all(user.id) as { id: number }[]).some((x) => x.id === a.id));
            const kept = new Set(user.role === "admin" ? groups.map((g) => g.id) : []);
            if (user.role !== "admin") for (const a of seen) for (let g = a.group_id; g !== null && !kept.has(g); g = parentOf.get(g) ?? null) kept.add(g);
            const own = groups.filter((g) => kept.has(g.id));
            const idOf = new Map(own.map((g) => [g.id, i === 0 ? g.id : ++last]));
            const now = (id: number | null) => (id === null ? null : (idOf.get(id) ?? null));
            for (const g of own) copy.run({ id: now(g.id), user: user.id, parent: now(g.parent_id), from: g.id });
            for (const a of seen) place.run({ user: user.id, account: a.id, group: now(a.group_id) });
            if (i === 0) return;
            for (const c of cards.all(user.id) as { id: number; config: string }[]) {
                const config = withGroups(c.config, idOf);
                if (config !== null) setCard.run(config, c.id);
            }
        });

        db.exec(`
            DROP TABLE account_groups;
            ALTER TABLE account_groups_new RENAME TO account_groups;
            CREATE INDEX account_groups_parent ON account_groups (user_id, parent_id);
            CREATE INDEX account_views_account ON account_views (account_id);
            CREATE INDEX account_views_group ON account_views (group_id, user_id);
        `);
        keepSequence(db, "account_groups", seq);
        rebuildWithout(db, "accounts", ["group_id", "position", "hidden"], []);
        for (const v of views) db.exec(v.sql);
    },
};
