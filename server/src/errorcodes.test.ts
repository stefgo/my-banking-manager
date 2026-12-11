// The error codes clients act on (shared/src/errorCodes.ts) are given by the server or a connector
// (plans/vertikale-analyse.md, V7): a code renamed on one side only fails here, not in the browser.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLIENT_ERROR_CODES } from "@mbm/shared";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** The source of the server and the connectors, without tests and test helpers. */
function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" || e.name === "testing" ? [] : sources(p);
        return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [readFileSync(p, "utf8")] : [];
    });
}

describe("error codes the clients act on", () => {
    it("are each given by the server or a connector", () => {
        const connectors = readdirSync(path.join(root, "connectors")).map((c) => path.join(root, "connectors", c, "src"));
        const text = [path.join(root, "server/src"), ...connectors].flatMap(sources).join("\n");
        expect(CLIENT_ERROR_CODES.filter((code) => !text.includes(`"${code}"`))).toEqual([]);
    });
});
