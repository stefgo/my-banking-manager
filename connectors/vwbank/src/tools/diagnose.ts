// What the probe shows of one answer at the sign-in or of a refused one: the names of the headers,
// the cookies with their scope, the form of the body and of X-CHALLENGES. Values only where they are
// short code words under keys such as Status or Type, never a header value, cookie value or text.

import { Shape } from "./shape.js";

/** Keys whose values are codes of the bank, not contents. */
const CODE_KEYS = /^(status|code|errorcode|error|type|reason|method|kind|state|challengetype|authenticationtype|result)$/i;
const CODE_VALUE = /^[A-Za-z][A-Za-z0-9_.-]{0,40}$/;

/** A code key, or the items of a list of plain words at the top (X-CHALLENGES may be one). */
const isCodePath = (path: string) => path === "[]" || CODE_KEYS.test(path.split(".").at(-1)!.replace(/\[\]$/, ""));

function shapeLines(value: unknown, indent: string): string[] {
    const shape = new Shape(isCodePath, (v) => CODE_VALUE.test(v));
    shape.add(value);
    const lines = shape.lines();
    if (!lines.length) return [`${indent}(${value === null ? "no JSON body" : `${Array.isArray(value) ? "array" : typeof value}, no fields`})`];
    return lines.map((l) => `${indent}${l.trimStart()}`);
}

/** The cookie lines of `set-cookie`: name, and of the attributes Path, Domain and SameSite the value, of the others the name. */
export function cookieLines(headers: Headers): string[] {
    return headers.getSetCookie().map((line) => {
        const [pair = "", ...attributes] = line.split(";");
        const name = pair.split("=", 1)[0]!.trim();
        const empty = pair.slice(pair.indexOf("=") + 1).trim() === "";
        const attrs = attributes.map((a) => {
            const [k = "", v = ""] = a.split("=", 2).map((s) => s.trim());
            return /^(path|domain|samesite)$/i.test(k) ? `${k}=${v}` : k;
        });
        return `${name}${empty ? " (empty)" : ""}: ${attrs.join("; ") || "–"}`;
    });
}

export function describeAnswer(headers: Headers, json: unknown, indent = "      "): string[] {
    const out: string[] = [];
    const names = [...new Set([...headers.keys()].filter((k) => k !== "set-cookie"))].sort();
    out.push(`${indent}headers: ${names.join(", ") || "–"}`);
    const auth = headers.get("authorization");
    if (auth !== null) {
        const [scheme = "", ...rest] = auth.trim().split(/\s+/);
        const value = rest.join(" ");
        const form = rest.length ? `scheme ${/^[A-Za-z]{1,20}$/.test(scheme) ? scheme : "(unknown)"}, value length ${value.length}` : `no scheme, length ${auth.length}`;
        out.push(`${indent}authorization: ${form}${/^[\w-]+\.[\w-]+\.[\w-]*$/.test(value || auth) ? ", JWT form" : ""}`);
    }
    // Header names the bank lets a browser read: a list of names, no values.
    const exposed = headers.get("access-control-expose-headers");
    if (exposed !== null && /^[A-Za-z0-9-]+(\s*,\s*[A-Za-z0-9-]+)*$/.test(exposed.trim())) out.push(`${indent}exposed: ${exposed.trim()}`);
    const key = headers.get("x-request-key");
    if (key !== null) out.push(`${indent}x-request-key: length ${key.length}, ${/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key) ? "UUID" : "no UUID"}`);
    const challenges = headers.get("x-challenges");
    if (challenges !== null) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(challenges);
        } catch {
            parsed = undefined;
        }
        if (parsed === undefined) out.push(`${indent}x-challenges: no JSON, length ${challenges.length}${CODE_VALUE.test(challenges) ? `, ${JSON.stringify(challenges)}` : ""}`);
        else {
            out.push(`${indent}x-challenges (JSON):`);
            out.push(...shapeLines(parsed, `${indent}  `));
        }
    }
    const cookies = cookieLines(headers);
    if (cookies.length) {
        out.push(`${indent}cookies set:`);
        out.push(...cookies.map((c) => `${indent}  ${c}`));
    }
    out.push(`${indent}body:`);
    out.push(...shapeLines(json, `${indent}  `));
    return out;
}
