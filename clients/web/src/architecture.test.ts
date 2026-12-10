// Rules of the web client's architecture (plans/web-client-architektur.md). Each list of exceptions
// holds what was there when the rule came; it only shrinks. A new violation fails the test, and so
// does an exception that is gone: then strike it from the list.

import ts from "typescript";
import { describe, expect, it } from "vitest";

/** Source files of the running client, without tests and their helpers, as paths relative to src ("lib/api.ts"). */
const sources: Record<string, string> = Object.fromEntries(
    Object.entries(import.meta.glob<string>(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./testing/**"], { query: "?raw", import: "default", eager: true })).map(([p, text]) => [p.slice(2), text]),
);
const files = Object.keys(sources).sort();

/** The file an import names: "./api" from "lib/queries.ts" is "lib/api.ts". */
function resolve(from: string, spec: string): string | null {
    const parts = from.split("/").slice(0, -1);
    for (const p of spec.split("/")) {
        if (p === "..") parts.pop();
        else if (p !== ".") parts.push(p);
    }
    const base = parts.join("/");
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((f) => f in sources) ?? null;
}

/** The files a file imports at run time; `import type` and imports of types alone do not count. */
function runtimeImports(file: string): string[] {
    const sf = ts.createSourceFile(file, sources[file]!, ts.ScriptTarget.Latest, true);
    const out: string[] = [];
    for (const node of sf.statements) {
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
        if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith(".") || typeOnly) continue;
        const target = resolve(file, spec.text);
        if (target) out.push(target);
    }
    return out;
}

const graph = new Map(files.map((f) => [f, runtimeImports(f)]));

/** Groups of files that import each other at run time (strongly connected components, Tarjan). */
function runtimeCycles(): string[][] {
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

/** Imports from files under `from` into files under one of `into`, as "a → b". */
function crossing(from: string, into: string[]): string[] {
    return files
        .filter((f) => f.startsWith(from))
        .flatMap((f) => graph.get(f)!.filter((t) => into.some((i) => t === i || t.startsWith(i))).map((t) => `${f} → ${t}`));
}

describe("architecture of the web client", () => {
    it("reads the sources", () => {
        expect(files).toContain("lib/api.ts");
        expect(files).toContain("router.tsx");
        expect(files.some((f) => f.endsWith(".test.ts"))).toBe(false);
        expect(graph.get("lib/queries.ts")).toContain("lib/api.ts");
    });

    it("has no import cycles at run time", () => {
        expect(runtimeCycles()).toEqual([]);
    });

    it("keeps the logic in lib/ free of the interface", () => {
        expect(crossing("lib/", ["components/", "dialogs/", "pages/", "screens/", "shell/", "router.tsx", "main.tsx"])).toEqual([]);
    });

    it("keeps the building blocks in components/ free of pages, dialogs and the shell", () => {
        expect(crossing("components/", ["dialogs/", "pages/", "screens/", "shell/", "router.tsx", "main.tsx"])).toEqual([]);
    });
});
