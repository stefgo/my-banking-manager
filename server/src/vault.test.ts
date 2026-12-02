import { chmodSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { testConfig } from "./config.js";
import { FAST_KDF } from "./crypto/keystore.js";
import { Vault } from "./vault.js";

describe("data directory", () => {
    let dataDir = "";
    afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

    it("restricts an existing directory to its owner", () => {
        dataDir = mkdtempSync(path.join(tmpdir(), "mbm-test-"));
        chmodSync(dataDir, 0o755);
        const vault = new Vault(testConfig({ dataDir }), pino({ level: "silent" }), FAST_KDF);
        expect(statSync(dataDir).mode & 0o777).toBe(0o700);
        vault.close();
    });
});
