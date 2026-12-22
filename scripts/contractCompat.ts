// Compares two versions of contracts/server-api.yaml for the operations the apps use
// (plans/app-kompatibilitaet.md, step 3). An app built from the older contract has to work with a
// server of the newer one: it reads the newer answers and sends the older requests.
//
// Rules, as the Swift generator makes them matter:
// - answers (server to app): a required field must stay and stay required, a type must not widen
//   (null included), a closed enum must not gain a value, a union must not gain an alternative.
//   New fields and new values of an open enum are fine (scripts/contracts.ts writes answers tolerant).
// - requests (app to server): nothing may become required, a type or enum must not narrow, limits
//   must not tighten.
// - an operation must keep its path and method and its answer 200.
//
// Pure: the documents come in, findings go out. scripts/contracts-compat.ts reads them from git.

type Json = Record<string, unknown>;

export interface Contract {
    info?: Json;
    paths?: Record<string, Record<string, Json>>;
    components?: { schemas?: Record<string, Json> };
}

export interface Finding {
    operation: string;
    /** Where in the operation, e.g. `response.items[].status`. */
    at: string;
    rule: string;
}

export interface Comparison {
    /** Something the apps call or read differs, breaking or not. */
    changed: boolean;
    breaking: Finding[];
}

export interface AppApiLevel {
    level: number;
    min: number;
}

type Direction = "response" | "request";

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** The app API level a contract states; a contract from before the levels has level 0. */
export function levelOf(contract: Contract): AppApiLevel {
    const raw = contract.info?.["x-mbm-app-api"];
    if (!isObject(raw)) return { level: 0, min: 0 };
    return { level: Number(raw.level ?? 0), min: Number(raw.min ?? 0) };
}

interface Operation {
    path: string;
    method: string;
    op: Json;
}

function operations(contract: Contract): Map<string, Operation> {
    const out = new Map<string, Operation>();
    for (const [path, methods] of Object.entries(contract.paths ?? {})) {
        for (const [method, op] of Object.entries(methods)) {
            if (isObject(op) && typeof op.operationId === "string") out.set(op.operationId, { path, method, op });
        }
    }
    return out;
}

const refName = (s: Json) => (typeof s.$ref === "string" ? s.$ref.replace("#/components/schemas/", "") : undefined);

function resolve(contract: Contract, s: unknown): Json {
    if (!isObject(s)) return {};
    const name = refName(s);
    return name === undefined ? s : (contract.components?.schemas?.[name] ?? {});
}

/** An open enum (`anyOf: [{enum}, {type: string}]`) as one string schema with `open: true`. */
function normalize(s: Json): Json {
    const alts = s.anyOf;
    if (Array.isArray(alts) && alts.length === 2 && alts.every(isObject)) {
        const [known, any] = alts as [Json, Json];
        if (known.type === "string" && Array.isArray(known.enum) && any.type === "string" && Object.keys(any).length === 1) {
            const { anyOf: _, ...rest } = s;
            return { ...rest, type: "string", enum: known.enum, open: true };
        }
    }
    return s;
}

const isNull = (s: unknown) => isObject(s) && s.type === "null" && Object.keys(s).length === 1;

/**
 * The schema without null, and whether it takes null. Contracts wrote null in two ways over time:
 * `anyOf: [X, {type: "null"}]` (before scripts/contracts.ts wrote type lists) and
 * `type: [T, "null"]` with null in an enum. Both mean the same.
 */
