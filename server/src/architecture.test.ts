// Rules of the server's architecture (plans/server-architektur.md). Each list of exceptions holds
// what was there when the rule came; it only shrinks. A new violation fails the test, and so does
// an exception that is gone: then strike it from the list.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.dirname(fileURLToPath(import.meta.url));

/** Source files of the running server: without tests, test helpers and tools. */
function sourceFiles(): string[] {
    const files: string[] = [];
    const walk = (dir: string) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            const rel = path.relative(SRC, p);
            if (e.isDirectory()) {
                if (rel !== "testing" && rel !== "tools" && rel !== "__snapshots__") walk(p);
            } else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) {
                files.push(rel);
            }
        }
    };
    walk(SRC);
    return files.sort();
}

interface Import {
    /** Path relative to src, e.g. "services/accounts.ts". */
    target: string;
    /** Only types: gone at run time. */
    typeOnly: boolean;
}

const parsed = new Map<string, ts.SourceFile>();
function parse(file: string): ts.SourceFile {
    let sf = parsed.get(file);
    if (!sf) {
        sf = ts.createSourceFile(file, readFileSync(path.join(SRC, file), "utf8"), ts.ScriptTarget.Latest, true);
        parsed.set(file, sf);
    }
    return sf;
}

/** The relative imports and re-exports of a file. */
function importsOf(file: string): Import[] {
    const out: Import[] = [];
    for (const node of parse(file).statements) {
        let spec: ts.Expression | undefined;
        let typeOnly = false;
        if (ts.isImportDeclaration(node)) {
            spec = node.moduleSpecifier;
            const clause = node.importClause;
            if (clause) {
                const named = clause.namedBindings;
                const allNamedTypes = !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly);
                typeOnly = clause.isTypeOnly || (!clause.name && allNamedTypes);
            }
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
            spec = node.moduleSpecifier;
            typeOnly = node.isTypeOnly;
        }
        if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith(".")) continue;
        const target = path.normalize(path.join(path.dirname(file), spec.text.replace(/\.js$/, ".ts")));
        out.push({ target, typeOnly });
    }
    return out;
}

/** Groups of files that import each other at run time (strongly connected components, Tarjan). */
function runtimeCycles(files: string[]): string[][] {
    const graph = new Map(files.map((f) => [f, importsOf(f).filter((i) => !i.typeOnly).map((i) => i.target)]));
    let index = 0;
    const idx = new Map<string, number>();
    const low = new Map<string, number>();
    const stack: string[] = [];
    const onStack = new Set<string>();
    const groups: string[][] = [];
    const visit = (v: string) => {
        idx.set(v, index);
        low.set(v, index);
        index++;
        stack.push(v);
        onStack.add(v);
        for (const w of graph.get(v) ?? []) {
            if (!graph.has(w)) continue;
            if (!idx.has(w)) {
                visit(w);
                low.set(v, Math.min(low.get(v)!, low.get(w)!));
            } else if (onStack.has(w)) {
                low.set(v, Math.min(low.get(v)!, idx.get(w)!));
            }
        }
        if (low.get(v) === idx.get(v)) {
            const group: string[] = [];
            let w: string;
            do {
                w = stack.pop()!;
                onStack.delete(w);
                group.push(w);
            } while (w !== v);
            if (group.length > 1 || (graph.get(v) ?? []).includes(v)) groups.push(group.sort());
        }
    };
    for (const f of files) if (!idx.has(f)) visit(f);
    return groups.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

/** Calls of the named functions in a file, counted by name; `x.transaction(...)` counts as "transaction". */
function callsIn(file: string, names: ReadonlySet<string>): Record<string, number> {
    const counts: Record<string, number> = {};
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
            const callee = node.expression;
            const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
            if (name && names.has(name)) counts[name] = (counts[name] ?? 0) + 1;
        }
        ts.forEachChild(node, visit);
    };
    visit(parse(file));
    return counts;
}

const files = sourceFiles();

/**
 * Entries of the log about bookings and imports (plans/protokoll-umsatzaenderungen.md): each names its
 * records, so that the log shows what changed and links to it.
 */
