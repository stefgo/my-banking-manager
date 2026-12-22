import { describe, expect, it } from "vitest";
import { compareContracts, judge, levelOf, type Comparison, type Contract } from "./contractCompat.js";

type Json = Record<string, unknown>;

interface Op {
    path?: string;
    method?: string;
    response?: Json;
    body?: Json;
    parameters?: Json[];
    summary?: string;
}

/** A contract with the given operations; `getItem` answers `Item` unless told otherwise. */
function contract(ops: Record<string, Op>, schemas: Record<string, Json> = {}, level?: { level: number; min: number }): Contract {
    const paths: Record<string, Record<string, Json>> = {};
    for (const [name, op] of Object.entries(ops)) {
        const path = op.path ?? `/api/${name}`;
        const operation: Json = {
            operationId: name,
            summary: op.summary ?? name,
            responses: { "200": { description: "OK", content: { "application/json": { schema: op.response ?? { type: "object" } } } } },
        };
        if (op.body) operation.requestBody = { required: true, content: { "application/json": { schema: op.body } } };
        if (op.parameters) operation.parameters = op.parameters;
        paths[path] = { ...(paths[path] ?? {}), [op.method ?? "get"]: operation };
    }
    return { info: level ? { "x-mbm-app-api": level } : {}, paths, components: { schemas } };
}

const obj = (properties: Record<string, Json>, required: string[] = Object.keys(properties)): Json => ({ type: "object", properties, required });
const str: Json = { type: "string" };
const int: Json = { type: "integer" };
const open = (...values: string[]): Json => ({ anyOf: [{ type: "string", enum: values }, { type: "string" }] });

/** Rules of the breaking findings, for short expectations. */
const rules = (base: Contract, head: Contract, scope = ["op"]) => compareContracts(base, head, scope).breaking.map((f) => `${f.at}: ${f.rule}`);

