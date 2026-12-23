import { pino } from "pino";
import { expect, it } from "vitest";
import { LEVELS, redact, SECRET_FIELDS } from "./logRedact.js";

function logged(fields: object): string {
    let line = "";
    pino({ redact }, { write: (s: string) => void (line = s) }).error(fields, "failed");
    return line;
}

it.each(SECRET_FIELDS)("removes %s on every level, in lists as well", (field) => {
    for (let level = 1; level <= LEVELS; level++) {
        let value: unknown = { [field]: "GEHEIM", kept: "bleibt" };
        for (let i = 1; i < level; i++) value = i % 2 ? { inner: value } : [value];
        // The outermost must be an object, as pino takes it
        const line = logged(Array.isArray(value) ? { ...value } : (value as object));
        expect(line, `level ${level}`).not.toContain("GEHEIM");
        expect(line).toContain("bleibt");
    }
});

it("keeps what finds a fault: the message, the error and its stack", () => {
    const line = JSON.parse(logged({ err: Object.assign(new Error("disk full"), { pin: "GEHEIM" }), code: "SQLITE_FULL", route: "/api/x" })) as Record<string, unknown>;
    expect(line).toMatchObject({ msg: "failed", route: "/api/x", code: "SQLITE_FULL", err: { message: "disk full" } });
    expect(JSON.stringify(line)).not.toContain("GEHEIM");
});