const ACTIONS_WITH_RECORDS = new Set([
    "transaction_created",
    "transaction_changed",
    "transaction_deleted",
    "transaction_restored",
    "transaction_purged",
    "transaction_text_set",
    "transaction_text_cleared",
    "category_assigned",
    "counter_booking",
    "counter_linked",
    "counter_unlinked",
    "counter_links",
    "paid_released",
    "funding_source",
    "funding_sources",
    "funding_repayment",
    "funding_refund",
    "funding_retry",
    "funding_confirmed",
    "rules_applied",
    "import",
    "import_undone",
    "import_removed",
]);

/**
 * Calls `c.log("<action>", …)` of these actions without what the entry names (an object, or `refs`);
 * an action passed on in a variable counts as one of them.
 */
function logsWithoutRecords(file: string): string[] {
    const out: string[] = [];
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "log") {
            const [action, ...rest] = node.arguments;
            if (action && (ts.isIdentifier(action) || (ts.isStringLiteral(action) && ACTIONS_WITH_RECORDS.has(action.text)))) {
                const named = rest.some((a) => ts.isObjectLiteralExpression(a) || (ts.isIdentifier(a) && a.text === "refs"));
                if (!named) out.push(`${file}: ${action.getText()}`);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(parse(file));
    return out;
}

describe("architecture of the server", () => {
    it("has no import cycles at run time", () => {
        expect(runtimeCycles(files)).toEqual([]);
    });

    it("keeps the services free of the HTTP layer", () => {
        const found = files.filter((f) => f.startsWith("services/") && importsOf(f).some((i) => i.target.startsWith("http/")));
        expect(found).toEqual([]);
    });

    it("keeps the layers apart: routes → usecases → services → db", () => {
        const wrong = files.flatMap((f) => {
            const targets = importsOf(f).map((i) => i.target);
            if (f.startsWith("services/")) return targets.filter((t) => t.startsWith("usecases/") || t.startsWith("routes/")).map((t) => `${f} → ${t}`);
            if (f.startsWith("usecases/")) return targets.filter((t) => t.startsWith("routes/") || t === "http/route.ts").map((t) => `${f} → ${t}`);
            return [];
        });
        expect(wrong).toEqual([]);
    });

    it("leaves transactions, the activity log and the matcher out of the routes beyond the known calls", () => {
        // Use cases with change() take these steps (usecases/). Left: sign-in, set-up, recovery, the
        // second factor, the key store, backups and locking in routes/system.ts, and adding and removing a
        // passkey in routes/passkeys.ts, which run with the vault (often inside its callbacks, while
        // the database may be opened or locked by the step itself).
        const known: Record<string, Record<string, number>> = {
            "routes/system.ts": { logActivity: 22 },
            "routes/passkeys.ts": { logActivity: 2 },
        };
        const names = new Set(["transaction", "logActivity", "runAccountFunding"]);
        const found: Record<string, Record<string, number>> = {};
        for (const f of files.filter((f) => f.startsWith("routes/"))) {
            const counts = callsIn(f, names);
            if (Object.keys(counts).length) found[f] = counts;
        }
        expect(found).toEqual(known);
    });

    it("lets every entry about bookings and imports name its records", () => {
        expect(files.filter((f) => f.startsWith("usecases/")).flatMap(logsWithoutRecords)).toEqual([]);
        // And the list knows each of them: a renamed action would slip through
        const logged = new Set(files.filter((f) => f.startsWith("usecases/")).flatMap((f) => [...readFileSync(path.join(SRC, f), "utf8").matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!)));
        expect([...ACTIONS_WITH_RECORDS].filter((a) => !logged.has(a))).toEqual([]);
    });

    it("leaves the topics to the use cases: routes announce none themselves beyond the known calls", () => {
        // Left: the steps with the vault in routes/system.ts and routes/passkeys.ts (see above)
        const known: Record<string, Record<string, number>> = {
            "routes/system.ts": { changed: 16 },
            "routes/passkeys.ts": { changed: 2, changedForUser: 2 },
        };
        const names = new Set(["changed", "changedForUser", "profileChanged"]);
        const found: Record<string, Record<string, number>> = {};
        for (const f of files.filter((f) => f.startsWith("routes/"))) {
            const counts = callsIn(f, names);
            if (Object.keys(counts).length) found[f] = counts;
        }
        expect(found).toEqual(known);
    });
});