function shape(contract: Contract, x: unknown): { s: Json; nullable: boolean } {
    let s = normalize(resolve(contract, x));
    let nullable = false;
    const alts = s.anyOf ?? s.oneOf;
    if (Array.isArray(alts) && alts.some(isNull)) {
        nullable = true;
        const others = alts.filter((a) => !isNull(a));
        const { anyOf: _a, oneOf: _o, ...rest } = s;
        s = others.length === 1 ? { ...rest, ...normalize(resolve(contract, others[0])) } : { ...rest, [s.anyOf ? "anyOf" : "oneOf"]: others };
    }
    // Constants of one type as alternatives: an enum (scripts/contracts.ts writes them so with null)
    const left = s.anyOf ?? s.oneOf;
    if (Array.isArray(left) && left.length > 0 && left.every((a) => isObject(a) && "const" in a && Object.keys(a).every((k) => k === "type" || k === "const"))) {
        const consts = left as Json[];
        const type = consts[0]!.type;
        if (consts.every((c) => c.type === type)) {
            const { anyOf: _a, oneOf: _o, ...rest } = s;
            s = { ...rest, type, enum: consts.map((c) => c.const) };
        }
    }
    if (Array.isArray(s.type) && s.type.includes("null")) {
        nullable = true;
        const rest = (s.type as string[]).filter((t) => t !== "null");
        s = { ...s, type: rest.length === 1 ? rest[0] : rest };
    }
    if (Array.isArray(s.enum) && s.enum.includes(null)) {
        nullable = true;
        s = { ...s, enum: s.enum.filter((v) => v !== null) };
    }
    return { s, nullable };
}

function types(s: Json): Set<string> | undefined {
    if (typeof s.type === "string") return new Set([s.type]);
    if (Array.isArray(s.type)) return new Set(s.type as string[]);
    return undefined;
}

/** `from` allows nothing `to` does not: integer counts as a number. */
const covered = (t: string, by: Set<string>) => by.has(t) || (t === "integer" && by.has("number"));

function values(s: Json): unknown[] | undefined {
    if ("const" in s) return [s.const];
    return Array.isArray(s.enum) ? (s.enum as unknown[]) : undefined;
}

const LOWER_LIMITS = ["minimum", "exclusiveMinimum", "minLength", "minItems", "minProperties"] as const;
const UPPER_LIMITS = ["maximum", "exclusiveMaximum", "maxLength", "maxItems", "maxProperties"] as const;

/** Key of a union alternative: the value of its discriminating constant, else its position. */
function alternativeKey(contract: Contract, alt: unknown, index: number): string {
    const s = resolve(contract, alt);
    for (const [name, prop] of Object.entries(isObject(s.properties) ? s.properties : {})) {
        if (isObject(prop) && "const" in prop) return `${name}=${JSON.stringify(prop.const)}`;
    }
    return `#${index}`;
}

class Comparer {
    readonly breaking: Finding[] = [];
    private operation = "";
    private seen = new Set<string>();

    constructor(
        private readonly base: Contract,
        private readonly head: Contract,
    ) {}

    forOperation(name: string) {
        this.operation = name;
        this.seen = new Set();
    }

    report(at: string, rule: string) {
        this.breaking.push({ operation: this.operation, at, rule });
    }

