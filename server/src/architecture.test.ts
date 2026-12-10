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

describe("architecture of the server", () => {
    it("has no import cycles at run time beyond the known ones", () => {
        // Phase C of the plan dissolves this one (services/bookingsql.ts)
        const known = [["services/accounts.ts", "services/reconcile.ts", "services/rulecreate.ts", "services/transactions.ts"]];
        expect(runtimeCycles(files)).toEqual(known);
    });

    it("keeps the services free of the HTTP layer beyond the known imports", () => {
        // Phase A of the plan empties this list (own error type, Notifier, narrow dependencies)
        const known = [
            "services/accounts.ts",
            "services/bankaccess.ts",
            "services/bookingview.ts",
            "services/categories.ts",
            "services/counterlink.ts",
            "services/funding.ts",
            "services/importFormats.ts",
            "services/imports.ts",
            "services/linkstore.ts",
            "services/paypal.ts",
            "services/profile.ts",
            "services/rulepaid.ts",
            "services/rules.ts",
            "services/sync.ts",
            "services/transactions.ts",
            "services/transfers.ts",
            "services/users.ts",
        ];
        const found = files.filter((f) => f.startsWith("services/") && importsOf(f).some((i) => i.target.startsWith("http/")));
        expect(found).toEqual(known);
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
        // second factor, the key store and locking in routes/system.ts, which run with the vault
        // (often inside its callbacks, while the database may be opened or locked by the step itself).
        const known: Record<string, Record<string, number>> = {
            "routes/system.ts": { logActivity: 18 },
        };
        const names = new Set(["transaction", "logActivity", "runAccountFunding"]);
        const found: Record<string, Record<string, number>> = {};
        for (const f of files.filter((f) => f.startsWith("routes/"))) {
            const counts = callsIn(f, names);
            if (Object.keys(counts).length) found[f] = counts;
        }
        expect(found).toEqual(known);
    });
});