describe("contract compatibility of the apps", () => {
    it("sees no change in identical contracts or in texts only", () => {
        const base = contract({ op: { response: { ...obj({ id: int }), description: "Old" } } });
        const head = contract({ op: { response: { ...obj({ id: int }), description: "New" }, summary: "Other" } });
        expect(compareContracts(base, base, ["op"])).toEqual({ changed: false, breaking: [] });
        expect(compareContracts(base, head, ["op"])).toEqual({ changed: false, breaking: [] });
    });

    it("leaves out operations the apps do not use", () => {
        const base = contract({ op: { response: obj({ id: int }) }, other: { response: obj({ id: int }) } });
        const head = contract({ op: { response: obj({ id: int }) }, other: { response: obj({}) } });
        expect(compareContracts(base, head, ["op"]).changed).toBe(false);
        expect(compareContracts(base, head, ["op", "other"]).breaking).toHaveLength(1);
    });

    describe("answers", () => {
        it("take new fields and new values of open enums", () => {
            const base = contract({ op: { response: obj({ id: int, status: open("a", "b") }) } });
            const head = contract({ op: { response: obj({ id: int, status: open("a", "b", "c"), more: str }) } });
            expect(compareContracts(base, head, ["op"])).toEqual({ changed: true, breaking: [] });
        });

        it("keep their required fields", () => {
            const base = contract({ op: { response: obj({ id: int, name: str }) } });
            expect(rules(base, contract({ op: { response: obj({ id: int }) } }))).toEqual(["response.name: required field of an answer removed"]);
            expect(rules(base, contract({ op: { response: obj({ id: int, name: str }, ["id"]) } }))).toEqual(["response.name: field of an answer no longer required"]);
        });

        it("must not widen a type or newly take null, in either notation", () => {
            const base = contract({ op: { response: obj({ id: int, day: str }) } });
            const head = contract({ op: { response: obj({ id: { type: "number" }, day: { type: ["string", "null"] } }) } });
            expect(rules(base, head)).toEqual(["response.id: answer may now be number", "response.day: answer may now be null"]);
            // null as anyOf (older contracts) and as type list (newer ones) are the same
            const older = contract({ op: { response: obj({ day: { anyOf: [str, { type: "null" }] } }) } });
            const newer = contract({ op: { response: obj({ day: { type: ["string", "null"] } }) } });
            expect(rules(older, newer)).toEqual([]);
            const constsOlder = contract({ op: { response: obj({ w: { anyOf: [{ type: "number", const: 1 }, { type: "number", const: 2 }, { type: "null" }] } }) } });
            const constsNewer = contract({ op: { response: obj({ w: { type: ["number", "null"], enum: [1, 2, null] } }) } });
            expect(rules(constsOlder, constsNewer)).toEqual([]);
        });

        it("must not add a value to a closed enum", () => {
            const base = contract({ op: { response: obj({ w: { type: "number", enum: [1, 2] } }) } });
            const head = contract({ op: { response: obj({ w: { type: "number", enum: [1, 2, 3] } }) } });
            expect(rules(base, head)).toEqual(["response.w: new value 3 in a closed enum of an answer"]);
        });

        it("must not add an alternative to a union", () => {
            const ok = obj({ status: { type: "string", const: "ok" }, id: int });
            const wait = obj({ status: { type: "string", const: "wait" } });
            const base = contract({ op: { response: { oneOf: [ok] } } });
            const head = contract({ op: { response: { oneOf: [ok, wait] } } });
            expect(rules(base, head)).toEqual(['response(status="wait"): new alternative in an answer']);
        });

        it("follow components and arrays", () => {
            const base = contract({ op: { response: { type: "array", items: { $ref: "#/components/schemas/Item" } } } }, { Item: obj({ id: int, name: str }) });
            const head = contract({ op: { response: { type: "array", items: { $ref: "#/components/schemas/Item" } } } }, { Item: obj({ id: int }) });
            expect(rules(base, head)).toEqual(["response[].name: required field of an answer removed"]);
        });

        it("survive a recursive component", () => {
            const node = (extra: Record<string, Json>) => ({ Node: obj({ id: int, children: { type: "array", items: { $ref: "#/components/schemas/Node" } }, ...extra }) });
            const base = contract({ op: { response: { $ref: "#/components/schemas/Node" } } }, node({}));
            const head = contract({ op: { response: { $ref: "#/components/schemas/Node" } } }, node({ more: str }));
            expect(compareContracts(base, head, ["op"])).toEqual({ changed: true, breaking: [] });
        });
    });

    describe("requests", () => {
        it("must not require anything new", () => {
            const base = contract({ op: { method: "post", body: obj({ name: str, note: str }, ["name"]) } });
            expect(rules(base, contract({ op: { method: "post", body: obj({ name: str, note: str }, ["name", "note"]) } }))).toEqual(["body.note: field of a request now required"]);
            expect(rules(base, contract({ op: { method: "post", body: obj({ name: str, note: str, tag: str }, ["name", "tag"]) } }))).toEqual(["body.tag: new required field in a request"]);
            expect(rules(base, contract({ op: { method: "post", body: obj({ name: str, note: str, tag: str }, ["name"]) } }))).toEqual([]);
        });

        it("must not narrow types, values or limits", () => {
            const base = contract({ op: { method: "post", body: obj({ kind: { type: "string", enum: ["a", "b"] }, text: { type: "string", maxLength: 100 }, n: { type: "number" } }) } });
            const head = contract({ op: { method: "post", body: obj({ kind: { type: "string", enum: ["a", "c"] }, text: { type: "string", maxLength: 50 }, n: int }) } });
            expect(rules(base, head)).toEqual(['body.kind: value "b" of a request removed', "body.text: maxLength of a request lowered", "body.n: request may no longer be number"]);
            const wider = contract({ op: { method: "post", body: obj({ kind: { type: "string", enum: ["a", "b", "c"] }, text: { type: "string", maxLength: 200 }, n: { type: "number" } }) } });
            expect(rules(base, wider)).toEqual([]);
        });

        it("must not take null away", () => {
            const base = contract({ op: { method: "post", body: obj({ id: { type: ["integer", "null"] } }) } });
            const head = contract({ op: { method: "post", body: obj({ id: int }) } });
            expect(rules(base, head)).toEqual(["body.id: request may no longer be null"]);
        });

        it("must not add a required parameter or a required body", () => {
            const param = (required: boolean): Json => ({ name: "range", in: "query", required, schema: str });
            const base = contract({ op: { parameters: [param(false)] } });
            expect(rules(base, contract({ op: { parameters: [param(true)] } }))).toEqual(["parameter query:range: parameter now required"]);
            expect(rules(contract({ op: {} }), contract({ op: { method: "get", body: obj({ x: str }) } }))).toEqual(["body: new required body"]);
        });
    });

    it("keeps an operation where it is", () => {
        const base = contract({ op: { path: "/api/a" }, gone: {} });
        expect(rules(base, contract({ op: { path: "/api/b" }, gone: {} }))).toEqual([": moved from GET /api/a to GET /api/b"]);
        expect(rules(base, contract({ op: { path: "/api/a" } }), ["op", "gone"])).toEqual([": operation removed"]);
        // A new operation of the apps changes what they use, but breaks nothing
        expect(compareContracts(contract({}), contract({ op: {} }), ["op"])).toEqual({ changed: true, breaking: [] });
    });

    describe("judge", () => {
        const none: Comparison = { changed: false, breaking: [] };
        const changed: Comparison = { changed: true, breaking: [] };
        const breaking: Comparison = { changed: true, breaking: [{ operation: "op", at: "response.id", rule: "x" }] };

        it("asks for a higher level with a change and a higher minimum with a break", () => {
            expect(judge(none, { level: 2, min: 1 }, { level: 2, min: 1 })).toEqual([]);
            expect(judge(changed, { level: 2, min: 1 }, { level: 3, min: 1 })).toEqual([]);
            expect(judge(changed, { level: 2, min: 1 }, { level: 2, min: 1 })).toHaveLength(1);
            expect(judge(breaking, { level: 2, min: 1 }, { level: 3, min: 1 })).toEqual([
                "The change breaks apps of level 2: raise APP_API.min to APP_API.level (3).",
            ]);
            expect(judge(breaking, { level: 2, min: 1 }, { level: 3, min: 3 })).toEqual([]);
        });

        it("refuses a level that goes down or a minimum above the level", () => {
            expect(judge(none, { level: 2, min: 2 }, { level: 1, min: 1 })).toHaveLength(1);
            expect(judge(none, { level: 2, min: 1 }, { level: 2, min: 3 })).toHaveLength(1);
        });

        it("reads the level of a contract, 0 without one", () => {
            expect(levelOf(contract({}, {}, { level: 4, min: 2 }))).toEqual({ level: 4, min: 2 });
            expect(levelOf(contract({}))).toEqual({ level: 0, min: 0 });
        });
    });
});