    schema(b: unknown, h: unknown, dir: Direction, at: string) {
        if (!isObject(b) || !isObject(h)) return;
        const pair = `${refName(b) ?? ""}|${refName(h) ?? ""}|${dir}`;
        if (refName(b) !== undefined && refName(h) !== undefined) {
            // A recursive schema: each pair of components once per operation is enough
            if (this.seen.has(pair)) return;
            this.seen.add(pair);
        }
        const { s: nb, nullable: nullB } = shape(this.base, b);
        const { s: nh, nullable: nullH } = shape(this.head, h);
        if (dir === "response" && nullH && !nullB) this.report(at, "answer may now be null");
        if (dir === "request" && nullB && !nullH) this.report(at, "request may no longer be null");

        const altsB = (nb.oneOf ?? nb.anyOf) as unknown[] | undefined;
        const altsH = (nh.oneOf ?? nh.anyOf) as unknown[] | undefined;
        if (altsB || altsH) {
            if (!altsB || !altsH) return this.report(at, "changed between a union and a single shape");
            const keyed = (contract: Contract, alts: unknown[]) => new Map(alts.map((a, i) => [alternativeKey(contract, a, i), a]));
            const kb = keyed(this.base, altsB);
            const kh = keyed(this.head, altsH);
            for (const [key, alt] of kh) {
                if (kb.has(key)) this.schema(kb.get(key), alt, dir, `${at}(${key})`);
                else if (dir === "response") this.report(`${at}(${key})`, "new alternative in an answer");
            }
            if (dir === "request") for (const key of kb.keys()) if (!kh.has(key)) this.report(`${at}(${key})`, "alternative of a request removed");
            return;
        }

        const tb = types(nb);
        const th = types(nh);
        if (dir === "response" && tb && th) {
            for (const t of th) if (!covered(t, tb)) this.report(at, `answer may now be ${t}`);
        }
        if (dir === "request" && tb) {
            if (!th) {
                // no type: anything goes
            } else for (const t of tb) if (!covered(t, th)) this.report(at, `request may no longer be ${t}`);
        }

        const vb = values(nb);
        const vh = values(nh);
        if (dir === "response" && vb && nb.open !== true) {
            if (!vh) this.report(at, "closed enum of an answer now takes any value");
            else for (const v of vh) if (!vb.includes(v)) this.report(at, `new value ${JSON.stringify(v)} in a closed enum of an answer`);
        }
        if (dir === "request" && vh) {
            if (!vb) this.report(at, "request now limited to fixed values");
            else for (const v of vb) if (!vh.includes(v)) this.report(at, `value ${JSON.stringify(v)} of a request removed`);
        }

        if (dir === "request") {
            for (const key of LOWER_LIMITS) {
                const lb = nb[key] as number | undefined;
                const lh = nh[key] as number | undefined;
                if (lh !== undefined && (lb === undefined || lh > lb)) this.report(at, `${key} of a request raised`);
            }
            for (const key of UPPER_LIMITS) {
                const lb = nb[key] as number | undefined;
                const lh = nh[key] as number | undefined;
                if (lh !== undefined && (lb === undefined || lh < lb)) this.report(at, `${key} of a request lowered`);
            }
            if (nh.pattern !== undefined && nh.pattern !== nb.pattern) this.report(at, "pattern of a request changed");
        }

        const pb = isObject(nb.properties) ? nb.properties : undefined;
        const ph = isObject(nh.properties) ? nh.properties : undefined;
        if (pb || ph) {
            const rb = new Set((nb.required as string[] | undefined) ?? []);
            const rh = new Set((nh.required as string[] | undefined) ?? []);
            if (dir === "response") {
                for (const k of rb) {
                    if (!ph || !(k in ph)) this.report(`${at}.${k}`, "required field of an answer removed");
                    else if (!rh.has(k)) this.report(`${at}.${k}`, "field of an answer no longer required");
                }
            } else {
                for (const k of rh) if (!rb.has(k)) this.report(`${at}.${k}`, pb && k in pb ? "field of a request now required" : "new required field in a request");
            }
            for (const [k, s] of Object.entries(ph ?? {})) if (pb && k in pb) this.schema(pb[k], s, dir, `${at}.${k}`);
        }
        if (isObject(nb.additionalProperties) && isObject(nh.additionalProperties)) this.schema(nb.additionalProperties, nh.additionalProperties, dir, `${at}{}`);
        if (nb.items !== undefined && nh.items !== undefined) this.schema(nb.items, nh.items, dir, `${at}[]`);
    }

    operationPair(name: string, b: Operation, h: Operation) {
        this.forOperation(name);
        if (b.path !== h.path || b.method !== h.method) {
            this.report("", `moved from ${b.method.toUpperCase()} ${b.path} to ${h.method.toUpperCase()} ${h.path}`);
            return;
        }
        const params = (o: Json) => new Map(((o.parameters as Json[] | undefined) ?? []).map((p) => [`${String(p.in)}:${String(p.name)}`, p]));
        const pb = params(b.op);
        const ph = params(h.op);
        for (const [key, p] of ph) {
            const old = pb.get(key);
            if (p.required === true && old?.required !== true) this.report(`parameter ${key}`, old ? "parameter now required" : "new required parameter");
            if (old) this.schema(old.schema, p.schema, "request", `parameter ${key}`);
        }
        const body = (o: Json) => (isObject(o.requestBody) ? (o.requestBody.content as Json | undefined)?.["application/json"] : undefined) as Json | undefined;
        const bb = body(b.op);
        const bh = body(h.op);
        if (bh && !bb && (h.op.requestBody as Json).required === true) this.report("body", "new required body");
        if (bb && bh) this.schema(bb.schema, bh.schema, "request", "body");
        const answer = (o: Json, status: string) => {
            const r = (o.responses as Json | undefined)?.[status];
            return isObject(r) ? ((r.content as Json | undefined)?.["application/json"] as Json | undefined) : undefined;
        };
        for (const status of ["200", "default"]) {
            const ab = answer(b.op, status);
            const ah = answer(h.op, status);
            if (ab && !ah) this.report(`response ${status}`, "answer removed");
            if (ab && ah) this.schema(ab.schema, ah.schema, "response", status === "200" ? "response" : "error");
        }
    }
}

/** The operation with its components written in place and without texts, to see whether it changed. */
function canonical(contract: Contract, node: unknown, stack: string[] = []): unknown {
    if (Array.isArray(node)) return node.map((n) => canonical(contract, n, stack));
    if (!isObject(node)) return node;
    const name = refName(node);
    if (name !== undefined) {
        if (stack.includes(name)) return { $ref: name };
        return canonical(contract, contract.components?.schemas?.[name] ?? {}, [...stack, name]);
    }
    const out: Json = {};
    for (const key of Object.keys(node).sort()) {
        const value = node[key];
        if ((key === "description" || key === "summary") && typeof value === "string") continue;
        if (key === "tags") continue;
        out[key] = canonical(contract, value, stack);
    }
    return out;
}

/** Compares the operations named in `scope` between the contract of a release and the current one. */
export function compareContracts(base: Contract, head: Contract, scope: Iterable<string>): Comparison {
    const ob = operations(base);
    const oh = operations(head);
    const comparer = new Comparer(base, head);
    let changed = false;
    for (const name of [...new Set(scope)].sort()) {
        const b = ob.get(name);
        const h = oh.get(name);
        if (!b && !h) continue;
        if (!b || !h) {
            changed = true;
            if (b) {
                comparer.forOperation(name);
                comparer.report("", "operation removed");
            }
            continue;
        }
        const before = JSON.stringify(canonical(base, { path: b.path, method: b.method, ...b.op }));
        const after = JSON.stringify(canonical(head, { path: h.path, method: h.method, ...h.op }));
        if (before === after) continue;
        changed = true;
        comparer.operationPair(name, b, h);
    }
    return { changed, breaking: comparer.breaking };
}

/** What has to be fixed: the level must rise with a change, the minimum with a breaking one. */
export function judge(comparison: Comparison, base: AppApiLevel, head: AppApiLevel): string[] {
    const errors: string[] = [];
    if (head.min > head.level) errors.push(`APP_API.min (${head.min}) is above APP_API.level (${head.level}).`);
    if (head.level < base.level || head.min < base.min) errors.push(`APP_API went down from level ${base.level}, min ${base.min} to level ${head.level}, min ${head.min}.`);
    if (comparison.changed && head.level <= base.level) {
        errors.push(`What the apps use changed since the release (level ${base.level}): raise APP_API.level in shared/src/appApi.ts to ${base.level + 1}.`);
    }
    if (comparison.breaking.length > 0 && head.min <= base.level) {
        errors.push(`The change breaks apps of level ${base.level}: raise APP_API.min to APP_API.level (${Math.max(head.level, base.level + 1)}).`);
    }
    return errors;
}
